export type Mood = "happy" | "sleepy" | "party" | "focus";

/**
 * "Miso", the house cat. Hand-drawn-ish SVG that follows the palette in light and dark.
 * Same props as the old mascot, so every page that used it just got a cat.
 */
export function Mascot({ mood = "happy", className }: { mood?: Mood; className?: string }) {
  const L = "#2e1146"; // soft indigo line work
  const FUR = "#c3a2f7";
  const SPOT = "#ffd1e8";
  const ROSE = "#ff8fc4";
  return (
    <svg viewBox="0 -14 130 138" className={className} role="img" aria-label={`Miso the cat looks ${mood}`} fill="none" stroke={L} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" style={{ overflow: "visible" }}>
      <ellipse cx="64" cy="117" rx="36" ry="4" fill="#000" opacity=".22" stroke="none" />
      {/* tail curling up */}
      <path className="tail" d="M88 108 C118 112 122 78 106 70 C100 67 96 73 101 76" stroke={L} strokeWidth="11" />
      <path className="tail" d="M88 108 C118 112 122 78 106 70 C100 67 96 73 101 76" stroke={FUR} strokeWidth="6.600" />
      {/* body */}
      <path d="M36 113 C28 92 40 74 64 74 C88 74 100 92 92 113 Z" fill={FUR} />
      <path d="M44 88 c4 -6 12 -6 15 0 c-3 6 -12 7 -15 0Z" fill={SPOT} stroke="none" />
      <path d="M52 112 v-12 M76 112 v-12" strokeWidth="1.800" opacity=".5" />
      {/* paws */}
      <ellipse cx="53" cy="113" rx="8" ry="4.200" fill={FUR} />
      <ellipse cx="75" cy="113" rx="8" ry="4.200" fill={FUR} />
      {/* ears */}
      <path d="M30 46 C26 32 28 20 34 14 C44 16 52 22 56 30 Z" fill={FUR} />
      <path d="M98 46 C102 32 100 20 94 14 C84 16 76 22 72 30 Z" fill={FUR} />
      <path d="M34 34 C34 28 36 24 38 22 C43 23 47 26 49 30 Z" fill={ROSE} stroke="none" />
      <path d="M94 34 C94 28 92 24 90 22 C85 23 81 26 79 30 Z" fill={ROSE} stroke="none" />
      {/* head: wide and round */}
      <ellipse cx="64" cy="56" rx="38" ry="31" fill={FUR} />
      <path d="M44 32 C50 30 56 31 58 36 C52 40 46 38 44 32Z" fill={SPOT} stroke="none" />
      {/* blush */}
      <ellipse cx="40" cy="66" rx="7" ry="4.600" fill={ROSE} stroke="none" opacity=".55" />
      <ellipse cx="88" cy="66" rx="7" ry="4.600" fill={ROSE} stroke="none" opacity=".55" />
      {/* eyes */}
      {mood === "sleepy" ? (
        <>
          <path d="M42 58 q7 6 14 0 M72 58 q7 6 14 0" strokeWidth="2.600" />
          <text x="100" y="22" fontFamily="var(--font-hand)" fontSize="22" fill="#ffd1e8" stroke="none">z</text>
          <text x="110" y="8" fontFamily="var(--font-hand)" fontSize="16" fill="#ffd1e8" stroke="none">z</text>
        </>
      ) : mood === "party" ? (
        <>
          <path d="M49 52 l1.800 4 4.200.5 -3.200 2.900 1 4.200 -3.800 -2.200 -3.800 2.200 1 -4.200 -3.200 -2.900 4.200 -.5 z M79 52 l1.800 4 4.200.5 -3.200 2.900 1 4.200 -3.800 -2.200 -3.800 2.200 1 -4.200 -3.200 -2.900 4.200 -.5 z" fill="#ffd45e" strokeWidth="1.200" transform="translate(-1 0)" />
          <path d="M50 28 L64 -12 L78 28 Z" fill="#3f3597" />
          <circle cx="64" cy="-12" r="4" fill="#ffd45e" strokeWidth="1.800" />
          <path d="M54 16 l20 -2 M58 6 l11 -1" stroke="#ffd1e8" strokeWidth="1.800" />
        </>
      ) : mood === "focus" ? (
        <>
          <circle cx="50" cy="57" r="9.500" fill="#ffd1e8" fillOpacity=".3" strokeWidth="2.200" />
          <circle cx="78" cy="57" r="9.500" fill="#ffd1e8" fillOpacity=".3" strokeWidth="2.200" />
          <path d="M59.500 56 h9" strokeWidth="2.200" />
          <circle cx="50" cy="58" r="3.200" fill={L} stroke="none" />
          <circle cx="78" cy="58" r="3.200" fill={L} stroke="none" />
        </>
      ) : (
        <>
          <ellipse className="blink" cx="50" cy="57" rx="5.600" ry="6.600" fill={L} stroke="none" />
          <ellipse className="blink" cx="78" cy="57" rx="5.600" ry="6.600" fill={L} stroke="none" />
          <circle cx="52" cy="54.600" r="2.200" fill="#ffd1e8" stroke="none" />
          <circle cx="80" cy="54.600" r="2.200" fill="#ffd1e8" stroke="none" />
          <circle cx="48.200" cy="59.600" r="1" fill="#ffd1e8" stroke="none" />
          <circle cx="76.200" cy="59.600" r="1" fill="#ffd1e8" stroke="none" />
        </>
      )}
      {/* nose + smile */}
      <path d="M61 66 h6 l-3 3 Z" fill={ROSE} strokeWidth="1.600" />
      <path d="M64 69 q-1 4.600 -6 3.600 M64 69 q1 4.600 6 3.600" strokeWidth="2" />
      {/* whiskers */}
      <path d="M30 62 l-13 -2 M30 67 l-13 3 M98 62 l13 -2 M98 67 l13 3" strokeWidth="1.400" opacity=".6" />
      {/* a little star charm on a teal collar */}
      <path d="M46 88 Q64 98 82 88" stroke="#3f3597" strokeWidth="4.500" />
      <path d="M64 94 l2.200 4.600 5 .6 -3.700 3.400 1 5 -4.500 -2.500 -4.500 2.500 1 -5 -3.700 -3.400 5 -.6 z" fill="#ffd45e" strokeWidth="1.400" transform="translate(0 -4) scale(1)" />
    </svg>
  );
}

