/**
 * Hand-drawn sticker set. These replace the system emoji everywhere, so the app looks drawn by one person
 * instead of stamped from the OS font. Pure data (no React) so canvas games can use it too.
 *
 * Each drawing lives in a 32x32 box. The wrapper supplies the dark plum outline; fills are the app's pastels.
 */

const P = "#ffb3d1"; // pink
const Y = "#ffe59a"; // butter
const M = "#b4e8d3"; // mint
const S = "#b8e0fb"; // sky
const L = "#cfc1fa"; // lavender
const O = "#ffc9a3"; // peach
const W = "#ffe3f1"; // paper
const R = "#ff8fa3"; // rose
const G = "#9fdcb0"; // leaf green
const INK = "#3a2c4d";

const dot = (x: number, y: number, r = 1.2, fill = INK) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="none"/>`;

export const STICKERS = {
  sprout: `<path d="M9 20h14l-1.700 8.300c-.1.600-.6 1-1.200 1h-8.200c-.6 0-1.100-.4-1.200-1Z" fill="${O}"/><path d="M8 18.200h16a1 1 0 0 1 1 1V21a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-1.800a1 1 0 0 1 1-1Z" fill="${O}"/><path d="M16 18v-6.500"/><path d="M16 14C10.800 14.800 6.200 12.200 5 6.200c5.600-.7 10.200 2.200 11 7.800Z" fill="${G}"/><path d="M16 11.500c.6-4.800 4.300-8 10.500-8 .4 6-3.800 9.600-10.500 8Z" fill="${M}"/><path d="M8.500 8.500c2.400.6 4.600 2 5.800 4.200M23.500 6.500c-2 1.200-4.200 2.800-5.800 4.800" stroke-width="1.200"/>`,
  flame: `<path d="M16 2.500c1.500 4.600 8.500 7.600 8.500 15 0 5.500-3.900 9.800-8.500 9.800s-8.500-4.300-8.500-9.800c0-3.300 1.700-5.600 3.500-7.200.3 2.100 1 3.300 2.300 3.700-.7-4.300.3-8.400 2.700-11.500Z" fill="${O}"/><path d="M16 27.300c-3.100 0-5.200-2.300-5.200-5.100 0-2.700 2.500-4.200 5.200-7.700 2.700 3.500 5.200 5 5.200 7.700 0 2.800-2.100 5.100-5.200 5.100Z" fill="${Y}"/>`,
  party: `<path d="M4.500 28.500 9.800 10.600c.3-1.100 1.600-1.500 2.500-.7l11.200 10.700c.8.800.5 2.100-.6 2.500Z" fill="${Y}"/><path d="M7.600 20.500l7.300 5.100M9.700 14.200l9.600 7" stroke="${P}" stroke-width="2.200"/><path d="M14 5.500c2-2.700 3.500 1.200 5.500-1.300" stroke-width="1.600"/><path d="M25 12c3-1 2.500 2.500 5 1.500" stroke-width="1.600"/><circle cx="23.500" cy="7.500" r="1.800" fill="${P}"/><circle cx="28" cy="18" r="1.500" fill="${S}"/><circle cx="18.500" cy="3" r="1.300" fill="${M}"/><circle cx="27.500" cy="5" r="1.200" fill="${L}"/>`,
  target: `<circle cx="15" cy="17" r="11" fill="${W}"/><circle cx="15" cy="17" r="7" fill="${P}"/><circle cx="15" cy="17" r="3" fill="${R}"/><path d="M15 17 26 6M22.500 4.500v4h4"/>`,
  receipt: `<path d="M8 3.500h16v25l-2.700-2-2.650 2-2.650-2-2.650 2L8 28.500Z" fill="${W}"/><path d="M12 9.500h8M12 14h8M12 18.500h4.500"/><path d="M19 22.200s-2-1.200-2-2.500a1.100 1.100 0 0 1 2-.6 1.100 1.100 0 0 1 2 .6c0 1.300-2 2.500-2 2.500Z" fill="${R}" stroke="none"/>`,
  mailbox: `<path d="M5 14a7 7 0 0 1 7-7h9a6 6 0 0 1 6 6v11H5Z" fill="${L}"/><path d="M16 24v6M11 30h10"/><path d="M10 14h10"/><path d="M25 12V4.500h5V8h-5" fill="${R}"/>`,
  mailbox_empty: `<path d="M5 14a7 7 0 0 1 7-7h9a6 6 0 0 1 6 6v11H5Z" fill="${S}"/><path d="M16 24v6M11 30h10"/><path d="M27 13v11"/><path d="M10 15h10" stroke-dasharray="2 2.500"/><path d="M25 20h5v-3.500h-5" fill="${R}"/>`,
  bubbles: `<circle cx="12" cy="19" r="8" fill="${S}"/><circle cx="23" cy="9" r="4.800" fill="${L}"/><circle cx="25" cy="23" r="3" fill="${M}"/><path d="M8 17a5 5 0 0 1 3-3" stroke="${W}" stroke-width="2"/>`,
  bag: `<path d="M6.500 12h19l-1.500 16H8Z" fill="${P}"/><path d="M11.500 14V9.500a4.500 4.500 0 0 1 9 0V14"/><path d="M16 24s-3.500-2.200-3.500-4.500a2 2 0 0 1 3.500-1.200 2 2 0 0 1 3.500 1.200C19.500 21.800 16 24 16 24Z" fill="${W}"/>`,
  letter: `<rect x="3.500" y="8" width="25" height="18" rx="3.500" fill="${W}"/><path d="m5 10 11 8.500L27 10"/><path d="M16 24.500s-3-1.800-3-3.600a1.500 1.500 0 0 1 3-.7 1.500 1.500 0 0 1 3 .7c0 1.800-3 3.600-3 3.600Z" fill="${R}" stroke="none"/><circle cx="25" cy="8" r="4.200" fill="${P}"/><path d="M23.500 8h3M25.500 6.500 27 8l-1.500 1.500"/>`,
  calendar: `<rect x="4.500" y="6.500" width="23" height="21" rx="4" fill="${W}"/><path d="M4.500 11a4 4 0 0 1 4-4.500h15a4 4 0 0 1 4 4.500v3h-23Z" fill="${P}"/><path d="M11 3.500v5M21 3.500v5"/>${dot(11, 20)}${dot(16, 20)}${dot(21, 20)}${dot(11, 24.500)}${dot(16, 24.500)}`,
  suncloud: `<circle cx="11" cy="11" r="5" fill="${Y}"/><path d="M11 2.500v2M2.500 11h2M5 5l1.400 1.400M17 5l-1.400 1.400"/><path d="M10 28a5.500 5.500 0 0 1-.5-11 7.500 7.500 0 0 1 14.200 1.800A4.600 4.600 0 0 1 23 28Z" fill="${W}"/>`,
  raincloud: `<path d="M9 21a5.500 5.500 0 0 1-.5-11A7.500 7.500 0 0 1 22.700 12 4.600 4.600 0 0 1 22 21Z" fill="${L}"/><path d="m10 24-1.500 4M16 24l-1.500 4M22 24l-1.500 4" stroke="${INK}"/>`,
  bin: `<path d="M5.500 8.500h21M12 8.500V5.200c0-.4.300-.7.700-.7h6.600c.4 0 .7.300.7.700v3.300"/><path d="M8 8.500 9.600 27.200c.1.700.7 1.300 1.400 1.300h10c.7 0 1.300-.6 1.400-1.300L24 8.500Z" fill="${L}"/>`,
  clock: `<path d="M7.500 11 5.500 4.500 11 7.500M24.500 11l2-6.500L21 7.500" fill="${P}"/><circle cx="16" cy="18" r="10.500" fill="${W}"/><path d="M16 18v-6M16 18l4 2.500"/>${dot(16, 18, 1.400)}`,
  sparkle: `<path d="M15 3c1 7.500 4 10.500 11 13-7 2.500-10 5.500-11 13-1-7.500-4-10.500-11-13 7-2.500 10-5.500 11-13Z" fill="${Y}"/><path d="M26 3v5M23.500 5.500h5"/>`,
  folder: `<path d="M3.500 9a3 3 0 0 1 3-3h6.500l3 3h9.500a3 3 0 0 1 3 3v12.500a3 3 0 0 1-3 3h-19a3 3 0 0 1-3-3Z" fill="${Y}"/><path d="M3.500 13.500h25"/><path d="M16 24s-3-1.800-3-3.800a1.600 1.600 0 0 1 3-.8 1.600 1.600 0 0 1 3 .8c0 2-3 3.800-3 3.800Z" fill="${R}" stroke="none"/>`,
  page: `<path d="M7.500 3.500H19l6.500 6.500v18.500h-18Z" fill="${W}"/><path d="M19 3.500V10h6.500"/><path d="M11.500 16h10M11.500 20h10M11.500 24h5.500"/>`,
  cog: `${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<rect x="13.600" y="2.600" width="4.800" height="6" rx="1.500" fill="${L}" transform="rotate(${a} 16 16)"/>`).join("")}<circle cx="16" cy="16" r="9.200" fill="${L}"/><circle cx="16" cy="16" r="3.800" fill="${W}"/>`,
  yarn: `<circle cx="15" cy="15.500" r="11" fill="${P}"/><path d="M5.500 11c6 .8 12 4 14 11M8 6.500c5 1.500 10 6 11.500 12M12 4.500c4 2 8 6.500 9 12.500"/><path d="M23.500 24c3.500 1 4.500 3 4.500 5"/>`,
  fish: `<path d="M3.500 16c4-6.500 11.500-7.500 16.500-3.800 2 1.500 3 2.800 3.500 3.800-.5 1-1.500 2.300-3.500 3.800-5 3.700-12.500 2.700-16.500-3.800Z" fill="${S}"/><path d="m22.500 16 6-5.500v11Z" fill="${S}"/>${dot(9, 14.500, 1.500)}<path d="M14 11.500c1.500 2.500 1.500 6 0 9"/>`,
  cheers: `<g transform="rotate(-14 10 14)"><path d="M4 5h12l-2.500 10.500a3.500 3.500 0 0 1-7 0Z" fill="${Y}"/><path d="M10 19v7M6 27h8"/></g><g transform="rotate(14 22 14)"><path d="M16 5h12l-2.500 10.500a3.500 3.500 0 0 1-7 0Z" fill="${P}"/><path d="M22 19v7M18 27h8"/></g><path d="M16 1.500v3M12 3l1 2M20 3l-1 2"/>`,
  puzzle: `<path d="M5 10h6c-1.800-3.200.2-5.800 3-5.800s4.800 2.600 3 5.800h10v5.200c-3.200-1.800-5.800.2-5.800 3s2.600 4.800 5.800 3V28H5Z" fill="${M}"/>`,
  dove: `<ellipse cx="15" cy="19" rx="10" ry="6.500" fill="${W}"/><circle cx="23.500" cy="12.500" r="5" fill="${W}"/><path d="m27.500 12 3.500 1.500L27.500 15Z" fill="${O}"/><path d="M7 18c4-7 10-8 14-5.500-2 5.500-6.500 8.500-14 5.500Z" fill="${S}"/><path d="M5.500 21 1.500 25h6.500"/>${dot(24, 11.500, 1.100)}`,
  moneycat: `<path d="M2.500 27.500c.2-4 3.500-5.200 7-4.600 2.600-2.200 8-2.800 12 0 4-.8 7.700.6 8 4.600.2 2.600-1.800 3.400-4 3.200H7c-2.800 0-4.700-.8-4.500-3.200Z" fill="${G}"/><path d="M3.500 18.500 11 16l1.200 4.500L4.700 23Z" fill="${M}"/><path d="m21 17 7.500 2.500-1.300 4.200-7.500-2.500Z" fill="${M}"/><path d="M10 28.500c-.8-6 2.200-8.800 6-8.800s6.800 2.800 6 8.800Z" fill="#fffdf8"/><path d="M7.500 13 8 5.500l4.800 3.200c2-.6 4.400-.6 6.400 0L24 5.500l.5 7.500c1.600 3.500-.2 6.500-3.500 7.700-3.200 1-6.800 1-10 0C7.700 19.500 5.900 16.500 7.500 13Z" fill="#fffdf8"/><path d="M13 9.800v3M16 9.200v3.800M19 9.800v3" stroke="#b3adb8" stroke-width="1.800"/><rect x="8.800" y="13.200" width="6.200" height="3.600" rx="1.600" fill="${INK}"/><rect x="17" y="13.200" width="6.200" height="3.600" rx="1.600" fill="${INK}"/><path d="M15 14.600h2"/><path d="M14.500 18.200c.8 2 2.200 2 3 0Z" fill="${P}"/><circle cx="27" cy="7" r="3" fill="${Y}"/><path d="M27 5.500v3"/>`,
  piggy: `<circle cx="16" cy="4.800" r="3.200" fill="${Y}"/><path d="M8 11 6.500 6.500 12 9.200M24 11l1.500-4.500L20 9.200" fill="${P}"/><ellipse cx="15.500" cy="18.500" rx="11.500" ry="9" fill="${P}"/><ellipse cx="25.500" cy="19.500" rx="3.800" ry="3" fill="${R}"/><path d="M9 26.500v2.500M20 26.500v2.500"/>${dot(21, 15.500, 1.300)}<path d="M12 14h6"/>`,
  abacus: `<rect x="4" y="5.500" width="24" height="21" rx="3" fill="${W}"/><path d="M4 12.500h24M4 19h24"/><circle cx="10" cy="9" r="2" fill="${P}"/><circle cx="15" cy="9" r="2" fill="${P}"/><circle cx="21" cy="15.800" r="2" fill="${Y}"/><circle cx="16" cy="15.800" r="2" fill="${Y}"/><circle cx="9" cy="22.500" r="2" fill="${M}"/><circle cx="24" cy="22.500" r="2" fill="${M}"/>`,
  cat: `<path d="M5 13 4 3.500 11.500 8h9L28 3.500 27 13c0 8-4.500 13.500-11 13.500S5 21 5 13Z" fill="${W}"/><path d="M6.800 6.500 6.500 10.500 9.800 8.600ZM25.200 6.500l.3 4-3.300-1.900Z" fill="${P}" stroke="none"/><path d="M13 11.500v2.300M16 10.800v2.700M19 11.500v2.300" stroke="#b9aec9" stroke-width="1.500"/>${dot(11, 17, 1.300)}${dot(21, 17, 1.300)}<ellipse cx="8.500" cy="20" rx="2" ry="1.200" fill="${R}" stroke="none"/><ellipse cx="23.500" cy="20" rx="2" ry="1.200" fill="${R}" stroke="none"/><path d="M14 20.500c1 1.200 2 1.200 2 0 0 1.200 1 1.200 2 0"/><path d="M2 16l4 1M2 20.500l4-1M30 16l-4 1M30 20.500l-4-1" stroke-width="1.400"/>`,
  catlove: `<path d="M5 13 4 3.500 11.500 8h9L28 3.500 27 13c0 8-4.500 13.500-11 13.500S5 21 5 13Z" fill="${W}"/><path d="M6.800 6.500 6.500 10.500 9.800 8.600ZM25.200 6.500l.3 4-3.300-1.900Z" fill="${P}" stroke="none"/><path d="M13 11v2M16 10.300v2.500M19 11v2" stroke="#b9aec9" stroke-width="1.500"/><path d="M11 19.200s-3.300-2-3.300-4a1.700 1.700 0 0 1 3.300-.8 1.700 1.700 0 0 1 3.300.8c0 2-3.300 4-3.300 4ZM21 19.200s-3.300-2-3.300-4a1.700 1.700 0 0 1 3.300-.8 1.700 1.700 0 0 1 3.300.8c0 2-3.300 4-3.300 4Z" fill="${R}" stroke="none"/><path d="M14 22c1 1.200 2 1.200 2 0 0 1.200 1 1.200 2 0"/><path d="M2 17l4 1M30 17l-4 1" stroke-width="1.400"/>`,
  cart: `<path d="M2.500 4.500h4L9 9"/><path d="M7.500 9h20l-3.200 10.500H10.500Z" fill="${M}"/><circle cx="12.500" cy="25" r="2.300" fill="${INK}"/><circle cx="22.500" cy="25" r="2.300" fill="${INK}"/><path d="M10.500 19.500 9 9"/>`,
  heart: `<path d="M16 27.500S3.500 20.500 3.500 12.200A6.200 6.200 0 0 1 16 9.200a6.200 6.200 0 0 1 12.500 3C28.500 20.500 16 27.500 16 27.500Z" fill="${P}"/><path d="M8 11.500a3 3 0 0 1 3-2.500" stroke="${W}" stroke-width="1.800"/>`,
  mouse: `<circle cx="8.500" cy="9" r="4.500" fill="${P}"/><circle cx="22.500" cy="9" r="4.500" fill="${P}"/><path d="M4 21c0-7.500 5-12 12-12s12 4.500 12 12c0 4-4 7-12 7S4 25 4 21Z" fill="#ece6f4"/>${dot(12, 17.500, 1.400)}${dot(20, 17.500, 1.400)}<circle cx="16" cy="22" r="1.800" fill="${R}"/><path d="M28 24c3 .5 3 4 0 5M2 19l5 1M2 23l5-1.500M30 19l-5 1"/>`,
  pencil: `<path d="M5 27l2-7L21.500 5.500l5 5L12 25Z" fill="${Y}"/><path d="M21.500 5.500l5 5" stroke="${R}" stroke-width="3.500"/><path d="M5 27l2-7 5 5Z" fill="${O}"/><path d="M7 20l5 5"/>`,
  moneybag: `<path d="M12 7 10 3h12l-2 4"/><path d="M12 7c-5 3-8.500 8-8.500 14 0 4 4 7 12.500 7s12.500-3 12.500-7c0-6-3.500-11-8.500-14Z" fill="${Y}"/><path d="M12 7h8"/><path d="M19 17c-1-1.500-6-1.500-6 1 0 3 6 1.500 6 4.500 0 2.800-5.500 2.500-6.500.5M16 14.500V26"/>`,
  zzz: `<path d="M5 6.500h9l-9 10h9" stroke-width="2.600" stroke="${L}"/><path d="M5 6.500h9l-9 10h9" stroke-width="1" stroke="${INK}"/><path d="M17 15h6.500l-6.500 7.500h6.500M24 4.500h4.500L24 10h4.500" stroke-width="2"/>`,
  shake: `<circle cx="11" cy="17" r="8" fill="${Y}"/><circle cx="21" cy="17" r="8" fill="${P}"/>${dot(8, 15, 1.400)}${dot(11, 12.500, 1.400)}${dot(14, 15, 1.400)}${dot(18, 15, 1.400)}${dot(21, 12.500, 1.400)}${dot(24, 15, 1.400)}<path d="M16 8s-3-1.800-3-3.600a1.500 1.500 0 0 1 3-.7 1.500 1.500 0 0 1 3 .7C19 6.200 16 8 16 8Z" fill="${R}" stroke="none"/>`,
  star: `<path d="m16 3 3.900 8.200 8.600 1-6.400 6 1.800 8.800-7.900-4.500-7.900 4.500 1.800-8.800-6.400-6 8.600-1Z" fill="${Y}"/>`,
  eyes: `<ellipse cx="9.500" cy="16" rx="6" ry="8" fill="${W}"/><ellipse cx="22.500" cy="16" rx="6" ry="8" fill="${W}"/>${dot(11, 17.500, 3)}${dot(24, 17.500, 3)}${dot(12, 16, 1, W)}${dot(25, 16, 1, W)}`,
  leaf: `<path d="M5 27C3.500 13.500 12.500 4.500 27.500 4.500c0 14-9 23.500-22.500 22.500Z" fill="${G}"/><path d="M5 27 19 13"/>`,
  bear: `<circle cx="7.500" cy="8" r="4.500" fill="${O}"/><circle cx="24.500" cy="8" r="4.500" fill="${O}"/><circle cx="16" cy="17" r="11.500" fill="${O}"/><ellipse cx="16" cy="20.500" rx="5" ry="3.800" fill="${W}"/>${dot(11.500, 14.500, 1.500)}${dot(20.500, 14.500, 1.500)}<ellipse cx="16" cy="19" rx="1.800" ry="1.300" fill="${INK}"/>`,
  paw: `<path d="M16 15c-4 0-7.500 3.800-7.500 6.800 0 2.400 2 3.200 4.500 3.200 1.600 0 2.200-.6 3-.6s1.400.6 3 .6c2.500 0 4.500-.8 4.500-3.200 0-3-3.500-6.800-7.500-6.800Z" fill="${P}"/><ellipse cx="6.500" cy="14" rx="2.600" ry="3.200" fill="${P}"/><ellipse cx="12" cy="7.500" rx="2.800" ry="3.500" fill="${P}"/><ellipse cx="20" cy="7.500" rx="2.800" ry="3.500" fill="${P}"/><ellipse cx="25.500" cy="14" rx="2.600" ry="3.200" fill="${P}"/>`,
  dizzy: `<path d="M16 16a2.500 2.500 0 1 1 5 0 6.500 6.500 0 1 1-13 0 10.500 10.500 0 1 1 21 0" stroke="${Y}" stroke-width="4.500"/><path d="M16 16a2.500 2.500 0 1 1 5 0 6.500 6.500 0 1 1-13 0 10.500 10.500 0 1 1 21 0" stroke="${INK}" stroke-width="1.200"/><path d="M27 4.500v4M25 6.500h4"/><circle cx="4.500" cy="6" r="1.600" fill="${P}"/>`,
  sock: `<path d="M10 3.500h11v12.500l5.500 4.500c2.500 2.500.5 6.500-3 6.500-2.500 0-4.500-1-6.500-3L10 20Z" fill="${L}"/><path d="M10 9.500h11"/><path d="M10 6.500h11" stroke="${P}" stroke-width="2.200"/>`,
  flower: `${[0, 72, 144, 216, 288].map((a) => `<circle cx="${(16 + 8.500 * Math.cos(((a - 90) * Math.PI) / 180)).toFixed(2)}" cy="${(16 + 8.500 * Math.sin(((a - 90) * Math.PI) / 180)).toFixed(2)}" r="5.600" fill="${P}"/>`).join("")}<circle cx="16" cy="16" r="5.600" fill="${Y}"/>`,
  strawberry: `<path d="M16 28.500C8 25 4.500 17.500 6.500 12.500c3.500-2 15.500-2 19 0 2 5-1.500 12.500-9.500 16Z" fill="${R}"/><path d="m9.500 11 6.500-5.500 6.500 5.500-6.500-1.200Z" fill="${G}"/><path d="M16 5.500V3"/>${dot(11, 16, 1, W)}${dot(16, 20, 1, W)}${dot(21, 16, 1, W)}${dot(14, 24, 1, W)}${dot(19, 24, 1, W)}`,
  wrench: `<path d="M20.500 3.500a6.500 6.500 0 0 0-5.500 9L4.500 23a3.200 3.200 0 0 0 4.500 4.500L19.500 17a6.500 6.500 0 0 0 9-5.500l-4 3-4-1.200-1.200-4 3.500-4.300a6.500 6.500 0 0 0-2.800-.5Z" fill="${S}"/>`,
  moon: `<path d="M21.500 4.500a12.500 12.500 0 1 0 6 20.500A10.500 10.500 0 0 1 21.500 4.500Z" fill="${Y}"/><path d="M26 6v4M24 8h4"/>`,
  // plain marks that follow the text colour, for buttons
  check: `<path d="m6 17 6.500 6.500L26 9" stroke="currentColor" stroke-width="3.400" fill="none"/>`,
  undo: `<path d="M11 7 5 13l6 6M5 13h13a8 8 0 0 1 0 16h-5" stroke="currentColor" stroke-width="3" fill="none"/>`,
  play: `<path d="M9 5.500v21L26 16Z" fill="currentColor" stroke="currentColor" stroke-width="2.600"/>`,
  download: `<path d="M16 4.500v17M8.500 14.500l7.500 7.500 7.500-7.500M5 28h22" stroke="currentColor" stroke-width="3" fill="none"/>`,
  back: `<path d="M27 16H6M14 8l-8 8 8 8" stroke="currentColor" stroke-width="3" fill="none"/>`,
  external: `<path d="M12 20 25 7M14 6h12v12M22 25H7V10" stroke="currentColor" stroke-width="3" fill="none"/>`,
  arrow: `<path d="M5 16h21M18 8l8 8-8 8" stroke="currentColor" stroke-width="3" fill="none"/>`,
} as const;

