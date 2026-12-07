import type { ReactNode } from "react";
import type { Counts } from "@/lib/domain/types";
import { DeckPanel } from "@/features/deck/DeckPanel";
import { Notifier } from "@/features/notify/Notifier";
import { PushSync } from "@/features/push/PushSync";
import { InstallPrompt } from "@/features/phone/InstallPrompt";
import { PwaBoot } from "@/features/phone/PwaBoot";
import { TunnelStatus } from "@/features/phone/TunnelStatus";
import { VersionBanner } from "@/features/version/VersionBanner";
import { getSourceHealth } from "@/lib/integrations/health";
import type { SourceHealth } from "./health";
import { CountsProvider } from "./counts";
import { PhoneTabs } from "./PhoneTabs";
import { Rail } from "./Rail";
import { SandboxBand } from "./SandboxBand";
import type { SandboxCopy } from "@/lib/sandbox/copy";
import "./shell-a.css";
import "@/features/phone/phone.css";

/**
 * Desktop: 184px rail + work area. Phone (<= 720px): the rail is replaced by the
 * bottom tab bar. Each screen lays out its own band, list and detail pane inside
 * <main class="work">. On the sandbox board (`sandbox` set) the SANDBOX band frames everything.
 * Phone extras (t28): the "vía túnel / sin túnel" strip, the install banner and the service worker.
 */
export function AppShell({
  counts,
  health,
  sandbox,
  children,
}: {
  counts: Counts;
  health?: (SourceHealth & { name: string })[];
  /** MESA_ENV=sandbox: where the dummy data came from (null when unknown). */
  sandbox?: { copy: SandboxCopy | null };
  children: ReactNode;
}) {
  const sources = health ?? getSourceHealth();
  return (
    <div className="app">
      {sandbox ? <SandboxBand copy={sandbox.copy} /> : null}
      <CountsProvider initial={counts}>
        <Rail counts={counts} health={sources} />
        <TunnelStatus />
        <main className="work" id="main">
          {children}
        </main>
        <PhoneTabs counts={counts} health={sources} />
      </CountsProvider>
      <InstallPrompt />
      <VersionBanner />
      <DeckPanel />
      <PwaBoot />
      <Notifier />
      <PushSync />
    </div>
  );
}
