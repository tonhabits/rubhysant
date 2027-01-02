// RUBHYSANT — custom WebGL2 renderer for N-dimensional twisty puzzles.
// Projects D-dimensional sticker geometry through iterative perspective into
// 3D, then through an orbit camera. Supports 2D surfaces (plane / torus /
// Klein bottle), 3D cubes, 4D–6D solid hypercube stickers and 7D–10D
// billboard + skeleton mode.
//
// Performance notes: all per-frame buffers, matrices and scratch vectors are
// preallocated; geometry (including 4D+ skeleton edges) is built once per
// puzzle; GPU buffers are reused with bufferSubData; projection parameters
// are cached; adaptive DPR keeps frame time smooth on weaker GPUs.

import { PuzzleEngine, axisLetter } from './engine.js';
import { COLORBLIND_PALETTE } from './settings.js';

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
    float edge = smoothstep(-0.20, 0.0, d);
    float bevel = smoothstep(-0.14, -0.02, d);
    vec3 col = vColor * (0.42 + 0.58 * vShade);
    col *= 1.0 - 0.30 * bevel;
    float lip = smoothstep(-0.20, -0.10, d) * (1.0 - smoothstep(-0.08, 0.0, d));
    col += vec3(0.16) * lip * max(0.0, 1.0 - abs(vUv.x - 0.5) - abs(vUv.y - 0.5));
    col = mix(col, col * 1.22 + 0.04, edge * 0.35);
    float sheen = smoothstep(0.85, 0.0, length(vUv - vec2(0.3, 0.24)));
    col += vec3(0.10) * sheen * vShade;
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

