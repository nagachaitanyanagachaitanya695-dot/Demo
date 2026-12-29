// Only the rows on screen exist in the page, so five thousand rows weigh as little as twenty.
const ROW = 36, EXTRA = 8;
const keep = { get(k) { try { return JSON.parse(sessionStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } } };
export { keep };

export class Grid {
  constructor(box, names, body) {
    Object.assign(this, { box, names, body, rows: [], live: new Map(), id: '' }); let due = 0;
    box.addEventListener('scroll', () => { due ||= requestAnimationFrame(() => { due = 0; this.draw(); keep.set(`at:${this.id}`, [box.scrollTop, box.scrollLeft]); }); }, { passive: true });
    new ResizeObserver(() => this.draw()).observe(box);
  }
  show(id, fields, rows) {
    this.id = id; this.rows = rows; this.live.clear();
    const wide = fields.map((f, i) => { let n = f.length; for (let r = 0; r < Math.min(rows.length, 200); r++) n = Math.max(n, String(rows[r][i] ?? 'empty').length); return `${Math.min(Math.max(n, 4), 46) + 4}ch`; });
    this.columns = wide.map((w) => `minmax(${w},1fr)`).join(' ');
    this.names.replaceChildren(...fields.map((f) => this.cell(f, 'columnheader'))); this.names.style.gridTemplateColumns = this.columns;
    this.body.replaceChildren(); this.body.style.height = `${rows.length * ROW}px`;
    this.box.setAttribute('aria-rowcount', rows.length + 1); this.box.hidden = false;
    [this.box.scrollTop, this.box.scrollLeft] = keep.get(`at:${id}`) || [0, 0]; // back to where they were reading
    this.draw();
  }
  cell(value, role = 'cell') { const s = document.createElement('span'); s.setAttribute('role', role); s.textContent = value ?? 'empty'; if (value === null) s.className = 'null'; else s.title = value; return s; }
  draw() {
    const from = Math.max(0, Math.floor(this.box.scrollTop / ROW) - EXTRA), to = Math.min(this.rows.length, Math.ceil((this.box.scrollTop + this.box.clientHeight) / ROW) + EXTRA);
    for (const [i, el] of this.live) if (i < from || i >= to) { el.remove(); this.live.delete(i); }
    for (let i = from; i < to; i++) {
      if (this.live.has(i)) continue;
      const el = document.createElement('div'); el.className = 'r'; el.setAttribute('role', 'row'); el.setAttribute('aria-rowindex', i + 2);
      el.style.transform = `translateY(${i * ROW}px)`; el.style.gridTemplateColumns = this.columns;
      el.append(...this.rows[i].map((v) => this.cell(v))); this.live.set(i, el); this.body.append(el);
    }
  }
}
