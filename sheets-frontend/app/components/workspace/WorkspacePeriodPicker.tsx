"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CalendarDays, Check, ChevronDown, X } from "lucide-react";
import { defaultWorkspacePeriod, parseWorkspacePeriod, rangeForPeriod, workspacePeriodError, type WorkspacePeriod } from "@/lib/workspace-period";
import "./workspace-period.css";

const modes: { mode: WorkspacePeriod["mode"]; label: string }[] = [
  { mode: "day", label: "Day" }, { mode: "month", label: "Month" },
  { mode: "year", label: "Year" }, { mode: "range", label: "Range" }, { mode: "all", label: "All time" },
];
const localDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

function periodForMode(mode: WorkspacePeriod["mode"], value: WorkspacePeriod): WorkspacePeriod {
  const valid = parseWorkspacePeriod(value) || defaultWorkspacePeriod();
  const anchor = rangeForPeriod(valid).start_date || localDate(new Date());
  if (mode === "day") return { mode, day: anchor };
  if (mode === "month") return { mode, month: anchor.slice(0, 7) };
  if (mode === "year") return { mode, year: Number(anchor.slice(0, 4)) };
  if (mode === "range") return { mode, start: anchor, end: rangeForPeriod(valid).end_date || anchor };
  return { mode: "all" };
}