export type StickerName = keyof typeof STICKERS;

const face = (x: number, y: number, k = 1) =>
  `<circle cx="${x - 3.2 * k}" cy="${y}" r="${1.15 * k}" fill="${INK}" stroke="none"/><circle cx="${x + 3.2 * k}" cy="${y}" r="${1.15 * k}" fill="${INK}" stroke="none"/><path d="M${x - 1.2 * k} ${y + 1.6 * k}q${1.2 * k} ${1.3 * k} ${2.4 * k} 0" stroke-width="1.3"/><ellipse cx="${x - 5.6 * k}" cy="${y + 2 * k}" rx="${1.7 * k}" ry="${1 * k}" fill="${R}" stroke="none"/><ellipse cx="${x + 5.6 * k}" cy="${y + 2 * k}" rx="${1.7 * k}" ry="${1 * k}" fill="${R}" stroke="none"/>`;

/** Little kawaii faces drawn on top of objects, like the doodle stickers they are modelled on. */
const FACES: Partial<Record<keyof typeof STICKERS, string>> = {
  sprout: face(16, 24.5, 0.62),
  flame: face(16, 20.5, 0.8),
  receipt: face(16, 16.5, 0.85),
  mailbox: face(14.5, 17.5, 0.72),
  mailbox_empty: face(14.5, 18, 0.72),
  bubbles: face(12, 19, 0.85),
  suncloud: face(17, 22.5, 0.68),
  raincloud: face(15.5, 14.5, 0.72),
  bin: face(16, 18, 0.75),
  yarn: face(15, 15.5, 0.85),
  heart: face(16, 17, 0.9),
  star: face(16, 17, 0.8),
  moon: face(15, 17, 0.62),
  strawberry: face(16, 18, 0.8),
  puzzle: face(16, 19, 0.85),
  sparkle: face(15, 16, 0.65),
  flower: face(16, 16.2, 0.6),
  moneybag: face(16, 20, 0.6),
};

