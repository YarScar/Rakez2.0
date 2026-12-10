"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Icon, type IconName } from "./Icons";
import { withIcons } from "@/components/Sticker";
import { Card, type Tone } from "./ui";

const NAV: { href: string; label: string; ico: IconName }[] = [
  { href: "/", label: "Today", ico: "sun" },
  { href: "/time", label: "Time", ico: "clock" },
  { href: "/tasks", label: "Tasks", ico: "check" },
  { href: "/projects", label: "Projects", ico: "folder" },
  { href: "/hunt", label: "Job hunt", ico: "fish" },
  { href: "/play", label: "Paw breaks", ico: "paw" },
  { href: "/sync", label: "Sheet sync", ico: "mail" },
  { href: "/invoices", label: "Invoices", ico: "receipt" },
  { href: "/money", label: "Money", ico: "coin" },
  { href: "/spending", label: "Spending", ico: "bag" },
  { href: "/settings", label: "Settings", ico: "yarn" },
];

export function Nav() {
  const path = usePathname();
  return (
    <>
      {NAV.map((n) => {
        const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
        return (
          <Link key={n.href} href={n.href} className="navlink" aria-current={active ? "page" : undefined}>
            <span className="ico">
              <Icon name={n.ico} />
            </span>
            {n.label}
          </Link>
        );
      })}
    </>
  );
}

export function SubmitButton({ children, className = "btn", pendingText = "Working…" }: { children: ReactNode; className?: string; pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending} aria-busy={pending}>
      {pending ? pendingText : children}
    </button>
  );
}

function fmt(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/** Ticks once a second from a server-provided start time. */
export function LiveElapsed({ startedAt }: { startedAt: string }) {
  const start = useMemo(() => new Date(startedAt).getTime(), [startedAt]);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  const sec = now === null ? 0 : Math.max(0, Math.floor((now - start) / 1000));
  return (
    <span className="timer-face num" aria-live="off">
      {fmt(sec)}
    </span>
  );
}

export interface PickerWorkspace {
  id: number;
  name: string;
  emoji: string;
}
export interface PickerProject {
  id: number;
  workspaceId: number;
  name: string;
}

/** Workspace + project selects where the project list follows the chosen workspace. */
export function ProjectPicker({
  workspaces,
  projects,
  defaultWorkspaceId,
  defaultProjectId,
  wsName = "workspaceId",
  projName = "projectId",
}: {
  workspaces: PickerWorkspace[];
  projects: PickerProject[];
  defaultWorkspaceId?: number;
  defaultProjectId?: number | null;
  wsName?: string;
  projName?: string;
}) {
  const [ws, setWs] = useState<number>(defaultWorkspaceId ?? workspaces[0]?.id ?? 0);
  const options = projects.filter((p) => p.workspaceId === ws);
  return (
    <>
      <ThemedSelect name={wsName} label="Workspace" defaultValue={String(ws)} onChange={(v) => setWs(Number(v))} options={workspaces.map((w) => ({ value: String(w.id), label: w.name }))} />
      <ThemedSelect
        key={ws}
        name={projName}
        label="Project"
        defaultValue={options.some((o) => o.id === defaultProjectId) ? String(defaultProjectId) : ""}
        options={[{ value: "", label: "(none)" }, ...options.map((p) => ({ value: String(p.id), label: p.name }))]}
      />
    </>
  );
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn sky sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1800);
        } catch {
          /* clipboard blocked: the text is still selectable in the box */
        }
      }}
    >
      {done ? withIcons("Copied ✓") : label}
    </button>
  );
}

/** Day-level checkbox that toggles all its entry checkboxes (sheet sync). */
export function DayToggle({ day, ids }: { day: string; ids: number[] }) {
  return (
    <label className="check">
      <input
        type="checkbox"
        defaultChecked
        aria-label={`Select all entries on ${day}`}
        onChange={(e) => {
          for (const id of ids) {
            const box = document.getElementById(`entry-${id}`) as HTMLInputElement | null;
            if (box) box.checked = e.target.checked;
          }
        }}
      />
      {day}
    </label>
  );
}

/**
 * A stat card you can double-click to edit. The big number itself turns into an input, in the
 * same spot and font. What you type is what you have right now; Nook keeps the balance moving
 * from there as you add income and spending.
 */