export default function WorkspacePeriodPicker({ value, onChange }: { value: WorkspacePeriod; onChange: (period: WorkspacePeriod) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<WorkspacePeriod>(value);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const id = useId();
  const error = workspacePeriodError(draft);
  const selected = rangeForPeriod(value);

  function close(returnFocus = true) {
    setOpen(false);
    if (returnFocus) trigger.current?.focus();
  }
  function apply(period: WorkspacePeriod) {
    const valid = parseWorkspacePeriod(period);
    if (!valid) return;
    onChange(valid);
    close();
  }
  function quickPeriod(kind: "today" | "month" | "year" | "7" | "30") {
    const today = new Date();
    const day = localDate(today);
    if (kind === "today") return apply({ mode: "day", day });
    if (kind === "month") return apply(defaultWorkspacePeriod(today));
    if (kind === "year") return apply({ mode: "year", year: today.getFullYear() });
    const start = new Date(today);
    start.setDate(start.getDate() - Number(kind) + 1);
    apply({ mode: "range", start: localDate(start), end: day });
  }

  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    popup.current?.querySelector<HTMLElement>("[aria-pressed='true']")?.focus();
    const panel = popup.current;
    const button = trigger.current;
    const viewport = typeof window === 'undefined' ? null : window.visualViewport;
    const position = () => {
      if (!panel || !button?.getBoundingClientRect) return;
      const rect = button.getBoundingClientRect();
      const viewWidth = viewport?.width ?? window.innerWidth;
      const viewHeight = viewport?.height ?? window.innerHeight;
      const viewTop = viewport?.offsetTop ?? 0;
      const viewLeft = viewport?.offsetLeft ?? 0;
      const gutter = 12;
      const width = Math.min(430, viewWidth - gutter * 2);
      const maxHeight = viewHeight - gutter * 2;
      panel.style.position = 'fixed';
      panel.style.width = `${width}px`;
      panel.style.maxHeight = `${maxHeight}px`;
      panel.style.left = `${Math.max(viewLeft + gutter, Math.min(rect.right - width, viewLeft + viewWidth - width - gutter))}px`;
      panel.style.right = 'auto';
      const height = Math.min(panel.scrollHeight, maxHeight);
      const below = rect.bottom + 10;
      const above = rect.top - height - 10;
      const top = below + height <= viewTop + viewHeight - gutter ? below
        : above >= viewTop + gutter ? above : Math.max(viewTop + gutter, viewTop + viewHeight - height - gutter);
      panel.style.top = `${top}px`;
    };
    position();
    const resizeObserver = typeof ResizeObserver !== 'undefined' && panel ? new ResizeObserver(position) : null;
    if (panel) resizeObserver?.observe(panel);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    viewport?.addEventListener('resize', position);
    viewport?.addEventListener('scroll', position);
    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
      viewport?.removeEventListener('resize', position);
      viewport?.removeEventListener('scroll', position);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open]);

  return <div className="ws-period" ref={root} onKeyDown={event => { if (open && event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); } }}>
    <button ref={trigger} className="ws-period-trigger" type="button" aria-haspopup="dialog" aria-expanded={open} aria-controls={`${id}-dialog`} aria-label={`Select attendance period: ${selected.label}`} onClick={() => { if (open) close(); else { setDraft(value); setOpen(true); } }}>
      <CalendarDays size={16} aria-hidden="true" /><span>{selected.label}</span><ChevronDown size={14} aria-hidden="true" />
    </button>
    {open && <div className="ws-period-popover" ref={popup} role="dialog" id={`${id}-dialog`} aria-labelledby={`${id}-title`}>
      <header><div><h2 id={`${id}-title`}>View attendance by date</h2><p>Choose a day, month, year or date range.</p></div><button type="button" className="ws-period-close" aria-label="Close period selector" onClick={() => close()}><X size={17} /></button></header>
      <div className="ws-period-modes" role="group" aria-label="Period type">{modes.map(item => <button key={item.mode} type="button" aria-pressed={draft.mode === item.mode} onClick={() => setDraft(periodForMode(item.mode, draft))}>{item.label}</button>)}</div>
      <form onSubmit={event => { event.preventDefault(); apply(draft); }}>
        <div className="ws-period-fields">
          {draft.mode === "day" && <label htmlFor={`${id}-day`}>Date<input id={`${id}-day`} type="date" min="1900-01-01" max="2199-12-31" required value={draft.day} onChange={event => setDraft({ mode: "day", day: event.target.value })} /></label>}
          {draft.mode === "month" && <label htmlFor={`${id}-month`}>Month and year<input id={`${id}-month`} type="month" min="1900-01" max="2199-12" required value={draft.month} onChange={event => setDraft({ mode: "month", month: event.target.value })} /></label>}
          {draft.mode === "year" && <label htmlFor={`${id}-year`}>Year<input id={`${id}-year`} type="number" min="1900" max="2199" step="1" required value={Number.isFinite(draft.year) ? draft.year : ""} onChange={event => setDraft({ mode: "year", year: event.target.valueAsNumber })} /></label>}
          {draft.mode === "range" && <div className="ws-period-range"><label htmlFor={`${id}-start`}>From<input id={`${id}-start`} type="date" min="1900-01-01" max="2199-12-31" required value={draft.start} onChange={event => setDraft({ ...draft, start: event.target.value })} /></label><label htmlFor={`${id}-end`}>To<input id={`${id}-end`} type="date" min={draft.start || "1900-01-01"} max="2199-12-31" required value={draft.end} onChange={event => setDraft({ ...draft, end: event.target.value })} /></label></div>}
          {draft.mode === "all" && <p className="ws-period-all"><CalendarDays size={19} />Show all recorded attendance and sessions.</p>}
          {error && <p className="ws-period-error" role="alert">{error}</p>}
        </div>
        <div className="ws-period-shortcuts" aria-label="Quick periods">{[["today", "Today"], ["month", "This month"], ["year", "This year"], ["7", "Last 7 days"], ["30", "Last 30 days"]].map(([kind, label]) => <button key={kind} type="button" onClick={() => quickPeriod(kind as "today" | "month" | "year" | "7" | "30")}>{label}</button>)}</div>
        <footer><button className="ws-button" type="button" onClick={() => close()}>Cancel</button><button className="ws-button primary" type="submit" disabled={Boolean(error)}><Check size={14} />Apply period</button></footer>
      </form>
    </div>}
  </div>;
}
