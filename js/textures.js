import { WISHES } from './wishes.js';
import { rng, clamp } from './timeline.js';

export const LINE = 1.72; // height of one row of the moon, in em
const PAD = 0.18;         // breathing room each side of a wish, in em

const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.ceil(w), height: Math.ceil(h) });
const serif = (px) => `600 ${px}px "Wish Serif", "Noto Serif", serif`;

// All 60 wishes drawn once, white on black; every word on screen samples this.
export function buildAtlas(maxSize) {
  const W = Math.min(4096, maxSize), H = W / 2;
  const measure = canvas(8, 8).getContext('2d');
  let px = 100, items;
  for (; px > 24; px -= 4) {
    measure.font = serif(px);
    const rowH = Math.ceil(px * LINE) + 4;
    let x = 2, y = 2;
    items = WISHES.map(({ text, rtl }) => {
      measure.direction = rtl ? 'rtl' : 'ltr';
      const tw = measure.measureText(text).width, w = Math.ceil(tw + 2 * PAD * px);
      if (x + w + 4 > W) { x = 2; y += rowH; }
      const it = { x, y, w, h: rowH - 4, tw };
      x += w + 4;
      return it;
    });
    if (y + rowH < H) break;
  }
  const c = canvas(W, H), g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff'; g.font = serif(px); g.textBaseline = 'alphabetic';
  const seg = 'Segmenter' in Intl ? new Intl.Segmenter() : null;
  const words = WISHES.map((wish, i) => {
    const it = items[i];
    g.direction = wish.rtl ? 'rtl' : 'ltr';
    g.textAlign = wish.rtl ? 'right' : 'left';
    g.fillText(wish.text, wish.rtl ? it.x + it.w - PAD * px : it.x + PAD * px, it.y + px * 1.18);
    // where the typing cursor stops, as fractions of the box
    const stops = [];
    if (i < 7) {
      let s = '';
      for (const ch of seg ? [...seg.segment(wish.text)].map((p) => p.segment) : wish.text) {
        s += ch;
        stops.push((g.measureText(s).width + PAD * px) / it.w);
      }
      stops[stops.length - 1] = 1;
    }
    return { rect: [it.x / W, it.y / H, it.w / W, it.h / H], w: it.w / px, h: it.h / px, stops, rtl: wish.rtl };
  });
  return { canvas: c, words };
}

// Big lettering cut out of rows of small wishes: "2027" and "Happy New Year".
export const FACE = { digits: '800 100px "Inter Digits", Inter, sans-serif', title: '700 100px Inter, sans-serif' };
const LEAD = 0.93, FAT = 0.035; // line spacing and extra weight for the title, in em
function ink(g, lines, face) {
  g.font = FACE[face];
  const m = lines.map((l) => g.measureText(l)), n = lines.length - 1, fat = face === 'title' ? FAT * 100 : 0;
  const left = Math.max(...m.map((b) => b.actualBoundingBoxLeft)), right = Math.max(...m.map((b) => b.actualBoundingBoxRight));
  return { left, up: m[0].actualBoundingBoxAscent + fat / 2, w: left + right + fat, h: m[0].actualBoundingBoxAscent + m[n].actualBoundingBoxDescent + n * LEAD * 100 + fat, fat };
}
export function artShape(lines, face) { const g = canvas(8, 8).getContext('2d'); g.textAlign = 'center'; const b = ink(g, lines, face); return b.h / b.w; }

// Red = the words, green = the letters themselves. em is the size of the small wishes in CSS pixels.
export function buildArt(lines, face, w, h, em, scale) {
  const W = Math.round(w * scale), H = Math.round(h * scale);
  const mask = canvas(W, H), m = mask.getContext('2d');
  m.textAlign = 'center';
  const b = ink(m, lines, face), k = Math.min(W / b.w, H / b.h) * 0.97;
  m.fillStyle = m.strokeStyle = '#fff'; m.lineJoin = 'round'; m.lineWidth = b.fat;
  m.setTransform(k, 0, 0, k, W / 2, (H - b.h * k) / 2);
  lines.forEach((l, i) => { const y = b.up + i * LEAD * 100; m.fillText(l, 0, y); if (b.fat) m.strokeText(l, 0, y); });
  m.setTransform(1, 0, 0, 1, 0, 0);

  const text = canvas(W, H), t = text.getContext('2d'), r = rng(2027);
  em *= scale; const lead = em * 1.22;
  t.font = serif(em); t.fillStyle = '#f00'; t.textBaseline = 'middle';
  for (let y = lead * 0.4; y < H + lead; y += lead) {
    for (let x = -r() * em * 6; x < W;) {
      const s = WISHES[Math.floor(r() * WISHES.length)].text;
      t.fillText(s, x, y);
      x += t.measureText(s).width + em * 0.45;
    }
  }
  t.globalCompositeOperation = 'destination-in'; t.drawImage(mask, 0, 0);
  const out = canvas(W, H), o = out.getContext('2d');
  o.fillStyle = '#000'; o.fillRect(0, 0, W, H);
  m.globalCompositeOperation = 'source-in'; m.fillStyle = '#0f0'; m.fillRect(0, 0, W, H);
  o.globalCompositeOperation = 'lighter';
  o.drawImage(text, 0, 0); o.drawImage(mask, 0, 0);
  if (face === 'title') { m.fillStyle = '#6a0000'; m.fillRect(0, 0, W, H); o.drawImage(mask, 0, 0); } // thin strokes hold few words, so they glow a little themselves
  return out;
}

