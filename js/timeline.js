// Seconds from the start of the show.
export const T = {
  type: 0.25,       // first letter
  zoom: 3.2,        // camera pulls back, the other wishes pour in
  load: 3.62,       // the counter runs up to 2,027
  zoomEnd: 4.95,
  clear: 4.9,       // the code and the title leave, the city rises, the sky takes the whole screen
  explode: 5.7,     // the moon bursts
  final: 11.0,      // 2027 forms
  hold: 12.5,       // the party after this never stops
};

export const MOON_WORDS = 227, BURST_WORDS = 137, FINAL_WORDS = 156, TOTAL = 2027;
// 227 + 12 × 137 + 156 = 2,027 wishes, each one a real word in the sky.

const GOLD = [1, 0.60, 0.21], WHITE = [1, 0.88, 0.76], RED = [1, 0.17, 0.20], PINK = [1, 0.33, 0.42];
const BLUE = [0.24, 0.52, 1], VIOLET = [0.62, 0.30, 1], MINT = [0.20, 0.95, 0.62];
export const PALETTE = [GOLD, RED, WHITE, PINK, BLUE, GOLD, VIOLET, MINT];

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// Fireworks made of wishes. at: seconds after the moon bursts, x: -1..1 across the show,
// y: 0..1 from the top of the sky to the rooftops, r: size
export const BURSTS = [
  { at: 0.00, x: 0.00, y: 0.46, r: 1.75, c: GOLD },
  { at: 0.70, x: -0.60, y: 0.34, r: 1.06, c: RED },
  { at: 1.05, x: 0.64, y: 0.24, r: 1.06, c: WHITE },
  { at: 1.50, x: -0.10, y: 0.62, r: 1.08, c: GOLD },
  { at: 1.90, x: -0.64, y: 0.16, r: 1.00, c: PINK },
  { at: 2.20, x: 0.60, y: 0.56, r: 1.04, c: RED },
  { at: 2.55, x: 0.04, y: 0.20, r: 1.14, c: WHITE },
  { at: 2.85, x: -0.60, y: 0.60, r: 1.06, c: GOLD },
  { at: 3.15, x: 0.66, y: 0.32, r: 1.04, c: RED },
  { at: 3.45, x: 0.00, y: 0.42, r: 1.28, c: PINK, heart: 1 },
  { at: 3.90, x: 0.60, y: 0.70, r: 1.00, c: WHITE },
  { at: 4.20, x: -0.64, y: 0.36, r: 1.08, c: GOLD },
  { at: 4.55, x: 0.64, y: 0.16, r: 1.04, c: RED },
  { at: 5.30, x: 0.00, y: 0.46, r: 1.55, c: GOLD },
];

// Fireworks made of light: they fill the gaps, then keep the party going behind 2027.
const STYLES = ['peony', 'willow', 'ring', 'crackle', 'peony', 'palm', 'saturn'];
export const LOOP = 6.6;           // seconds before a shell goes up again in the endless part
export const SHELLS = (() => {
  const r = rng(2027), out = [], N = 30, SALVO = 9;
  for (let i = 0; i < N; i++) {
    const salvo = i - (N - SALVO), side = i % 2 ? 1 : -1;
    const s = salvo < 0
      ? { at: 0.42 + (i / (N - SALVO)) * 4.0 + r() * 0.12, x: side * (0.18 + r() * 0.78), y: 0.06 + r() * 0.66, r: 0.74 + r() * 0.36 }
      : { at: 4.55 + salvo * 0.075, x: ((salvo * 4) % SALVO) / (SALVO - 1) * 1.9 - 0.95, y: 0.12 + r() * 0.62, r: 0.80 + r() * 0.30 }; // the finale: nine at once
    const style = STYLES[i % STYLES.length];
    out.push({ ...s, style, c: style === 'willow' ? GOLD : PALETTE[(i * 3 + 1) % PALETTE.length] });
  }
  return out;
})();
// Where shell i goes up on its nth lap of the endless part.
export function encore(i, lap) {
  const r = rng(i * 131 + lap * 977 + 5), style = SHELLS[i].style;
  return { x: (i % 2 ? 1 : -1) * (0.05 + r() * 0.95), y: r() < 0.62 ? 0.04 + r() * 0.24 : 0.62 + r() * 0.24, r: 0.70 + r() * 0.42, c: style === 'willow' ? GOLD : PALETTE[Math.floor(r() * PALETTE.length)] };
}

const COMMENT = 'c', KEY = 'k', FN = 'f', NUM = 'n', STR = 's';
export const CODE = [
  { from: 0.10, to: 0.45, t: [['# one wish, 60 languages', COMMENT]] },
  { from: 0.50, to: 0.95, t: [['from', KEY], [' sky '], ['import', KEY], [' camera, moon, rockets']] },
  { from: 1.02, to: 1.32, t: [['for', KEY], [' wish '], ['in', KEY], [' languages:']] },
  { from: 1.38, to: 1.85, t: [['    '], ['write', FN], ['(wish, to=everyone)']] },
  { from: 1.92, to: 2.32, t: [['    wishes.'], ['append', FN], ['(wish)']] },
  { from: 2.85, to: 3.18, t: [['camera.'], ['zoom_out', FN], ['()']] },
  { from: 3.24, to: 3.54, t: [['moon.'], ['gather', FN], ['(wishes)']] },
  { from: 3.60, to: 3.86, t: [['rockets.'], ['load', FN], ['('], ['2027', NUM], [')']] },
  { from: 3.92, to: 4.18, t: [['wait_until', FN], ['('], ['"00:00"', STR], [')']] },
  { from: 4.22, to: 4.42, t: [['while', KEY], [' party.on:']] },
  { from: 4.46, to: 4.62, t: [['    sky.'], ['explode', FN], ['(rockets)']] },
  { from: 4.64, to: 4.80, t: [['    everyone.'], ['celebrate', FN], ['()']] },
];
