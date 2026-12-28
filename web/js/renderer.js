// RUBHYSANT — custom WebGL2 renderer for N-dimensional twisty puzzles.
// Projects D-dimensional sticker geometry through iterative perspective into
// 3D, then through an orbit camera. Supports 2D surfaces (plane / torus /
// Klein bottle), 3D cubes, 4D–6D solid hypercube stickers and 7D–10D
// billboard + skeleton mode.

import { PuzzleEngine, axisLetter } from './engine.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function hexToRgb(hex) {
  let h = String(hex || '#5ef2ff').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  if (Number.isNaN(n)) return [0.37, 0.95, 1.0];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aColor;
layout(location=2) in vec2 aUv;
layout(location=3) in float aShade;
layout(location=4) in float aMode;
uniform mat4 uMvp;
uniform float uPointScale;
uniform float uAlpha;
out vec3 vColor; out vec2 vUv; out float vShade; out float vMode;
void main() {
  gl_Position = uMvp * vec4(aPos, 1.0);
  gl_PointSize = clamp(uPointScale / max(gl_Position.w, 0.15), 1.0, 72.0);
  vColor = aColor; vUv = aUv; vShade = aShade; vMode = aMode;
}`;

const FS = `#version 300 es
precision highp float;
in vec3 vColor; in vec2 vUv; in float vShade; in float vMode;
uniform float uAlpha;
out vec4 outColor;
void main() {
  if (vMode < 0.5) {
    vec2 p = abs(vUv - 0.5) * 2.0;
    float r = 0.24;
    vec2 q = max(p - (1.0 - r), 0.0);
    float d = length(q) - r;
    float alpha = 1.0 - smoothstep(-0.025, 0.025, d);
    if (alpha < 0.02) discard;
    float edge = smoothstep(-0.22, 0.0, d);
    vec3 col = vColor * (0.5 + 0.5 * vShade);
    col = mix(col, col * 1.3 + 0.06, edge * 0.4);
    float sheen = smoothstep(0.85, 0.0, length(vUv - vec2(0.3, 0.24)));
    col += vec3(0.09) * sheen * vShade;
    outColor = vec4(col, alpha * uAlpha);
  } else if (vMode < 1.5) {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r = length(p);
    float alpha = smoothstep(1.0, 0.1, r);
    float core = smoothstep(0.5, 0.0, r);
    vec3 col = vColor * (0.55 + 0.45 * vShade) + vec3(0.32) * core;
    outColor = vec4(col, alpha * 0.95);
  } else if (vMode < 2.5) {
    outColor = vec4(vColor, vShade);
  } else {
    outColor = vec4(vColor * vShade, 1.0);
  }
}`;

function mat4Perspective(fov, aspect, near, far) {
  const f = 1 / Math.tan(fov / 2);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
}
function mat4LookAt(eye, target, up) {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  let zl = Math.hypot(zx, zy, zz) || 1; zx /= zl; zy /= zl; zz /= zl;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  let xl = Math.hypot(xx, xy, xz) || 1; xx /= xl; xy /= xl; xz /= xl;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  return new Float32Array([
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
    -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
    -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
    1,
  ]);
}
function mat4Mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
}

export class NdimRenderer {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.opts = opts;
    this.gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: false, powerPreference: 'high-performance' });
    this.ok = !!this.gl;
    this.engine = null;
    this.state = null;
    this.palette = [];
    this.skinColors = null;
    this.homeColors = null;
    this.geo = null;
    this.anim = null;
    this.lens = {};
    this.yaw = 0.62; this.pitch = 0.3; this.camDist = 5.6;
    this.autoRotate = opts.autoRotate ?? true;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.drag = null;
    this.lastT = performance.now();
    this.time = 0;
    this.fps = 60;
    this._frame = 0;
    this._onFrame = opts.onFrame || null;
    if (!this.ok) return;
    this._initGL();
    this._bind();
    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(canvas.parentElement || canvas);
    this.resize();
    this._loop = this._loop.bind(this);
    this.raf = requestAnimationFrame(this._loop);
  }

  _initGL() {
    const gl = this.gl;
    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) || 'shader error');
      return sh;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || 'link error');
    this.prog = prog;
    this.uMvp = gl.getUniformLocation(prog, 'uMvp');
    this.uPointScale = gl.getUniformLocation(prog, 'uPointScale');
    this.uAlpha = gl.getUniformLocation(prog, 'uAlpha');
    const mk = () => {
      const vao = gl.createVertexArray();
      const buf = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      const stride = 40;
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 24);
      gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 32);
      gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 1, gl.FLOAT, false, stride, 36);
      gl.bindVertexArray(null);
      return { vao, buf };
    };
    this.tri = mk(); this.line = mk(); this.point = mk();
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
  }

  _bind() {
    const c = this.canvas;
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture?.(e.pointerId);
      this.drag = { x: e.clientX, y: e.clientY, button: e.button, shift: e.shiftKey, id: e.pointerId };
    });
    c.addEventListener('pointermove', (e) => {
      if (!this.drag || this.drag.id !== e.pointerId) return;
      const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
      this.drag.x = e.clientX; this.drag.y = e.clientY;
      const D = this.engine?.dim ?? 3;
      const extra = this.drag.button === 2 || this.drag.shift;
      if (extra && D >= 4) {
        this._lensTouched = true;
        const k0 = `${0},${D - 1}`, k1 = `${1},${D - 1}`;
        this.lens[k0] = (this.lens[k0] || 0) + dx * 0.0085;
        this.lens[k1] = (this.lens[k1] || 0) + dy * 0.0085;
        this._emitLens();
      } else {
        this.yaw -= dx * 0.0075;
        this.pitch = clamp(this.pitch + dy * 0.0075, -1.45, 1.45);
      }
    });
    const end = (e) => { if (this.drag && this.drag.id === e.pointerId) this.drag = null; };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.camDist = clamp(this.camDist * (1 + e.deltaY * 0.0011), 2.4, 16);
    }, { passive: false });
  }

  _emitLens() { this.opts.onLens?.(this.lens); }

  resize() {
    if (!this.ok) return;
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(2, Math.round(rect.width * this.dpr));
    const h = Math.max(2, Math.round(rect.height * this.dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w; this.canvas.height = h;
    }
    this.gl.viewport(0, 0, w, h);
  }

  lensPlanes() {
    const D = this.engine?.dim ?? 3;
    if (D < 4) return [];
    const out = [];
    for (let i = 0; i < D - 1; i++) out.push([i, D - 1]);
    if (D >= 5) for (let i = 0; i < D - 2; i++) out.push([i, D - 2]);
    return out;
  }

  setPuzzle(def, palette, skinColors = null) {
    if (!this.ok) return;
    const engine = new PuzzleEngine(def);
    this.engine = engine;
    this.palette = palette || [];
    this.skinColors = skinColors && skinColors.length ? skinColors : null;
    this.state = engine.solvedState();
    this.anim = null;
    this.lens = {};
    const D = engine.dim;
    this._lensTouched = false;
    if (D >= 4) {
      const planes = this.lensPlanes();
      planes.forEach(([i, j]) => { this.lens[`${i},${j}`] = 0; });
    }
    if (engine.family === 'mosaic') {
      this.yaw = engine.topology === 'plane' ? 0 : 0.7;
      this.pitch = engine.topology === 'plane' ? 0 : 0.42;
      this.camDist = engine.topology === 'plane' ? 7.6 : engine.topology === 'torus' ? 7.0 : 7.2;
    } else if (D === 3) {
      this.yaw = 0.62; this.pitch = 0.34; this.camDist = 6.5;
    } else {
      this.yaw = 0.5; this.pitch = 0.28; this.camDist = 6.8 + (D - 4) * 0.3;
    }
    this._buildGeometry(def);
    this._buildColors();
    this._emitLens();
  }

  setSkin(skinColors) {
    this.skinColors = skinColors && skinColors.length ? skinColors : null;
    this._buildColors();
  }

  _buildColors() {
    const e = this.engine;
    const arr = this.skinColors?.length ? this.skinColors : this.palette;
    const rgb = arr.map(hexToRgb);
    const out = new Float32Array(e.stickerCount * 3);
    for (let h = 0; h < e.stickerCount; h++) {
      const fid = e.faceIdOfSticker(h);
      const c = rgb[fid % rgb.length] || [0.4, 0.9, 1];
      out[h * 3] = c[0]; out[h * 3 + 1] = c[1]; out[h * 3 + 2] = c[2];
    }
    this.homeColors = out;
  }

  _cellCenter(c, dim) { return (2 * c + 1 - dim) / dim; }

  _stickerCenter(e, i) {
    const a = e.axis[i], sd = e.side[i], p = e.coords[i];
    const c = new Array(e.dim);
    if (e.family === 'hypercube') {
      for (let j = 0; j < e.dim; j++) c[j] = j === a ? (sd === 1 ? 1 : -1) : this._cellCenter(p[j], e.dims[j]);
    } else {
      for (let j = 0; j < e.dim; j++) c[j] = this._cellCenter(p[j], e.dims[j]);
      c[a] += (sd === 1 ? 1 : -1) * (1 / e.dims[a]) * 0.93;
    }
    return c;
  }

  _buildGeometry(def) {
    const e = this.engine;
    const D = e.dim;
    if (e.family === 'mosaic') {
      this.geo = { mode: 'surface', corners: new Float32Array(e.stickerCount * 4 * 3) };
      for (let i = 0; i < e.stickerCount; i++) {
        const [x, y] = e.coords[i];
        const cs = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]];
        cs.forEach(([gx, gy], k) => {
          const p = this._surfacePoint(gx, gy);
          this.geo.corners.set(p, (i * 4 + k) * 3);
        });
      }
      this.triBuf = new Float32Array((e.stickerCount * 6 + 8) * 10);
      this.lineBuf = new Float32Array(8 * 10);
      this.pointBuf = new Float32Array(8 * 10);
      return;
    }
    const renderMode = def.render_mode || 'quads';
    if (renderMode === 'billboards') {
      const centers = new Float32Array(e.stickerCount * D);
      for (let i = 0; i < e.stickerCount; i++) centers.set(this._stickerCenter(e, i), i * D);
      // cubie grid skeleton edges
      const edges = [];
      const dims = e.dims;
      const total = dims.reduce((a, b) => a * b, 1);
      for (let idx = 0; idx < total; idx++) {
        const p = new Array(D); let rem = idx;
        for (let j = 0; j < D; j++) { p[j] = rem % dims[j]; rem = Math.floor(rem / dims[j]); }
        for (let a = 0; a < D; a++) {
          if (p[a] + 1 < dims[a]) {
            const q = p.slice(); q[a] += 1;
            const c1 = p.map((v, j) => this._cellCenter(v, dims[j]));
            const c2 = q.map((v, j) => this._cellCenter(v, dims[j]));
            edges.push(c1, c2);
          }
        }
      }
      const edgeArr = new Float32Array(edges.length * D);
      edges.forEach((pt, i) => edgeArr.set(pt, i * D));
      this.geo = { mode: 'billboards', centers, edges: edgeArr, edgeCount: edges.length / 2 };
      this.triBuf = new Float32Array(8 * 10);
      this.lineBuf = new Float32Array(Math.max(1, edges.length * 2) * 10);
      this.pointBuf = new Float32Array(e.stickerCount * 10);
      return;
    }
    // quads mode (D = 3..6, hypercube/cuboid/torus)
    const qps = this._quadsPerSticker(D);
    const quadCount = e.stickerCount * qps;
    const verts = new Float32Array(quadCount * 4 * D);
    const faceIds = new Uint16Array(quadCount);
    const h = new Array(D);
    for (let i = 0; i < e.stickerCount; i++) {
      const a = e.axis[i];
      const center = this._stickerCenter(e, i);
      const T = [];
      for (let j = 0; j < D; j++) if (j !== a) T.push(j);
      for (const t of T) h[t] = (1 / e.dims[t]) * 0.88;
      let q = 0;
      for (let ui = 0; ui < T.length; ui++) for (let vi = ui + 1; vi < T.length; vi++) {
        const u = T[ui], v = T[vi];
        const R = T.filter((t) => t !== u && t !== v);
        const combos = 1 << R.length;
        for (let mask = 0; mask < combos; mask++) {
          const base = center.slice();
          R.forEach((t, ri) => { base[t] += ((mask >> ri) & 1 ? 1 : -1) * h[t]; });
          const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
          const qIndex = i * qps + q;
          corners.forEach(([su, sv], ci) => {
            const pt = base.slice();
            pt[u] += su * h[u]; pt[v] += sv * h[v];
            verts.set(pt, (qIndex * 4 + ci) * D);
          });
          faceIds[qIndex] = e.faceIdOfSticker(i);
          q++;
        }
      }
    }
    this.geo = { mode: 'quads', qps, quadCount, verts, faceIds };
    const coreQuads = D === 3 && e.family === 'hypercube' ? 6 : 0;
    this.triBuf = new Float32Array((quadCount * 6 + coreQuads * 6) * 10);
    // skeleton edges for D>=4
    let edgeCount = 0;
    if (D >= 4) {
      const total = e.dims.reduce((a, b) => a * b, 1);
      for (let idx = 0; idx < total; idx++) {
        const p = new Array(D); let rem = idx;
        for (let j = 0; j < D; j++) { p[j] = rem % e.dims[j]; rem = Math.floor(rem / e.dims[j]); }
        for (let a = 0; a < D; a++) if (p[a] + 1 < e.dims[a]) edgeCount++;
      }
    }
    this.geo.edgeCount = edgeCount;
    this.lineBuf = new Float32Array(Math.max(1, edgeCount * 2) * 10);
    this.pointBuf = new Float32Array(8 * 10);
  }

  _quadsPerSticker(D) {
    const k = D - 1;
    return ((k * (k - 1)) / 2) * Math.pow(2, k - 2);
  }

  _surfacePoint(gx, gy) {
    const e = this.engine;
    const N = e.mosaicSize;
    if (e.topology === 'plane') {
      const S = 1.5;
      return [((gx / N) * 2 - 1) * S, ((gy / N) * 2 - 1) * S, 0];
    }
    if (e.topology === 'torus') {
      const u = (TAU * gx) / N, v = (TAU * gy) / N;
      const R = 1.12, r = 0.46;
      const rr = R + r * Math.cos(v);
      return [rr * Math.cos(u), rr * Math.sin(u), r * Math.sin(v)];
    }
    // Klein bottle figure-8 immersion
    const u = (TAU * gy) / N, v = (TAU * gx) / N;
    const a = 1.22;
    const rr = a + Math.cos(u / 2) * Math.sin(v) - Math.sin(u / 2) * Math.sin(2 * v);
    const S = 0.86;
    return [rr * Math.cos(u) * S, rr * Math.sin(u) * S, (Math.sin(u / 2) * Math.sin(v) + Math.cos(u / 2) * Math.sin(2 * v)) * S];
  }

  setState(state) {
    this.state = state;
    this.anim = null;
  }

  animateMove(move, prevState, newState, duration = 170) {
    const e = this.engine;
    const perm = e.permutation(move);
    const inv = new Uint32Array(perm.length);
    for (let i = 0; i < perm.length; i++) inv[perm[i]] = i;
    this.anim = { move, start: performance.now(), duration, inv, prevState, newState };
    this.state = newState;
  }

  _projParams() {
    const D = this.engine?.dim ?? 3;
    const dist = 3.1 + 0.25 * (D - 4);
    const f = 1.9 - 0.03 * (D - 4);
    const steps = Math.max(0, D - 3);
    const norm = D >= 4 ? Math.pow(dist / f, steps) * 0.62 : 1;
    return { dist, f, norm };
  }

  _project(v, planes, angles, out) {
    const D = this.engine.dim;
    const p = this._tmp || (this._tmp = new Float64Array(12));
    for (let j = 0; j < D; j++) p[j] = v[j];
    for (let k = 0; k < planes.length; k++) {
      const [i, j] = planes[k];
      const th = angles[k];
      const c = Math.cos(th), s = Math.sin(th);
      const xi = p[i], xj = p[j];
      p[i] = xi * c - xj * s;
      p[j] = xi * s + xj * c;
    }
    const { dist, f, norm } = this._projParams();
    for (let k = D - 1; k >= 3; k--) {
      const denom = Math.max(dist - p[k], 0.25);
      const sc = f / denom;
      for (let j = 0; j < k; j++) p[j] *= sc;
    }
    out[0] = p[0] * norm; out[1] = p[1] * norm; out[2] = p[2] * norm;
    return out;
  }

  _loop(now) {
    this.raf = requestAnimationFrame(this._loop);
    if (!this.ok || !this.engine) return;
    const dt = Math.min(0.05, (now - this.lastT) / 1000);
    this.lastT = now;
    this.time += dt;
    this._frame++;
    if (this.autoRotate && !this.drag) {
      const D = this.engine.dim;
      if (D >= 4) {
        if (!this._lensTouched) {
          const k0 = `${0},${D - 1}`, k1 = `${1},${D - 1}`;
          this.lens[k0] = Math.sin(this.time * 0.24) * 0.62;
          this.lens[k1] = Math.sin(this.time * 0.18 + 1.1) * 0.36;
          if (this._frame % 6 === 0) this._emitLens();
        }
      } else if (this.engine.family === 'mosaic' && this.engine.topology === 'plane') {
        // keep plane steady
      } else {
        this.yaw += dt * 0.14;
      }
    }
    this._render(now);
    if (this._onFrame && this._frame % 12 === 0) this._onFrame({ fps: Math.round(1 / Math.max(dt, 0.001)) });
  }

  _render(now) {
    const gl = this.gl;
    const e = this.engine;
    const D = e.dim;
    const W = this.canvas.width, H = this.canvas.height;
    gl.viewport(0, 0, W, H);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const aspect = W / Math.max(1, H);
    const eye = [this.camDist * Math.cos(this.pitch) * Math.sin(this.yaw), this.camDist * Math.sin(this.pitch), this.camDist * Math.cos(this.pitch) * Math.cos(this.yaw)];
    const proj = mat4Perspective((42 * Math.PI) / 180, aspect, 0.1, 120);
    const view = mat4LookAt(eye, [0, 0, 0], [0, 1, 0]);
    const mvp = mat4Mul(proj, view);
    gl.useProgram(this.prog);
    gl.uniformMatrix4fv(this.uMvp, false, mvp);
    gl.uniform1f(this.uPointScale, 46 * this.dpr * (this.camDist / 6.2));
    gl.uniform1f(this.uAlpha, D >= 4 ? 0.66 : 1.0);

    const planes = this.lensPlanes();
    const angles = planes.map(([i, j]) => this.lens[`${i},${j}`] || 0);
    const light = [0.42, 0.78, 0.62];
    const ll = Math.hypot(...light); light[0] /= ll; light[1] /= ll; light[2] /= ll;
    const state = this.state;
    const colors = this.homeColors;
    const anim = this.anim;
    let t = 1;
    if (anim) {
      t = clamp((now - anim.start) / anim.duration, 0, 1);
      if (t >= 1) { this.anim = null; }
    }
    const ease = t < 1 ? 1 - Math.pow(1 - t, 3) : 1;
    const mode = this.geo.mode;
    const tmp = [0, 0, 0], tmp2 = [0, 0, 0], tmp3 = [0, 0, 0], tmp4 = [0, 0, 0];

    if (mode === 'quads') {
      const { qps, quadCount, verts } = this.geo;
      const buf = this.triBuf;
      let o = 0;
      const isAnim = !!anim && anim.move.kind === 'slice';
      const [pb, pc] = isAnim ? anim.move.plane : [0, 0];
      const theta = isAnim ? (ease * anim.move.dir * Math.PI) / 2 : 0;
      const ct = Math.cos(theta), st = Math.sin(theta);
      const vtx = new Float64Array(D);
      const rot = (src, off) => {
        for (let j = 0; j < D; j++) vtx[j] = src[off + j];
        if (isAnim) {
          const xb = vtx[pb], xc = vtx[pc];
          vtx[pb] = xb * ct - xc * st;
          vtx[pc] = xb * st + xc * ct;
        }
        this._project(vtx, planes, angles, tmp);
        return tmp;
      };
      for (let q = 0; q < quadCount; q++) {
        const sticker = Math.floor(q / qps);
        const local = q % qps;
        const prev = isAnim ? anim.inv[sticker] : sticker;
        const base = (prev * qps + local) * 4 * D;
        const p0 = rot(verts, base);
        const x0 = p0[0], y0 = p0[1], z0 = p0[2];
        const p1 = rot(verts, base + D);
        const x1 = p1[0], y1 = p1[1], z1 = p1[2];
        const p2 = rot(verts, base + 2 * D);
        const x2 = p2[0], y2 = p2[1], z2 = p2[2];
        const p3 = rot(verts, base + 3 * D);
        const x3 = p3[0], y3 = p3[1], z3 = p3[2];
        // normal from projected quad
        const ax = x1 - x0, ay = y1 - y0, az = z1 - z0;
        const bx = x3 - x0, by = y3 - y0, bz = z3 - z0;
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
        const shade = 0.42 + 0.58 * Math.abs(nx * light[0] + ny * light[1] + nz * light[2]);
        const home = state[sticker];
        const r = colors[home * 3], g = colors[home * 3 + 1], b = colors[home * 3 + 2];
        const put = (x, y, z, u, v) => {
          buf[o++] = x; buf[o++] = y; buf[o++] = z;
          buf[o++] = r; buf[o++] = g; buf[o++] = b;
          buf[o++] = u; buf[o++] = v;
          buf[o++] = shade; buf[o++] = 0;
        };
        put(x0, y0, z0, 0, 0); put(x1, y1, z1, 1, 0); put(x2, y2, z2, 1, 1);
        put(x0, y0, z0, 0, 0); put(x2, y2, z2, 1, 1); put(x3, y3, z3, 0, 1);
      }
      // dark core cube for 3D cubes
      if (D === 3 && e.family === 'hypercube') {
        const s = 0.975;
        const faces = [
          [[-s, -s, -s], [-s, -s, s], [-s, s, s], [-s, s, -s]],
          [[s, -s, -s], [s, s, -s], [s, s, s], [s, -s, s]],
          [[-s, -s, -s], [-s, s, -s], [s, s, -s], [s, -s, -s]],
          [[-s, -s, s], [s, -s, s], [s, s, s], [-s, s, s]],
          [[-s, -s, -s], [s, -s, -s], [s, -s, s], [-s, -s, s]],
          [[-s, s, -s], [-s, s, s], [s, s, s], [s, s, -s]],
        ];
        for (const f of faces) {
          const pts = f.map((v) => this._project(v, planes, angles, [0, 0, 0]));
          const order = [0, 1, 2, 0, 2, 3];
          for (const k of order) {
            buf[o++] = pts[k][0]; buf[o++] = pts[k][1]; buf[o++] = pts[k][2];
            buf[o++] = 0.02; buf[o++] = 0.025; buf[o++] = 0.05;
            buf[o++] = 0; buf[o++] = 0; buf[o++] = 1; buf[o++] = 3;
          }
        }
      }
      this._drawArray(this.tri, gl.TRIANGLES, buf, o, D < 4);
      // skeleton lines for D>=4
      if (D >= 4 && this.geo.edgeCount > 0) {
        const lb = this.lineBuf; let lo = 0;
        const dims = e.dims; const total = dims.reduce((a, b) => a * b, 1);
        for (let idx = 0; idx < total; idx++) {
          const p = new Array(D); let rem = idx;
          for (let j = 0; j < D; j++) { p[j] = rem % dims[j]; rem = Math.floor(rem / dims[j]); }
          for (let a = 0; a < D; a++) if (p[a] + 1 < dims[a]) {
            const q = p.slice(); q[a] += 1;
            const c1 = p.map((v, j) => this._cellCenter(v, dims[j]));
            const c2 = q.map((v, j) => this._cellCenter(v, dims[j]));
            const a1 = this._project(c1, planes, angles, [0, 0, 0]);
            const a2 = this._project(c2, planes, angles, [0, 0, 0]);
            for (const pt of [a1, a2]) {
              lb[lo++] = pt[0]; lb[lo++] = pt[1]; lb[lo++] = pt[2];
              lb[lo++] = 0.55; lb[lo++] = 0.68; lb[lo++] = 1.0;
              lb[lo++] = 0; lb[lo++] = 0; lb[lo++] = 0.2; lb[lo++] = 2;
            }
          }
        }
        gl.disable(gl.DEPTH_TEST);
        this._drawArray(this.line, gl.LINES, lb, lo, false);
        gl.enable(gl.DEPTH_TEST);
      }
    } else if (mode === 'billboards') {
      const { centers, edges, edgeCount } = this.geo;
      // skeleton
      const lb = this.lineBuf; let lo = 0;
      const vtx = new Float64Array(D);
      for (let k = 0; k < edgeCount * 2; k++) {
        for (let j = 0; j < D; j++) vtx[j] = edges[k * D + j];
        const pt = this._project(vtx, planes, angles, [0, 0, 0]);
        lb[lo++] = pt[0]; lb[lo++] = pt[1]; lb[lo++] = pt[2];
        lb[lo++] = 0.5; lb[lo++] = 0.66; lb[lo++] = 1.0;
        lb[lo++] = 0; lb[lo++] = 0; lb[lo++] = 0.17; lb[lo++] = 2;
      }
      this._drawArray(this.line, gl.LINES, lb, lo, false);
      // points
      const pb = this.pointBuf; let po = 0;
      const isAnim = !!anim && anim.move.kind === 'slice';
      const [mb, mc] = isAnim ? anim.move.plane : [0, 0];
      const theta = isAnim ? (ease * anim.move.dir * Math.PI) / 2 : 0;
      const ct = Math.cos(theta), st = Math.sin(theta);
      for (let i = 0; i < e.stickerCount; i++) {
        const prev = isAnim ? anim.inv[i] : i;
        for (let j = 0; j < D; j++) vtx[j] = centers[prev * D + j];
        if (isAnim) {
          const xb = vtx[mb], xc = vtx[mc];
          vtx[mb] = xb * ct - xc * st;
          vtx[mc] = xb * st + xc * ct;
        }
        const pt = this._project(vtx, planes, angles, [0, 0, 0]);
        const home = state[i];
        pb[po++] = pt[0]; pb[po++] = pt[1]; pb[po++] = pt[2];
        pb[po++] = colors[home * 3]; pb[po++] = colors[home * 3 + 1]; pb[po++] = colors[home * 3 + 2];
        pb[po++] = 0; pb[po++] = 0; pb[po++] = 1; pb[po++] = 1;
      }
      this._drawArray(this.point, gl.POINTS, pb, po, false);
    } else {
      // mosaic surface
      const { corners } = this.geo;
      const buf = this.triBuf; let o = 0;
      const isAnim = !!anim && anim.move.kind === 'block';
      const N = e.mosaicSize;
      const bx = isAnim ? anim.move.x + 0.5 : 0, by = isAnim ? anim.move.y + 0.5 : 0;
      const theta = isAnim ? (ease * anim.move.dir * Math.PI) / 2 : 0;
      const ct = Math.cos(theta), st = Math.sin(theta);
      const pts = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
      for (let i = 0; i < e.stickerCount; i++) {
        const prev = isAnim ? anim.inv[i] : i;
        const [px, py] = e.coords[prev];
        const cs = [[px, py], [px + 1, py], [px + 1, py + 1], [px, py + 1]];
        for (let k = 0; k < 4; k++) {
          let [gx, gy] = cs[k];
          if (isAnim) {
            const dx = gx - bx, dy = gy - by;
            gx = bx + dx * ct - dy * st;
            gy = by + dx * st + dy * ct;
          }
          const p = this._surfacePoint(gx, gy);
          pts[k][0] = p[0]; pts[k][1] = p[1]; pts[k][2] = p[2];
        }
        const [x0, y0, z0] = pts[0], [x1, y1, z1] = pts[1], [x2, y2, z2] = pts[2], [x3, y3, z3] = pts[3];
        const ax = x1 - x0, ay = y1 - y0, az = z1 - z0;
        const bx2 = x3 - x0, by2 = y3 - y0, bz2 = z3 - z0;
        let nx = ay * bz2 - az * by2, ny = az * bx2 - ax * bz2, nz = ax * by2 - ay * bx2;
        const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
        const shade = 0.5 + 0.5 * Math.abs(nx * light[0] + ny * light[1] + nz * light[2]);
        const home = state[i];
        const r = colors[home * 3], g = colors[home * 3 + 1], b = colors[home * 3 + 2];
        const put = (x, y, z, u, v) => {
          buf[o++] = x; buf[o++] = y; buf[o++] = z;
          buf[o++] = r; buf[o++] = g; buf[o++] = b;
          buf[o++] = u; buf[o++] = v; buf[o++] = shade; buf[o++] = 0;
        };
        put(x0, y0, z0, 0, 0); put(x1, y1, z1, 1, 0); put(x2, y2, z2, 1, 1);
        put(x0, y0, z0, 0, 0); put(x2, y2, z2, 1, 1); put(x3, y3, z3, 0, 1);
      }
      this._drawArray(this.tri, gl.TRIANGLES, buf, o);
    }
  }

  _drawArray(target, mode, data, floats, depthWrite = true) {
    if (floats <= 0) return;
    const gl = this.gl;
    gl.bindVertexArray(target.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, target.buf);
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, floats), gl.DYNAMIC_DRAW);
    gl.depthMask(depthWrite);
    gl.drawArrays(mode, 0, floats / 10);
    gl.depthMask(true);
    gl.bindVertexArray(null);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this._ro?.disconnect();
  }
}
