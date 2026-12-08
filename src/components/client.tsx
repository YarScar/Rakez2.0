"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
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
      <label className="field">
        <span>Workspace</span>
        <select name={wsName} value={ws} onChange={(e) => setWs(Number(e.target.value))}>
          {workspaces.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Project</span>
        <select name={projName} key={ws} defaultValue={options.some((o) => o.id === defaultProjectId) ? defaultProjectId! : ""}>
          <option value="">(none)</option>
          {options.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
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
        <form action={action} onSubmit={() => setTimeout(() => setEditing(false), 600)} className="stat-edit">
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
        <b className="num">{money(totalCents)}</b>
      )}
      {hint ? <small>{hint}</small> : null}
      <small className="edit-hint">{editing ? "↵ save · esc cancel" : "✎ double-click to edit"}</small>
    </Card>
  );
}

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Month + year as two themed selects (the browser's own month picker is a white popup that ignores the theme). */
export function MonthSelect({ name, defaultValue, label = "Month" }: { name: string; defaultValue: string; label?: string }) {
  const [y0, m0] = defaultValue.split("-");
  const [year, setYear] = useState(y0 ?? String(new Date().getFullYear()));
  const [month, setMonth] = useState(m0 ?? "01");
  const base = Number(y0 ?? new Date().getFullYear());
  const years = Array.from({ length: 9 }, (_, i) => String(base - 7 + i));
  return (
    <div className="field">
      <span>{label}</span>
      <div className="row" style={{ flexWrap: "nowrap", gap: 8 }}>
        <select aria-label={`${label}, month`} value={month} onChange={(e) => setMonth(e.target.value)} style={{ flex: "1 1 auto", minWidth: 0 }}>
          {MONTH_NAMES.map((n, i) => (
            <option key={n} value={String(i + 1).padStart(2, "0")}>
              {n}
            </option>
          ))}
        </select>
        <select aria-label={`${label}, year`} value={year} onChange={(e) => setYear(e.target.value)} style={{ flex: "0 0 auto" }}>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </div>
      <input type="hidden" name={name} value={`${year}-${month}`} />
    </div>
  );
}
