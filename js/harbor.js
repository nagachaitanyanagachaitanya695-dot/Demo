// The next look: a city modelled in Blender, lit by the fireworks, under clouds and over moving water.
// It wraps the Scene, so everything else (wishes, lettering, zoom, timing) is shared.
import * as HS from './harbor-shaders.js';
import { T, smooth, clamp } from './timeline.js';
import wide from '../assets/harbor.webp';
import tall from '../assets/harbor-tall.webp';

const SPAN = 6.4, TALL = 2.6667, METRES = 430, LAMPS = [-620, 0, 620]; // picture width in heights; where the three lights stood

export const harbor = (Scene) => class extends Scene {
  static async open(el) {
    const narrow = innerWidth / innerHeight < 0.9, img = new Image(); img.src = narrow ? tall : wide;
    const [scene] = await Promise.all([super.open(el), img.decode()]);
    scene.plate = { img, span: narrow ? TALL : SPAN }; scene.lean = 0; scene.leanTo = 0;
    addEventListener('pointermove', (e) => { scene.leanTo = (e.clientX / innerWidth) * 2 - 1; }, { passive: true });
    return scene;
  }
  dress() {
    const v = 'v_uv', full = `#version 300 es\nprecision highp float;\nout vec2 ${v};\nvoid main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); ${v}=p; gl_Position=vec4(p*2.-1.,0.,1.); }`;
    Object.assign(this.p, { sky: this.program(full, HS.SKY_FS), cloud: this.program(full, HS.CLOUD_FS), town: this.program(HS.TOWN_VS, HS.TOWN_FS), out: this.program(full, HS.OUT_FS) });
  }
  ground(L, w, h, foot, tallness) {
    L.hz = Math.round(foot - clamp(h * 0.125, 26, 130));
    L.cityH = Math.max(Math.min(tallness < 1 ? h * 0.27 : h * 0.36, L.hz * 0.46), w / (this.plate.span * 0.985));
    L.roof = L.hz - L.cityH * 0.55;
  }
  buildTown() { if (!this.town) this.town = this.texture(this.plate.img, this.gl.RGBA8, this.gl.RGBA, true); }
  resize() { super.resize(); const g = this.glow; if (this.cloud) { this.gl.deleteTexture(this.cloud.t); this.gl.deleteFramebuffer(this.cloud.f); } this.cloud = this.target(g.w, g.h); }

  // Every open firework is a lamp: the strongest six light the clouds, all of them light the buildings.
  before(f) {
    const { gl, L } = this, all = [], from = new Float32Array(9);
    const reachIn = smooth(T.explode, T.explode + 0.1, f.t);
    for (let i = 0; i < this.bursts.length / 4; i++) {
      const [x, y, at, R] = this.bursts.subarray(i * 4, i * 4 + 4), tau = f.t - at; if (tau < 0 || tau > 3.6 || !R) continue;
      const power = (1.25 * Math.exp(-tau * 1.7) + 1.5 * Math.exp(-tau * 8)) * Math.min(1, tau / 0.08) * (R / L.R) * (i === 0 ? 1.5 : 1) * reachIn, c = this.colors.subarray(i * 4, i * 4 + 3);
      all.push({ x, y, R, power, c });
      const m = ((x - f.w / 2) / L.cityH) * METRES, near = 1 / (1 + Math.pow((L.hz - y) / (L.cityH * 2.6), 2));
      LAMPS.forEach((lx, k) => { const share = clamp(1 - Math.abs(clamp(m, -620, 620) - lx) / 620); for (let q = 0; q < 3; q++) from[k * 3 + q] += (c[q] * 0.85 + 0.15) * power * near * share; });
    }
    const top = Math.max(...from, 1.6) / 1.6; this.from = from.map((v) => v / top); // a crowded sky brightens the city, never bleaches it
    all.sort((a, b) => b.power * b.R - a.power * a.R);
    const l = new Float32Array(24), lc = new Float32Array(18), sum = all.slice(0, 6).reduce((n, a) => n + a.power, 0), soft = 1 / (1 + sum * 0.16);
    all.slice(0, 6).forEach((a, i) => { l.set([a.x, a.y, a.R, a.power * soft], i * 4); lc.set(a.c, i * 3); });
    gl.disable(gl.BLEND); f.into(this.cloud);
    const u = f.use(this.p.cloud); gl.uniform4fv(u.u_l, l); gl.uniform3fv(u.u_lc, lc); gl.uniform1f(u.u_party, f.party); gl.uniform1f(u.u_hz, L.hz); f.full();
  }
  paintSky(f) { const u = f.use(this.p.sky); f.tex(0, this.glow.t, u.u_glow); f.tex(1, this.cloud.t, u.u_cloud); f.full(); }
  paintCity(f) {
    const { gl, L } = this, u = f.use(this.p.town), { img, span } = this.plate;
    this.lean += (this.leanTo - this.lean) * 0.04;
    const drift = this.calm ? 0 : Math.sin(f.t * 0.21) * 0.6 + this.lean * 0.7, away = 1 - f.cityIn;
    f.tex(0, this.town, u.u_tex); gl.uniform4f(u.u_rect, f.w / 2 - away * L.cityH * 0.3, f.hz, L.cityH, 1 + away * 0.35);
    gl.uniform2f(u.u_size, img.naturalWidth, img.naturalHeight / 3); gl.uniform1f(u.u_span, span); gl.uniform1f(u.u_pan, drift * 0.022 + away * 0.10);
    gl.uniform1f(u.u_party, f.party); gl.uniform3fv(u.u_from, this.from); f.quad();
  }
};
