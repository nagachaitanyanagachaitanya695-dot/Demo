import * as SH from './shaders.js';
import { loadAtlas, buildArt, artShape, buildCity, LINE } from './textures.js';
import { T, BURSTS, SHELLS, LOOP, PALETTE, MOON_WORDS, BURST_WORDS, FINAL_WORDS, TOTAL, encore, clamp, smooth, rng } from './timeline.js';

const SCRIPTED = BURSTS.length, GUEST = SCRIPTED + SHELLS.length, EXTRA = SH.NB - GUEST, TYPED = 7;
const FLIGHT = 0.55; // seconds a rocket climbs before it opens
const TYPE_LEN = [0.50, 0.42, 0.34, 0.32, 0.31, 0.30, 0.30], TYPE_GAP = 0.07;
const typeStart = TYPE_LEN.map((_, i) => T.type + TYPE_LEN.slice(0, i).reduce((a, b) => a + b + TYPE_GAP, 0));

export class Scene {
  static async open(el) { return new this(el, await loadAtlas()); }
  constructor(el, atlas) {
    const gl = el.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL 2 is not available');
    this.el = el; this.gl = gl; this.quality = 1; this.extra = 0;
    this.hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    const p = (vs, fs) => this.program(vs, fs);
    this.p = {
      sky: p(SH.FULL_VS, SH.SKY_FS), glow: p(SH.GLOW_VS, SH.GLOW_FS), moon: p(SH.MOON_VS, SH.MOON_FS), word: p(SH.WORD_VS, SH.WORD_FS),
      streak: p(SH.STREAK_VS, SH.STREAK_FS), digits: p(SH.DIGITS_VS, SH.DIGITS_FS), city: p(SH.CITY_VS, SH.CITY_FS),
      down: p(SH.FULL_VS, SH.DOWN_FS), up: p(SH.FULL_VS, SH.UP_FS), out: p(SH.FULL_VS, SH.OUT_FS),
    };
    this.dress?.();
    this.empty = gl.createVertexArray();
    this.sheet = atlas; this.words = atlas.words;
    this.atlas = this.texture(atlas.img, gl.R8, gl.RED, true);
    this.buildMoon(); this.buildWords(); this.buildStreaks();
    this.bursts = new Float32Array(SH.NB * 4); this.colors = new Float32Array(SH.NB * 4);
  }

