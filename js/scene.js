import * as SH from './shaders.js';
import { WISHES } from './wishes.js';
import { buildAtlas, buildDigits, buildCity, LINE } from './textures.js';
import { T, BURSTS, PALETTE, MOON_WORDS, BURST_WORDS, FINAL_WORDS, clamp, smooth, rng } from './timeline.js';

const SCRIPTED = BURSTS.length, EXTRA = SH.NB - SCRIPTED, TYPED = 7;
const TYPE_LEN = [0.72, 0.60, 0.48, 0.46, 0.44, 0.42, 0.42], TYPE_GAP = 0.12;
const typeStart = TYPE_LEN.map((_, i) => T.type + TYPE_LEN.slice(0, i).reduce((a, b) => a + b + TYPE_GAP, 0));

export class Scene {
  constructor(el) {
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
    this.empty = gl.createVertexArray();
    const atlas = buildAtlas(gl.getParameter(gl.MAX_TEXTURE_SIZE));
    this.words = atlas.words;
    this.atlas = this.texture(atlas.canvas, gl.R8, gl.RED, true);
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
      const at = o.typed >= 0 ? typeStart[o.typed] + TYPE_LEN[o.typed] : T.zoom - 0.05 + Math.pow(d, 0.8) * 1.75 + r() * 0.22;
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
    for (let i = 0; i < EXTRA; i++) shells(SCRIPTED + i, [[52, 0.92], [42, 0.69], [28, 0.46], [15, 0.24]]);
    this.word = this.instances([{ data: rect, size: 4 }, { data: a, size: 4 }, { data: dim, size: 2 }]);
    this.total = MOON_WORDS + BURST_WORDS * (SCRIPTED - 2) + FINAL_WORDS;
  }

  buildStreaks() {
    const r = rng(99), a = [], b = [], c = [];
    const add = (kind, idx, ang, pow, t0, life, period, col, w) => { a.push(kind, idx, ang, pow); b.push(t0, life, period, r()); c.push(...col, w); };
    const gold = [1, 0.58, 0.20], pale = [1, 0.80, 0.52];
    for (let i = 0; i < 52; i++) { // comets fan out from behind the skyline in volleys, forever
      const x = ((i % 26) / 25) * 2 - 1;
      add(0, x, x * 0.55 + (r() - 0.5) * 0.12, 0.60 + r() * 0.56, T.explode + 0.35 + (i < 26 ? 0 : 1.15) + Math.abs(x) * -0.12 + r() * 0.35, 1.3, 2.3, r() < 0.75 ? gold : pale, 1.9 + r() * 1.0);
    }
    for (let i = 0; i < SH.NB; i++) {
      const col = i < SCRIPTED ? BURSTS[i].c : pale, last = i === SCRIPTED - 1, n = last ? 150 : i === 0 ? 90 : 46;
      for (let j = 0; j < n; j++) add(1, i, r() * Math.PI * 2, last ? 0.5 + r() * 1.0 : 0.5 + r() * 0.62, r() * 0.05, last ? 2.2 + r() : 1.4 + r() * 1.1, 0, col.map((v) => v * 0.8 + 0.2), last ? 1.6 : 1.2);
      if (i > 0) add(2, i, (r() - 0.5) * 0.12, 1, 0, 0.62, 0, pale, 1.5);
    }
    for (let s = 0; s < 8; s++) for (let j = 0; j < 70; j++) add(3, s, r() * Math.PI * 2, 0.35 + r() * 0.65, T.final + 0.7 + s * 0.455, 1.35 + r() * 0.35, 3.64, pale, 1.15);
    this.streak = this.instances([{ data: a, size: 4 }, { data: b, size: 4 }, { data: c, size: 4 }]);
  }