function mat4Perspective(out, fov, aspect, near, far) {
  const f = 1 / Math.tan(fov / 2);
  const nf = 1 / (near - far);
  out[0] = f / aspect; out[1] = 0; out[2] = 0; out[3] = 0;
  out[4] = 0; out[5] = f; out[6] = 0; out[7] = 0;
  out[8] = 0; out[9] = 0; out[10] = (far + near) * nf; out[11] = -1;
  out[12] = 0; out[13] = 0; out[14] = 2 * far * near * nf; out[15] = 0;
  return out;
}
function mat4LookAt(out, eye, target, up) {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  let zl = Math.hypot(zx, zy, zz) || 1; zx /= zl; zy /= zl; zz /= zl;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  let xl = Math.hypot(xx, xy, xz) || 1; xx /= xl; xy /= xl; xz /= xl;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
  out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
  out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
  out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  out[15] = 1;
  return out;
}
function mat4Mul(out, a, b) {
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    out[c * 4 + r] = s;
  }
  return out;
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
    this.queue = [];
    this.dragTurnState = null;
    this.hover = null;
    this._hoverInfo = null;
    this.lens = {};
    this.yaw = 0.62; this.pitch = 0.3; this.roll = 0; this.camDist = 5.6;
    this.velYaw = 0; this.velPitch = 0;
    this.autoRotate = opts.autoRotate ?? true;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.drag = null;
    this.lastT = performance.now();
    this.time = 0;
    this.fps = 60;
    this._frame = 0;
    this._onFrame = opts.onFrame || null;
    this._autoScale = 1;
    this._fpsAvg = 60;
    this._fpsCheck = 0;
    this.animMs = 150; this.easing = 'cubic'; this.inertia = 0.9; this.sensitivity = 1;
    this.autoRotateSpeed = 1; this.dragTurn = true; this.quality = 'auto'; this.dprCap = 2;
    this.fov = 42; this.wireframe = true; this.alpha4d = 0.66; this.colorblind = false;
    this.reducedMotion = false; this.wheelZoom = true; this.invertDrag = false;
    this._projM = new Float32Array(16);
    this._viewM = new Float32Array(16);
    this._mvp = new Float32Array(16);
    this._lastMvp = new Float32Array(16);
    this._eye = [0, 0, 0];
    this._up = [0, 1, 0];
    this._tmp = new Float64Array(12);
    this._vtx = new Float64Array(12);
    this._q0 = new Float64Array(3); this._q1 = new Float64Array(3);
    this._q2 = new Float64Array(3); this._q3 = new Float64Array(3);
    this._pp = { dist: 3.1, f: 1.9, norm: 1 };
    this._planes = [];
    this._angles = [];
    this._light = [0.42, 0.78, 0.62];
    const ll = Math.hypot(...this._light);
    this._light[0] /= ll; this._light[1] /= ll; this._light[2] /= ll;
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
      return { vao, buf, cap: 0 };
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
      this.velYaw = 0; this.velPitch = 0;
      const drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, button: e.button, shift: e.shiftKey, id: e.pointerId, t: performance.now(), mode: 'orbit', hit: null, info: null, angle: 0 };
      if (this.dragTurn && e.button === 0 && !e.shiftKey && !e.ctrlKey && !e.altKey && this.engine?.family === 'hypercube' && this.engine.dim >= 3) {
        const hit = this._pickSticker(e);
        const info = hit ? this._turnInfo(hit) : null;
        if (info) {
          drag.mode = 'face'; drag.hit = hit; drag.info = info;
          this.anim = null; this.queue.length = 0;
          this.dragTurnState = null;
          this._setHover(hit, info, false, 0);
        }
      }
      this.drag = drag;
    });
    c.addEventListener('pointermove', (e) => {
      const drag = this.drag;
      if (!drag || drag.id !== e.pointerId) {
        if (!drag) this._hoverAt(e);
        return;
      }
      if (drag.mode === 'done') return;
      if (drag.mode === 'face') {
        const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
        if (Math.hypot(dx, dy) < 3) { drag.angle = 0; this.dragTurnState = null; return; }
        if (this.engine.dim >= 4) {
          const next = this._turnInfo(drag.hit, { dx, dy });
          if (next) drag.info = next;
        }
        const info = drag.info;
        const ang = this._dragAngle(info, dx, dy);
        drag.angle = ang;
        if (Math.abs(ang) > 0.015) {
          this.dragTurnState = { move: info.move, angle: ang, mask: info.mask, axis: info.axis, fixedVal: info.fixedVal };
          this._publishHover(info, true, ang);
        } else {
          this.dragTurnState = null;
        }
        return;
      }
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY;
      const now = performance.now();
      const dt = Math.max(4, now - drag.t) / 1000;
      drag.t = now;
      const D = this.engine?.dim ?? 3;
      const extra = drag.button === 2 || drag.shift;
      if (extra && D >= 4) {
        this._lensTouched = true;
        const k0 = `${0},${D - 1}`, k1 = `${1},${D - 1}`;
        this.lens[k0] = (this.lens[k0] || 0) + dx * 0.0085 * this.sensitivity;
        this.lens[k1] = (this.lens[k1] || 0) + dy * 0.0085 * this.sensitivity;
        this._emitLens();
      } else {
        const k = 0.0075 * this.sensitivity * (this.invertDrag ? -1 : 1);
        const dYaw = -dx * k;
        const dPitch = dy * k;
        this.yaw += dYaw;
        this.pitch = clamp(this.pitch + dPitch, -1.45, 1.45);
        this.velYaw = clamp(0.65 * this.velYaw + 0.35 * (dYaw / dt), -9, 9);
        this.velPitch = clamp(0.65 * this.velPitch + 0.35 * (dPitch / dt), -9, 9);
      }
    });
    const end = (e) => {
      if (!this.drag || this.drag.id !== e.pointerId) return;
      const drag = this.drag;
      this.drag = null;
      if (drag.mode === 'face') {
        this.dragTurnState = null;
        const info = drag.info;
        const quarter = Math.round((drag.angle || 0) / (Math.PI / 2));
        if (info && quarter !== 0) {
          const mv = { kind: 'slice', plane: info.plane.slice(), dir: quarter > 0 ? 1 : -1, fixed: [[info.axis, info.fixedVal]] };
          this._publishHover(info, false, 0);
          this.opts.onFaceTurn?.(mv, { fromAngle: drag.angle });
        } else {
          this._hoverAt(e);
        }
        return;
      }
      if (drag.mode !== 'orbit' || this.inertia <= 0.01) { this.velYaw = 0; this.velPitch = 0; }
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('pointerleave', () => { if (!this.drag) this._clearHover(); });
    c.addEventListener('wheel', (e) => {
      if (!this.wheelZoom) return;
      e.preventDefault();
      this.camDist = clamp(this.camDist * (1 + e.deltaY * 0.0011), 2.4, 16);
    }, { passive: false });
  }

  _emitLens() { this.opts.onLens?.(this.lens); }

  applySettings(s) {
    if (!s) return;
    const p = s.physics || {}, v = s.visuals || {}, c = s.controls || {};
    this.animMs = clamp(Number(p.animMs ?? 150), 0, 1000);
    this.easing = p.easing || 'cubic';
    this.inertia = clamp(Number(p.inertia ?? 0.9), 0, 0.98);
    this.sensitivity = clamp(Number(p.sensitivity ?? 1), 0.2, 3);
    this.autoRotateSpeed = clamp(Number(p.autoRotateSpeed ?? 1), 0, 4);
    this.dragTurn = p.dragTurn !== false;
    this.quality = v.quality || 'auto';
    this.dprCap = clamp(Number(v.dprCap ?? 2), 1, 3);
    this.fov = clamp(Number(v.fov ?? 42), 25, 80);
    this.wireframe = v.wireframe !== false;
    this.alpha4d = clamp(Number(v.alpha4d ?? 0.66), 0.1, 1);
    this.colorblind = !!v.colorblind;
    this.reducedMotion = !!v.reducedMotion;
    this.wheelZoom = c.wheelZoom !== false;
    this.invertDrag = !!c.invertDrag;
    if (this.reducedMotion) this.autoRotate = false;
    const target = this._targetDpr();
    if (this.ok && Math.abs(target - this.dpr) > 0.01) {
      this.dpr = target;
      this.resize();
    }
    if (this.engine) this._buildColors();
  }

  _targetDpr() {
    const base = Math.min(window.devicePixelRatio || 1, this.dprCap);
    if (this.quality === 'performance') return Math.min(base, 1);
    if (this.quality === 'balanced') return Math.min(base, 1.25);
    if (this.quality === 'high') return base;
    return Math.max(0.6, base * this._autoScale);
  }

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

  _defaultCameraPose() {
    const e = this.engine;
    if (!e) return { yaw: 0.62, pitch: 0.3, camDist: 5.6 };
    if (e.family === 'mosaic') {
      return {
        yaw: e.topology === 'plane' ? 0 : 0.7,
        pitch: e.topology === 'plane' ? 0 : 0.42,
        camDist: e.topology === 'plane' ? 7.6 : e.topology === 'torus' ? 7.0 : 7.2,
      };
    }
    if (e.dim === 3) return { yaw: 0.62, pitch: 0.34, camDist: 6.5 };
    return { yaw: 0.5, pitch: 0.28, camDist: 6.8 + (e.dim - 4) * 0.3 };
  }
  resetCamera() {
    const pose = this._defaultCameraPose();
    this.yaw = pose.yaw; this.pitch = pose.pitch; this.camDist = pose.camDist;
    this.roll = 0; this.velYaw = 0; this.velPitch = 0;
    this._publishView();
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
    try { this.engine?.dispose?.(); } catch { /* ignore */ }
    const engine = new PuzzleEngine(def);
    this.engine = engine;
    this.palette = palette || [];
    this.skinColors = skinColors && skinColors.length ? skinColors : null;
    this.state = engine.solvedState();
    this.anim = null;
    this.queue.length = 0;
    this.dragTurnState = null;
    this.hover = null;
    if (this.canvas?.dataset) this.canvas.dataset.queue = '0';
    this._hoverInfo = null;
    this.lens = {};
    const D = engine.dim;
    this._lensTouched = false;
    if (D >= 4) {
      const planes = this.lensPlanes();
      planes.forEach(([i, j]) => { this.lens[`${i},${j}`] = 0; });
    }
    this.resetCamera();
    this._pp = this._projParams();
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
    if (!e) return;
    const arr = this.colorblind ? COLORBLIND_PALETTE : (this.skinColors?.length ? this.skinColors : this.palette);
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

  _buildEdges(e) {
    const D = e.dim;
    const dims = e.dims;
    const total = dims.reduce((a, b) => a * b, 1);
    let edgeCount = 0;
    for (let idx = 0; idx < total; idx++) {
      const p = new Array(D); let rem = idx;
      for (let j = 0; j < D; j++) { p[j] = rem % dims[j]; rem = Math.floor(rem / dims[j]); }
      for (let a = 0; a < D; a++) if (p[a] + 1 < dims[a]) edgeCount++;
    }
    const arr = new Float32Array(edgeCount * 2 * D);
    let o = 0;
    for (let idx = 0; idx < total; idx++) {
      const p = new Array(D); let rem = idx;
      for (let j = 0; j < D; j++) { p[j] = rem % dims[j]; rem = Math.floor(rem / dims[j]); }
      for (let a = 0; a < D; a++) if (p[a] + 1 < dims[a]) {
        for (let j = 0; j < D; j++) arr[o++] = this._cellCenter(p[j], dims[j]);
        for (let j = 0; j < D; j++) arr[o++] = this._cellCenter(p[j] + (j === a ? 1 : 0), dims[j]);
      }
    }
    return { edges: arr, edgeCount };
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
      const { edges, edgeCount } = this._buildEdges(e);
      this.geo = { mode: 'billboards', centers, edges, edgeCount };
      this.triBuf = new Float32Array(8 * 10);
      this.lineBuf = new Float32Array(Math.max(1, edgeCount * 2) * 10);
      this.pointBuf = new Float32Array(e.stickerCount * 10);
      return;
    }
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
    let edges = null, edgeCount = 0;
    if (D >= 4) {
      const built = this._buildEdges(e);
      edges = built.edges; edgeCount = built.edgeCount;
    }
    this.geo = { mode: 'quads', qps, quadCount, verts, faceIds, edges, edgeCount };
    const coreQuads = D === 3 && e.family === 'hypercube' ? 6 : 0;
    this.triBuf = new Float32Array((quadCount * 6 + coreQuads * 6) * 10);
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
    const u = (TAU * gy) / N, v = (TAU * gx) / N;
    const a = 1.22;
    const rr = a + Math.cos(u / 2) * Math.sin(v) - Math.sin(u / 2) * Math.sin(2 * v);
    const S = 0.86;
    return [rr * Math.cos(u) * S, rr * Math.sin(u) * S, (Math.sin(u / 2) * Math.sin(v) + Math.cos(u / 2) * Math.sin(2 * v)) * S];
  }

  setState(state) {
    this.state = state;
    this.anim = null;
    this.queue.length = 0;
    this.dragTurnState = null;
    this._syncQueue();
    this._clearHover();
  }

  _syncQueue() {
    if (this.canvas?.dataset) this.canvas.dataset.queue = String((this.anim ? 1 : 0) + this.queue.length);
  }

  _maskForMove(mv, e) {
    const mask = new Uint8Array(e.stickerCount);
    if (mv.kind === 'slice') {
      const fixed = mv.fixed ?? [];
      for (let i = 0; i < e.stickerCount; i++) {
        let ok = true;
        for (const [a, v] of fixed) if (e.coords[i][a] !== v) { ok = false; break; }
        if (ok) mask[i] = 1;
      }
      return mask;
    }
    if (mv.kind === 'block' && e.family === 'mosaic') {
      const N = e.mosaicSize;
      const norm = (xx, yy) => {
        if (e.topology === 'plane') return [xx, yy];
        if (e.topology === 'torus') return [((xx % N) + N) % N, ((yy % N) + N) % N];
        while (yy < 0) { yy += N; xx = N - 1 - xx; }
        while (yy >= N) { yy -= N; xx = N - 1 - xx; }
        return [((xx % N) + N) % N, yy];
      };
      const cells = new Set([norm(mv.x, mv.y), norm(mv.x + 1, mv.y), norm(mv.x + 1, mv.y + 1), norm(mv.x, mv.y + 1)].map(([x, y]) => `${x},${y}`));
      for (let i = 0; i < e.stickerCount; i++) if (cells.has(`${e.coords[i][0]},${e.coords[i][1]}`)) mask[i] = 1;
      return mask;
    }
    return null;
  }

  animateMove(moveOrMoves, prevState, newState, duration = null, opts = {}) {
    const e = this.engine;
    if (!e) return;
    const moves = Array.isArray(moveOrMoves) ? moveOrMoves : [moveOrMoves];
    const dur = duration ?? (this.reducedMotion ? 0 : this.animMs);
    if (!moves.length || dur <= 0) {
      this.anim = null;
      this.queue.length = 0;
      this.state = newState;
      return;
    }
    const states = [prevState];
    let s = prevState;
    for (let k = 0; k < moves.length; k++) {
      if (k === moves.length - 1) { states.push(newState); break; }
      s = e.applyMove(s, moves[k]);
      states.push(s);
    }
    const invs = moves.map((mv) => {
      const perm = e.permutation(mv);
      const inv = new Uint32Array(perm.length);
      for (let i = 0; i < perm.length; i++) inv[perm[i]] = i;
      return inv;
    });
    const masks = moves.map((mv) => this._maskForMove(mv, e));
    const item = { moves, states, invs, masks, start: performance.now(), duration: dur, startAngle: opts.fromAngle || 0 };
    this.state = newState;
    if (this.anim) {
      this.queue.push(item);
      if (this.queue.length > 12) this.queue.shift();
      this._syncQueue();
      return;
    }
    this.anim = item;
    this._syncQueue();
  }

  _ease(t) {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    switch (this.easing) {
      case 'linear': return t;
      case 'quint': return 1 - Math.pow(1 - t, 5);
      case 'back': {
        const c1 = 1.70158, c3 = c1 + 1;
        return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
      }
      default: return 1 - Math.pow(1 - t, 3);
    }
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
    const p = this._tmp;
    for (let j = 0; j < D; j++) p[j] = v[j];
    for (let k = 0; k < planes.length; k++) {
      const [i, j] = planes[k];
      const th = angles[k];
      const c = Math.cos(th), s = Math.sin(th);
      const xi = p[i], xj = p[j];
      p[i] = xi * c - xj * s;
      p[j] = xi * s + xj * c;
    }
    const { dist, f, norm } = this._pp;
    for (let k = D - 1; k >= 3; k--) {
      const denom = Math.max(dist - p[k], 0.25);
      const sc = f / denom;
      for (let j = 0; j < k; j++) p[j] *= sc;
    }
    out[0] = p[0] * norm; out[1] = p[1] * norm; out[2] = p[2] * norm;
    return out;
  }

  rotateView(axis, dir = 1) {
    if (axis === 0) this.pitch = clamp(this.pitch + dir * 0.35, -1.45, 1.45);
    else if (axis === 1) this.yaw += dir * 0.35;
    else this.roll += dir * 0.35;
    this._publishView();
  }

  // The board's pose is state a player (and a test) can be told about: the camera
  // roll is what the view buttons and X/Y/Z change, and on 4D+ it is the only way
  // to see the projection turn around the view axis. Publishing it on the canvas
  // costs one attribute write per control move, not per frame.
  _publishView() {
    if (!this.canvas || !this.canvas.dataset) return;
    this.canvas.dataset.pitch = this.pitch.toFixed(3);
    this.canvas.dataset.yaw = this.yaw.toFixed(3);
    this.canvas.dataset.roll = this.roll.toFixed(3);
  }

  zoom(factor) {
    this.camDist = clamp(this.camDist * factor, 2.4, 16);
  }

  _pickSticker(e) {
    const eng = this.engine;
    if (!eng || eng.family !== 'hypercube' || eng.dim < 3) return null;
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const px = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const py = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    const mvp = this._lastMvp;
    const eye = this._eye;
    const out = this._pickTmp || (this._pickTmp = new Float64Array(3));
    let best = null, bestD = Infinity, bestDepth = Infinity;
    const minSide = Math.min(rect.width, rect.height);
    const limit = minSide * (eng.dim === 3 ? 0.24 : 0.18);
    for (let i = 0; i < eng.stickerCount; i++) {
      const a = eng.axis[i], sd = eng.side[i];
      if (eng.dim === 3) {
        const nx = a === 0 ? (sd === 1 ? 1 : -1) : 0;
        const ny = a === 1 ? (sd === 1 ? 1 : -1) : 0;
        const nz = a === 2 ? (sd === 1 ? 1 : -1) : 0;
        if (nx * eye[0] + ny * eye[1] + nz * eye[2] <= 0.02) continue;
      }
      const c = this._stickerCenter(eng, i);
      this._project(c, this._planes, this._angles, out);
      const x = out[0], y = out[1], z = out[2];
      const w = mvp[3] * x + mvp[7] * y + mvp[11] * z + mvp[15];
      if (w <= 0.01) continue;
      const sx = (mvp[0] * x + mvp[4] * y + mvp[8] * z + mvp[12]) / w;
      const sy = (mvp[1] * x + mvp[5] * y + mvp[9] * z + mvp[13]) / w;
      const dx = (sx - px) * rect.width * 0.5, dy = (sy - py) * rect.height * 0.5;
      const d = dx * dx + dy * dy;
      if (d > limit * limit) continue;
      const depth = Math.hypot(x - eye[0], y - eye[1], z - eye[2]);
      // On 4D+ the board is translucent and projected stickers overlap; prefer
      // the sticker nearest the camera when two centres sit almost on top of
      // each other, while keeping screen distance the primary signal.
      const near = eng.dim >= 4 ? 4 : 0;
      if (d < bestD - near || (Math.abs(d - bestD) <= near && depth < bestDepth)) {
        bestD = d; bestDepth = depth; best = { i, a, sd, p: eng.coords[i] };
      }
    }
    if (!best) return null;
    return best;
  }

  _turnInfo(hit, dragVec = null) {
    const eng = this.engine;
    if (!eng || !hit) return null;
    const a = hit.a, sd = hit.sd;
    const candidates = [];
    if (eng.dim === 3) {
      const others = [0, 1, 2].filter((x) => x !== a);
      if (eng.dims[others[0]] !== eng.dims[others[1]]) return null;
      candidates.push([others[0], others[1]]);
    } else {
      const others = [];
      for (let j = 0; j < eng.dim; j++) if (j !== a) others.push(j);
      for (let i = 0; i < others.length; i++) for (let j = i + 1; j < others.length; j++) {
        const b = others[i], c = others[j];
        if (eng.dims[b] === eng.dims[c]) candidates.push([b, c]);
      }
      if (!candidates.length) return null;
      const def = eng.defaultPlaneForFace(a);
      candidates.sort((p, q) => {
        const pd = p[0] === def[0] && p[1] === def[1] ? 0 : 1;
        const qd = q[0] === def[0] && q[1] === def[1] ? 0 : 1;
        return pd - qd;
      });
    }
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const mvp = this._lastMvp;
    const out = this._pickTmp2 || (this._pickTmp2 = new Float64Array(3));
    const center = this._stickerCenter(eng, hit.i);
    const projectToPx = (v) => {
      this._project(v, this._planes, this._angles, out);
      const w = mvp[3] * out[0] + mvp[7] * out[1] + mvp[11] * out[2] + mvp[15];
      if (w <= 0.001) return null;
      const sx = (mvp[0] * out[0] + mvp[4] * out[1] + mvp[8] * out[2] + mvp[12]) / w;
      const sy = (mvp[1] * out[0] + mvp[5] * out[1] + mvp[9] * out[2] + mvp[13]) / w;
      return [(sx * rect.width) / 2, (sy * rect.height) / 2];
    };
    const c0 = projectToPx(center);
    if (!c0) return null;
    const fixedVal = sd === 1 ? eng.dims[a] - 1 : 0;
    const delta = 0.06;
    const cs = Math.cos(delta), sn = Math.sin(delta);
    const dragLen = dragVec ? Math.hypot(dragVec.dx, dragVec.dy) : 0;
    const minMag = Math.min(rect.width, rect.height) * 0.006;
    const def = eng.dim === 3 ? candidates[0] : eng.defaultPlaneForFace(a);
    const projected = [];
    for (const [b, c] of candidates) {
      const probe = center.slice();
      if (Math.hypot(probe[b], probe[c]) < 0.18) probe[b] += 0.3;
      const q0 = projectToPx(probe);
      if (!q0) continue;
      const xb = probe[b], xc = probe[c];
      const pRot = probe.slice();
      pRot[b] = xb * cs - xc * sn;
      pRot[c] = xb * sn + xc * cs;
      const q1 = projectToPx(pRot);
      if (!q1) continue;
      const tdx = q1[0] - q0[0], tdy = q1[1] - q0[1];
      const mag = Math.hypot(tdx, tdy);
      if (mag < 1e-5) continue;
      const align = dragLen > 1e-6
        ? Math.abs((dragVec.dx * tdx + (-dragVec.dy) * tdy) / (dragLen * mag))
        : 0;
      projected.push({ b, c, tdx, tdy, mag, align });
    }
    if (!projected.length) return null;
    let pool = projected;
    if (dragLen > 1e-6) {
      const big = projected.filter((p) => p.mag >= minMag);
      if (big.length) pool = big;
    }
    let chosen = null;
    if (dragLen > 1e-6) {
      for (const p of pool) {
        if (!chosen || p.align > chosen.align + 1e-6 || (Math.abs(p.align - chosen.align) <= 1e-6 && p.mag > chosen.mag)) chosen = p;
      }
    } else {
      chosen = pool.find((p) => p.b === def[0] && p.c === def[1] && p.mag >= minMag) || null;
      if (!chosen) for (const p of pool) if (!chosen || p.mag > chosen.mag) chosen = p;
    }
    const [b, c] = [chosen.b, chosen.c];
    const move = { kind: 'slice', plane: [b, c], dir: 1, fixed: [[a, fixedVal]] };
    try { eng.permutation(move); } catch { return null; }
    const best = {
      hit, axis: a, fixedVal, plane: [b, c], move,
      tangent: { dx: chosen.tdx, dy: chosen.tdy, delta },
      screen: { x: c0[0] + rect.width / 2, y: rect.height / 2 - c0[1], angleDeg: Math.atan2(-chosen.tdy, chosen.tdx) * 180 / Math.PI },
    };
    const mask = new Uint8Array(eng.stickerCount);
    for (let i = 0; i < eng.stickerCount; i++) if (eng.coords[i][a] === fixedVal) mask[i] = 1;
    best.mask = mask;
    return best;
  }

  _dragAngle(info, dx, dy) {
    const tg = info.tangent;
    const mag2 = tg.dx * tg.dx + tg.dy * tg.dy;
    if (mag2 < 1e-8) return 0;
    const dot = dx * tg.dx + (-dy) * tg.dy;
    return clamp((dot / mag2) * tg.delta, -Math.PI / 2, Math.PI / 2);
  }

  _hoverAt(e) {
    if (!this.dragTurn || this.engine?.family !== 'hypercube' || this.engine.dim < 3) return;
    const hit = this._pickSticker(e);
    if (!hit) { this._clearHover(); return; }
    if (this.hover && this.hover.i === hit.i && this.hover.a === hit.a && this.hover.sd === hit.sd) return;
    const info = this._turnInfo(hit);
    if (!info) { this._clearHover(); return; }
    this._setHover(hit, info, false, 0);
  }

  _setHover(hit, info, dragging, angle) {
    this.hover = hit;
    this._hoverInfo = info;
    this._publishHover(info, dragging, angle);
  }

  _clearHover() {
    if (!this.hover && !this._hoverInfo) return;
    this.hover = null;
    this._hoverInfo = null;
    if (this.canvas) {
      this.canvas.style.cursor = '';
      if (this.canvas.dataset) { delete this.canvas.dataset.hoverLayer; delete this.canvas.dataset.hoverSticker; }
    }
    this.opts.onHover?.(null);
  }

  _publishHover(info, dragging, angle) {
    if (!info) { this.opts.onHover?.(null); return; }
    const layer = `${info.axis}:${info.fixedVal}`;
    const baseFace = this.engine.faceLabel(info.axis, info.hit.sd);
    const face = this.engine.dim >= 4
      ? baseFace + '(' + axisLetter(info.plane[0]) + axisLetter(info.plane[1]) + ')'
      : baseFace;
    if (this.canvas.dataset) {
      this.canvas.dataset.hoverLayer = layer;
      this.canvas.dataset.hoverSticker = String(info.hit.i);
    }
    this.canvas.style.cursor = dragging ? 'grabbing' : 'pointer';
    this.opts.onHover?.({
      sticker: info.hit.i, axis: info.axis, side: info.hit.sd, fixedVal: info.fixedVal,
      face, layer,
      x: info.screen.x, y: info.screen.y, angleDeg: info.screen.angleDeg,
      dragging: !!dragging, angle: angle || 0,
    });
  }

  _loop(now) {
    this.raf = requestAnimationFrame(this._loop);
    if (!this.ok || !this.engine) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastT) / 1000));
    this.lastT = now;
    this.time += dt;
    this._frame++;
    this._fpsAvg = this._fpsAvg * 0.92 + (1 / dt) * 0.08;
    if (!this.drag) {
      if (Math.abs(this.velYaw) > 0.002 || Math.abs(this.velPitch) > 0.002) {
        this.yaw += this.velYaw * dt;
        this.pitch = clamp(this.pitch + this.velPitch * dt, -1.45, 1.45);
        const decay = Math.pow(this.inertia, dt * 60);
        this.velYaw *= decay;
        this.velPitch *= decay;
      }
      if (this.autoRotate && !this.reducedMotion) {
        const D = this.engine.dim;
        if (D >= 4) {
          if (!this._lensTouched) {
            const k0 = `${0},${D - 1}`, k1 = `${1},${D - 1}`;
            this.lens[k0] = Math.sin(this.time * 0.24 * this.autoRotateSpeed) * 0.62;
            this.lens[k1] = Math.sin(this.time * 0.18 * this.autoRotateSpeed + 1.1) * 0.36;
            if (this._frame % 6 === 0) this._emitLens();
          }
        } else if (this.engine.family === 'mosaic' && this.engine.topology === 'plane') {
          // keep plane steady
        } else {
          this.yaw += dt * 0.14 * this.autoRotateSpeed;
        }
      }
    }
    this._render(now);
    if (this.quality === 'auto' && this._frame % 45 === 0) {
      const fps = this._fpsAvg;
      let next = this._autoScale;
      if (fps < 44) next = Math.max(0.6, this._autoScale * 0.86);
      else if (fps > 57) next = Math.min(1, this._autoScale * 1.06);
      if (Math.abs(next - this._autoScale) > 0.03) {
        this._autoScale = next;
        const target = this._targetDpr();
        if (Math.abs(target - this.dpr) > 0.01) { this.dpr = target; this.resize(); }
      }
    }
    if (this._onFrame && this._frame % 12 === 0) this._onFrame({ fps: Math.round(this._fpsAvg) });
  }

  _render(now) {
    const gl = this.gl;
    const e = this.engine;
    const D = e.dim;
    const W = this.canvas.width, H = this.canvas.height;
    gl.viewport(0, 0, W, H);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const aspect = W / Math.max(1, H);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const eye = this._eye;
    eye[0] = this.camDist * cp * Math.sin(this.yaw);
    eye[1] = this.camDist * sp;
    eye[2] = this.camDist * cp * Math.cos(this.yaw);
    let ux = 0, uy = 1, uz = 0;
    if (Math.abs(this.roll) > 1e-5) {
      let fx = -eye[0], fy = -eye[1], fz = -eye[2];
      const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
      let rx = fy * 0 - fz * 1, ry = fz * 0 - fx * 0, rz = fx * 1 - fy * 0;
      const rl = Math.hypot(rx, ry, rz) || 1; rx /= rl; ry /= rl; rz /= rl;
      const u0x = ry * fz - rz * fy, u0y = rz * fx - rx * fz, u0z = rx * fy - ry * fx;
      const cr = Math.cos(this.roll), sr = Math.sin(this.roll);
      ux = u0x * cr + rx * sr; uy = u0y * cr + ry * sr; uz = u0z * cr + rz * sr;
    }
    this._up[0] = ux; this._up[1] = uy; this._up[2] = uz;
    mat4Perspective(this._projM, (this.fov * Math.PI) / 180, aspect, 0.1, 120);
    mat4LookAt(this._viewM, eye, [0, 0, 0], this._up);
    mat4Mul(this._mvp, this._projM, this._viewM);
    this._lastMvp.set(this._mvp);
    gl.useProgram(this.prog);
    gl.uniformMatrix4fv(this.uMvp, false, this._mvp);
    gl.uniform1f(this.uPointScale, 46 * this.dpr * (this.camDist / 6.2));
    gl.uniform1f(this.uAlpha, D >= 4 ? this.alpha4d : 1.0);

    const planes = this._planes;
    planes.length = 0;
    const angles = this._angles;
    angles.length = 0;
    if (D >= 4) {
      for (let i = 0; i < D - 1; i++) { planes.push([i, D - 1]); angles.push(this.lens[`${i},${D - 1}`] || 0); }
      if (D >= 5) for (let i = 0; i < D - 2; i++) { planes.push([i, D - 2]); angles.push(this.lens[`${i},${D - 2}`] || 0); }
    }
    const light = this._light;
    const state = this.state;
    const colors = this.homeColors;
    let anim = this.anim;
    let animMove = null, animState = state, animInv = null, animMask = null, ease = 0, startAngle = 0;
    if (anim) {
      let t = clamp((now - anim.start) / anim.duration, 0, 1);
      if (t >= 1) {
        const next = this.queue.shift();
        if (next) {
          next.start = now;
          this.anim = next;
          anim = next;
          t = 0;
          this._syncQueue();
        } else {
          this.anim = null;
          anim = null;
          this._syncQueue();
        }
      }
      if (anim) {
        const m = anim.moves.length;
        const k = Math.min(m - 1, Math.floor(t * m));
        const local = t * m - k;
        animMove = anim.moves[k];
        animState = anim.states[k];
        animInv = anim.invs[k];
        animMask = anim.masks[k];
        ease = this._ease(local);
        startAngle = k === 0 ? (anim.startAngle || 0) : 0;
      }
    }
    const mode = this.geo.mode;
    const q0 = this._q0, q1 = this._q1, q2 = this._q2, q3 = this._q3;

    if (mode === 'quads') {
      const { qps, quadCount, verts, edges, edgeCount } = this.geo;
      const buf = this.triBuf;
      let o = 0;
      const dragTurn = this.dragTurnState;
      const isAnim = !!animMove && animMove.kind === 'slice';
      const isDrag = !isAnim && !!dragTurn;
      const turnMove = isAnim ? animMove : isDrag ? dragTurn.move : null;
      const turnMask = isAnim ? animMask : isDrag ? dragTurn.mask : null;
      const pb = turnMove ? turnMove.plane[0] : 0;
      const pc = turnMove ? turnMove.plane[1] : 0;
      let theta = 0;
      if (isAnim) {
        const target = (animMove.dir * Math.PI) / 2;
        theta = startAngle + (target - startAngle) * ease;
      } else if (isDrag) {
        theta = dragTurn.angle;
      }
      const ct = Math.cos(theta), st = Math.sin(theta);
      const vtx = this._vtx;
      const projectVtx = (src, off, rotate) => {
        for (let j = 0; j < D; j++) vtx[j] = src[off + j];
        if (rotate) {
          const xb = vtx[pb], xc = vtx[pc];
          vtx[pb] = xb * ct - xc * st;
          vtx[pc] = xb * st + xc * ct;
        }
        this._project(vtx, planes, angles, q0);
      };
      const hoverAxis = this.hover ? this.hover.a : -1;
      const hoverVal = this.hover ? (this.hover.sd === 1 ? e.dims[this.hover.a] - 1 : 0) : -1;
      const stickers = e.stickerCount;
      for (let i = 0; i < stickers; i++) {
        const prev = isAnim ? animInv[i] : i;
        const home = isAnim ? animState[prev] : state[prev];
        let r = colors[home * 3], g = colors[home * 3 + 1], b = colors[home * 3 + 2];
        let shadeMul = 1;
        const hot = turnMask ? !!turnMask[prev] : (hoverAxis >= 0 && e.coords[prev][hoverAxis] === hoverVal);
        if (hot) {
          r = Math.min(1, r * 1.22 + 0.06); g = Math.min(1, g * 1.22 + 0.06); b = Math.min(1, b * 1.22 + 0.06);
          shadeMul = 1.16;
        }
        const rotateThis = !!(turnMask && turnMask[prev]);
        const baseSticker = prev * qps;
        for (let local = 0; local < qps; local++) {
          const base = (baseSticker + local) * 4 * D;
          projectVtx(verts, base, rotateThis);
          const x0 = q0[0], y0 = q0[1], z0 = q0[2];
          projectVtx(verts, base + D, rotateThis);
          const x1 = q0[0], y1 = q0[1], z1 = q0[2];
          projectVtx(verts, base + 2 * D, rotateThis);
          const x2 = q0[0], y2 = q0[1], z2 = q0[2];
          projectVtx(verts, base + 3 * D, rotateThis);
          const x3 = q0[0], y3 = q0[1], z3 = q0[2];
          const ax = x1 - x0, ay = y1 - y0, az = z1 - z0;
          const bx = x3 - x0, by = y3 - y0, bz = z3 - z0;
          let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
          const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
          const shade = (0.42 + 0.58 * Math.abs(nx * light[0] + ny * light[1] + nz * light[2])) * shadeMul;
          buf[o++] = x0; buf[o++] = y0; buf[o++] = z0; buf[o++] = r; buf[o++] = g; buf[o++] = b; buf[o++] = 0; buf[o++] = 0; buf[o++] = shade; buf[o++] = 0;
          buf[o++] = x1; buf[o++] = y1; buf[o++] = z1; buf[o++] = r; buf[o++] = g; buf[o++] = b; buf[o++] = 1; buf[o++] = 0; buf[o++] = shade; buf[o++] = 0;
          buf[o++] = x2; buf[o++] = y2; buf[o++] = z2; buf[o++] = r; buf[o++] = g; buf[o++] = b; buf[o++] = 1; buf[o++] = 1; buf[o++] = shade; buf[o++] = 0;
          buf[o++] = x0; buf[o++] = y0; buf[o++] = z0; buf[o++] = r; buf[o++] = g; buf[o++] = b; buf[o++] = 0; buf[o++] = 0; buf[o++] = shade; buf[o++] = 0;
          buf[o++] = x2; buf[o++] = y2; buf[o++] = z2; buf[o++] = r; buf[o++] = g; buf[o++] = b; buf[o++] = 1; buf[o++] = 1; buf[o++] = shade; buf[o++] = 0;
          buf[o++] = x3; buf[o++] = y3; buf[o++] = z3; buf[o++] = r; buf[o++] = g; buf[o++] = b; buf[o++] = 0; buf[o++] = 1; buf[o++] = shade; buf[o++] = 0;
        }
      }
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
          const pts = [q0, q1, q2, q3];
          for (let k = 0; k < 4; k++) this._project(f[k], planes, angles, pts[k]);
          const order = [0, 1, 2, 0, 2, 3];
          for (const k of order) {
            buf[o++] = pts[k][0]; buf[o++] = pts[k][1]; buf[o++] = pts[k][2];
            buf[o++] = 0.02; buf[o++] = 0.025; buf[o++] = 0.05;
            buf[o++] = 0; buf[o++] = 0; buf[o++] = 1; buf[o++] = 3;
          }
        }
      }
      this._drawArray(this.tri, gl.TRIANGLES, buf, o, D < 4);
      if (D >= 4 && edgeCount > 0 && this.wireframe) {
        const lb = this.lineBuf; let lo = 0;
        const vtx2 = this._vtx;
        for (let k = 0; k < edgeCount * 2; k++) {
          for (let j = 0; j < D; j++) vtx2[j] = edges[k * D + j];
          this._project(vtx2, planes, angles, q0);
          lb[lo++] = q0[0]; lb[lo++] = q0[1]; lb[lo++] = q0[2];
          lb[lo++] = 0.55; lb[lo++] = 0.68; lb[lo++] = 1.0;
          lb[lo++] = 0; lb[lo++] = 0; lb[lo++] = 0.2; lb[lo++] = 2;
        }
        gl.disable(gl.DEPTH_TEST);
        this._drawArray(this.line, gl.LINES, lb, lo, false);
        gl.enable(gl.DEPTH_TEST);
      }
    } else if (mode === 'billboards') {
      const { centers, edges, edgeCount } = this.geo;
      const lb = this.lineBuf; let lo = 0;
      const vtx = this._vtx;
      if (this.wireframe) {
        for (let k = 0; k < edgeCount * 2; k++) {
          for (let j = 0; j < D; j++) vtx[j] = edges[k * D + j];
          this._project(vtx, planes, angles, q0);
          lb[lo++] = q0[0]; lb[lo++] = q0[1]; lb[lo++] = q0[2];
          lb[lo++] = 0.5; lb[lo++] = 0.66; lb[lo++] = 1.0;
          lb[lo++] = 0; lb[lo++] = 0; lb[lo++] = 0.17; lb[lo++] = 2;
        }
        this._drawArray(this.line, gl.LINES, lb, lo, false);
      }
      const pb = this.pointBuf; let po = 0;
      const dragTurn = this.dragTurnState;
      const isAnim = !!animMove && animMove.kind === 'slice';
      const isDrag = !isAnim && !!dragTurn;
      const turnMove = isAnim ? animMove : isDrag ? dragTurn.move : null;
      const turnMask = isAnim ? animMask : isDrag ? dragTurn.mask : null;
      const mb = turnMove ? turnMove.plane[0] : 0;
      const mc = turnMove ? turnMove.plane[1] : 0;
      let theta = 0;
      if (isAnim) theta = startAngle + ((animMove.dir * Math.PI) / 2 - startAngle) * ease;
      else if (isDrag) theta = dragTurn.angle;
      const ct = Math.cos(theta), st = Math.sin(theta);
      const hoverAxis = this.hover ? this.hover.a : -1;
      const hoverVal = this.hover ? (this.hover.sd === 1 ? e.dims[this.hover.a] - 1 : 0) : -1;
      for (let i = 0; i < e.stickerCount; i++) {
        const prev = isAnim ? animInv[i] : i;
        for (let j = 0; j < D; j++) vtx[j] = centers[prev * D + j];
        const rotateThis = !!(turnMask && turnMask[prev]);
        if (rotateThis) {
          const xb = vtx[mb], xc = vtx[mc];
          vtx[mb] = xb * ct - xc * st;
          vtx[mc] = xb * st + xc * ct;
        }
        this._project(vtx, planes, angles, q0);
        const home = isAnim ? animState[prev] : state[prev];
        let r = colors[home * 3], g = colors[home * 3 + 1], b = colors[home * 3 + 2];
        const hot = turnMask ? !!turnMask[prev] : (hoverAxis >= 0 && e.coords[prev][hoverAxis] === hoverVal);
        if (hot) { r = Math.min(1, r * 1.22 + 0.06); g = Math.min(1, g * 1.22 + 0.06); b = Math.min(1, b * 1.22 + 0.06); }
        pb[po++] = q0[0]; pb[po++] = q0[1]; pb[po++] = q0[2];
        pb[po++] = r; pb[po++] = g; pb[po++] = b;
        pb[po++] = 0; pb[po++] = 0; pb[po++] = 1; pb[po++] = 1;
      }
      this._drawArray(this.point, gl.POINTS, pb, po, false);
    } else {
      const { corners } = this.geo;
      const buf = this.triBuf; let o = 0;
      const isAnim = !!animMove && animMove.kind === 'block';
      const bx = isAnim ? animMove.x + 0.5 : 0, by = isAnim ? animMove.y + 0.5 : 0;
      const theta = isAnim ? (ease * animMove.dir * Math.PI) / 2 : 0;
      const ct = Math.cos(theta), st = Math.sin(theta);
      const pts = [q0, q1, q2, q3];
      for (let i = 0; i < e.stickerCount; i++) {
        const prev = isAnim ? animInv[i] : i;
        const [px, py] = e.coords[prev];
        const cs = [[px, py], [px + 1, py], [px + 1, py + 1], [px, py + 1]];
        const rotateThis = isAnim && animMask && animMask[prev];
        for (let k = 0; k < 4; k++) {
          let [gx, gy] = cs[k];
          if (rotateThis) {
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
        const home = isAnim ? animState[prev] : state[prev];
        const r = colors[home * 3], g = colors[home * 3 + 1], b = colors[home * 3 + 2];
        buf[o++] = x0; buf[o++] = y0; buf[o++] = z0; buf[o++] = r; buf[o++] = g; buf[o++] = b; buf[o++] = 0; buf[o++] = 0; buf[o++] = shade; buf[o++] = 0;
        buf[o++] = x1; buf[o++] = y1; buf[o++] = z1; buf[o++] = r; buf[o++] = g; buf[o++] = b; buf[o++] = 1; buf[o++] = 0; buf[o++] = shade; buf[o++] = 0;
        buf[o++] = x2; buf[o++] = y2; buf[o++] = z2; buf[o++] = r; buf[o++] = g; buf[o++] = b; buf[o++] = 1; buf[o++] = 1; buf[o++] = shade; buf[o++] = 0;
        buf[o++] = x0; buf[o++] = y0; buf[o++] = z0; buf[o++] = r; buf[o++] = g; buf[o++] = b; buf[o++] = 0; buf[o++] = 0; buf[o++] = shade; buf[o++] = 0;
        buf[o++] = x2; buf[o++] = y2; buf[o++] = z2; buf[o++] = r; buf[o++] = g; buf[o++] = b; buf[o++] = 1; buf[o++] = 1; buf[o++] = shade; buf[o++] = 0;
        buf[o++] = x3; buf[o++] = y3; buf[o++] = z3; buf[o++] = r; buf[o++] = g; buf[o++] = b; buf[o++] = 0; buf[o++] = 1; buf[o++] = shade; buf[o++] = 0;
      }
      this._drawArray(this.tri, gl.TRIANGLES, buf, o);
    }
  }

  _drawArray(target, mode, data, floats, depthWrite = true) {
    if (floats <= 0) return;
    const gl = this.gl;
    gl.bindVertexArray(target.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, target.buf);
    if (floats > target.cap) {
      target.cap = Math.max(floats, Math.ceil(floats * 1.25));
      gl.bufferData(gl.ARRAY_BUFFER, target.cap * 4, gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, floats);
    gl.depthMask(depthWrite);
    gl.drawArrays(mode, 0, floats / 10);
    gl.depthMask(true);
    gl.bindVertexArray(null);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this._ro?.disconnect();
    try { this.engine?.dispose?.(); } catch { /* ignore */ }
  }
}