/** A loafing cat, used as a tiny empty-state doodle. */
export function LoafCat({ className }: { className?: string }) {
  const L = "#2e1146";
  return (
    <svg viewBox="0 0 120 80" className={className} aria-hidden fill="none" stroke={L} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 68 C10 44 28 34 52 34 C78 34 102 40 106 62 C107 70 100 72 92 72 L22 72 C16 72 12 71 12 68 Z" fill="#c3a2f7" />
      <path d="M92 72 C108 72 114 58 106 52" strokeWidth="8" /><path d="M92 72 C108 72 114 58 106 52" stroke="#c3a2f7" strokeWidth="3" />
      <path d="M22 50 C20 36 26 24 32 18 L38 28 C44 26 50 26 56 28 L62 18 C68 24 72 36 70 50 C70 60 58 64 46 64 C34 64 23 60 22 50 Z" fill="#c3a2f7" />
      <path d="M31 25 l2 -4 l3 7 z M63 25 l-2 -4 l-3 7 z" fill="#d79ac4" strokeWidth="1.6" />
      <path d="M33 47 q4 4 8 0 M51 47 q4 4 8 0" strokeWidth="2.6" />
      <path d="M43 52 h6 l-3 3 z" fill="#d79ac4" strokeWidth="1.8" />
    </svg>
  );
}
