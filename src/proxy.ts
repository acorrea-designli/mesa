// Access guard (policy in src/lib/access.ts). Mesa is local-only by default: a request counts as local only
// when its Host is loopback and it carries no forwarding headers (Cf-*, X-Forwarded-*, Forwarded). Anything else
// needs a valid Cloudflare Access JWT (Cf-Access-Jwt-Assertion or the CF_Authorization cookie, verified here); that
// is the only key. With the MESA_CF_ACCESS_* variables unset every forwarded request is refused.
// A refusal is a plain text response, never a page.
// Next 16 runs this on the Node.js runtime, so the async JWT check and WebCrypto are available.
import { NextResponse, type NextRequest } from "next/server";
import { decideAccess } from "@/lib/access";
import { cfAccessConfig } from "@/lib/cf-access";

export async function proxy(req: NextRequest) {
  const d = await decideAccess(
    {
      headers: req.headers,
      path: req.nextUrl.pathname,
      accessCookie: req.cookies.get("CF_Authorization")?.value,
    },
    { cf: cfAccessConfig(process.env) },
  );
  if (d.allow) return NextResponse.next();
  return new NextResponse(d.message, { status: d.status, headers: { "cache-control": "no-store", "x-mesa-guard": "1" } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