  // ----- layout: everything is measured in CSS pixels -----
  layout({ w, h, top, panelTop }) {
    this.view = { w, h, top, panelTop };
    const L = (this.L = {}), wide = w / h;
    L.hz = Math.round(panelTop - clamp(h * 0.035, 14, 40));
    L.unit = clamp(Math.min(w * 1.15, h * 0.62), 220, 900);
    L.cityH = Math.min(wide < 1 ? h * 0.165 : h * 0.21, (L.hz - top) * 0.40);
    const roof = L.hz - L.cityH * 0.72, sky = roof - top;
    L.sky = sky; L.roof = roof;
    L.R = Math.min(w * 0.255, sky * 0.40);
    L.spread = Math.min(w * 0.5, L.R * 4.5);
    L.moonR = Math.min(w * 0.16, sky * 0.27);
    L.moonY = top + sky * 0.46;
    L.typeZ = Math.min((w * 0.86) / 11.2, h * 0.075, 74);          // px per em while typing
    L.typeY = top + (L.hz - top) * 0.46;
    const dh = Math.min((w * 0.93) / 3.32, sky * 0.62), dw = dh * 3.32;
    L.digits = [(w - dw) / 2, top + sky * 0.43 - dh / 2, dw, dh];
    BURSTS.forEach((b, i) => {
      this.bursts.set([w / 2 + b.x * L.spread * (1 - 0.18 * (wide < 1)), top + sky * (b.y * 0.92 + 0.02), T.explode + b.at, L.R * b.r], i * 4);
      this.colors.set([...b.c, b.heart ? 1 : 0], i * 4);
    });
    this.bursts.set([w / 2, L.moonY], 0);
    this.bursts[(SCRIPTED - 1) * 4 + 1] = L.digits[1] + dh / 2;
    for (let i = SCRIPTED; i < SH.NB; i++) this.bursts[i * 4 + 3] = 0;
    const gl = this.gl, dpr = this.dpr();
    [this.digitTex, this.cityTex].forEach((t) => t && gl.deleteTexture(t));
    this.digitTex = this.texture(buildDigits(dw, dh, dpr), gl.RGBA8, gl.RGBA, true);
    this.cityTex = this.texture(buildCity(w, L.cityH, dpr), gl.RGBA8, gl.RGBA, true);
    this.resize();
  }
  dpr() { return Math.min(window.devicePixelRatio || 1, 2); }
  resize() {
    const gl = this.gl, { w, h } = this.view, k = this.dpr() * this.quality;
    const W = Math.max(2, Math.round(w * k)), H = Math.max(2, Math.round(h * k));
    this.el.width = W; this.el.height = H;
    for (const t of this.targets || []) { gl.deleteTexture(t.t); gl.deleteFramebuffer(t.f); }
    this.targets = [this.target(W, H)];
    for (let i = 1, a = W, b = H; i <= 6; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.targets.push(this.target(a, b)); }
  }
  setQuality(q) { this.quality = q; this.resize(); }

  // A visitor's own firework: a rocket climbs from the city, then opens where they tapped.
  launch(x, y, t) {
    const i = SCRIPTED + (this.extra++ % EXTRA), L = this.L;
    this.bursts.set([x, Math.min(y, L.hz - L.unit * 0.12), t + 0.62, L.R * (0.85 + Math.random() * 0.4)], i * 4);
    this.colors.set([...PALETTE[this.extra % PALETTE.length], 0], i * 4);
  }

  counts(t) {
    let n = 0;
    for (const at of this.reveal) if (t >= at) n++;
    const langs = Math.min(60, n);
    BURSTS.forEach((b, i) => { if (i) n += Math.round((i === SCRIPTED - 1 ? FINAL_WORDS : BURST_WORDS) * smooth(0, 0.28, t - T.explode - b.at)); });
    return { langs, n };
  }

