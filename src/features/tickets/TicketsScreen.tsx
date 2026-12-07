"use client";
// Tickets A: one stream (never split by direction) + the thread pane.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useToast } from "@/components/ui/interactive";
import { useArrive, usePress } from "@/lib/motion";
import { IcBack, IcCheck, IcEngram, IcPlus } from "@/features/salidas/icons";
import { TICKETS_TYPES, useLiveRefresh } from "@/features/salidas/live";
import { needLine } from "@/lib/domain/ticket-needs";
import { ticketApi } from "./api";
import { StatusTag } from "@/components/ui/primitives";
import type { PdfDocument } from "@/lib/domain/types";
import { Dir, hm, LivePill, statusLabel, TicketStatus } from "./bits";
import { ComposerBox, useComposer, type SlashAction } from "./Composer";
import type { TicketRow, TicketsData } from "./read";
import { clearRequest, loadRequest, saveRequest, type RequestDraft } from "./drafts";
import { Thread } from "./Thread";
import { useDraft } from "./useDraft";

const href = (q: Record<string, string | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `/tickets?${s}` : "/tickets";
};

export function TicketsScreen({ data, explicit, pin }: { data: TicketsData; explicit: boolean; pin?: string }) {
  const router = useRouter();
  const refresh = useLiveRefresh(TICKETS_TYPES);
  const tab = data.tab === "open" ? undefined : data.tab;
  const sel = data.selected?.ticket;
  const listRef = useArrive<HTMLDivElement>(".tk-row", data.tab);
  const pressRef = usePress<HTMLElement>(".btn, .tab");
  const docs = data.tab === "docs" && !data.creating; // Documentos has no thread pane: each row opens the review view
  const open = !docs && (explicit || data.creating);

  // Landing view (no ?t=): settle on the ticket shown by putting it in the URL (?p=), so a live
  // refresh after a new ticket or message keeps it instead of falling back to the first row.
  useEffect(() => {
    if (explicit || data.creating || !sel || sel.ref === pin) return;
    router.replace(href({ tab, p: sel.ref }), { scroll: false });
  }, [explicit, data.creating, sel, pin, tab, router]);

  // Opening a ticket (or a message arriving on the one that is open) marks it seen on the server.
  // On the phone the landing view shows the list, not the thread, so nothing is open there.
  const unreadOpen = Boolean(sel && data.selectedUnread);
  const selId = sel?.id;
  useEffect(() => {
    if (!selId || !unreadOpen) return;
    if (!open && window.matchMedia("(max-width: 720px)").matches) return;
    const mark = () => void ticketApi.seen(selId).catch(() => {});
    if (document.visibilityState === "visible") return mark();
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      document.removeEventListener("visibilitychange", onVisible);
      mark();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [selId, unreadOpen, open]);

  // "Marcar todo como leído": the server clears every flag, then the view reloads. A failure changes nothing on screen.
  const toast = useToast();
  const [markingAll, setMarkingAll] = useState(false);
  const newRef = useRef<HTMLAnchorElement>(null);
  const refocus = useRef(false); // the button had focus: it unmounts once the flags are gone, so focus moves to "Nuevo pedido"
  const markAll = async () => {
    refocus.current = document.activeElement?.classList.contains("tk-readall") ?? false;
    setMarkingAll(true);
    try {
      await ticketApi.seenAll();
      refresh();
    } catch (e) {
      refocus.current = false;
      toast({ text: e instanceof Error ? e.message : "No se pudo marcar como leído" });
    } finally {
      setMarkingAll(false);
    }
  };
  useEffect(() => {
    if (data.unreadCount > 0 || !refocus.current) return;
    refocus.current = false;
    newRef.current?.focus();
  }, [data.unreadCount]);

  // Focus mode (explicit, sticky): the composer's expand control shrinks the list to a rail. Writing alone never does.
  // It ends with that same control, the rail's own button, when the ticket closes or when "Nuevo" opens.
  const [focusMode, setFocusMode] = useState(false);
  const toggleFocus = useCallback(() => setFocusMode((on) => !on), []);
  const closedOpen = sel?.status === "closed";
  if (focusMode && (data.creating || closedOpen)) setFocusMode(false); // adjusted while rendering, no stale rail frame
  const focusList = useRef(false); // the expand control was used from the keyboard: land on the list
  const rail = focusMode && !data.creating && !closedOpen;
  const mainRef = useRef<HTMLElement | null>(null);
  const saved = useRef(0);
  useLayoutEffect(() => {
    // The rail starts at its top; the list gets its place back.
    if (mainRef.current) mainRef.current.scrollTop = rail ? 0 : saved.current;
    if (!rail && focusList.current) {
      focusList.current = false;
      (mainRef.current?.querySelector<HTMLElement>(".tk-row.sel") ?? mainRef.current?.querySelector<HTMLElement>(".tk-row"))?.focus(); // the control he pressed is gone
    }
  }, [rail]);

  return (
    <div className="tk-app" data-open={open ? "1" : undefined} data-rail={rail ? "1" : undefined} data-docs={docs ? "1" : undefined}>
      <main
        className="tk-main"
        ref={(el) => {
          mainRef.current = el;
          pressRef.current = el;
        }}
        onScroll={(e) => {
          if (!e.currentTarget.closest("[data-rail]")) saved.current = e.currentTarget.scrollTop;
        }}
      >
        {rail ? (
          <Rail
            rows={[...data.rows, ...data.closedToday]}
            sel={sel?.id}
            tab={tab}
            onExpand={() => {
              focusList.current = Boolean(document.activeElement?.closest(".tk-rail"));
              setFocusMode(false);
            }}
          />
        ) : null}
        <div className="tk-full">
          <div className="tk-head">
            <h1>
              Tickets<span>Claude y tú, en un solo flujo</span>
            </h1>
            <LivePill listening={data.listening.listening} />
          </div>
          <div className="tk-tools">
            <div className="tabs" role="tablist" aria-label="Tickets">
              <Link role="tab" className="tab" aria-selected={data.tab === "open"} href={href({})}>
                Abiertos {data.counts.open}
              </Link>
              <Link role="tab" className="tab" aria-selected={data.tab === "you"} href={href({ tab: "you" })}>
                Te esperan {data.counts.you}
              </Link>
              <Link role="tab" className="tab" aria-selected={data.tab === "paused"} href={href({ tab: "paused" })}>
                En pausa {data.counts.paused}
              </Link>
              <Link role="tab" className="tab" aria-selected={data.tab === "closed"} href={href({ tab: "closed" })}>
                Cerrados hoy {data.counts.closedToday}
              </Link>
              <Link role="tab" className="tab" aria-selected={data.tab === "docs"} href={href({ tab: "docs" })}>
                Documentos {data.counts.docs}
              </Link>
            </div>
            <div className="tk-acts">
              {data.unreadCount > 0 ? (
                <button className="btn sm tk-readall" type="button" disabled={markingAll} onClick={() => void markAll()}>
                  Marcar todo como leído
                </button>
              ) : null}
              <Link ref={newRef} className="btn sm tk-new" href={href({ tab: tab === "docs" ? undefined : tab, new: "1" })}>
                <IcPlus />
                Nuevo pedido para Claude
              </Link>
            </div>
          </div>
          {docs ? (
            <Documents docs={data.docs} />
          ) : (
            <>
              <div className="tk-cols" aria-hidden="true">
                <span>ID</span>
                <span>Dirección</span>
                <span>Asunto</span>
                <span>Hora</span>
                <span>Estado</span>
              </div>
              <div ref={listRef} role="list">
                {data.rows.length ? (
                  data.rows.map((t) => <Row key={t.id} t={t} sel={!data.creating && sel?.id === t.id} tab={tab} />)
                ) : (
                  <div className="tk-blank">
                    <svg width="180" height="56" viewBox="0 0 180 56" aria-hidden="true">
                      <path d="M6 20H66l12 12h18" fill="none" stroke="var(--cl)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" opacity=".55" />
                      <path d="M174 44H114l-12-12H90" fill="none" stroke="var(--ink)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" opacity=".55" />
                      <circle cx="90" cy="32" r="10" fill="var(--raise)" stroke="var(--ink)" strokeWidth="3" />
                    </svg>
                    <h2>{data.tab === "closed" ? "Nada cerrado hoy" : data.tab === "paused" ? "Nada en pausa ni en proceso" : "Nada pendiente entre tú y Claude"}</h2>
                    <p>Cuando Claude necesite una decisión aparece aquí. Tú también puedes pedirle algo.</p>
                    <Link className="btn p" href={href({ tab, new: "1" })}>
                      <IcPlus />
                      Nuevo pedido para Claude
                    </Link>
                  </div>
                )}
                {data.closedToday.length ? (
                  <>
                    <div className="grp">Cerrados hoy</div>
                    {data.closedToday.map((t) => (
                      <Row key={t.id} t={t} sel={!data.creating && sel?.id === t.id} tab={tab} />
                    ))}
                  </>
                ) : null}
              </div>
            </>
          )}
          {(docs ? data.docs.some((d) => d.isSample) : data.rows.some((r) => r.isSample)) ? <div className="sample">Datos de muestra.</div> : null}
        </div>
      </main>
      {data.creating ? (
        <NewRequest data={data} tab={tab} />
      ) : docs ? null : data.selected ? (
        <Thread key={data.selected.ticket.id} data={data.selected} listening={data.listening.listening} pick={data.pick} verbs={data.verbs} onChanged={refresh} focusMode={rail} onToggleFocus={toggleFocus} />
      ) : (
        <aside className="tk-pane tk-empty">
          <p>Elige un ticket para ver el hilo.</p>
        </aside>
      )}
    </div>
  );
}

const shortDate = (iso: string) => new Date(iso).toLocaleDateString("es", { day: "numeric", month: "short" }).replace(".", "");

/** Tickets · Documentos (t135): one row per PDF of every ticket, newest first. A row opens the review view and "Volver" comes back here. */
function Documents({ docs }: { docs: PdfDocument[] }) {
  const listRef = useArrive<HTMLDivElement>(".tk-doc", docs.length);
  if (!docs.length)
    return (
      <div className="tk-blank">
        <svg width="180" height="56" viewBox="0 0 180 56" aria-hidden="true">
          <path d="M6 20H66l12 12h18" fill="none" stroke="var(--cl)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" opacity=".55" />
          <path d="M174 44H114l-12-12H90" fill="none" stroke="var(--ink)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" opacity=".55" />
          <circle cx="90" cy="32" r="10" fill="var(--raise)" stroke="var(--ink)" strokeWidth="3" />
        </svg>
        <h2>Aún no hay PDF</h2>
        <p>Cuando un ticket tenga un PDF adjunto aparece aquí, con tus notas, para que vuelvas a revisarlo cuando quieras.</p>
      </div>
    );
  return (
    <>
      <div className="tk-doccols" aria-hidden="true">
        <span>Documento</span>
        <span>Notas</span>
        <span>Estado</span>
        <span>Fecha</span>
      </div>
      <div ref={listRef} role="list">
        {docs.map((d) => (
          <div key={d.attachmentId} role="listitem" className="tk-docgroup">
          <Link className={["tk-doc", d.ticketStatus === "closed" && "closed"].filter(Boolean).join(" ")} href={`/tickets/${encodeURIComponent(d.ticketRef)}/pdf/${encodeURIComponent(d.attachmentId)}?from=docs`}>
            <span className="subj">
              {d.filename}
              {d.version > 1 ? <em className="tk-ver">v{d.version}</em> : null}
              <small>
                <b>{d.ticketRef}</b> · {d.ticketTitle}
              </small>
            </span>
            <span className="notes" aria-label={d.total ? `${d.open} abiertas de ${d.total} notas` : "Sin notas"}>
              {d.total ? (
                <>
                  <b>{d.open}</b>/{d.total} <small>notas</small>
                </>
              ) : (
                <small>Sin notas</small>
              )}
            </span>
            <span className="tk-docst">
              {d.approvedAt ? (
                <StatusTag tone="plain" icon={<IcCheck width={12} height={12} />}>
                  Aprobado
                </StatusTag>
              ) : d.reviewedAt ? (
                <StatusTag tone="plain" icon={<IcCheck width={12} height={12} />}>
                  Terminado
                </StatusTag>
              ) : (
                <StatusTag tone="off">Pendiente</StatusTag>
              )}
            </span>
            <span className="t">{shortDate(d.createdAt)}</span>
          </Link>
          {d.history.length > 1 ? (
            <div className="tk-docvers" role="group" aria-label={`Versiones de ${d.filename}`}>
              <span>Versiones</span>
              {[...d.history].reverse().map((v) => (
                <Link
                  key={v.attachmentId}
                  href={`/tickets/${encodeURIComponent(d.ticketRef)}/pdf/${encodeURIComponent(v.attachmentId)}?from=docs`}
                  title={`${shortDate(v.createdAt)}${v.total ? ` · ${v.open} de ${v.total} notas abiertas` : " · sin notas"}${v.approvedAt ? " · aprobada" : ""}`}
                  aria-current={v.attachmentId === d.attachmentId ? "true" : undefined}
                >
                  v{v.version}
                  {v.approvedAt ? <IcCheck width={11} height={11} aria-label="Aprobada" /> : null}
                  {v.total ? <small>{v.open}/{v.total}</small> : null}
                </Link>
              ))}
            </div>
          ) : null}
          </div>
        ))}
      </div>
    </>
  );
}

function Row({ t, sel, tab }: { t: TicketRow; sel: boolean; tab?: string }) {
  const line = needLine(t.needs);
  return (
    <Link
      role="listitem"
      href={href({ tab, t: t.ref })}
      className={["tk-row", sel && "sel", t.unread && !sel && "unread", t.status === "closed" && "closed"].filter(Boolean).join(" ")}
      aria-current={sel ? "true" : undefined}
      scroll={false}
    >
      <span className="id">{t.ref}</span>
      <Dir direction={t.direction} />
      <span className="subj">
        {t.unread ? <span className="tk-flag">new</span> : null}
        {t.title}
        <small>{line ? <><b>{line.lead}</b>{line.rest}</> : t.excerpt}</small>
      </span>
      <span className="t">{hm(t.createdAt)}</span>
      <TicketStatus t={t} />
    </Link>
  );
}

/** The list in focus mode: ref, status dot and the "new" flag per ticket; the control brings the list back. */
function Rail({ rows, sel, tab, onExpand }: { rows: TicketRow[]; sel?: string; tab?: string; onExpand: () => void }) {
  return (
    // Mouse presses keep the composer focused (a click on the rail must not end the writing).
    <nav className="tk-rail" aria-label="Tickets" onMouseDown={(e) => e.preventDefault()}>
      <button className="tk-rail-open" type="button" aria-label="Mostrar la lista de tickets" aria-expanded="false" title="Mostrar la lista" onClick={onExpand}>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3 3l5 5-5 5M9 3l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {rows.map((t) => {
        const isSel = sel === t.id;
        const flag = t.unread && !isSel;
        const need = t.needs[0];
        return (
          <Link
            key={t.id}
            href={href({ tab, t: t.ref })}
            className={["tk-rail-item", isSel && "sel", flag && "unread", t.status === "closed" && "closed"].filter(Boolean).join(" ")}
            aria-label={`${t.ref} · ${t.title} · ${need ? `Te espera · ${need.label}` : statusLabel(t.status)}${flag ? " · nuevo" : ""}`}
            aria-current={isSel ? "true" : undefined}
            title={t.title}
            scroll={false}
          >
            <span className="id">{t.ref}</span>
            <span className="tk-rail-meta" aria-hidden="true">
              <i className={`tk-dot ${need ? "waiting_andres" : t.status}`} />
              {flag ? <span className="tk-flag">new</span> : null}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

function NewRequest({ data, tab }: { data: TicketsData; tab?: string }) {
  const router = useRouter();
  const toast = useToast();
  const c = useComposer();
  const [project, setProject] = useState("");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [noteOnly, setNoteOnly] = useState(false);
  // The form is kept in the browser until the request is created or noted (drafts.ts): a reload, a
  // board restart or another screen does not lose what he was writing.
  const draft = useMemo(() => ({ text: c.state.text, refs: c.state.refs, link, project }), [c.state.text, c.state.refs, link, project]);
  const restoreDraft = useCallback(
    (d: RequestDraft) => {
      c.restore(d);
      setLink(d.link);
      setProject(d.project);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [c.restore],
  );
  useDraft(loadRequest, saveRequest, restoreDraft, draft);
  const fileIn = useRef<HTMLInputElement>(null);
  const verbs: SlashAction[] = [
    { key: "archivo", label: "Adjuntar archivo", run: () => fileIn.current?.click() },
    ...data.verbs.map((v) => ({ key: v.toLowerCase().replace(/\s+/g, "-"), label: v, run: () => c.setText(`${c.state.text}${c.state.text ? " " : ""}${v}: `) })),
  ];
  const submit = async () => {
    if (!c.state.text.trim() || busy) return;
    setBusy(true);
    try {
      if (noteOnly) {
        // "Solo anotar (sin agente)": only the card on the Tablero, no ticket and no wake.
        await ticketApi.note({ text: c.state.text, project, link });
        clearRequest();
        toast({ text: "Anotado en el Tablero · sin agente" });
        router.push("/tablero");
        return;
      }
      const t = await ticketApi.create({ text: c.state.text, project, link, owner: data.listening.owner, state: c.state });
      clearRequest();
      toast({ text: data.listening.listening ? "Pedido enviado · Claude prepara el plan" : "Pedido guardado · lo recoge la próxima sesión" });
      router.push(href({ tab, t: t.ref }));
    } catch (e) {
      toast({ text: e instanceof Error ? e.message : "No se pudo crear el pedido" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <aside className="tk-pane" aria-label="Nuevo pedido">
      <Link className="tk-back" href={href({ tab })}>
        <IcBack />
        Tickets
      </Link>
      <div className="tk-scroll">
        <div className="kind">
          <svg width="34" height="12" viewBox="0 0 34 12" aria-hidden="true">
            <path d="M2 6H24" fill="none" stroke="var(--ink)" strokeWidth="4" strokeLinecap="round" />
            <circle cx="28" cy="6" r="4" fill="var(--gnd)" stroke="var(--cl)" strokeWidth="2.4" />
          </svg>
          Nuevo pedido para Claude
        </div>
        <h2>¿Qué necesitas?</h2>
        <div className="tk-form">
          <input
            ref={fileIn}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              c.addFiles([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
          <ComposerBox c={c} pick={data.pick} actions={verbs} label="Pedido" placeholder="Pídele algo a Claude: investiga, mueve, crea, revisa…" rows={4} onSubmit={() => void submit()} autoFocus />
          <div className="tk-verbs" aria-label="Acciones frecuentes">
            {data.verbs.map((v) => (
              <button key={v} className="tk-verb" type="button" title={v} onClick={() => c.setText(`${c.state.text}${c.state.text ? " " : ""}${v}: `)}>
                {v}
              </button>
            ))}
          </div>
          <label htmlFor="tk-link">
            Relacionar con <span className="opt">(opcional)</span>
          </label>
          <input id="tk-link" className="tk-field" value={link} onChange={(e) => setLink(e.target.value)} placeholder="PR, recording de Basecamp o hilo" />
          <label htmlFor="tk-project">Proyecto</label>
          <input id="tk-project" className="tk-field" list="tk-projects" value={project} onChange={(e) => setProject(e.target.value)} placeholder="Proyecto (scope de engram)" />
          <datalist id="tk-projects">
            {data.projects.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
          <label className="tk-note-only">
            <input type="checkbox" checked={noteOnly} onChange={(e) => setNoteOnly(e.target.checked)} />
            <span>
              Solo anotar (sin agente)
              <small>{noteOnly ? "Solo crea la tarjeta en el Tablero; nadie la trabaja. Los archivos no se guardan." : "Crea el ticket y su tarjeta; el lead le asigna un agente."}</small>
            </span>
          </label>
          {noteOnly ? null : <p className="tk-wait">Cuando Claude lo lea, verás aquí lo que va a hacer (directo o te pide OK) antes de que empiece.</p>}
        </div>
      </div>
      <div className="tk-foot">
        <div className="acts">
          <button className="btn p" type="button" disabled={busy || !c.state.text.trim()} onClick={() => void submit()}>
            {noteOnly ? "Anotar en el Tablero" : "Enviar a Claude"}
          </button>
          <Link className="btn" href={href({ tab })}>
            Cancelar
          </Link>
        </div>
        <div className="meta">
          <span>{data.listening.listening ? "Lo recoge la sesión que esté escuchando." : "Nadie escucha: lo recoge la próxima sesión."}</span>
          <span className="tk-mem">
            <IcEngram />
            Se guarda en engram{project ? ` · ${project}` : ""}
          </span>
        </div>
      </div>
    </aside>
  );
}