const Pd = "#f29bbd";
const Yd = "#f5cb68";
const Md = "#8fd3b9";
const Ld = "#aa9be8";
const Od = "#f4a97a";
const Rd = "#ee7189";
const Sd = "#93c6ee";

/** A darker copy of a shape, clipped to one side of it, so flat colour gets a little roundness. */
const shade = (id: string, shapeEl: string, color: string, clip: [number, number, number, number]) =>
  `<clipPath id="nk-${id}"><rect x="${clip[0]}" y="${clip[1]}" width="${clip[2]}" height="${clip[3]}"/></clipPath><g clip-path="url(#nk-${id})" stroke="none">${shapeEl.replace("SHADE", color)}</g>`;
const hl = (d: string) => `<path d="${d}" fill="none" stroke="${W}" stroke-width="1.600" opacity=".95"/>`;

const SHADES: Partial<Record<keyof typeof STICKERS, string>> = {
  sprout: shade("sp", '<path d="M9 20h14l-1.700 8.300c-.1.600-.6 1-1.200 1h-8.200c-.6 0-1.100-.4-1.200-1Z" fill="SHADE"/>', Od, [17, 18, 10, 12]),
  flame: shade("fl", '<path d="M16 2.500c1.500 4.600 8.500 7.600 8.500 15 0 5.500-3.900 9.800-8.500 9.800s-8.500-4.300-8.500-9.800z" fill="SHADE"/>', Od, [20, 8, 8, 22]),
  heart: shade("he", '<path d="M16 27.500S3.500 20.500 3.500 12.200A6.200 6.200 0 0 1 16 9.200a6.200 6.200 0 0 1 12.500 3C28.500 20.500 16 27.500 16 27.500Z" fill="SHADE"/>', Pd, [19, 14, 12, 16]),
  star: shade("st", '<path d="m16 3 3.900 8.200 8.600 1-6.400 6 1.800 8.800-7.900-4.500-7.900 4.500 1.800-8.800-6.400-6 8.600-1Z" fill="SHADE"/>', Yd, [18, 14, 14, 16]),
  bag: shade("ba", '<path d="M6.500 12h19l-1.500 16H8Z" fill="SHADE"/>', Pd, [19, 12, 8, 17]),
  bin: shade("bi", '<path d="M8 8.500 9.600 27.200c.1.700.7 1.300 1.400 1.300h10c.7 0 1.300-.6 1.400-1.300L24 8.500Z" fill="SHADE"/>', Ld, [19.500, 8, 6, 22]),
  bear: shade("be", '<circle cx="16" cy="17" r="11.500" fill="SHADE"/>', Od, [22, 6, 12, 24]),
  piggy: shade("pi", '<ellipse cx="15.500" cy="18.500" rx="11.500" ry="9" fill="SHADE"/>', Pd, [6, 22, 22, 8]),
  yarn: shade("ya", '<circle cx="15" cy="15.500" r="11" fill="SHADE"/>', Pd, [6, 21, 22, 8]),
  moneybag: shade("mo", '<path d="M12 7c-5 3-8.500 8-8.500 14 0 4 4 7 12.500 7s12.500-3 12.500-7c0-6-3.500-11-8.500-14Z" fill="SHADE"/>', Yd, [6, 23.500, 22, 6]),
  strawberry: shade("sb", '<path d="M16 28.500C8 25 4.500 17.500 6.500 12.500c3.500-2 15.500-2 19 0 2 5-1.500 12.500-9.500 16Z" fill="SHADE"/>', Rd, [20, 10, 9, 20]),
  sock: shade("so", '<path d="M10 3.500h11v12.500l5.500 4.500c2.500 2.500.5 6.500-3 6.500-2.500 0-4.500-1-6.500-3L10 20Z" fill="SHADE"/>', Ld, [16.500, 3, 14, 26]),
  puzzle: shade("pu", '<path d="M5 10h6c-1.800-3.200.2-5.800 3-5.800s4.800 2.600 3 5.800h10v5.200c-3.200-1.800-5.800.2-5.800 3s2.600 4.800 5.800 3V28H5Z" fill="SHADE"/>', Md, [5, 24, 24, 5]),
  suncloud: shade("sc", '<path d="M10 28a5.500 5.500 0 0 1-.5-11 7.500 7.500 0 0 1 14.200 1.800A4.600 4.600 0 0 1 23 28Z" fill="SHADE"/>', "#e6dff0", [4, 24, 24, 5]),
  raincloud: shade("rc", '<path d="M9 21a5.500 5.500 0 0 1-.5-11A7.500 7.500 0 0 1 22.700 12 4.600 4.600 0 0 1 22 21Z" fill="SHADE"/>', Ld, [4, 17, 24, 5]),
  mailbox: shade("mb", '<path d="M5 14a7 7 0 0 1 7-7h9a6 6 0 0 1 6 6v11H5Z" fill="SHADE"/>', Ld, [21, 7, 7, 18]),
  folder: shade("fo", '<path d="M3.500 13.500h25v11a3 3 0 0 1-3 3h-19a3 3 0 0 1-3-3Z" fill="SHADE"/>', Yd, [3, 22, 26, 6]),
  fish: shade("fi", '<path d="M3.500 16c4-6.500 11.500-7.500 16.500-3.800 2 1.500 3 2.800 3.500 3.800-.5 1-1.500 2.300-3.500 3.800-5 3.700-12.500 2.700-16.500-3.800Z" fill="SHADE"/>', Sd, [4, 17, 20, 8]),
};

