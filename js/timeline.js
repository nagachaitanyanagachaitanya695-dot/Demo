// Seconds from the start of the show.
export const T = {
  type: 0.5,        // first letter
  zoom: 4.7,        // camera pulls back, the other wishes pour in
  zoomEnd: 7.1,
  explode: 7.9,     // the moon bursts
  final: 14.0,      // 2027 forms
  hold: 16.4,       // everything after this loops until the visitor leaves
};

export const MOON_WORDS = 227, BURST_WORDS = 137, FINAL_WORDS = 156, TOTAL = 2027;
// 227 + 12 × 137 + 156 = 2,027 wishes, each one a real word in the sky.

const GOLD = [1, 0.60, 0.21], WHITE = [1, 0.88, 0.76], RED = [1, 0.17, 0.20], PINK = [1, 0.33, 0.42];
export const PALETTE = [GOLD, RED, WHITE, PINK];

// x: -1..1 across the show, y: 0..1 from the top of the sky to the rooftops, r: size
export const BURSTS = [
  { at: 0.00, x: 0.00, y: 0.50, r: 1.62, c: GOLD },
  { at: 0.95, x: -0.56, y: 0.42, r: 1.02, c: RED },
  { at: 1.40, x: 0.66, y: 0.32, r: 1.04, c: WHITE },
  { at: 2.05, x: 0.02, y: 0.52, r: 1.06, c: GOLD },
  { at: 2.55, x: -0.66, y: 0.28, r: 0.98, c: WHITE },
  { at: 2.95, x: 0.62, y: 0.52, r: 1.02, c: RED },
  { at: 3.35, x: 0.02, y: 0.24, r: 1.14, c: WHITE },
  { at: 3.70, x: -0.62, y: 0.52, r: 1.06, c: GOLD },
  { at: 4.05, x: 0.68, y: 0.26, r: 1.02, c: RED },
  { at: 4.40, x: 0.00, y: 0.44, r: 1.18, c: PINK, heart: 1 },
  { at: 4.95, x: 0.62, y: 0.62, r: 0.98, c: WHITE },
  { at: 5.30, x: -0.66, y: 0.40, r: 1.06, c: GOLD },
  { at: 5.65, x: 0.68, y: 0.34, r: 1.00, c: RED },
  { at: 6.10, x: 0.00, y: 0.46, r: 1.50, c: GOLD },
];

const COMMENT = 'c', KEY = 'k', FN = 'f', NUM = 'n', STR = 's';
export const CODE = [
  { from: 0.3, to: 1.1, t: [['# one wish, 60 languages', COMMENT]] },
  { from: 1.3, to: 2.4, t: [['for', KEY], [' wish '], ['in', KEY], [' languages:']] },
  { from: 2.6, to: 4.0, t: [['    '], ['write', FN], ['(wish, to=you)']] },
  { from: 4.2, to: 4.9, t: [['camera.'], ['zoom_out', FN], ['()']] },
  { from: 5.7, to: 6.7, t: [['wait_until', FN], ['('], ['"00:00"', STR], [')']] },
  { from: 7.1, to: 7.8, t: [['sky.'], ['explode', FN], ['(wishes)']] },
  { from: 12.9, to: 13.8, t: [['sky.'], ['write', FN], ['('], ['2027', NUM], [')']] },
];

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
