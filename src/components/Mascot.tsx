export type Mood = "happy" | "sleepy" | "party" | "focus";

// The pink cat: a soft pink blob with a thick black outline, a pink bow, dot eyes and a tiny "w" mouth.
const LINE = "#14051f";
const PINK = "#ffd6e8";
const PINK_DEEP = "#ff9ec7";
const BOW = "#f56fa8";

/**
 * The house cat, drawn as a chunky pink blob. Same props as before, so every page that shows the
 * mascot (sidebar, Today, Paw breaks, login) gets the pink cat. `.tail` wags and `.blink` blinks via CSS.
 */
export function Mascot({ mood = "happy", className }: { mood?: Mood; className?: string }) {
  return (
    <svg viewBox="0 -14 130 138" className={className} role="img" aria-label={`The pink cat looks ${mood}`} fill="none" stroke={LINE} strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" style={{ overflow: "visible" }}>
      <ellipse cx="64" cy="112" rx="40" ry="4" fill="#000" opacity=".18" stroke="none" />
      {/* tail */}
      <path className="tail" d="M104 94 C126 96 128 66 114 64" stroke={LINE} strokeWidth="11" />
      <path className="tail" d="M104 94 C126 96 128 66 114 64" stroke={PINK} strokeWidth="5" />
      {/* little feet */}
      <ellipse cx="40" cy="104" rx="10" ry="6.500" fill={PINK} />
      <ellipse cx="88" cy="104" rx="10" ry="6.500" fill={PINK} />
      {/* one big soft body-and-head blob with two ears */}
      <path d="M20 44 L22 16 L46 29 Q65 23 84 29 L108 16 L110 44 Q122 66 110 88 Q106 104 90 104 L38 104 Q22 104 18 88 Q6 66 20 44 Z" fill={PINK} />
      {/* inner ears */}
      <path d="M26 30 L27 23 L37 29 Z M104 30 L103 23 L93 29 Z" fill={PINK_DEEP} stroke="none" />
      {/* blush */}
      <ellipse cx="34" cy="70" rx="8" ry="5" fill={PINK_DEEP} stroke="none" opacity=".65" />
      <ellipse cx="96" cy="70" rx="8" ry="5" fill={PINK_DEEP} stroke="none" opacity=".65" />
      {/* eyes */}
      {mood === "sleepy" ? (
        <>
          <path d="M40 60 q7 6 14 0 M76 60 q7 6 14 0" strokeWidth="3" />
          <text x="108" y="14" fontFamily="var(--font-hand)" fontSize="22" fill={PINK} stroke="none">z</text>
          <text x="118" y="0" fontFamily="var(--font-hand)" fontSize="15" fill={PINK} stroke="none">z</text>
        </>
      ) : mood === "party" ? (
        <>
          <path d="M47 53 l2 4.500 4.800.6 -3.600 3.300 1.100 4.700 -4.300 -2.500 -4.300 2.500 1.100 -4.700 -3.600 -3.300 4.800 -.6 z M83 53 l2 4.500 4.800.6 -3.600 3.300 1.100 4.700 -4.300 -2.500 -4.300 2.500 1.100 -4.700 -3.600 -3.300 4.800 -.6 z" fill="#ffd45e" strokeWidth="1.600" transform="translate(-2 0)" />
          <path d="M50 28 L65 -12 L80 28 Z" fill="#8b6df0" />
          <circle cx="65" cy="-12" r="4.500" fill="#ffd45e" strokeWidth="2" />
          <path d="M55 16 l21 -2 M59 6 l12 -1" stroke={PINK} strokeWidth="2.200" />
        </>
      ) : mood === "focus" ? (
        <>
          <circle cx="47" cy="58" r="11" fill="#fff" fillOpacity=".45" strokeWidth="2.600" />
          <circle cx="83" cy="58" r="11" fill="#fff" fillOpacity=".45" strokeWidth="2.600" />
          <path d="M58 57 h14" strokeWidth="2.600" />
          <circle cx="47" cy="59" r="3.400" fill={LINE} stroke="none" />
          <circle cx="83" cy="59" r="3.400" fill={LINE} stroke="none" />
        </>
      ) : (
        <>
          <ellipse className="blink" cx="46" cy="58" rx="3.800" ry="4.400" fill={LINE} stroke="none" />
          <ellipse className="blink" cx="84" cy="58" rx="3.800" ry="4.400" fill={LINE} stroke="none" />
        </>
      )}
      {/* tiny mouth */}
      <path d="M58 68 q3.500 6.500 7 0 q3.500 6.500 7 0" strokeWidth="3" />
      {/* the bow */}
      <path d="M32 30 L16 22 L18 40 Z M32 30 L48 22 L46 40 Z" fill={BOW} strokeWidth="2.800" />
      <circle cx="32" cy="30" r="4.200" fill={BOW} strokeWidth="2.600" />
    </svg>
  );
}

/** A loafing pink cat, used as a tiny empty-state doodle. */
export function LoafCat({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 80" className={className} aria-hidden fill="none" stroke={LINE} strokeWidth="3.200" strokeLinecap="round" strokeLinejoin="round">
      <path d="M96 68 C114 68 118 52 108 48" stroke={LINE} strokeWidth="9" />
      <path d="M96 68 C114 68 118 52 108 48" stroke={PINK} strokeWidth="3.600" />
      <path d="M12 66 C8 48 12 38 20 32 L22 12 L42 24 Q60 19 78 24 L98 12 L100 32 C108 38 112 50 108 66 C106 74 96 74 90 74 L28 74 C18 74 14 72 12 66 Z" fill={PINK} />
      <path d="M26 26 L27 19 L35 24 Z M94 26 L93 19 L85 24 Z" fill={PINK_DEEP} stroke="none" />
      <path d="M38 48 q6 5 12 0 M70 48 q6 5 12 0" strokeWidth="2.800" />
      <path d="M54 55 q3 5.500 6 0 q3 5.500 6 0" strokeWidth="2.600" />
      <ellipse cx="30" cy="56" rx="6" ry="3.600" fill={PINK_DEEP} stroke="none" opacity=".65" />
      <ellipse cx="90" cy="56" rx="6" ry="3.600" fill={PINK_DEEP} stroke="none" opacity=".65" />
      <path d="M28 24 L18 19 L19 31 Z M28 24 L38 19 L37 31 Z" fill={BOW} strokeWidth="2.200" />
      <circle cx="28" cy="24" r="3" fill={BOW} strokeWidth="2" />
    </svg>
  );
}
