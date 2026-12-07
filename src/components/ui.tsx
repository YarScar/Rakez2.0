import type { ReactNode } from "react";
import { EMPTY_CAPTIONS } from "@/lib/quips";
import { Sticker, withIcons } from "./Sticker";
import { stickerFor } from "./stickers";
import { LoafCat } from "./Mascot";

const LEADING_EMOJI = /^(\p{Extended_Pictographic}[️‍]*)\s*/u;

export type Tone = "pink" | "peach" | "butter" | "mint" | "sky" | "lav";

export function Card({ tone, fill, className = "", children, ...rest }: { tone?: Tone; fill?: boolean; className?: string; children: ReactNode } & React.HTMLAttributes<HTMLElement>) {
  return (
    <section className={`card ${fill ? "fill" : ""} ${className}`} data-tone={tone} {...rest}>
      {children}
    </section>
  );
}

export function PageHead({ title, sub, children }: { title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  // Titles used to start with an emoji; swap it for a hand-drawn sticker so pages feel drawn, not stamped.
  let icon: ReactNode = null;
  if (typeof title === "string") {
    const m = LEADING_EMOJI.exec(title);
    if (m) {
      icon = <Sticker name={stickerFor(m[1]!) ?? "paw"} className="title-sticker" />;
      title = title.slice(m[0].length);
    }
  }
  return (
    <header className="page-head">
      <div>
        <h1>
          {icon}
          {title}
        </h1>
        {sub ? <p>{sub}</p> : null}
      </div>
      {children ? <div className="row">{children}</div> : null}
    </header>
  );
}

export function Pill({ tone, children }: { tone?: Tone | "danger"; children: ReactNode }) {
  return (
    <span className="pill" data-tone={tone}>
      {children}
    </span>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: Tone }) {
  return (
    <Card tone={tone} className="stat">
      <span>{label}</span>
      <b className="num">{value}</b>
      {hint ? <small>{hint}</small> : null}
    </Card>
  );
}

export function Empty({ emoji = "🌱", children }: { emoji?: string; children: ReactNode }) {
  return (
    <div className="empty">
      <LoafCat className="empty-cat" />
      <div>{children}</div>
      <span className="hand">{EMPTY_CAPTIONS[emoji] ?? "the cat is also waiting."}</span>
    </div>
  );
}

export function Toast({ ok, error }: { ok?: string; error?: string }) {
  if (error)
    return (
      <div className="toast err pop" role="alert">
        <Sticker name="paw" className="toast-ico" /> {withIcons(error)}
      </div>
    );
  if (ok)
    return (
      <div className="toast ok pop" role="status">
        <Sticker name="heart" className="toast-ico" /> {withIcons(ok)}
      </div>
    );
  return null;
}

export function Progress({ value, tone = "mint", label }: { value: number; tone?: Tone | "danger"; label?: string }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div className="bar" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <i data-tone={tone} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Progress bar with a shaded "target range" band, used for the 20-30% spending budget. */
export function RangeBar({ value, min, max, tone, label }: { value: number; min: number; max: number; tone: Tone | "danger"; label: string }) {
  const clamp = (n: number) => Math.max(0, Math.min(1, n)) * 100;
  return (
    <div className="bar" role="progressbar" aria-valuenow={Math.round(clamp(value))} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <span className="range" style={{ left: `${clamp(min)}%`, width: `${clamp(max) - clamp(min)}%` }} />
      <i data-tone={tone} style={{ width: `${clamp(value)}%` }} />
    </div>
  );
}

export function Ring({ value, label, tone = "var(--mint)" }: { value: number; label: ReactNode; tone?: string }) {
  const r = 38;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className="ring">
      <svg viewBox="0 0 100 100" aria-hidden>
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--line)" strokeOpacity=".15" strokeWidth="12" />
        <circle cx="50" cy="50" r={r} fill="none" stroke={tone} strokeWidth="12" strokeLinecap="round" strokeDasharray={`${c * v} ${c}`} />
        <circle cx="50" cy="50" r={r + 6} fill="none" stroke="var(--line)" strokeWidth="2" />
        <circle cx="50" cy="50" r={r - 6} fill="none" stroke="var(--line)" strokeWidth="2" />
      </svg>
      <b>{label}</b>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
