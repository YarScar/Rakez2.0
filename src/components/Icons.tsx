import type { ReactNode } from "react";

export type IconName = "sun" | "clock" | "check" | "folder" | "fish" | "mail" | "receipt" | "coin" | "bag" | "yarn" | "paw" | "heart";

const PATHS: Record<IconName, ReactNode> = {
  sun: (
    <>
      <circle cx="12" cy="12" r="4.2" />
      <path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7" />
    </>
  ),
  // a clock with cat ears
  clock: (
    <>
      <circle cx="12" cy="13.5" r="7" />
      <path d="M6.2 9.2 5 3.8l4.6 2.4M17.8 9.2 19 3.8l-4.6 2.4M12 9.8v4l2.6 1.6" />
    </>
  ),
  check: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="5" />
      <path d="m8.4 12.4 2.6 2.6 5-5.6" />
    </>
  ),
  folder: <path d="M3.5 7.5c0-1 .8-1.8 1.8-1.8h4l2 2.2h7.4c1 0 1.8.8 1.8 1.8v7.6c0 1-.8 1.8-1.8 1.8H5.3c-1 0-1.8-.8-1.8-1.8Z" />,
  fish: (
    <>
      <path d="M3 12c3-5 9-6.5 13-3.4 1.6 1.2 2.6 2.4 3 3.4-.4 1-1.4 2.2-3 3.4-4 3.1-10 1.6-13-3.4Z" />
      <path d="M19 12l2.6-3.2v6.4Z" />
      <circle cx="8" cy="11" r=".9" fill="currentColor" />
    </>
  ),
  mail: (
    <>
      <rect x="3.5" y="5.5" width="17" height="13" rx="3" />
      <path d="m4.5 7.5 7.5 6 7.5-6" />
    </>
  ),
  receipt: (
    <>
      <path d="M6 3.5h12v17l-2-1.4-2 1.4-2-1.4-2 1.4-2-1.4-2 1.4Z" />
      <path d="M9 8.5h6M9 12h6M9 15.4h3.4" />
    </>
  ),
  coin: (
    <>
      <circle cx="12" cy="12" r="8.2" />
      <path d="M14.6 9.4c-.6-.8-1.5-1.2-2.6-1.2-1.4 0-2.4.7-2.4 1.8 0 2.7 5.2 1.2 5.2 4 0 1.1-1.1 1.9-2.7 1.9-1.1 0-2.1-.4-2.8-1.3M12 6.6v1.6M12 15.8v1.6" />
    </>
  ),
  bag: (
    <>
      <path d="M5.5 8h13l-1 11.2c-.1.7-.7 1.3-1.5 1.3H8c-.8 0-1.4-.6-1.5-1.3Z" />
      <path d="M9 10.5V7a3 3 0 0 1 6 0v3.5" />
    </>
  ),
  yarn: (
    <>
      <circle cx="11" cy="11" r="7.6" />
      <path d="M4.2 8.6c4 .6 8.6 3.2 10.4 8.2M6.2 4.8c3.4 1.2 7 4.2 8.4 9M9 3.8c3 1.6 6 5 7 9.6M18.4 14.6c1.6 1.4 2.8 3 3 5.4" />
    </>
  ),
  paw: (
    <>
      <path d="M12 12.6c-2.6 0-5 2.6-5 4.6 0 1.6 1.4 2.2 3 2.2 1.2 0 1.4-.4 2-.4s.8.4 2 .4c1.6 0 3-.6 3-2.2 0-2-2.4-4.6-5-4.6Z" />
      <circle cx="5.2" cy="11.2" r="1.7" />
      <circle cx="9" cy="6.4" r="1.8" />
      <circle cx="15" cy="6.4" r="1.8" />
      <circle cx="18.8" cy="11.2" r="1.7" />
    </>
  ),
  heart: <path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z" />,
};

export function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      {PATHS[name]}
    </svg>
  );
}

/** Which little drawing goes with which old emoji, so page titles keep their meaning. */
export const ICON_FOR_EMOJI: Record<string, IconName> = {
  "🎯": "fish",
  "🧾": "receipt",
  "🐷": "coin",
  "🗂️": "folder",
  "⚙️": "yarn",
  "🛍️": "bag",
  "📮": "mail",
  "🌱": "check",
  "⏱️": "clock",
  "🌤️": "sun",
};
