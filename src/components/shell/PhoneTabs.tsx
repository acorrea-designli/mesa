"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { Counts } from "@/lib/domain/types";
import { LineStub } from "../line/Line";
import { isActive, PHONE_NAV } from "./Rail";
import type { SourceHealth } from "./health";
import { SettingsSheet } from "./SettingsSheet";
import { useCounts } from "./counts";

/**
 * Phone bottom tab bar (replaces the rail at <= 720px): each tab is a line stub at 30% that goes full ink when active.
 * The last tab, "Más", opens the Ajustes sheet with the rail's foot controls (theme, avisos, Teléfono, Fuentes...) and
 * Calendario, whose tab Proyectos took (t152).
 *
 * A tap marks its tab active in the same frame, before the route's server components arrive (a round trip through
 * the tunnel); the page area shows src/app/loading.tsx meanwhile. The mark falls back to the real path when the
 * path changes, or after TAP_MS if the navigation never ends.
 */
const TAP_MS = 5000;

export function PhoneTabs({ counts: serverCounts, health = [] }: { counts: Counts; health?: (SourceHealth & { name: string })[] }) {
  const path = usePathname();
  const counts = useCounts(serverCounts);
  const [more, setMore] = useState(false);
  const [tapped, setTapped] = useState<string | null>(null);
  // The mark ends with the navigation: when the path changes it is cleared, so a swipe back never lights a stale tab.
  const [lastPath, setLastPath] = useState(path);
  if (lastPath !== path) {
    setLastPath(path);
    setTapped(null);
  }
  const shown = tapped ?? path;
  useEffect(() => {
    if (!tapped) return;
    const id = window.setTimeout(() => setTapped(null), TAP_MS);
    return () => window.clearTimeout(id);
  }, [tapped]);
  const close = useCallback(() => setMore(false), []);
  return (
    <>
      <nav className="ph-tabs" aria-label="Navegación">
        {PHONE_NAV.map((n) => {
          const on = isActive(shown, n.href);
          return (
            <Link
              key={n.href}
              href={n.href}
              aria-current={on ? "page" : undefined}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                setTapped(n.href);
              }}
            >
              <span className="ln-wrap" style={{ opacity: on ? 1 : 0.3 }}>
                <LineStub source={on ? "ink" : n.line} width={20} />
              </span>
              <span>
                {n.label}
                <b>{n.count(counts)}</b>
              </span>
            </Link>
          );
        })}
        <button type="button" className="ph-more" aria-haspopup="dialog" aria-expanded={more} aria-label="Más: ajustes, tema y avisos" onClick={() => setMore(true)}>
          <svg width="20" height="6" viewBox="0 0 20 6" aria-hidden="true" fill="currentColor">
            <circle cx="3" cy="3" r="2.2" />
            <circle cx="10" cy="3" r="2.2" />
            <circle cx="17" cy="3" r="2.2" />
          </svg>
          <span>Más</span>
        </button>
      </nav>
      <SettingsSheet open={more} onClose={close} counts={counts} health={health} />
    </>
  );
}
