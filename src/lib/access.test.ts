import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import { decideAccess, isForwarded, isLocalRequest, type AccessEnv } from "./access";
import { verifyAccessJwt } from "./cf-access";
import { CFG, NOW_MS, makeKey, signJwt, storeFor, type TestKey } from "./cf-access-testkit";

const hdrs = (o: Record<string, string>) => new Headers(o);

let key: TestKey;
let jwt: string;
beforeAll(async () => {
  key = await makeKey("kid-1");
  jwt = await signJwt(key);
});

/** decideAccess with the JWT checked against our own key store at a fixed clock. */
const decide = (h: Record<string, string>, env: AccessEnv, path = "/", accessCookie?: string) => {
  const { store } = storeFor(() => [key]);
  return decideAccess({ headers: hdrs(h), path, accessCookie }, env, (t, cfg) => verifyAccessJwt(t, cfg, store, NOW_MS));
};

describe("local detection", () => {
  it("plain loopback Host is local", () => {
    for (const host of ["localhost:8790", "127.0.0.1:8790", "[::1]:8790", "LOCALHOST"]) expect(isLocalRequest(hdrs({ host }))).toBe(true);
  });
  it("a loopback Host with any forwarding header is not local", () => {
    for (const h of ["Cf-Access-Jwt-Assertion", "X-Forwarded-For", "X-Forwarded-Host", "X-Forwarded-Proto", "X-Forwarded-Port", "Forwarded", "X-Real-IP", "Cf-Visitor", "Via", "CF-Connecting-IP", "CF-Ray"]) {
      const headers = hdrs({ host: "127.0.0.1:8790", [h]: "x" });
      expect(isForwarded(headers), h).toBe(true);
      expect(isLocalRequest(headers), h).toBe(false);
    }
  });
  it("the X-Forwarded-* Next 16 fills in itself on a direct local request do not make it forwarded", () => {
    // Measured: base-server.js sets all four on every request, before src/proxy.ts runs.
    for (const xff of ["::1", "127.0.0.1", "::ffff:127.0.0.1"]) {
      const h = hdrs({ host: "127.0.0.1:8790", "x-forwarded-host": "127.0.0.1:8790", "x-forwarded-port": "8790", "x-forwarded-proto": "http", "x-forwarded-for": xff });
      expect(isForwarded(h), xff).toBe(false);
      expect(isLocalRequest(h), xff).toBe(true);
    }
  });
  it("those same headers with a value Next would not have set are forwarded", () => {
    const own = { host: "localhost:8790", "x-forwarded-host": "localhost:8790", "x-forwarded-port": "8790", "x-forwarded-proto": "http", "x-forwarded-for": "::1" };
    expect(isForwarded(hdrs(own))).toBe(false);
    expect(isForwarded(hdrs({ ...own, "x-forwarded-for": "203.0.113.7" }))).toBe(true); // a remote client
    expect(isForwarded(hdrs({ ...own, "x-forwarded-for": "203.0.113.7, 127.0.0.1" }))).toBe(true); // a chain
    expect(isForwarded(hdrs({ ...own, "x-forwarded-host": "mesa.example.com" }))).toBe(true);
    expect(isForwarded(hdrs({ ...own, "x-forwarded-proto": "https" }))).toBe(true);
    expect(isForwarded(hdrs({ ...own, "x-forwarded-port": "443" }))).toBe(true);
  });
  it("a non-loopback Host is not local", () => {
    expect(isLocalRequest(hdrs({ host: "mesa.example.com" }))).toBe(false);
    expect(isLocalRequest(hdrs({ host: "192.168.1.20:8790" }))).toBe(false);
    expect(isLocalRequest(hdrs({}))).toBe(false);
  });
});