const HIGHLIGHTS: Partial<Record<keyof typeof STICKERS, string>> = {
  heart: hl("M7.500 11.500a3.300 3.300 0 0 1 3-2.300"),
  star: hl("M11 11.500l1.500-3"),
  bag: hl("M9.500 15.500 9 21"),
  bear: hl("M9 11c1-2 2.600-3 4.500-3.300"),
  piggy: hl("M8.500 14.500c.6-2 2-3.300 4-3.800"),
  yarn: hl("M7.500 12.500c1-2.500 3-4.200 5.500-4.800"),
  bubbles: hl("M7.500 17a5 5 0 0 1 3.500-3.200"),
  moneybag: hl("M8 18c.4-2.500 1.500-4.500 3-6"),
  strawberry: hl("M9 14.500c.3-1.200.9-2 1.800-2.600"),
  sock: hl("M12.500 20.500V9.500"),
  flame: hl("M11 17.500c-.8 1.600-.7 3.200.2 4.500"),
  suncloud: hl("M11 21.500a3.500 3.500 0 0 1 3-2.800"),
  raincloud: hl("M10 15a3.500 3.500 0 0 1 3-2.800"),
};

/** The hand-drawn wobble. Defined once in the page, and again inside standalone canvas images. */
export const WOBBLE_FILTER = `<filter id="nk-wobble" x="-15%" y="-15%" width="130%" height="130%"><feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="1" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="1.5" xChannelSelector="R" yChannelSelector="G"/></filter>`;

