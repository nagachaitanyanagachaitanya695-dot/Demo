// Pinch, double-tap, scroll or press the hint to look closer; drag to move around.
import { clamp } from './timeline.js';
const MAX = 7;

export class Zoom {
  constructor(el, onTap) {
    this.el = el; this.k = 1; this.x = 0; this.y = 0; this.to = { k: 1, x: 0, y: 0 }; this.w = 1; this.h = 1; this.on = false;
    const down = new Map(); let moved = 0, gap = 0, lastTap = 0;
    const mid = () => { const p = [...down.values()]; return p.length > 1 ? { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2, d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) } : { ...p[0], d: 0 }; };
    el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); down.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (down.size === 1) moved = 0; else { moved = 99; gap = mid().d; } });
    el.addEventListener('pointermove', (e) => {
      if (!down.has(e.pointerId)) return;
      const a = mid(); down.set(e.pointerId, { x: e.clientX, y: e.clientY }); const b = mid();
      moved += Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
      if (!this.on) return;
      if (down.size > 1 && gap) { this.at(b.x, b.y, this.to.k * (b.d / gap)); gap = b.d; }
      if (this.to.k > 1.001) { this.to.x += b.x - a.x; this.to.y += b.y - a.y; this.fence(); }
      this.k = this.to.k; this.x = this.to.x; this.y = this.to.y; // fingers lead, no lag
    });
    const up = (e) => {
      if (!down.delete(e.pointerId) || e.type !== 'pointerup' || down.size || moved > 12) return;
      const now = performance.now(), twice = now - lastTap < 320; lastTap = twice ? 0 : now;
      if (twice && this.on) this.to.k > 1.2 ? this.reset() : this.at(e.clientX, e.clientY, 3.2);
      else onTap(...this.world(e.clientX, e.clientY));
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => { if (!this.on) return; e.preventDefault(); this.at(e.clientX, e.clientY, this.to.k * Math.exp(-e.deltaY * 0.0022)); }, { passive: false });
  }
  size(w, h) { this.w = w; this.h = h; this.reset(true); }
  world(x, y) { return [(x - this.x) / this.k, (y - this.y) / this.k]; }
  // Zoom to k while the point under the finger stays under the finger.
  at(x, y, k) { const t = this.to, n = clamp(k, 1, MAX), r = n / t.k; t.x = x - (x - t.x) * r; t.y = y - (y - t.y) * r; t.k = n; this.fence(); }
  // Bring a spot of the picture to the middle of the screen.
  look(wx, wy, k) { this.to = { k, x: this.w / 2 - wx * k, y: this.h / 2 - wy * k }; this.fence(); }
  fence() { const t = this.to; t.x = clamp(t.x, this.w * (1 - t.k), 0); t.y = clamp(t.y, this.h * (1 - t.k), 0); }
  reset(now) { this.to = { k: 1, x: 0, y: 0 }; if (now) { this.k = 1; this.x = this.y = 0; } }
  step(dt) { const f = 1 - Math.exp(-dt * 9), t = this.to; this.k += (t.k - this.k) * f; this.x += (t.x - this.x) * f; this.y += (t.y - this.y) * f; if (Math.abs(this.k - t.k) < 0.001) { this.k = t.k; this.x = t.x; this.y = t.y; } }
}
