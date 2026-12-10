export type Mood = "happy" | "sleepy" | "party" | "focus";

// The star cat: a fluffy white cat, thick black outline, gray forehead stripes, dot eyes,
// a tiny "w" mouth, pink blush, hugging a gold star with sparkles around it.
const LINE = "#14051f";
const WHITE = "#fffdf8";
const STRIPE = "#b3adb8";
const BLUSH = "#ffaccb";
const GOLD = "#ffd45e";
const GOLD_EDGE = "#e9a91c";

function sparkle(cx: number, cy: number, r: number) {
  return `M${cx} ${cy - r} Q${cx} ${cy} ${cx + r} ${cy} Q${cx} ${cy} ${cx} ${cy + r} Q${cx} ${cy} ${cx - r} ${cy} Q${cx} ${cy} ${cx} ${cy - r} Z`;
}

/**
 * The house cat. Same props as before, so every page that shows the mascot (sidebar, Today,
 * Paw breaks, login) gets it. `.tail` wags and `.blink` blinks via CSS.
 */
export function Mascot({ mood = "happy", className }: { mood?: Mood; className?: string }) {
  return (
    <svg viewBox="0 -14 130 138" className={className} role="img" aria-label={`The star cat looks ${mood}`} fill="none" stroke={LINE} strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" style={{ overflow: "visible" }}>
      <ellipse cx="65" cy="119" rx="36" ry="3.600" fill="#000" opacity=".15" stroke="none" />
      {/* sparkles */}
      <path d={sparkle(118, 20, 9)} fill={GOLD} stroke={GOLD_EDGE} strokeWidth="1.400" />
      <path d={sparkle(124, 42, 5)} fill={GOLD} stroke={GOLD_EDGE} strokeWidth="1.200" />
      <path d={sparkle(10, 104, 9)} fill={GOLD} stroke={GOLD_EDGE} strokeWidth="1.400" />
      {/* tail */}
      <path className="tail" d="M96 110 C114 112 118 96 108 90" stroke={LINE} strokeWidth="11" />
      <path className="tail" d="M96 110 C114 112 118 96 108 90" stroke={WHITE} strokeWidth="4.600" />
      {/* fluffy body */}
      <path d="M36 84 Q26 98 33 112 Q40 119 52 118 Q65 120 78 118 Q90 119 97 112 Q104 98 94 84 Z" fill={WHITE} />
      {/* head with two ears */}
      <path d="M22 50 L25 20 Q26 15 31 18 L48 30 Q65 25 82 30 L99 18 Q104 15 105 20 L108 50 Q114 66 104 78 Q92 90 65 90 Q38 90 26 78 Q16 66 22 50 Z" fill={WHITE} />
      {/* forehead stripes */}
      <path d="M55 33 v10 M65 31 v13 M75 33 v10" stroke={STRIPE} strokeWidth="5" opacity=".85" />
      {/* blush */}
      <ellipse cx="35" cy="71" rx="7" ry="4.400" fill={BLUSH} stroke="none" opacity=".8" />
      <ellipse cx="95" cy="71" rx="7" ry="4.400" fill={BLUSH} stroke="none" opacity=".8" />
      {/* whiskers */}
      <path d="M17 60 l-11 -3 M17 67 l-11 3 M113 60 l11 -3 M113 67 l11 3" strokeWidth="2.600" />
      {/* eyes */}
      {mood === "sleepy" ? (
        <>
          <path d="M39 62 q6 5 12 0 M79 62 q6 5 12 0" strokeWidth="3" />
          <text x="108" y="6" fontFamily="var(--font-hand)" fontSize="20" fill={LINE} stroke="none">z</text>
        </>
      ) : mood === "party" ? (
        <>
          <path d="M45 56 l1.800 4.200 4.400.5 -3.300 3 1 4.400 -3.900 -2.300 -3.900 2.300 1 -4.400 -3.300 -3 4.400 -.5 z M85 56 l1.800 4.200 4.400.5 -3.300 3 1 4.400 -3.900 -2.300 -3.900 2.300 1 -4.400 -3.300 -3 4.400 -.5 z" fill={GOLD} stroke={GOLD_EDGE} strokeWidth="1.200" transform="translate(-1 -1)" />
          <path d="M52 29 L65 -12 L78 29 Z" fill="#8b6df0" />
          <circle cx="65" cy="-12" r="4.500" fill={GOLD} stroke={GOLD_EDGE} strokeWidth="1.600" />
        </>
      ) : mood === "focus" ? (
        <>
          <circle cx="45" cy="62" r="10" fill="#fff" fillOpacity=".5" strokeWidth="2.600" />
          <circle cx="85" cy="62" r="10" fill="#fff" fillOpacity=".5" strokeWidth="2.600" />
          <path d="M55 61 h20" strokeWidth="2.600" />
          <circle cx="45" cy="63" r="3.400" fill={LINE} stroke="none" />
          <circle cx="85" cy="63" r="3.400" fill={LINE} stroke="none" />
        </>
      ) : (
        <>
          <ellipse className="blink" cx="45" cy="62" rx="3.600" ry="4.200" fill={LINE} stroke="none" />
          <ellipse className="blink" cx="85" cy="62" rx="3.600" ry="4.200" fill={LINE} stroke="none" />
        </>
      )}
      {/* tiny w mouth */}
      <path d="M60 68 q2.500 4.500 5 0 q2.500 4.500 5 0" strokeWidth="2.800" />
      {/* paws hugging the star */}
      <ellipse cx="49" cy="103" rx="8" ry="6" fill={WHITE} />
      <ellipse cx="81" cy="103" rx="8" ry="6" fill={WHITE} />
      {/* the gold star */}
      <path d="M65 90 L69.200 100.600 L81 101.400 L71.800 108.800 L74.800 120 L65 113.600 L55.200 120 L58.200 108.800 L49 101.400 L60.800 100.600 Z" fill={GOLD} stroke={GOLD_EDGE} strokeWidth="1.800" transform="translate(0 -3) scale(1)" />
    </svg>
  );
}