  // ----- one frame -----
  render(t) {
    const gl = this.gl, { w, h, top } = this.view, L = this.L;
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
    const focus = (line - 3) * LINE, my = (L.typeY - focus * ppe) * (1 - zoomK) + L.moonY * zoomK;
    const squeeze = 1 - 0.16 * smooth(T.explode - 0.35, T.explode + 0.05, t);
    const moonA = 1 - smooth(T.explode, T.explode + 0.12, t);
    const cityIn = 1 - Math.pow(1 - smooth(T.zoom + 0.5, T.zoomEnd + 0.1, t), 2);
    const drop = (1 - cityIn) * (h - L.hz + L.cityH + 40), hz = L.hz + drop;
    // light the bursts throw on the city and haze
    const amb = [0, 0, 0];
    for (let i = 0; i < SH.NB; i++) {
      const tau = t - this.bursts[i * 4 + 2]; if (tau < 0 || tau > 4 || !this.bursts[i * 4 + 3]) continue;
      const e = (Math.exp(-tau * 1.5) + 0.8 * Math.exp(-tau * 9)) * smooth(0, 0.1, tau) * (i === 0 || i === SCRIPTED - 1 ? 1.1 : 0.7);
      for (let c = 0; c < 3; c++) amb[c] += this.colors[i * 4 + c] * e;
    }
    const party = smooth(T.explode + 0.2, T.explode + 2.4, t);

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

    const [scene, ...chain] = this.targets;
    into(scene); gl.disable(gl.BLEND);
    let u = use(this.p.sky); gl.uniform1f(u.u_sky, L.unit); gl.uniform1f(u.u_redGlow, party); full();

    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    if (t > T.explode) { use(this.p.glow); quad(SH.NB * 3); }
    if (t > T.explode - 1) { u = use(this.p.streak); gl.uniform1f(u.u_spread, L.spread); quads(this.streak); }
    if (moonA > 0) {
      u = use(this.p.moon); tex(0, this.atlas, u.u_atlas);
      gl.uniform4f(u.u_moon, w / 2, my, ppe, squeeze); gl.uniform1fv(u.u_typed, typed);
      gl.uniform1f(u.u_gold, smooth(T.zoom + 0.7, T.zoomEnd, t)); gl.uniform1f(u.u_alpha, moonA); gl.uniform1f(u.u_top, top);
      quads(this.moon);
    }
    if (t > T.explode) { u = use(this.p.word); tex(0, this.atlas, u.u_atlas); quads(this.word); }
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const form = clamp((t - T.final - 0.12) / 1.25);
    if (form > 0) { u = use(this.p.digits); tex(0, this.digitTex, u.u_tex); gl.uniform4fv(u.u_rect, L.digits); gl.uniform1f(u.u_form, 1 - Math.pow(1 - form, 2.2)); quad(); }
    if (cityIn > 0) { u = use(this.p.city); tex(0, this.cityTex, u.u_tex); gl.uniform4f(u.u_rect, 0, hz - L.cityH, w, L.cityH); gl.uniform1f(u.u_lit, party); quad(); }

    // bloom
    gl.disable(gl.BLEND);
    u = use(this.p.down); let src = scene;
    for (const d of chain) { into(d); tex(0, src.t, u.u_tex); gl.uniform2f(u.u_px, 1 / src.w, 1 / src.h); full(); src = d; }
    u = use(this.p.up); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = chain.length - 1; i > 0; i--) { into(chain[i - 1]); tex(0, chain[i].t, u.u_tex); gl.uniform2f(u.u_px, 1 / chain[i].w, 1 / chain[i].h); gl.uniform1f(u.u_gain, 0.62); full(); }

    gl.disable(gl.BLEND); into(null);
    u = use(this.p.out); tex(0, scene.t, u.u_scene); tex(1, chain[0].t, u.u_bloom); gl.uniform1f(u.u_fade, smooth(0, 0.4, t)); full();
    gl.activeTexture(gl.TEXTURE0);

    // the caret is drawn by the page, on top of the canvas
    if (caret === null || t > T.zoom + 0.2) return null;
    const wd = this.words[caret], frac = typed[caret] || 0.18 / wd.w * 1.0, x = w / 2 + (wd.rtl ? 0.5 - frac : frac - 0.5) * wd.w * ppe;
    return { x, y: my + (caret - 3) * LINE * ppe, h: ppe * 1.25, a: 1 - smooth(T.zoom, T.zoom + 0.2, t) };
  }
}