// A city of lit windows. Black silhouettes, two rows deep, with a pair of landmark towers.
export function buildCity(W, H, dpr) {
  const k = Math.min(dpr, 2, 4096 / W), c = canvas(W * k, H * k), g = c.getContext('2d');
  g.scale(k, k);
  const s = clamp(H / 140, 0.85, 1.7), r = rng(60);
  const u = W / Math.min(W, H * 3.1); // how many "reel widths" of city we need to fill
  const hill = (x, m, w) => Math.exp(-(((x - m) * u) ** 2) / (2 * w * w));
  const env = (x) => 0.20 + 0.34 * hill(x, 0.5 - 0.17 / u, 0.13) + 0.40 * hill(x, 0.5 + 0.09 / u, 0.10) + 0.22 * hill(x, 0.5 + 0.30 / u, 0.10)
    + (u > 1.3 ? 0.20 * (0.5 + 0.5 * Math.sin(x * 19 + 1)) * (1 - hill(x, 0.5, 0.42)) : 0);

  const windows = (x, y, w, h, bright) => {
    const sx = 2.45 * s, sy = 2.7 * s, cool = r() < 0.16, density = 0.62 + r() * 0.34;
    for (let yy = y + 2.5 * s; yy < H - 1; yy += sy) {
      const floor = r() < 0.07 ? 0.15 : 1;
      for (let xx = x + 1.6 * s; xx < x + w - 1.6 * s; xx += sx) {
        if (r() > density * floor) continue;
        const a = bright * (0.35 + 0.65 * r());
        g.fillStyle = cool ? `rgba(214,222,255,${a})` : r() < 0.6 ? `rgba(255,214,150,${a})` : `rgba(255,238,206,${a})`;
        g.fillRect(xx, yy, 1.3 * s, 1.3 * s);
      }
    }
  };
  const tower = (x, w, h, bright, shade) => {
    const y = H - h, kind = r();
    g.fillStyle = shade;
    g.fillRect(x, y, w, h);
    if (kind < 0.3) { const w2 = w * 0.6, h2 = 7 * s + r() * 9 * s; g.fillRect(x + (w - w2) / 2, y - h2, w2, h2); windows(x + (w - w2) / 2, y - h2, w2, h2, bright * 0.9); }
    else if (kind < 0.48) { g.fillRect(x + w / 2 - 0.6 * s, y - 13 * s, 1.2 * s, 13 * s); }
    else if (kind < 0.6) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y - w * 0.45); g.lineTo(x + w, y); g.fill(); }
    windows(x, y, w, h, bright);
  };
  const landmark = (x, w, h) => {
    let y = H, ww = w;
    g.fillStyle = 'rgb(7,7,13)';
    const steps = [[1, 0.52], [0.76, 0.24], [0.52, 0.12], [0.3, 0.05]];
    for (const [fw, fh] of steps) { ww = w * fw; const hh = h * fh; y -= hh; g.fillStyle = 'rgb(7,7,13)'; g.fillRect(x - ww / 2, y, ww, hh + 1); }
    g.fillRect(x - 0.8 * s, H - h, 1.6 * s, h * 0.1);
    y = H;
    for (const [fw, fh] of steps) {
      ww = w * fw; const hh = h * fh; y -= hh;
      for (let yy = y + 2 * s; yy < y + hh; yy += 2.6 * s) for (let xx = x - ww / 2 + 1.2 * s; xx < x + ww / 2 - 1.2 * s; xx += 2.4 * s) {
        if (r() > 0.88) continue;
        g.fillStyle = `rgba(255,${222 + r() * 20},${168 + r() * 40},${0.55 + r() * 0.45})`;
        g.fillRect(xx, yy, 1.35 * s, 1.35 * s);
      }
    }
    g.fillStyle = 'rgba(255,240,214,.95)'; g.fillRect(x - 0.6 * s, H - h, 1.2 * s, h * 0.085);
  };

  for (let x = -8; x < W + 8;) { const w = (9 + r() * 15) * s; tower(x, w, H * clamp(env(x / W) * (0.75 + r() * 0.5), 0.1, 0.86), 0.42, 'rgb(5,5,11)'); x += w * (0.72 + r() * 0.3); }
  landmark(W * (0.5 - 0.20 / u), 17 * s, H * 0.80);
  landmark(W * (0.5 + 0.09 / u), 23 * s, H * 0.99);
  for (let x = -14; x < W + 8;) { const w = (11 + r() * 17) * s; tower(x, w, H * clamp(env(x / W) * (0.42 + r() * 0.44), 0.09, 0.7), 0.85, 'rgb(7,7,13)'); x += w * (0.9 + r() * 0.22); }
  return c;
}