/**
 * Colour goes on one layer, slightly off-register, and the marker outline on another, like a printed sticker
 * or a doodle where the fill never quite stays inside the lines.
 */
export function stickerInner(name: StickerName): string {
  const raw = STICKERS[name] + (SHADES[name] ?? "") + (HIGHLIGHTS[name] ?? "") + (FACES[name] ?? "");
  if (PLAIN_MARKS.has(name)) return raw;
  const fillLayer = raw.replace(/ stroke="[^"]*"/g, "").replace(/fill="#3a2c4d"/g, 'fill="none"');
  const lineLayer = raw.replace(/fill="#(?!3a2c4d)[0-9a-fA-F]{6}"/g, 'fill="none"');
  return `<g stroke="none" transform="translate(1.200 1.100)">${fillLayer}</g>${lineLayer}`;
}


/** Marks that should take the surrounding text colour instead of the pastel sticker look. */
export const PLAIN_MARKS: ReadonlySet<string> = new Set(["check", "undo", "play", "download", "arrow", "back", "external"]);

/** Old emoji (variation selector stripped) → the sticker that now stands in for it. */
export const STICKER_FOR: Record<string, StickerName> = {
  "🌱": "sprout",
  "🌿": "leaf",
  "🔥": "flame",
  "🎉": "party",
  "🎯": "target",
  "🧾": "receipt",
  "📮": "mailbox",
  "📭": "mailbox_empty",
  "🫧": "bubbles",
  "🛍": "bag",
  "📨": "letter",
  "🗓": "calendar",
  "📅": "calendar",
  "📆": "calendar",
  "🌤": "suncloud",
  "🌧": "raincloud",
  "🗑": "bin",
  "⏱": "clock",
  "🕰": "clock",
  "✨": "sparkle",
  "🌟": "star",
  "🗂": "folder",
  "📄": "page",
  "⚙": "cog",
  "🧶": "yarn",
  "🐟": "fish",
  "🥂": "cheers",
  "🧩": "puzzle",
  "🕊": "dove",
  "🐷": "moneycat",
  "🧮": "abacus",
  "🐱": "cat",
  "😻": "catlove",
  "🛒": "cart",
  "💖": "heart",
  "♥": "heart",
  "🐭": "mouse",
  "✏": "pencil",
  "💸": "moneybag",
  "💰": "moneybag",
  "😴": "zzz",
  "🤝": "shake",
  "👀": "eyes",
  "🧸": "bear",
  "🐾": "paw",
  "💫": "dizzy",
  "🧦": "sock",
  "🌼": "flower",
  "🍓": "strawberry",
  "🔧": "wrench",
  "🌙": "moon",
  "✓": "check",
  "↩": "undo",
  "▶": "play",
  "⬇": "download",
  "➜": "arrow",
  "→": "arrow",
  "←": "back",
  "↗": "external",
};

export function stickerFor(emoji: string): StickerName | undefined {
  return STICKER_FOR[emoji.replace(/️/g, "")];
}

/** The full <svg> markup, for canvas drawing (no CSS variables, so it renders standalone). */
export function stickerSvg(name: StickerName, color = INK): string {
  const plain = PLAIN_MARKS.has(name);
  const inner = stickerInner(name).replaceAll("currentColor", color);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none" stroke="${INK}" stroke-width="${plain ? 0 : 2.100}" stroke-linecap="round" stroke-linejoin="round"><defs>${WOBBLE_FILTER}</defs><g filter="url(#nk-wobble)">${inner}</g></svg>`;
}
