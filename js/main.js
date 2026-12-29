import { CODE, T, clamp, smooth } from './timeline.js';
import { Zoom } from './zoom.js';

const preview = new URLSearchParams(location.search).get('look') === 'new'; // the next look, shown only by its own link
const engine = import('./scene.js').then(async ({ Scene }) => (preview ? (await import('./harbor.js')).harbor(Scene) : Scene).open($('#sky'))); // the 3D part comes separately, so the page itself shows at once
engine.catch(() => {});
function $(s) { return document.querySelector(s); }
const root = document.documentElement, canvas = $('#sky'), caret = $('#caret'), panel = $('#panel'), intro = $('.intro'), hint = $('#zoom');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const seek = new URLSearchParams(location.search).get('t'); // ?t=9.5 shows that second as a still

// ----- code panel -----
const lines = CODE.map((line, i) => {
  const li = document.createElement('li'), code = document.createElement('code');
  const spans = line.t.map(([text, cls]) => { const s = document.createElement('span'); if (cls) s.className = cls; code.append(s); return { s, text }; });
  li.append(code); $('#code').append(li);
  return { ...line, li, spans, length: line.t.reduce((n, [x]) => n + x.length, 0), shown: -1, i };
});
let lastCount = '';
function drawPanel(t, { langs, n }) {
  let active = 0;
  for (const l of lines) {
    const k = Math.max(0, Math.min(l.length, Math.ceil(((t - l.from) / (l.to - l.from)) * l.length)));
    if (t >= l.from) active = l.i;
    if (k !== l.shown) { let left = k; for (const { s, text } of l.spans) { s.textContent = text.slice(0, Math.max(0, left)); left -= text.length; } l.shown = k; }
  }
  for (const l of lines) l.li.classList.toggle('on', l.i === active);
  const key = `${langs}|${n}`;
  if (key !== lastCount) { $('#langs').textContent = langs; $('#times').textContent = n.toLocaleString('en-US'); lastCount = key; }
}

// ----- page state -----
let scene, t = 0, last = 0, raf = 0;
function frame(now) {
  const dt = Math.min(Math.max(now - last, 0) / 1000, 0.1); last = now;
  t += dt; zoom.step(dt);
  paint(); watchSpeed(dt);
  raf = requestAnimationFrame(frame);
}
// Touch the page only when a value really changed, so the browser has nothing to redo between frames.
const held = new Map();
function put(el, name, value) {
  const key = name + (el.id || el.className);
  if (held.get(key) !== value) { held.set(key, value); el.style[name] = value; }
}
function paint() {
  const c = scene.render(t, zoom);
  put(caret, 'opacity', c ? (c.a * (Math.sin(t * 9) > -0.6 ? 1 : 0.25)).toFixed(2) : '0');
  if (c) { put(caret, 'height', `${c.h.toFixed(1)}px`); put(caret, 'transform', `translate(${c.x.toFixed(1)}px,${(c.y - c.h / 2).toFixed(1)}px)`); }

  // the code runs, then it and the title leave the sky to the fireworks
  const go = smooth(T.clear, T.clear + 0.4, t);
  if (go < 1) drawPanel(t, scene.counts(t));
  put(panel, 'opacity', (1 - go).toFixed(3)); put(panel, 'visibility', go < 1 ? 'visible' : 'hidden');
  put(panel, 'transform', `translate(-50%,${(go * go * 90).toFixed(2)}%)`);
  put(intro, 'opacity', (1 - clamp(go * 1.4)).toFixed(3)); put(intro, 'transform', `translateY(${(-go * 40).toFixed(1)}px)`);
  zoom.on = t >= T.hold; root.classList.toggle('open', zoom.on);
  const say = zoom.to.k > 1.2 ? 'Zoom out' : 'Zoom in, it’s all wishes';
  if (hint.textContent !== say) hint.textContent = say;
}

// Lower the render resolution a step whenever the device can't keep up.
// Phones saving battery cap every page at 30 a second; that shows from the first frames and is left alone.
const first = [];
let avg = 16, seen = 0, limit = 0;
function watchSpeed(dt) {
  if (document.hidden || dt >= 0.1) return;
  if (!limit) { first.push(dt * 1000); if (first.length === 40) { avg = first.sort((a, b) => a - b)[20]; limit = avg > 29 ? 42 : 21; } return; }
  avg += (dt * 1000 - avg) * 0.07;
  if (++seen > 24 && avg > limit && scene.quality > 0.45) { scene.setQuality(Math.max(0.45, scene.quality * 0.84)); seen = 0; avg = limit * 0.8; }
}

function measure() {
  const w = innerWidth, h = canvas.clientHeight || innerHeight;
  const title = $('#title');
  scene.layout({ w, h, top: title.offsetTop + title.offsetHeight, panelTop: panel.offsetTop, foot: $('footer').offsetTop, edge: title.offsetTop });
  zoom.size(w, h);
}
let size = '';
function onResize() {
  const key = `${innerWidth}x${canvas.clientHeight}`;
  if (key === size) return;
  size = key; measure(); paint();
}

function launch(x, y) {
  if (!scene || t < T.explode) return;
  scene.launch(x, y, t);
  if (!raf) start();
}
const zoom = new Zoom(canvas, launch);
hint.addEventListener('click', () => { const [x, y, w, h] = scene.L.digits; zoom.to.k > 1.2 ? zoom.reset() : zoom.look(x + w * 0.36, y + h / 2, 3.4); });
$('#more').addEventListener('click', () => { const { w } = scene.view, { spread, sky } = scene.L; for (let i = 0; i < 3; i++) setTimeout(() => launch(w / 2 + (Math.random() * 0.5 + i * 0.75 - 1) * spread, sky * (0.12 + Math.random() * 0.7)), i * 140); });
$('#replay').addEventListener('click', () => { t = 0; zoom.reset(true); scene.clearGuests(); if (!raf) start(); });

function start() { last = performance.now(); raf = requestAnimationFrame(frame); }

// Coming back with the browser's Back button continues where the visitor left.
function comeBack() { const [nav] = performance.getEntriesByType('navigation'); return nav?.type === 'back_forward' ? Math.min(+recall('t') || 0, T.hold + 1.1) : 0; }
function recall(k, v) { try { return v === undefined ? sessionStorage.getItem(k) : sessionStorage.setItem(k, v); } catch { return null; } }
addEventListener('pagehide', () => recall('t', t.toFixed(2)));

async function boot() {
  await Promise.all([
    document.fonts.load('800 40px "Inter Digits"', '2027'),
    document.fonts.load('700 40px Inter', 'Happy'), document.fonts.load('500 14px "JetBrains Mono"', 'for'),
  ]).catch(() => {});
  scene = await engine; scene.calm = calm.matches;
  t = seek !== null ? parseFloat(seek) || 0 : calm.matches ? T.hold + 1.1 : comeBack(); // reduced motion opens on the finished picture
  onResize();
  if (seek === null) scene.warm();
  if (t) paint();
  addEventListener('resize', onResize);
  root.classList.add('ready');
  if (seek === null && !calm.matches) start();
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; });
  canvas.addEventListener('webglcontextrestored', () => location.reload());
  // One anonymous tick per visit: no cookie, no address kept. Left out when no database is connected.
  if (COUNT_VISITS && !recall('seen')) { recall('seen', 1); navigator.sendBeacon('/api/visit'); }
}
boot().catch((err) => { console.error(err); root.classList.add('fallback'); });