export function EditableStat({
  label,
  totalCents,
  hint,
  tone,
  field,
  action,
  back,
}: {
  label: string;
  totalCents: number;
  hint?: ReactNode;
  tone?: Tone;
  field: "tax" | "regular" | "spending";
  action: (fd: FormData) => void | Promise<void>;
  back: string;
}) {
  const [editing, setEditing] = useState(false);
  // What was just typed, shown until the page comes back with the saved number so the card never flashes the old value.
  const [typed, setTyped] = useState<{ base: number; cents: number } | null>(null);
  const shownCents = typed && typed.base === totalCents ? typed.cents : totalCents;
  const money = (cents: number) => (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
  return (
    <Card
      tone={tone}
      className={`stat editable${editing ? " editing" : ""}`}
      onDoubleClick={() => setEditing(true)}
      title={editing ? undefined : "Double-click to edit"}
    >
      <span>{label}</span>
      {editing ? (
        <form action={action} onSubmit={(e) => {
            const raw = new FormData(e.currentTarget).get("amount");
            const dollars = Number(String(raw ?? "").replace(/[$,\s]/g, ""));
            if (String(raw ?? "").trim() !== "" && Number.isFinite(dollars)) {
              setTyped({ base: totalCents, cents: Math.round(dollars * 100) });
              setTimeout(() => setTyped(null), 5000); // if the save was refused, go back to the real number
            }
            setTimeout(() => setEditing(false), 600);
          }} className="stat-edit">
          <input type="hidden" name="back" value={back} />
          <input type="hidden" name="field" value={field} />
          <b className="num">
            $
            <input
              name="amount"
              inputMode="decimal"
              aria-label={`${label} in dollars`}
              defaultValue={(totalCents / 100).toFixed(2)}
              autoFocus
              onFocus={(e) => e.currentTarget.select()}
              onBlur={() => setEditing(false)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setEditing(false);
              }}
            />
          </b>
        </form>
      ) : (
        <b className="num">{money(shownCents)}</b>
      )}
      {hint ? <small>{hint}</small> : null}
      <small className="edit-hint">{editing ? "↵ save · esc cancel" : "✎ double-click to edit"}</small>
    </Card>
  );
}

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Open/close state for a popover: closes on Escape and on any click outside `ref`. */
function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const [flip, setFlip] = useState(false);
  // If the popup would run off the right edge of the window, hang it from the field's right edge instead.
  useLayoutEffect(() => {
    const pop = open ? ref.current?.querySelector(".pick-pop") : null;
    setFlip(!!pop && pop.getBoundingClientRect().right > window.innerWidth - 8);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return { open, setOpen, ref, flip };
}

const Chevron = () => (
  <svg className="pick-chevron" viewBox="0 0 12 8" width="12" height="8" aria-hidden="true">
    <path d="M1.5 1.5 6 6l4.500-4.500" fill="none" stroke="currentColor" strokeWidth="2.200" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** A month picker that matches the theme (the browser's own is a white popup). Submits YYYY-MM under `name`. */
export function MonthPicker({ name, defaultValue, label = "Month" }: { name: string; defaultValue: string; label?: string }) {
  const [value, setValue] = useState(defaultValue);
  const [viewYear, setViewYear] = useState(Number(defaultValue.slice(0, 4)));
  const { open, setOpen, ref, flip } = usePopover();
  const [y, m] = value.split("-");
  const monthIndex = Number(m) - 1;
  return (
    <div className="field pick" ref={ref}>
      <span>{label}</span>
      <button
        type="button"
        className="pick-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setViewYear(Number(y));
          setOpen(!open);
        }}
      >
        <span className="pick-value">
          {MONTH_NAMES[monthIndex]?.slice(0, 3)} {y}
        </span>
        <Chevron />
      </button>
      <input type="hidden" name={name} value={value} />
      {open ? (
        <div className={"pick-pop" + (flip ? " flip" : "")} role="dialog" aria-label={`Choose ${label.toLowerCase()}`}>
          <div className="pick-head">
            <button type="button" className="pick-step" aria-label="Previous year" onClick={() => setViewYear(viewYear - 1)}>
              ‹
            </button>
            <b>{viewYear}</b>
            <button type="button" className="pick-step" aria-label="Next year" onClick={() => setViewYear(viewYear + 1)}>
              ›
            </button>
          </div>
          <div className="pick-grid">
            {MONTH_NAMES.map((n, i) => {
              const v = `${viewYear}-${String(i + 1).padStart(2, "0")}`;
              return (
                <button
                  key={n}
                  type="button"
                  className="pick-opt"
                  aria-pressed={v === value}
                  onClick={() => {
                    setValue(v);
                    setOpen(false);
                  }}
                >
                  {n.slice(0, 3)}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

const pad2 = (n: number) => String(n).padStart(2, "0");
const isoOf = (y: number, m: number, d: number) => `${y}-${pad2(m + 1)}-${pad2(d)}`;
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

/** A date picker that matches the theme (the browser's own is a white popup). Submits YYYY-MM-DD under `name`, or "" for no date. */
export function DatePicker({
  name,
  label,
  defaultValue,
  value: controlled,
  onChange,
  required,
  compact,
  placeholder = "Pick a date",
}: {
  name: string;
  label: string;
  defaultValue?: string;
  value?: string;
  onChange?: (value: string) => void;
  required?: boolean;
  compact?: boolean;
  placeholder?: string;
}) {
  const [inner, setInner] = useState(defaultValue ?? "");
  const value = controlled ?? inner;
  const [view, setView] = useState<{ y: number; m: number }>(() => {
    const [y, m] = (value || "").split("-").map(Number);
    return y && m ? { y, m: m - 1 } : { y: 2000, m: 0 };
  });
  const { open, setOpen, ref, flip } = usePopover();
  const set = (v: string) => {
    setInner(v);
    onChange?.(v);
    setOpen(false);
  };
  const shown = value ? new Date(`${value}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : placeholder;
  const first = new Date(view.y, view.m, 1).getDay();
  const days = new Date(view.y, view.m + 1, 0).getDate();
  const cells: (number | null)[] = [...Array<null>(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const step = (by: number) => {
    const d = new Date(view.y, view.m + by, 1);
    setView({ y: d.getFullYear(), m: d.getMonth() });
  };
  return (
    <div className={"field pick" + (compact ? " compact" : "")} ref={ref}>
      {compact ? null : <span>{label}</span>}
      <button
        type="button"
        className="pick-trigger"
        aria-label={compact ? label : undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          if (!open) {
            const [y, m] = (value || "").split("-").map(Number);
            const now = new Date();
            setView(y && m ? { y, m: m - 1 } : { y: now.getFullYear(), m: now.getMonth() });
          }
          setOpen(!open);
        }}
      >
        <span className="pick-value" style={value ? undefined : { opacity: 0.6 }}>{shown}</span>
        <Chevron />
      </button>
      <input type="hidden" name={name} value={value} />
      {open ? (
        <div className={"pick-pop pick-cal" + (flip ? " flip" : "")} role="dialog" aria-label={`Choose ${label.toLowerCase()}`}>
          <div className="pick-head">
            <button type="button" className="pick-step" aria-label="Previous month" onClick={() => step(-1)}>‹</button>
            <b>{MONTH_NAMES[view.m]?.slice(0, 3)} {view.y}</b>
            <button type="button" className="pick-step" aria-label="Next month" onClick={() => step(1)}>›</button>
          </div>
          <div className="pick-week" aria-hidden>{WEEKDAYS.map((d) => <i key={d}>{d}</i>)}</div>
          <div className="pick-days">
            {cells.map((d, i) =>
              d === null ? (
                <span key={`e${i}`} />
              ) : (
                <button key={d} type="button" className="pick-opt pick-day" aria-pressed={isoOf(view.y, view.m, d) === value} onClick={() => set(isoOf(view.y, view.m, d))}>
                  {d}
                </button>
              ),
            )}
          </div>
          <div className="pick-foot">
            {required ? <span /> : <button type="button" className="pick-link" onClick={() => set("")}>Clear</button>}
            <button
              type="button"
              className="pick-link"
              onClick={() => {
                const n = new Date();
                set(isoOf(n.getFullYear(), n.getMonth(), n.getDate()));
              }}
            >
              Today
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** A time picker that matches the theme. Submits HH:MM (24-hour) under `name`, or "" for no time. */
export function TimePicker({
  name,
  label,
  defaultValue,
  required,
}: {
  name: string;
  label: string;
  defaultValue?: string;
  required?: boolean;
}) {
  const init = (() => {
    const [h, m] = (defaultValue ?? "").split(":").map(Number);
    if (defaultValue && h !== undefined && !Number.isNaN(h)) return { h: h % 12 === 0 ? 12 : h % 12, m: m ?? 0, pm: h >= 12 };
    return { h: null as number | null, m: 0, pm: false };
  })();
  const [h, setH] = useState<number | null>(init.h);
  const [min, setMin] = useState(init.m);
  const [pm, setPm] = useState(init.pm);
  const { open, setOpen, ref, flip } = usePopover();
  const value = h === null ? "" : `${pad2((h % 12) + (pm ? 12 : 0))}:${pad2(min)}`;
  const shown = h === null ? "Pick a time" : `${h}:${pad2(min)} ${pm ? "PM" : "AM"}`;
  return (
    <div className="field pick" ref={ref}>
      <span>{label}</span>
      <button type="button" className="pick-trigger" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="pick-value" style={h === null ? { opacity: 0.6 } : undefined}>{shown}</span>
        <Chevron />
      </button>
      <input type="hidden" name={name} value={value} />
      {open ? (
        <div className={"pick-pop pick-time" + (flip ? " flip" : "")} role="dialog" aria-label={`Choose ${label.toLowerCase()}`}>
          <div className="pick-ampm">
            {[false, true].map((p) => (
              <button key={String(p)} type="button" className="pick-opt" aria-pressed={pm === p} onClick={() => { setPm(p); if (h === null) setH(9); }}>
                {p ? "PM" : "AM"}
              </button>
            ))}
          </div>
          <div className="pick-sub">Hour</div>
          <div className="pick-grid four">
            {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
              <button key={n} type="button" className="pick-opt" aria-pressed={h === n} onClick={() => setH(n)}>{n}</button>
            ))}
          </div>
          <div className="pick-sub">Minute</div>
          <div className="pick-grid four">
            {Array.from({ length: 12 }, (_, i) => i * 5).map((n) => (
              <button
                key={n}
                type="button"
                className="pick-opt"
                aria-pressed={h !== null && min === n}
                onClick={() => {
                  setMin(n);
                  if (h === null) setH(9);
                  setOpen(false);
                }}
              >
                {pad2(n)}
              </button>
            ))}
          </div>
          <div className="pick-foot">
            {required ? <span /> : <button type="button" className="pick-link" onClick={() => { setH(null); setMin(0); setOpen(false); }}>Clear</button>}
            <button type="button" className="pick-link" onClick={() => setOpen(false)}>Done</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** A text box with themed suggestions (the browser's datalist is a white popup). You can still type anything. */
export function ComboInput({
  name,
  label,
  options,
  defaultValue,
  required,
  maxLength,
}: {
  name: string;
  label: string;
  options: string[];
  defaultValue?: string;
  required?: boolean;
  maxLength?: number;
}) {
  const [text, setText] = useState(defaultValue ?? "");
  const [typed, setTyped] = useState(false);
  const { open, setOpen, ref, flip } = usePopover();
  const q = text.trim().toLowerCase();
  const shown = typed && q ? options.filter((o) => o.toLowerCase().includes(q) && o.toLowerCase() !== q) : options.filter((o) => o !== text);
  return (
    <div className="field pick combo" ref={ref}>
      <span>{label}</span>
      <input
        name={name}
        value={text}
        required={required}
        maxLength={maxLength}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setText(e.target.value);
          setTyped(true);
          setOpen(true);
        }}
      />
      {open && shown.length ? (
        <div className={"pick-pop pick-list" + (flip ? " flip" : "")} role="listbox" aria-label={label}>
          {shown.map((o) => (
            <button
              key={o}
              type="button"
              role="option"
              aria-selected={o === text}
              className="pick-opt"
              onClick={() => {
                setText(o);
                setTyped(false);
                setOpen(false);
              }}
            >
              {o}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** A dropdown that matches the theme instead of the browser's grey list. Submits the chosen value under `name`. */
export function ThemedSelect({
  name,
  label,
  options,
  defaultValue,
  onChange,
  compact,
}: {
  name: string;
  label: string;
  compact?: boolean;
  options: { value: string; label: string }[];
  defaultValue?: string;
  onChange?: (value: string) => void;
}) {
  const [value, setValue] = useState(defaultValue ?? options[0]?.value ?? "");
  const { open, setOpen, ref, flip } = usePopover();
  const current = options.find((o) => o.value === value);
  return (
    <div className={"field pick" + (compact ? " compact" : "")} ref={ref}>
      {compact ? null : <span>{label}</span>}
      <button type="button" className="pick-trigger" aria-label={compact ? label : undefined} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="pick-value">{current?.label ?? "Choose…"}</span>
        <Chevron />
      </button>
      <input type="hidden" name={name} value={value} />
      {open ? (
        <div className={"pick-pop pick-list" + (flip ? " flip" : "")} role="listbox" aria-label={label}>
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="option"
              aria-selected={o.value === value}
              className="pick-opt"
              onClick={() => {
                setValue(o.value);
                onChange?.(o.value);
                setOpen(false);
              }}
            >
              {o.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