describe("decideAccess", () => {
  const env: AccessEnv = { cf: CFG };
  // What cloudflared delivers: the public Host, Cloudflare's headers and the Access JWT.
  const viaTunnel = { host: "mesa.example.com", "cf-ray": "abc" };
  const withJwt = (t = jwt) => ({ ...viaTunnel, "cf-access-jwt-assertion": t });

  it("plain localhost passes without Access, configured or not", async () => {
    expect(await decide({ host: "localhost:8790" }, env)).toEqual({ allow: true, reason: "local" });
    expect(await decide({ host: "localhost:8790" }, {})).toEqual({ allow: true, reason: "local" });
  });

  it("a valid Access JWT is enough: no cookie, no header, no pairing", async () => {
    expect(await decide(withJwt(), env)).toEqual({ allow: true, reason: "access" });
  });

  it("a valid JWT opens every path, the former public shell and /pair included", async () => {
    for (const p of ["/", "/tickets", "/api/items", "/api/stream", "/telefono", "/manifest.webmanifest", "/sw.js", "/offline.html", "/icon-192.png", "/pair"]) {
      expect(await decide(withJwt(), env, p), p).toEqual({ allow: true, reason: "access" });
    }
  });

  it("the CF_Authorization cookie works when the header is missing", async () => {
    expect(await decide(viaTunnel, env, "/", jwt)).toEqual({ allow: true, reason: "access" });
  });

  it("no JWT is 403 on every path, whatever else the request carries", async () => {
    for (const p of ["/", "/api/items", "/manifest.webmanifest", "/sw.js", "/pair"]) {
      expect(await decide(viaTunnel, env, p), p).toMatchObject({ allow: false, status: 403, why: "missing" });
    }
    // the old Mesa token is not a credential any more, as a header or as a cookie
    expect(await decide({ ...viaTunnel, "x-mesa-token": "anything" }, env)).toMatchObject({ allow: false, status: 403, why: "missing" });
  });

  it("a wrong aud, another email, an expired or forged JWT is 403", async () => {
    const bad = {
      aud: await signJwt(key, { aud: ["other-app"] }),
      email: await signJwt(key, { email: "mallory@example.com" }),
      expired: await signJwt(key, { exp: NOW_MS / 1000 - 5 }),
      forged: await signJwt(await makeKey("kid-1")),
      garbage: "not.a.jwt",
    };
    for (const [name, t] of Object.entries(bad)) expect(await decide(withJwt(t), env), name).toMatchObject({ allow: false, status: 403 });
  });

  it("an unknown kid is 403", async () => {
    expect(await decide(withJwt(await signJwt(await makeKey("kid-other"))), env)).toMatchObject({ allow: false, status: 403, why: "unknown_kid" });
  });

  it("unreachable Access keys fail closed (403)", async () => {
    const d = await decideAccess({ headers: hdrs(withJwt()), path: "/" }, env, async () => ({ ok: false, reason: "certs_unreachable" }));
    expect(d).toMatchObject({ allow: false, status: 403, why: "certs_unreachable" });
  });

  it("without the Access config every forwarded request is refused (403), a JWT included", async () => {
    expect(await decide(withJwt(), {})).toMatchObject({ allow: false, status: 403, why: "no_access_config" });
    expect(await decide(withJwt(), { cf: null }, "/manifest.webmanifest")).toMatchObject({ allow: false, status: 403, why: "no_access_config" });
  });

  it("a forged loopback Host with proxy headers still needs the JWT", async () => {
    const forged: Record<string, string>[] = [{ "x-forwarded-for": "203.0.113.7" }, { "cf-ray": "abc" }, { "x-forwarded-host": "mesa.example.com" }, { via: "1.1 cloudflare" }];
    for (const extra of forged) {
      const h = { host: "127.0.0.1:8790", ...extra };
      expect(await decide(h, env), JSON.stringify(extra)).toMatchObject({ allow: false, status: 403, why: "missing" });
      expect(await decide({ ...h, "cf-access-jwt-assertion": jwt }, env), JSON.stringify(extra)).toEqual({ allow: true, reason: "access" });
    }
  });

  it("Abrir carpeta (it launches Explorer on this PC) only answers to the PC itself, even with a valid JWT", async () => {
    const folder = "/api/salidas/sa_1/files/0/folder";
    expect(await decide(withJwt(), env, folder)).toMatchObject({ allow: false, status: 403, why: "local_only" });
    expect(await decide(withJwt(), env, `${folder}/`)).toMatchObject({ allow: false, status: 403, why: "local_only" });
    expect(await decide({ host: "localhost:8790" }, env, folder)).toEqual({ allow: true, reason: "local" });
    // the file itself (the preview) is still reachable through the tunnel
    expect(await decide(withJwt(), env, "/api/salidas/sa_1/files/0")).toEqual({ allow: true, reason: "access" });
    // local-only is checked after the JWT: without one it is the JWT refusal
    expect(await decide(viaTunnel, env, folder)).toMatchObject({ allow: false, status: 403, why: "missing" });
  });

  it("?token= is not a credential", async () => {
    expect(await decide(viaTunnel, env, "/")).toMatchObject({ allow: false, status: 403 });
  });
});