/** A loafing star cat, used as a tiny empty-state doodle. */
export function LoafCat({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 80" className={className} aria-hidden fill="none" stroke={LINE} strokeWidth="3.400" strokeLinecap="round" strokeLinejoin="round">
      <path d={sparkle(108, 14, 8)} fill={GOLD} stroke={GOLD_EDGE} strokeWidth="1.300" />
      <path d={sparkle(10, 48, 7)} fill={GOLD} stroke={GOLD_EDGE} strokeWidth="1.300" />
      <path d="M96 68 C114 68 118 52 108 48" stroke={LINE} strokeWidth="9" />
      <path d="M96 68 C114 68 118 52 108 48" stroke={WHITE} strokeWidth="3.600" />
      <path d="M12 66 C8 48 12 38 20 32 L22 12 Q23 8 27 10 L42 22 Q60 18 78 22 L93 10 Q97 8 98 12 L100 32 C108 38 112 50 108 66 C106 74 96 74 90 74 L28 74 C18 74 14 72 12 66 Z" fill={WHITE} />
      <path d="M52 24 v7 M60 22 v9 M68 24 v7" stroke={STRIPE} strokeWidth="4" opacity=".85" />
      <ellipse cx="29" cy="55" rx="6" ry="3.600" fill={BLUSH} stroke="none" opacity=".8" />
      <ellipse cx="91" cy="55" rx="6" ry="3.600" fill={BLUSH} stroke="none" opacity=".8" />
      <ellipse cx="40" cy="46" rx="3" ry="3.600" fill={LINE} stroke="none" />
      <ellipse cx="80" cy="46" rx="3" ry="3.600" fill={LINE} stroke="none" />
      <path d="M55 52 q2.500 4 5 0 q2.500 4 5 0" strokeWidth="2.600" />
    </svg>
  );
}

const GREEN = "#7ed96a";
const GREEN_EDGE = "#3fae4c";
const LIME = "#9be34d";

/** The money cat: the star cat in sunglasses, lounging on a pile of cash. Used as the Money page icon. */
export function MoneyCat({ className }: { className?: string }) {
  return (
    <svg viewBox="0 -4 120 104" className={className} aria-hidden fill="none" stroke={LINE} strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
      {/* dollar signs */}
      <text x="96" y="22" fontSize="24" fontWeight="900" fill={LIME} stroke={GREEN_EDGE} strokeWidth="1" fontFamily="var(--font-display), serif">$</text>
      <text x="2" y="86" fontSize="22" fontWeight="900" fill={LIME} stroke={GREEN_EDGE} strokeWidth="1" fontFamily="var(--font-display), serif">$</text>
      {/* loose bills */}
      <g stroke={GREEN_EDGE} strokeWidth="2.600" fill="#8fe07a">
        <path d="M6 54 l24 -6 4 18 -24 6 Z" />
        <path d="M84 52 l24 6 -4 18 -24 -6 Z" />
        <path d="M16 90 l14 -3 2 8 -14 3 Z" />
      </g>
      <text x="14" y="64" fontSize="13" fontWeight="900" fill={GREEN_EDGE} stroke="none" transform="rotate(-14 20 60)" fontFamily="var(--font-display), serif">$</text>
      <text x="90" y="72" fontSize="13" fontWeight="900" fill={GREEN_EDGE} stroke="none" transform="rotate(14 96 68)" fontFamily="var(--font-display), serif">$</text>
      {/* the cat, sitting up */}
      <path d="M44 88 Q40 66 60 64 Q80 66 76 88 Q68 93 60 93 Q52 93 44 88 Z" fill={WHITE} />
      <path d="M44 74 Q34 68 30 62 M76 74 Q86 68 90 62" strokeWidth="5" stroke={LINE} />
      <path d="M44 74 Q34 68 30 62 M76 74 Q86 68 90 62" strokeWidth="2" stroke={WHITE} />
      <g transform="translate(21 8) scale(.6)" strokeWidth="6">
        <path d="M22 50 L25 20 Q26 15 31 18 L48 30 Q65 25 82 30 L99 18 Q104 15 105 20 L108 50 Q114 66 104 78 Q92 90 65 90 Q38 90 26 78 Q16 66 22 50 Z" fill={WHITE} />
        <path d="M55 33 v10 M65 31 v13 M75 33 v10" stroke={STRIPE} strokeWidth="8" opacity=".85" />
        <path d="M17 60 l-14 -4 M17 70 l-14 4 M113 60 l14 -4 M113 70 l14 4" strokeWidth="5" />
        <rect x="31" y="53" width="27" height="17" rx="8" fill={LINE} />
        <rect x="72" y="53" width="27" height="17" rx="8" fill={LINE} />
        <path d="M58 58 h14" />
        <path d="M37 57 l7 0 M78 57 l7 0" stroke="#8d8798" strokeWidth="4" />
        <path d="M57 76 q8 14 16 0 Z" fill={BLUSH} strokeWidth="4.600" />
      </g>
      {/* the pile of cash */}
      <path d="M12 88 Q8 74 28 74 Q44 70 60 77 Q82 70 98 76 Q112 84 104 94 Q98 102 80 99 L32 101 Q14 101 12 88 Z" fill={GREEN} stroke={GREEN_EDGE} strokeWidth="3.400" />
      <ellipse cx="58" cy="88" rx="30" ry="6" fill="#a6e68f" stroke="none" opacity=".85" />
    </svg>
  );
}
