import type { ReactNode } from "react";
import { PLAIN_MARKS, STICKER_FOR, WOBBLE_FILTER, stickerFor, stickerInner, type StickerName } from "./stickers";

/** The wobble filter every sticker points at. Rendered once, in the layout. */
export function StickerDefs() {
  return <svg width="0" height="0" aria-hidden style={{ position: "absolute" }} dangerouslySetInnerHTML={{ __html: `<defs>${WOBBLE_FILTER}</defs>` }} />;
}

/** One hand-drawn sticker. Sized in em so it sits in text like an emoji would. */
export function Sticker({ name, className = "" }: { name: StickerName; className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={`sticker ${PLAIN_MARKS.has(name) ? "plain" : ""} ${className}`}
      aria-hidden
      fill="none"
      stroke="#3a2c4d"
      strokeWidth={PLAIN_MARKS.has(name) ? 0 : 2.1}
      strokeLinecap="round"
      strokeLinejoin="round"
      dangerouslySetInnerHTML={{ __html: `<g filter="url(#nk-wobble)">${stickerInner(name)}</g>` }}
    />
  );
}

const KEYS = Object.keys(STICKER_FOR).sort((a, b) => b.length - a.length);
const EMOJI_RX = new RegExp(`(${KEYS.join("|")})\uFE0F?`, "gu");

/** Swap any known emoji inside a string for its sticker. Anything unknown is left as it was. */
export function withIcons(text: string | null | undefined): ReactNode {
  if (!text) return text ?? null;
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(EMOJI_RX)) {
    const name = stickerFor(m[1]!);
    if (!name) continue;
    if (m.index! > last) out.push(text.slice(last, m.index));
    out.push(<Sticker key={`${m.index}`} name={name} />);
    last = m.index! + m[0].length;
  }
  if (!out.length) return text;
  if (last < text.length) out.push(text.slice(last));
  return out;
}
