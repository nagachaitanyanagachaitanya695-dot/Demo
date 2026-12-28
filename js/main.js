import { Scene } from './scene.js';
import { WISHES } from './wishes.js';
import { CODE, T, TOTAL, smooth } from './timeline.js';

const $ = (s) => document.querySelector(s);
const root = document.documentElement, canvas = $('#sky'), caret = $('#caret');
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
  const dt = Math.min((now - last) / 1000 || 0, 0.05); last = now;
  if (seek === null && !calm.matches) t += dt; else if (playing) t += dt;
  paint(); watchSpeed(dt);
  raf = requestAnimationFrame(frame);
}
let playing = false;
function paint() {
  const c = scene.render(t);
  if (c) { caret.style.cssText = `opacity:${c.a * (Math.sin(t * 9) > -0.6 ? 1 : 0.25)};height:${c.h}px;transform:translate(${c.x}px,${c.y - c.h / 2}px)`; }
  else caret.style.opacity = 0;
  drawPanel(t, scene.counts(t));
  root.style.setProperty('--intro', 1 - smooth(T.final - 0.75, T.final - 0.15, t));
  root.style.setProperty('--outro', smooth(T.final + 0.45, T.final + 1.25, t));
  root.classList.toggle('open', t >= T.hold);
}

// Drop the render resolution a step if the device can't keep up.
let slow = 0, seen = 0;
function watchSpeed(dt) {
  if (++seen < 40 || document.hidden || scene.quality <= 0.5) return;
  slow = slow * 0.95 + (dt > 0.040 ? 0.05 : 0); // under 25 fps; phones saving battery cap at 30 and are fine
  if (slow > 0.6) { scene.setQuality(Math.max(0.5, scene.quality - 0.2)); slow = 0; seen = 0; }
}

function measure() {
  const w = innerWidth, h = canvas.clientHeight || innerHeight;
  scene.layout({ w, h, top: $('#title').getBoundingClientRect().bottom, panelTop: $('#panel').getBoundingClientRect().top });
}
let size = '';
function onResize() {
  const key = `${innerWidth}x${canvas.clientHeight}`;
  if (key === size) return;
  size = key; measure(); paint();
}

function launch(x, y) {
  if (!scene || t < T.hold) return;
  scene.launch(x, y, t);
  if (!raf) { playing = true; start(); }
}
canvas.addEventListener('pointerdown', (e) => launch(e.clientX, e.clientY));
$('#more').addEventListener('click', () => { const { w } = scene.view, { spread, sky } = scene.L; launch(w / 2 + (Math.random() * 2 - 1) * spread, scene.view.top + sky * (0.15 + Math.random() * 0.7)); });
$('#replay').addEventListener('click', () => { t = 0; playing = true; for (let i = 0; i < 6; i++) scene.bursts[(14 + i) * 4 + 3] = 0; if (!raf) start(); });

function start() { last = performance.now(); raf = requestAnimationFrame(frame); }

async function boot() {
  const sample = WISHES.map((w) => w.text).join('');
  await Promise.all([
    document.fonts.load('600 40px "Wish Serif"', sample), document.fonts.load('800 40px "Inter Digits"', '2027'),
    document.fonts.load('700 40px Inter', 'Happy'), document.fonts.load('500 14px "JetBrains Mono"', 'for'),
  ]).catch(() => {});
  scene = new Scene(canvas);
  t = seek !== null ? parseFloat(seek) || 0 : calm.matches ? T.hold + 1.1 : 0; // reduced motion opens on the finished picture
  onResize();
  addEventListener('resize', onResize);
  root.classList.add('ready');
  if (seek === null && !calm.matches) start();
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; });
  canvas.addEventListener('webglcontextrestored', () => location.reload());
}
boot().catch((err) => { console.error(err); root.classList.add('fallback'); drawPanel(T.hold, { langs: 60, n: TOTAL }); });