describe("src/proxy.ts", () => {
  const VARS = ["MESA_CF_ACCESS_TEAM", "MESA_CF_ACCESS_AUD", "MESA_CF_ACCESS_EMAIL"] as const;
  const saved = Object.fromEntries(VARS.map((k) => [k, process.env[k]]));
  afterEach(() => {
    for (const k of VARS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    vi.unstubAllGlobals();
  });
  const req = (path: string, h: Record<string, string>) => new NextRequest(`http://127.0.0.1:8790${path}`, { headers: h });
  const configure = () => {
    process.env.MESA_CF_ACCESS_TEAM = CFG.team;
    process.env.MESA_CF_ACCESS_AUD = CFG.aud;
    process.env.MESA_CF_ACCESS_EMAIL = CFG.email;
    // Cloudflare's certs endpoint, answered with our key.
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ keys: [key.jwk] }), { status: 200, headers: { "content-type": "application/json" } }));
  };
  const nowJwt = (claims: Record<string, unknown> = {}) => {
    const s = Math.floor(Date.now() / 1000);
    return signJwt(key, { iat: s - 60, nbf: s - 60, exp: s + 3600, ...claims });
  };

  it("answers the cases of the access rule", async () => {
    configure();
    const tunnel = { host: "mesa.example.com", "cf-ray": "abc" };
    const good = await nowJwt();
    expect((await proxy(req("/", { host: "localhost:8790" }))).status).toBe(200); // plain localhost: pass
    expect((await proxy(req("/", tunnel))).status).toBe(403); // no Access JWT
    expect((await proxy(req("/", { ...tunnel, "cf-access-jwt-assertion": good }))).status).toBe(200); // JWT alone is enough
    expect((await proxy(req("/", { ...tunnel, cookie: `CF_Authorization=${good}` }))).status).toBe(200); // JWT in the cookie
    const wrong = await nowJwt({ email: "mallory@example.com" });
    expect((await proxy(req("/", { ...tunnel, "cf-access-jwt-assertion": wrong }))).status).toBe(403); // wrong email
  });

  it("a refusal is the plain text response, for a page load and for an API call alike", async () => {
    configure();
    const base = { host: "mesa.example.com", "cf-ray": "abc" };
    for (const h of [{ ...base, "sec-fetch-mode": "navigate", accept: "text/html" }, { ...base, "sec-fetch-mode": "cors", accept: "application/json" }]) {
      const res = await proxy(req("/", h));
      expect(res.status).toBe(403);
      expect(res.headers.get("x-mesa-guard")).toBe("1");
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.headers.get("content-type") ?? "").not.toContain("text/html");
      expect(await res.text()).not.toContain("<");
    }
  });

  it("refuses forwarded requests when the Access config is not set", async () => {
    for (const k of VARS) delete process.env[k];
    expect((await proxy(req("/", { host: "127.0.0.1:8790", "x-forwarded-for": "203.0.113.7" }))).status).toBe(403);
    expect((await proxy(req("/", { host: "localhost:8790" }))).status).toBe(200);
  });
});