  // ----- GL plumbing -----
  program(vs, fs) {
    const gl = this.gl, pr = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(pr, s);
    }
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(pr));
    const u = {}, n = gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS) || 0;
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(pr, i).name.replace('[0]', ''); u[name] = gl.getUniformLocation(pr, name); }
    return { pr, u };
  }
  texture(src, internal, format, mips) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, format, gl.UNSIGNED_BYTE, src);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  }
  instances(attrs, usage = this.gl.STATIC_DRAW) {
    const gl = this.gl, vao = gl.createVertexArray(); let count = 0;
    gl.bindVertexArray(vao);
    attrs.forEach(({ data, size }, i) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), usage);
      gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(i, 1);
      count = data.length / size;
    });
    gl.bindVertexArray(null);
    return { vao, count };
  }
  target(w, h) {
    const gl = this.gl, t = gl.createTexture(), f = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (this.hdr) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    if (this.hdr && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { this.hdr = false; gl.deleteTexture(t); gl.deleteFramebuffer(f); return this.target(w, h); }
    return { t, f, w, h };
  }

  // ----- geometry -----
  buildMoon() {
    const r = rng(7), GAP = 0.75;
    const lay = (R) => {
      const out = [], rows = Math.floor(R / LINE);
      for (let row = -rows; row <= rows; row++) {
        const y = row * LINE, half = Math.sqrt(Math.max(R * R - y * y, 0)), typed = row >= -3 && row <= 3 ? row + 3 : -1;
        const add = (i, x) => out.push({ i, x, y, w: this.words[i].w, typed: -1 });
        const pick = () => Math.floor(r() * 60);
        let right, left;
        if (typed >= 0) { const w = this.words[typed].w; out.push({ i: typed, x: 0, y, w, typed }); right = w / 2; left = -w / 2; }
        else { right = left = (r() - 0.5) * 6; }
        for (;;) { const i = pick(), w = this.words[i].w; if (right + GAP + w > half + 1.2) break; add(i, right + GAP + w / 2); right += GAP + w; }
        for (;;) { const i = pick(), w = this.words[i].w; if (left - GAP - w < -half - 1.2) break; add(i, left - GAP - w / 2); left -= GAP + w; }
      }
      return out;
    };
    let R = 18, list = lay(R);
    while (list.length < MOON_WORDS) { R += 0.4; list = lay(R); }
    const dist = (o) => Math.hypot(o.x, o.y);
    list.sort((a, b) => b.typed - a.typed || dist(a) - dist(b));
    list.length = MOON_WORDS;
    // the first sixty words on screen cover all sixty languages
    const free = [...Array(60).keys()].slice(TYPED);
    list.forEach((o) => { if (o.typed < 0 && free.length) { const near = free.reduce((a, b) => (Math.abs(this.words[b].w - o.w) < Math.abs(this.words[a].w - o.w) ? b : a)); free.splice(free.indexOf(near), 1); o.i = near; } });
    this.moonR = R;
    this.reveal = [];
    const rect = [], pos = [], m = [];
    for (const o of list) {
      const w = this.words[o.i], d = dist(o) / R;
      const at = o.typed >= 0 ? typeStart[o.typed] + TYPE_LEN[o.typed] : T.zoom - 0.05 + Math.pow(d, 0.8) * 1.25 + r() * 0.18;
      this.reveal.push(at);
      rect.push(...w.rect); pos.push(o.x, o.y, w.w, w.h); m.push(at, o.typed, w.rtl ? 1 : 0, r());
    }
    this.reveal.sort((a, b) => a - b);
    this.moon = this.instances([{ data: rect, size: 4 }, { data: pos, size: 4 }, { data: m, size: 4 }]);
  }

  buildWords() {
    const r = rng(31), rect = [], a = [], dim = [];
    const push = (b, ang, rho) => { const w = this.words[Math.floor(r() * 60)]; rect.push(...w.rect); a.push(b, ang, rho, r()); dim.push(w.w, w.h); };
    const shells = (b, list) => { for (const [n, rho] of list) { const o = r() * 7; for (let i = 0; i < n; i++) push(b, o + ((i + (r() - 0.5) * 0.7) / n) * Math.PI * 2, rho * (1 + (r() - 0.5) * 0.13)); } };
    const heart = (b, n) => { const rows = [[0.46, 1.0], [0.32, 0.7], [0.22, 0.42]]; let left = n; rows.forEach(([f, rho], k) => { const c = k === 2 ? left : Math.round(n * f); left -= c; for (let i = 0; i < c; i++) push(b, ((i + 0.5) / c) * Math.PI * 2, rho); }); };
    BURSTS.forEach((b, i) => {
      if (b.heart) heart(i, BURST_WORDS);
      else if (i === 0) shells(i, [[78, 0.92], [66, 0.70], [48, 0.48], [35, 0.27]]);
      else if (i === SCRIPTED - 1) shells(i, [[60, 0.95], [46, 0.72], [32, 0.48], [18, 0.26]]);
      else shells(i, [[52, 0.92], [42, 0.69], [28, 0.46], [15, 0.24]]);
    });
    for (let i = 0; i < EXTRA; i++) shells(GUEST + i, [[52, 0.92], [42, 0.69], [28, 0.46], [15, 0.24]]);
    this.word = this.instances([{ data: rect, size: 4 }, { data: a, size: 4 }, { data: dim, size: 2 }]);
    if (MOON_WORDS + BURST_WORDS * (SCRIPTED - 2) + FINAL_WORDS !== TOTAL) throw new Error('The wishes no longer add up');
  }

  buildStreaks() {
    const r = rng(99), a = [], b = [], c = [];
    const add = (kind, idx, ang, pow, t0, life, period, col, w) => { a.push(kind, idx, ang, pow); b.push(t0, life, period, r()); c.push(...col, w); };
    const gold = [1, 0.58, 0.20], pale = [1, 0.80, 0.52];
    for (let i = 0; i < 81; i++) { // comets fan out from behind the skyline in volleys, forever
      const x = ((i % 27) / 26) * 2 - 1, volley = Math.floor(i / 27);
      add(0, x, x * 0.55 + (r() - 0.5) * 0.12, 0.62 + r() * 0.62, T.explode + 0.15 + volley * 0.7 - Math.abs(x) * 0.12 + r() * 0.3, 1.2, 2.1, r() < 0.75 ? gold : pale, 1.9 + r() * 1.0);
    }
    BURSTS.forEach(({ c }, i) => {
      const last = i === SCRIPTED - 1, n = last ? 170 : i === 0 ? 190 : 46;
      for (let j = 0; j < n; j++) add(1, i, r() * Math.PI * 2, last || !i ? 0.5 + r() * 1.1 : 0.5 + r() * 0.62, r() * 0.05, last || !i ? 1.9 + r() : 1.3 + r() * 1.0, 0, c.map((v) => v * 0.8 + 0.2), last || !i ? 1.6 : 1.2);
    });
    SHELLS.forEach(({ style }, i) => this.shell(add, r, SCRIPTED + i, style));
    for (let i = GUEST; i < SH.NB; i++) this.shell(add, r, i, i % 2 ? 'crackle' : 'peony');
    for (let i = 1; i < SH.NB; i++) add(2, i, (r() - 0.5) * 0.12, 1, 0, FLIGHT, 0, pale, 1.5);
    for (let s = 0; s < 8; s++) for (let j = 0; j < 60; j++) add(3, s, r() * Math.PI * 2, 0.35 + r() * 0.65, T.final + 0.7 + s * 0.455, 1.35 + r() * 0.35, 3.64, pale, 1.15);
    this.streak = this.instances([{ data: a, size: 4 }, { data: b, size: 4 }, { data: c, size: 4 }]);
  }

  // One firework made of light. Each star: droop, trail in seconds, crackle, width.
  shell(add, r, slot, style) {
    const star = (ang, pow, life, [droop, trail, crackle], width, bends = 1) => { for (let j = 0; j < bends; j++) add(4, slot, ang, pow, 0, life, j * 10 + bends, [droop, trail, crackle], width); };
    const ball = (n, size, life, look, width) => { // stars spread evenly over a sphere, seen from the ground
      for (let i = 0; i < n; i++) { const z = 1 - (2 * (i + 0.5)) / n, q = Math.sqrt(1 - z * z), th = i * 2.39996 + r() * 0.25; star(Math.atan2(z, q * Math.cos(th)), Math.hypot(z, q * Math.cos(th)) * size * (0.96 + r() * 0.08), life * (0.85 + r() * 0.3), look, width); }
    };
    const hoop = (n, size, squash, life, look, width) => {
      const tilt = (r() - 0.5) * 1.6;
      for (let i = 0; i < n; i++) { const th = (i / n) * Math.PI * 2, x = Math.cos(th), y = Math.sin(th) * squash; star(Math.atan2(y, x) + tilt, Math.hypot(x, y) * size, life * (0.94 + r() * 0.12), look, width); }
    };
    if (style === 'peony') { ball(84, 1, 1.75, [0.17, 0.26, 0], 1.5); ball(30, 0.5, 1.5, [0.15, 0.18, 0], -1.3); }
    else if (style === 'crackle') ball(110, 0.98, 2.1, [0.14, 0.09, 1], 1.35);
    else if (style === 'ring') { hoop(46, 1, 0.42 + r() * 0.5, 1.7, [0.12, 0.24, 0], 1.6); ball(26, 0.36, 1.5, [0.12, 0.1, 0.8], 1.4); }
    else if (style === 'saturn') { ball(64, 0.62, 1.7, [0.15, 0.22, 0], 1.5); hoop(44, 1.12, 0.30, 1.75, [0.13, 0.20, 0], -1.5); }
    else if (style === 'willow') for (let i = 0; i < 46; i++) star((i / 46) * Math.PI * 2 + r() * 0.2, 0.45 + r() * 0.6, 2.7 + r() * 0.5, [0.46, 0.62, 0.35], 1.25, 4);
    else for (let i = 0; i < 15; i++) star(-Math.PI / 2 + ((i + 0.5) / 15 - 0.5) * Math.PI * 1.75, 0.72 + r() * 0.42, 2.1 + r() * 0.4, [0.40, 0.46, 0], 2.1, 4); // palm
  }

  // ----- layout: everything is measured in CSS pixels -----
  // Two pictures share the screen: the typing sits between the title and the code,
  // then both leave and the party gets everything down to the water.
  layout({ w, h, top, panelTop, foot, edge }) {
    this.view = { w, h, top, panelTop };
    const L = (this.L = {}), wide = w / h;
    L.typeZ = Math.min((w * 0.86) / 11.2, h * 0.075, 74, (panelTop - top) / (TYPED * LINE + 0.4)); // px per em while typing
    L.typeY = (top + panelTop) / 2;

    L.unit = clamp(Math.min(w * 1.15, h * 0.62), 220, 900);
    this.ground(L, w, h, foot, wide);
    L.sky0 = h * 0.02; L.sky = L.roof - L.sky0;
    L.R = Math.min(w * 0.275, L.sky * 0.31);
    L.spread = Math.min(w * 0.47, L.R * 4.2);
    L.moonR = Math.min(w * 0.205, L.sky * 0.25);
    const at = (b) => [w / 2 + b.x * L.spread * (wide < 1 ? 0.86 : 1), L.sky0 + L.sky * b.y];
    L.at = at;
    // "Happy New Year" over "2027", both cut from wishes: two lines on a tall screen, one on a wide one
    const lines = wide < 1 ? ['Happy', 'New Year'] : ['Happy New Year'], shape = artShape(lines, 'title');
    const room = L.roof - edge, th = Math.min(w * (wide < 1 ? 0.80 : 0.62) * shape, room * (wide < 1 ? 0.27 : 0.21)), tw = th / shape;
    L.title = [(w - tw) / 2, edge, tw, th];
    const under = edge + th + room * 0.045, left = L.roof - under, dh = Math.min((w * 0.93) / 3.32, left * 0.72), dw = dh * 3.32;
    L.digits = [(w - dw) / 2, under + (left - dh) * (wide < 1 ? 0.24 : 0.30), dw, dh];
    BURSTS.forEach((b, i) => {
      this.bursts.set([...at(b), T.explode + b.at, L.R * b.r], i * 4);
      this.colors.set([...b.c, b.heart ? 1 : 0], i * 4);
    });
    L.moonY = this.bursts[1];
    this.bursts[(SCRIPTED - 1) * 4 + 1] = L.digits[1] + dh / 2;
    this.clearGuests();
    const gl = this.gl, dpr = Math.min(window.devicePixelRatio || 1, 2);
    [this.digitTex, this.titleTex, this.cityTex].forEach((t) => t && gl.deleteTexture(t));
    const em = clamp(dh / 21, 4.6, 22), fine = (width) => Math.min(dpr * 3, 4096 / width); // three times sharper than the screen, for zooming in
    this.digitTex = this.texture(buildArt(this.sheet, ['2027'], 'digits', dw, dh, em, fine(dw)), gl.RGBA8, gl.RGBA, true);
    this.titleTex = this.texture(buildArt(this.sheet, lines, 'title', tw, th, em * 0.86, fine(tw)), gl.RGBA8, gl.RGBA, true);
    this.buildTown(w, L.cityH, dpr);
    this.resize();
  }
  // the lie of the land: waterline, height of the city, rooftops
  ground(L, w, h, foot, wide) {
    L.hz = Math.round(foot - clamp(h * 0.055, 12, 60));
    L.cityH = Math.min(wide < 1 ? h * 0.165 : h * 0.21, L.hz * 0.34);
    L.roof = L.hz - L.cityH * 0.72;
  }
  buildTown(w, h, dpr) { this.cityTex = this.texture(buildCity(w, h, dpr), this.gl.RGBA8, this.gl.RGBA, true); }
  paintSky(f) { const u = f.use(this.p.sky); f.tex(0, this.glow.t, u.u_glow); this.gl.uniform1f(u.u_sky, this.L.unit); this.gl.uniform1f(u.u_redGlow, f.party); f.full(); }
  paintCity(f) { const u = f.use(this.p.city), L = this.L; f.tex(0, this.cityTex, u.u_tex); this.gl.uniform4f(u.u_rect, 0, f.hz - L.cityH, f.w, L.cityH); this.gl.uniform1f(u.u_lit, f.party); f.quad(); }
  clearGuests() { for (let i = GUEST; i < SH.NB; i++) this.bursts[i * 4 + 3] = 0; }
  // Sharp enough for a phone, but never more pixels than a laptop's graphics can fill at full speed.
  dpr() { const { w, h } = this.view; return Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(3.0e6 / (w * h))); }
  resize() {
    const gl = this.gl, { w, h } = this.view, k = this.dpr() * this.quality;
    const W = Math.max(2, Math.round(w * k)), H = Math.max(2, Math.round(h * k));
    this.el.width = W; this.el.height = H;
    for (const t of this.targets || []) { gl.deleteTexture(t.t); gl.deleteFramebuffer(t.f); }
    this.targets = [this.target(W, H)];
    if (this.glow) { gl.deleteTexture(this.glow.t); gl.deleteFramebuffer(this.glow.f); }
    this.glow = this.target(Math.max(2, W >> 2), Math.max(2, H >> 2));
    for (let i = 1, a = W, b = H; i <= 6; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.targets.push(this.target(a, b)); }
  }
  setQuality(q) { this.quality = q; this.resize(); }

  // Draw the busiest moments once, unseen: the graphics driver prepares everything now instead of
  // stuttering when the moon bursts, and the time it takes tells us how sharp we can afford to be.
  warm() {
    const gl = this.gl, px = new Uint8Array(4);
    const time = (t) => { const a = performance.now(); this.render(t); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - a; };
    for (const t of [T.zoom + 1, T.explode + 0.4, T.final + 0.5]) if (time(t) > 400) break;
    const ms = Math.min(time(T.final - 0.3), time(T.final - 0.2));
    if (ms > 11) this.setQuality(clamp(Math.sqrt(11 / ms), 0.5, 1));
    this.render(0);
  }

  // A visitor's own firework: a rocket climbs from the city, then opens where they tapped.
  launch(x, y, t) {
    const i = GUEST + (this.extra++ % EXTRA), L = this.L;
    this.bursts.set([x, Math.min(y, L.hz - L.unit * 0.12), t + FLIGHT, L.R * (0.85 + Math.random() * 0.4)], i * 4);
    this.colors.set([...PALETTE[this.extra % PALETTE.length], 0], i * 4);
  }

  // The shells of light follow the script once, then keep going up for as long as anyone watches.
  schedule(t) {
    const L = this.L, again = T.final + 0.9;
    SHELLS.forEach((s, k) => {
      const off = again + (k / SHELLS.length) * LOOP, lap = Math.floor((t + FLIGHT + 0.05 - off) / LOOP), i = SCRIPTED + k;
      const b = lap < 0 ? s : encore(k, lap), at = lap < 0 ? T.explode + s.at : off + lap * LOOP;
      this.bursts.set([...L.at(b), at, L.R * b.r], i * 4);
      this.colors.set([...b.c, 0], i * 4);
    });
  }

  counts(t) {
    let n = 0;
    for (const at of this.reveal) if (t >= at) n++;
    return { langs: Math.min(60, n), n: Math.round(n + (TOTAL - n) * smooth(T.load, T.load + 0.95, t)) };
  }

  // ----- one frame -----
  render(t, zoom = { k: 1, x: 0, y: 0 }) {
    const gl = this.gl, { w, h, top } = this.view, L = this.L;
    this.schedule(t);
    // typing
    const typed = new Float32Array(TYPED); let line = 0, caret = null;
    for (let i = 0; i < TYPED; i++) {
      const u = (t - typeStart[i]) / TYPE_LEN[i], stops = this.words[i].stops;
      if (u > 0) { const k = Math.min(stops.length, Math.ceil(u * stops.length)); typed[i] = stops[k - 1]; }
      line += i ? smooth(typeStart[i] - 0.16, typeStart[i] + 0.16, t) : 0;
      if (t >= typeStart[i] - TYPE_GAP * 0.6 && t < T.zoom + 0.25) caret = i;
    }
    // camera
    const z = smooth(T.zoom, T.zoomEnd, t), zoomK = 1 - Math.pow(1 - z, 1.6);
    const z1 = L.moonR / this.moonR, ppe = Math.exp(Math.log(L.typeZ) * (1 - zoomK) + Math.log(z1) * zoomK);
    const focus = (line - 3) * LINE, clear = smooth(T.clear, T.clear + 0.75, t), my = (L.typeY - focus * ppe) * (1 - zoomK) + (L.typeY + (L.moonY - L.typeY) * clear) * zoomK;
    const squeeze = 1 - 0.16 * smooth(T.explode - 0.35, T.explode + 0.05, t);
    const moonA = 1 - smooth(T.explode, T.explode + 0.12, t);
    const cityIn = 1 - Math.pow(1 - smooth(T.clear + 0.2, T.clear + 0.95, t), 2);
    const drop = (1 - cityIn) * (h - L.hz + L.cityH + 40), hz = L.hz + drop;
    // light the bursts throw on the city and haze
    const amb = [0, 0, 0];
    for (let i = 0; i < SH.NB; i++) {
      const tau = t - this.bursts[i * 4 + 2]; if (tau < 0 || tau > 4 || !this.bursts[i * 4 + 3]) continue;
      const e = (Math.exp(-tau * 1.5) + 0.8 * Math.exp(-tau * 9)) * smooth(0, 0.1, tau) * (i === 0 || i === SCRIPTED - 1 ? 1.1 : i >= SCRIPTED && i < GUEST ? 0.28 : 0.55);
      for (let c = 0; c < 3; c++) amb[c] += this.colors[i * 4 + c] * e;
    }
    const glare = 1 / (1 + 0.55 * Math.max(...amb)); for (let c = 0; c < 3; c++) amb[c] *= glare; // many at once must not fog the sky
    const party = smooth(T.explode + 0.1, T.explode + 1.8, t);
    // the big ones shake the camera and send a ring through the air
    let punch = 0, ring = [0, 0, 0, 0];
    if (!this.calm) BURSTS.forEach((b, i) => {
      const tau = t - T.explode - b.at; if (tau < 0 || tau > 1.4) return;
      const big = i === 0 ? 1 : i === SCRIPTED - 1 ? 0.7 : b.heart ? 0.3 : 0.1;
      punch += big * Math.exp(-tau * 5) * smooth(0, 0.05, tau);
      if (big > 0.5) ring = [this.bursts[i * 4], this.bursts[i * 4 + 1], L.unit * 1.7 * (1 - Math.exp(-2.4 * tau)), big * L.unit * 0.05 * Math.exp(-3 * tau) * smooth(0, 0.08, tau)];
    });

    const use = (p) => {
      gl.useProgram(p.pr);
      if (p.u.u_res) gl.uniform2f(p.u.u_res, w, h);
      if (p.u.u_time) gl.uniform1f(p.u.u_time, t);
      if (p.u.u_b) gl.uniform4fv(p.u.u_b, this.bursts);
      if (p.u.u_bc) gl.uniform4fv(p.u.u_bc, this.colors);
      if (p.u.u_amb) gl.uniform3fv(p.u.u_amb, amb);
      if (p.u.u_hz) gl.uniform1f(p.u.u_hz, hz);
      if (p.u.u_unit) gl.uniform1f(p.u.u_unit, L.unit);
      return p.u;
    };
    const tex = (unit, t, loc) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, unit); };
    const quads = (o) => { gl.bindVertexArray(o.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, o.count); };
    const quad = (n = 1) => { gl.bindVertexArray(this.empty); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); };
    const full = () => { gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    const into = (o) => { gl.bindFramebuffer(gl.FRAMEBUFFER, o ? o.f : null); gl.viewport(0, 0, o ? o.w : this.el.width, o ? o.h : this.el.height); };

    const [scene, ...chain] = this.targets, f = { t, w, h, hz, party, amb, cityIn, use, tex, quad, full, into };
    into(this.glow); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    if (t > T.explode) { use(this.p.glow); quad(SH.NB * 3); }

    this.before?.(f);
    into(scene); gl.disable(gl.BLEND);
    { const s = this.el.width / w, k = zoom.k; gl.viewport(Math.round(zoom.x * s), Math.round((h - h * k - zoom.y) * s), Math.round(w * k * s), Math.round(h * k * s)); } // zooming redraws everything larger, so it stays sharp
    let u; this.paintSky(f);

    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    if (t > T.explode - 1) { u = use(this.p.streak); gl.uniform1f(u.u_spread, L.spread); quads(this.streak); }
    if (moonA > 0) {
      u = use(this.p.moon); tex(0, this.atlas, u.u_atlas);
      gl.uniform4f(u.u_moon, w / 2, my, ppe, squeeze); gl.uniform1fv(u.u_typed, typed);
      gl.uniform1f(u.u_gold, smooth(T.zoom + 0.7, T.zoomEnd, t)); gl.uniform1f(u.u_alpha, moonA); gl.uniform1f(u.u_top, top * (1 - clear) - 60 * clear);
      quads(this.moon);
    }
    if (t > T.explode) { u = use(this.p.word); tex(0, this.atlas, u.u_atlas); quads(this.word); }
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const [rect, art, at] of [[L.digits, this.digitTex, 0.12], [L.title, this.titleTex, 0.55]]) {
      const form = clamp((t - T.final - at) / 1.25);
      if (form > 0) { u = use(this.p.digits); tex(0, art, u.u_tex); gl.uniform4fv(u.u_rect, rect); gl.uniform1f(u.u_form, 1 - Math.pow(1 - form, 2.2)); quad(); }
    }
    if (cityIn > 0) this.paintCity(f);

    // bloom
    gl.disable(gl.BLEND);
    u = use(this.p.down); let src = scene;
    for (const d of chain) { into(d); tex(0, src.t, u.u_tex); gl.uniform2f(u.u_px, 1 / src.w, 1 / src.h); full(); src = d; }
    u = use(this.p.up); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = chain.length - 1; i > 0; i--) { into(chain[i - 1]); tex(0, chain[i].t, u.u_tex); gl.uniform2f(u.u_px, 1 / chain[i].w, 1 / chain[i].h); gl.uniform1f(u.u_gain, 0.62); full(); }

    gl.disable(gl.BLEND); into(null);
    u = use(this.p.out); tex(0, scene.t, u.u_scene); tex(1, chain[0].t, u.u_bloom); gl.uniform1f(u.u_fade, smooth(0, 0.25, t));
    gl.uniform3f(u.u_cam, punch * L.unit * 0.010 * Math.sin(t * 53), punch * L.unit * 0.010 * Math.cos(t * 41), 1 + 0.045 * punch); gl.uniform4fv(u.u_ring, ring);
    if (zoom.k > 1.001) { gl.uniform1f(u.u_hz, hz * zoom.k + zoom.y); gl.uniform1f(u.u_unit, L.unit * zoom.k); gl.uniform4f(u.u_ring, 0, 0, 0, 0); }
    full();
    gl.activeTexture(gl.TEXTURE0);

    // the caret is drawn by the page, on top of the canvas
    if (caret === null || t > T.zoom + 0.2) return null;
    const wd = this.words[caret], frac = typed[caret] || 0.18 / wd.w * 1.0, x = w / 2 + (wd.rtl ? 0.5 - frac : frac - 0.5) * wd.w * ppe;
    return { x, y: my + (caret - 3) * LINE * ppe, h: ppe * 1.25, a: 1 - smooth(T.zoom, T.zoom + 0.2, t) };
  }
}
