"use client";
// /telefono. On the PC (local request): the tunnel address to open on the phone (signing in with Cloudflare Access
// is the only key), and the install entry. Through the tunnel: the phone's own install status and push.
import { useEffect } from "react";
import { LineStub } from "@/components/line/Line";
import { Btn } from "@/components/ui/primitives";
import { PushCard } from "@/features/push/PushControl";
import { guidesFor, installDiagnostics, installStatus, type InstallStatus } from "./install";
import { formatVersion } from "@/features/version/version";
import { useVersion } from "@/features/version/useVersion";
import { promptInstall, refreshSw, resetInstallDismiss, useInstall } from "./useInstall";

const STATUS_COPY: Record<InstallStatus, string> = {
  installed: "Mesa ya está instalada en este dispositivo.",
  prompt: "Este navegador puede instalarla ahora.",
  dismissed: "Ocultaste el aviso de instalar. Puedes volver a mostrarlo o seguir los pasos de abajo.",
  ios: "En iPhone no hay aviso automático: se instala con los pasos de abajo.",
  manual: "Este navegador no mandó el aviso de instalar. Sigue los pasos de abajo.",
  waiting: "Esperando el aviso de instalar del navegador…",
  wide: "Abre esta pantalla en el teléfono para ver el estado de su instalación.",
};

function InstallEntry() {
  const s = useInstall();
  if (!s.ready) return null;
  const status = installStatus(s);
  const guides = guidesFor(s.platform, s.browser, s.phoneSized);
  return (
    <>
      <p className="tel-note" role="status">
        {STATUS_COPY[status]}
      </p>
      {status === "prompt" ? (
        <Btn size="sm" onClick={() => void promptInstall()}>
          Instalar
        </Btn>
      ) : null}
      {status === "dismissed" ? (
        <Btn size="sm" onClick={resetInstallDismiss}>
          Mostrar el aviso otra vez
        </Btn>
      ) : null}
      <ul className="tel-guides" aria-label="Pasos para instalar">
        {guides.map((g) => (
          <li key={g.who}>
            <b>{g.who}</b>
            <span>{g.text}</span>
          </li>
        ))}
      </ul>
      <InstallReadout />
    </>
  );
}

/** What this device reports about installing, so "no me sale" can be read off the screen. No secrets. */
function InstallReadout() {
  const s = useInstall();
  useEffect(() => void refreshSw(), []);
  const rows = installDiagnostics(s);
  return (
    <dl className="tel-diag" aria-label="Estado de la instalación">
      {rows.map((r) => (
        <div key={r.key}>
          <dt>{r.label}</dt>
          <dd>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Tunnel({ publicUrl }: { publicUrl: string | null }) {
  return (
    <section className="tel-card" aria-labelledby="tel-tunnel">
      <h2 id="tel-tunnel">Abre Mesa en el teléfono</h2>
      <div className="tel-status">
        <LineStub source="ink" width={22} dotted={!publicUrl} />
        {publicUrl ? (
          <span>
            Túnel en <code>{publicUrl.replace("https://", "")}</code>
          </span>
        ) : (
          <span>Mesa no tiene dirección pública todavía.</span>
        )}
      </div>
      {publicUrl ? (
        <p className="tel-note">Ábrela en el teléfono e inicia sesión con Access.</p>
      ) : (
        <p className="tel-note">
          Publica Mesa con <code>pnpm tunnel up</code> y pon la dirección del túnel en <code>MESA_PUBLIC_URL</code>.
        </p>
      )}
    </section>
  );
}

function VersionLine() {
  const { loaded, newer } = useVersion();
  if (!loaded) return null;
  return (
    <p className="tel-note tel-version">
      Versión {formatVersion(loaded)}
      {newer ? " · hay una nueva, recarga la página" : ""}
    </p>
  );
}

export function PhoneScreen({ local, publicUrl }: { local: boolean; publicUrl: string | null }) {
  return (
    <>
      <header className="screen-head">
        <h1>Teléfono</h1>
        <span>{local ? "Abre Mesa desde el túnel" : "Estás usando Mesa por el túnel"}</span>
      </header>
      <div className="screen-body tel">
        {local ? <Tunnel publicUrl={publicUrl} /> : null}
        <section className="tel-card tel-install" aria-labelledby="tel-install">
          <h2 id="tel-install">Instalar en el teléfono</h2>
          <p>Mesa se abre desde la pantalla de inicio, sin la barra del navegador.</p>
          <InstallEntry />
        </section>
        {local ? null : <PushCard />}
        <VersionLine />
      </div>
    </>
  );
}
