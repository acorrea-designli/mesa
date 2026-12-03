"use client";
// The quiet "Ver N hechos/saltados" toggle (t280): what is finished folds behind one text button so the thread shows
// only what is left. Used by the plan, the salidas and the older versions of a file.
import { useState, type ReactNode } from "react";

/** `loose`: outside a card (chips, files), no top rule and no full-width row. */
export function FoldToggle({ label, loose, children }: { label: string; loose?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={loose ? "tk-done-t loose" : "tk-done-t"} type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open ? "Ocultar" : "Ver"} {label}
      </button>
      {open ? children : null}
    </>
  );
}
