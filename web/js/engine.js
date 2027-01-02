// RUBHYSANT — browser-side mirror of the Rust N-dimensional twisty engine.
// Keeps simulation instant (no round-trip per move); the server remains the
// authority and replays every submitted sequence before accepting a run.
// When the Rust WASM core is loaded, heavy operations (move application,
// group telemetry, state hashing, scrambles) run natively in WebAssembly.

import { wasm } from './wasm.js';

export const AXIS_LETTERS = ['X', 'Y', 'Z', 'W', 'V', 'U', 'T', 'S', 'P', 'Q'];
export const axisLetter = (a) => AXIS_LETTERS[a] ?? '?';
export const axisFromLetter = (c) => AXIS_LETTERS.indexOf(c);

// Which of two candidate steps is better for a learner: more one-colour faces,
// then more really finished faces, then more stickers back home.
function betterGain(a, b) {
  if (a.faces !== b.faces) return a.faces > b.faces;
  if (a.settled !== b.settled) return a.settled > b.settled;
  return a.away > b.away;
}

// A two-ply hint search costs (4·dim)² board scans, so it runs only on boards
// that answer inside a frame: the 3×3 (7.8k), the tesseract (16k), the 3⁴
// (55k) and the 2⁵ (64k) are far under this; the 3⁵ (324k) and the 2¹⁰
// dekeract (16M) are skipped and keep the plain "no single turn helps" line.
const TWO_PLY_BUDGET = 250000;

// When even a pair has nothing to offer, one more ply is worth a bounded search:
// the search is capped at PLAN_NODES board scans and skipped on a board whose
// stickers make 2 500 scans cost more than a frame (3⁵, the 2¹⁰ dekeract).
const PLAN_NODES = 2500;
const PLAN_SCAN_BUDGET = 1000000;

// Following the guide walks a learner into a position where no single turn, no
// pair and no three-move plan adds a face count: measured on 12 scrambled boards
// per family, every walk went quiet that way (12/12 on the 3×3, the 2⁴, the 3⁴
// and the 2⁵). One more ply answers most of those, so the panel offers a deeper
// search the learner asks for by name - never on the frame that draws the
// board, because 15 000 scans cost up to half a second.
const DEEP_NODES = 15000;
const DEEP_DEPTH = 4;
const DEEP_SCAN_BUDGET = 4000000;

// Stickers still away from home, summed over every face.
function awaySum(fc) {
  let n = 0;
  for (let f = 0; f < fc.faces; f++) n += fc.away[f];
  return n;
}

export function sign3(a, b, c) {
  const arr = [a, b, c];
  let inv = 0;
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) if (arr[i] > arr[j]) inv++;
  return inv % 2 === 0 ? 1 : -1;
}
export function baseDir(a, side, b, c) {
  const sSign = side === 1 ? 1 : -1;
  return -sSign * sign3(a, b, c);
}

export class PuzzleEngine {
  constructor(def) {
    const kind = def.kind ?? def;
    this.kind = kind;
    this.family = kind.family;
    this.coords = [];
    this.axis = [];
    this.side = [];
    this.offsets = [];
    this.axisCells = [];
    if (kind.family === 'mosaic') {
      this.dim = 2;
      this.size = kind.size;
      this.topology = kind.topology ?? 'plane';
      this.dims = [kind.size, kind.size];
      this.mosaicSize = kind.size;
      for (let y = 0; y < kind.size; y++) for (let x = 0; x < kind.size; x++) {
        this.coords.push([x, y]); this.axis.push(0); this.side.push(0);
      }
      this.stickerCount = this.coords.length;
    } else if (kind.family === 'hypercube') {
      this.dims = kind.dims.slice();
      this.dim = this.dims.length;
      this.size = 0;
      this.topology = 'plane';
      for (let a = 0; a < this.dim; a++) {
        let p = 1;
        for (let j = 0; j < this.dim; j++) if (j !== a) p *= this.dims[j];
        this.axisCells.push(p);
      }
      let off = 0;
      for (let a = 0; a < this.dim; a++) { this.offsets.push(off); off += 2 * this.axisCells[a]; }
      for (let a = 0; a < this.dim; a++) {
        const others = [];
        for (let j = 0; j < this.dim; j++) if (j !== a) others.push(j);
        const strides = [];
        let s = 1;
        for (const o of others) { strides.push(s); s *= this.dims[o]; }
        for (let sd = 0; sd < 2; sd++) {
          for (let cell = 0; cell < this.axisCells[a]; cell++) {
            const c = new Array(this.dim).fill(0);
            for (let j = 0; j < others.length; j++) c[others[j]] = Math.floor(cell / strides[j]) % this.dims[others[j]];
            c[a] = sd * (this.dims[a] - 1);
            this.coords.push(c); this.axis.push(a); this.side.push(sd);
          }
        }
      }
      this.stickerCount = off;
    } else if (kind.family === 'torus') {
      this.dim = kind.dim;
      this.size = kind.size;
      this.dims = new Array(this.dim).fill(kind.size);
      this.topology = 'torus';
      const cubies = Math.pow(kind.size, this.dim);
      for (let cubie = 0; cubie < cubies; cubie++) {
        const c = new Array(this.dim).fill(0);
        let rem = cubie;
        for (let j = 0; j < this.dim; j++) { c[j] = rem % kind.size; rem = Math.floor(rem / kind.size); }
        for (let a = 0; a < this.dim; a++) for (let sd = 0; sd < 2; sd++) {
          this.coords.push(c.slice()); this.axis.push(a); this.side.push(sd);
        }
      }
      this.stickerCount = 2 * this.dim * cubies;
    } else {
      throw new Error('Keluarga puzzle tidak dikenal: ' + kind.family);
    }
    this._permCache = new Map();
    this._tokenCache = new Map();
    this._initWasm();
  }

  _initWasm() {
    const w = wasm();
    if (!w) return;
    try {
      const bytes = new TextEncoder().encode(JSON.stringify(this.kind));
      const ptr = w.alloc(bytes.length);
      new Uint8Array(w.memory.buffer, ptr, bytes.length).set(bytes);
      const h = w.puzzle_new(ptr, bytes.length);
      w.dealloc(ptr, bytes.length);
      if (!h) return;
      this._wasm = w;
      this._wh = h;
      this._wstate = w.alloc(this.stickerCount * 4);
      this._wout = w.alloc(64);
      this._wbufCap = 4096;
      this._wbuf = w.alloc(this._wbufCap);
      this._enc = new TextEncoder();
      this._tokBytes = new Map();
    } catch (e) {
      console.warn('[rubhysant] WASM engine init failed:', e?.message || e);
      this._wasm = null;
    }
  }

  dispose() {
    const w = this._wasm;
    if (!w) return;
    try {
      if (this._wstate) w.dealloc(this._wstate, this.stickerCount * 4);
      if (this._wout) w.dealloc(this._wout, 64);
      if (this._wbuf) w.dealloc(this._wbuf, this._wbufCap);
      if (this._wh) w.puzzle_free(this._wh);
    } catch { /* ignore */ }
    this._wasm = null;
    this._wh = 0;
  }

  _wasmApply(state, token) {
    const w = this._wasm;
    if (!w) return null;
    const n = this.stickerCount;
    new Uint32Array(w.memory.buffer, this._wstate, n).set(state);
    let tb = this._tokBytes.get(token);
    if (!tb) {
      tb = this._enc.encode(token);
      if (this._tokBytes.size > 2048) this._tokBytes.clear();
      this._tokBytes.set(token, tb);
    }
    if (tb.length > this._wbufCap) {
      w.dealloc(this._wbuf, this._wbufCap);
      this._wbufCap = Math.max(tb.length, this._wbufCap * 2);
      this._wbuf = w.alloc(this._wbufCap);
    }
    new Uint8Array(w.memory.buffer, this._wbuf, tb.length).set(tb);
    const r = w.puzzle_apply_token(this._wh, this._wstate, this._wbuf, tb.length);
    if (r < 0) return null;
    const out = new Uint32Array(n);
    out.set(new Uint32Array(w.memory.buffer, this._wstate, n));
    return out;
  }

  defaultPlaneForFace(a) {
    const others = [];
    for (let j = 0; j < this.dim; j++) if (j !== a) others.push(j);
    if (this.dim === 3) return [others[0], others[1]];
    if (this.dim === 4) {
      if (a === 0) return [1, 2];
      if (a === 1) return [0, 2];
      return [0, 1];
    }
    for (let i = 0; i < others.length; i++) for (let j = i + 1; j < others.length; j++) {
      const b = others[i], c = others[j];
      if (this.dims[b] === this.dims[c]) return [b, c];
    }
    return [others[0], others[1]];
  }

  solvedState() {
    const s = new Uint32Array(this.stickerCount);
    for (let i = 0; i < s.length; i++) s[i] = i;
    return s;
  }

  indexOf(axis, side, coords) {
    if (this.family === 'mosaic') return coords[1] * this.size + coords[0];
    if (this.family === 'hypercube') {
      let cell = 0, stride = 1;
      for (let o = 0; o < this.dim; o++) if (o !== axis) { cell += coords[o] * stride; stride *= this.dims[o]; }
      return this.offsets[axis] + side * this.axisCells[axis] + cell;
    }
    let cubie = 0, stride = 1;
    for (let j = 0; j < this.dim; j++) { cubie += coords[j] * stride; stride *= this.size; }
    return (cubie * this.dim + axis) * 2 + side;
  }

  permutation(mv) {
    const cacheKey = this.canonicalToken(mv);
    const cached = this._permCache.get(cacheKey);
    if (cached) return cached;
    const n = this.stickerCount;
    const perm = new Uint32Array(n);
    for (let i = 0; i < n; i++) perm[i] = i;
    if (mv.kind === 'block') {
      if (this.family !== 'mosaic') throw new Error('Gerakan blok hanya untuk mosaik');
      if (mv.dir !== 1 && mv.dir !== -1) throw new Error('Arah tidak valid');
      const N = this.mosaicSize;
      const { x, y } = mv;
      if (this.topology === 'plane') {
        if (x < 0 || y < 0 || x + 1 >= N || y + 1 >= N) throw new Error('Blok di luar papan');
      } else if (x < 0 || x >= N || y < 0 || y >= N) throw new Error('Blok di luar papan');
      const norm = (xx, yy) => {
        if (this.topology === 'plane') return [xx, yy];
        if (this.topology === 'torus') return [((xx % N) + N) % N, ((yy % N) + N) % N];
        while (yy < 0) { yy += N; xx = N - 1 - xx; }
        while (yy >= N) { yy -= N; xx = N - 1 - xx; }
        return [((xx % N) + N) % N, yy];
      };
      const cells = [norm(x, y), norm(x + 1, y), norm(x + 1, y + 1), norm(x, y + 1)];
      const idx = ([cx, cy]) => cy * N + cx;
      for (let k = 0; k < 4; k++) {
        const src = idx(cells[k]);
        const dst = idx(cells[(k + (mv.dir === 1 ? 1 : 3)) % 4]);
        perm[src] = dst;
      }
      this._permCache.set(cacheKey, perm);
      return perm;
    }
    const [b, c] = mv.plane;
    const dir = mv.dir;
    if (dir !== 1 && dir !== -1) throw new Error('Arah tidak valid');
    if (b >= this.dim || c >= this.dim || b >= c) throw new Error('Bidang rotasi tidak valid');
    if (this.family === 'mosaic') throw new Error('Gerakan slice tidak untuk mosaik');
    const fixed = mv.fixed ?? [];
    const seen = new Set();
    for (const [a, v] of fixed) {
      if (a >= this.dim || a === b || a === c) throw new Error('Sumbu tetap tidak valid');
      if (v < 0 || v >= this.dims[a]) throw new Error('Nilai sumbu tetap di luar batas');
      if (seen.has(a)) throw new Error('Sumbu tetap ganda');
      seen.add(a);
    }
    if (this.family === 'hypercube' && this.dims[b] !== this.dims[c]) throw new Error('Bidang tidak persegi pada kuboid ini');
    const nb = this.dims[b], nc = this.dims[c];
    const middle3 = this.family === 'hypercube' && this.dim === 3 && this.dims.every((x) => x === 3) && fixed.length === 1 && fixed[0][1] === 1;
    for (let i = 0; i < n; i++) {
      const p = this.coords[i];
      let ok = true;
      for (const [a, v] of fixed) if (p[a] !== v) { ok = false; break; }
      if (!ok) continue;
      if (middle3) {
        const ax = this.axis[i];
        let center = true;
        for (let j = 0; j < this.dim; j++) if (j !== ax && p[j] !== 1) { center = false; break; }
        if (center) continue;
      }
      const q = p.slice();
      const u = 2 * p[b] - (nb - 1);
      const v = 2 * p[c] - (nc - 1);
      const u2 = dir === 1 ? -v : v;
      const v2 = dir === 1 ? u : -u;
      let qb = (u2 + (nb - 1)) / 2;
      let qc = (v2 + (nc - 1)) / 2;
      if (this.family === 'torus') { qb = ((qb % nb) + nb) % nb; qc = ((qc % nc) + nc) % nc; }
      q[b] = qb; q[c] = qc;
      const a0 = this.axis[i];
      let sign = this.side[i] === 1 ? 1 : -1;
      let na = a0;
      if (a0 === b) { na = c; if (dir === -1) sign = -sign; }
      else if (a0 === c) { na = b; if (dir === 1) sign = -sign; }
      const ns = sign > 0 ? 1 : 0;
      perm[i] = this.indexOf(na, ns, q);
    }
    this._permCache.set(cacheKey, perm);
    return perm;
  }

  applyPerm(state, perm) {
    const out = new Uint32Array(state.length);
    for (let i = 0; i < state.length; i++) out[perm[i]] = state[i];
    return out;
  }

  applyMove(state, mv) {
    if (this._wasm && !this.isMiddleSlice3(mv)) {
      const out = this._wasmApply(state, this.canonicalToken(mv));
      if (out) return out;
    }
    return this.applyPerm(state, this.permutation(mv));
  }

  inverseMove(mv) {
    if (mv.kind === 'block') return { kind: 'block', x: mv.x, y: mv.y, dir: -mv.dir };
    return { kind: 'slice', plane: mv.plane.slice(), dir: -mv.dir, fixed: (mv.fixed ?? []).map((f) => f.slice()) };
  }

  canonicalToken(mv) {
    if (mv.kind === 'block') return `B(${mv.x},${mv.y})${mv.dir > 0 ? '+' : '-'}`;
    const [b, c] = mv.plane;
    let s = axisLetter(b) + axisLetter(c) + '@';
    (mv.fixed ?? []).forEach(([a, v], i) => { if (i > 0) s += ','; s += `${axisLetter(a)}=${v}`; });
    return s + (mv.dir > 0 ? '+' : '-');
  }

  faceLabel(axis, side) {
    if (this.dim === 3 || this.dim === 4) {
      const m = { '0,1': 'R', '0,0': 'L', '1,1': 'U', '1,0': 'D', '2,1': 'F', '2,0': 'B', '3,1': 'A', '3,0': 'K' };
      const v = m[`${axis},${side}`];
      if (v) return v;
    }
    return axisLetter(axis) + (side === 1 ? '+' : '-');
  }

  labelForMove(mv) {
    if (mv.kind === 'block') return `B${mv.x}${mv.y}${mv.dir > 0 ? '+' : '-'}`;
    const fixed = mv.fixed ?? [];
    const [b, c] = mv.plane;
    if (fixed.length === 1 && this.family !== 'mosaic') {
      const [a, v] = fixed[0];
      const dim = this.dims[a];
      if (a < this.dim && b < this.dim && c < this.dim && b !== a && c !== a && this.dims[b] === this.dims[c]) {
        let side, k;
        if (v === dim - 1) { side = 1; k = 1; }
        else if (v === 0) { side = 0; k = 1; }
        else {
          const k1 = dim - v, k0 = v + 1;
          if (k1 < k0) { side = 1; k = k1; } else { side = 0; k = k0; }
        }
        if (this.family === 'hypercube' && this.dim === 3 && this.dims.every((x) => x === 3) && v === 1) {
          const names = { 0: 'M', 1: 'E', 2: 'S' };
          const sideM = a === 2 ? 1 : 0;
          const baseM = baseDir(a, sideM, b, c);
          return names[a] + (mv.dir === baseM ? '' : "'");
        }
        const base = baseDir(a, side, b, c);
        const dirS = mv.dir === base ? '' : "'";
        const planeS = this.dim >= 4 ? `(${axisLetter(b)}${axisLetter(c)})` : '';
        const kS = k > 1 ? String(k) : '';
        return `${kS}${this.faceLabel(a, side)}${planeS}${dirS}`;
      }
    }
    return this.canonicalToken(mv);
  }

  parseCanonical(token) {
    const t = token.trim();
    if (t.startsWith('B(')) {
      const close = t.indexOf(')');
      if (close < 0) throw new Error('Token blok tidak valid');
      const inner = t.slice(2, close);
      const dirCh = t[close + 1];
      const [xs, ys] = inner.split(',');
      const x = Number(xs), y = Number(ys);
      if (!Number.isInteger(x) || !Number.isInteger(y)) throw new Error('Koordinat blok tidak valid');
      const dir = dirCh === '+' ? 1 : dirCh === '-' ? -1 : 0;
      if (!dir) throw new Error('Arah blok harus + atau -');
      const mv = { kind: 'block', x, y, dir };
      this.permutation(mv);
      return [mv];
    }
    const at = t.indexOf('@');
    if (at < 0) throw new Error("Token kanonik harus memuat '@'");
    const planeS = t.slice(0, at);
    const rest = t.slice(at + 1);
    if (planeS.length !== 2) throw new Error('Bidang harus dua huruf sumbu');
    const b = axisFromLetter(planeS[0]), c = axisFromLetter(planeS[1]);
    if (b < 0 || c < 0) throw new Error('Sumbu bidang tidak dikenal');
    if (b >= c) throw new Error('Bidang harus terurut (mis. XY)');
    const dirCh = rest[rest.length - 1];
    const dir = dirCh === '+' ? 1 : dirCh === '-' ? -1 : 0;
    if (!dir) throw new Error('Arah gerakan harus + atau -');
    const fixedS = rest.slice(0, -1);
    const fixed = [];
    if (fixedS.trim()) {
      for (const part of fixedS.split(',')) {
        const [aStr, vStr] = part.split('=');
        if (!aStr || vStr === undefined) throw new Error('Format sumbu tetap harus A=nilai');
        const a = axisFromLetter(aStr.trim()[0]);
        if (a < 0) throw new Error('Sumbu tetap tidak dikenal');
        const v = Number(vStr);
        if (!Number.isInteger(v)) throw new Error('Nilai sumbu tetap tidak valid');
        fixed.push([a, v]);
      }
    }
    fixed.sort((p, q) => p[0] - q[0]);
    const mv = { kind: 'slice', plane: [b, c], dir, fixed };
    this.permutation(mv);
    return [mv];
  }

  parseFriendly(token) {
    if (this.family === 'mosaic') throw new Error('Mosaik hanya mendukung token B(x,y)+ / B(x,y)-');
    const chars = [...token.trim()];
    if (!chars.length) throw new Error('Token kosong');
    let i = 0, k = 0;
    while (i < chars.length && chars[i] >= '0' && chars[i] <= '9') { k = k * 10 + Number(chars[i]); i++; }
    if (k === 0) k = 1;
    // face
    if (i >= chars.length) throw new Error('Token kosong');
    const classic = { R: [0, 1], L: [0, 0], U: [1, 1], D: [1, 0], F: [2, 1], B: [2, 0], A: [3, 1], K: [3, 0] };
    let a = -1, s = 0;
    if (classic[chars[i]]) {
      [a, s] = classic[chars[i]];
      if (a >= this.dim) throw new Error(`Sumbu '${chars[i]}' tidak ada pada puzzle ${this.dim}D`);
      i++;
    } else {
      const ax = axisFromLetter(chars[i]);
      if (ax >= 0 && i + 1 < chars.length && (chars[i + 1] === '+' || chars[i + 1] === '-')) {
        if (ax >= this.dim) throw new Error(`Sumbu '${chars[i]}' tidak ada pada puzzle ${this.dim}D`);
        a = ax; s = chars[i + 1] === '+' ? 1 : 0; i += 2;
      } else throw new Error(`Wajah '${chars[i] ?? ''}' tidak dikenal`);
    }
    // plane
    let plane = null;
    if (i < chars.length && chars[i] === '(') {
      i++;
      if (i + 1 >= chars.length) throw new Error('Bidang tidak lengkap');
      const b = axisFromLetter(chars[i]), c = axisFromLetter(chars[i + 1]);
      if (b < 0 || c < 0) throw new Error('Sumbu bidang tidak dikenal');
      i += 2;
      if (chars[i] !== ')') throw new Error('Kurung bidang tidak ditutup');
      i++;
      if (b === c) throw new Error('Bidang harus dua sumbu berbeda');
      plane = [Math.min(b, c), Math.max(b, c)];
    }
    let wide = false;
    if (i < chars.length && chars[i] === 'w') { wide = true; i++; }
    let modifier = 0;
    if (i < chars.length) {
      if (chars[i] === "'") { modifier = 1; i++; }
      else if (chars[i] === '2') { modifier = 2; i++; }
    }
    if (i !== chars.length) throw new Error(`Karakter sisa '${chars.slice(i).join('')}' pada token '${token}'`);
    const d = this.dim;
    if (!plane) {
      if (d === 3) {
        const others = [0, 1, 2].filter((x) => x !== a);
        plane = [others[0], others[1]];
      } else throw new Error(`Puzzle ${d}D memerlukan bidang rotasi, mis. R(YZ)`);
    }
    const [b, c] = plane;
    if (b >= d || c >= d || b === c) throw new Error('Bidang di luar dimensi');
    if (b === a || c === a) throw new Error('Bidang tidak boleh memuat sumbu wajah');
    if (this.dims[b] !== this.dims[c]) throw new Error('Bidang tidak persegi pada kuboid ini');
    const na = this.dims[a];
    if (k > na) throw new Error(`Lapisan ${k} melebihi ukuran sumbu (${na})`);
    if (this.family === 'hypercube' && d === 3 && this.dims.every((x) => x === 3) && k > 1 && k < na) throw new Error('Irisan tengah kubus 3×3 tidak valid — center bersifat tetap');
    const base = baseDir(a, s, b, c);
    const make = (kk) => {
      let val, dir;
      if (kk === 1) { val = s === 1 ? na - 1 : 0; dir = base; }
      else if (kk < na) { val = s === 1 ? na - kk : kk - 1; dir = base; }
      else { val = s === 1 ? 0 : na - 1; dir = -base; }
      const mv = { kind: 'slice', plane: [b, c], dir, fixed: [[a, val]] };
      this.permutation(mv);
      return mv;
    };
    let seq = [];
    if (wide) {
      if (d !== 3) throw new Error('Gerakan lebar (w) hanya untuk puzzle 3D');
      if (k !== 1) throw new Error('Gerakan lebar tidak bisa digabung dengan indeks lapisan');
      if (na < 3) throw new Error('Gerakan lebar memerlukan sisi >= 3');
      seq = [make(1), make(2)];
    } else seq = [make(k)];
    if (modifier === 1) seq = seq.reverse().map((m) => this.inverseMove(m));
    else if (modifier === 2) seq = seq.concat(seq.map((m) => ({ ...m, fixed: m.fixed.map((f) => f.slice()), plane: m.plane.slice() })));
    return seq;
  }

  parseToken(token) {
    const t = String(token).trim();
    if (!t) throw new Error('Token kosong');
    const hit = this._tokenCache.get(t);
    if (hit) return hit;
    const moves = this._parseTokenUncached(t);
    if (this._tokenCache.size > 2048) this._tokenCache.clear();
    this._tokenCache.set(t, moves);
    return moves;
  }

  _parseTokenUncached(t) {
    // A block move is a mosaic coordinate pair — `B(0,1)+`. On 4D the face
    // letter B also takes a plane (`B(XY)`), and that token is a slice, not a
    // block: the history chip shows it, so typing it back has to work.
    if (t.includes('@') || /^B\(\s*-?\d+\s*,\s*-?\d+\s*\)/.test(t)) return this.parseCanonical(t);
    if (this.dim === 3 && this.family !== 'mosaic') {
      const chars = [...t];
      if (chars.length && 'MES'.includes(chars[0])) {
        const rest = chars.slice(1);
        const ok = rest.length === 0 || (rest.length === 1 && (rest[0] === "'" || rest[0] === '2'));
        if (ok) {
          const n = this.dims[0];
          if (this.dims.some((x) => x !== n)) throw new Error('M/E/S hanya untuk kubus seragam');
          if (n % 2 === 0 || n < 3) throw new Error('M/E/S memerlukan kubus ganjil >= 3×3');
          const modifier = rest.length ? (rest[0] === "'" ? 1 : 2) : 0;
          let seq;
          if (n === 3) {
            const [a, s] = { M: [0, 0], E: [1, 0], S: [2, 1] }[chars[0]];
            const others = [0, 1, 2].filter((x) => x !== a);
            const mv = { kind: 'slice', plane: [others[0], others[1]], dir: baseDir(a, s, others[0], others[1]), fixed: [[a, 1]] };
            this.permutation(mv);
            seq = [mv];
          } else {
            const k = (n + 1) / 2;
            const face = { M: 'L', E: 'D', S: 'F' }[chars[0]];
            seq = this.parseFriendly(`${k}${face}`);
          }
          if (modifier === 1) seq = seq.reverse().map((m) => this.inverseMove(m));
          else if (modifier === 2) seq = seq.concat(seq.map((m) => ({ ...m, fixed: m.fixed.map((f) => f.slice()), plane: m.plane.slice() })));
          return seq;
        }
      }
    }
    return this.parseFriendly(t);
  }

  isMiddleSlice3(mv) {
    if (this.family !== 'hypercube' || this.dim !== 3 || !this.dims.every((x) => x === 3)) return false;
    if (!mv || mv.kind !== 'slice') return false;
    const fixed = mv.fixed ?? [];
    return fixed.length === 1 && fixed[0][1] === 1;
  }

  applyToken(state, token) {
    const moves = this.parseToken(token);
    if (this._wasm && !moves.some((mv) => this.isMiddleSlice3(mv))) {
      const out = this._wasmApply(state, token);
      if (out) return { state: out, moves };
    }
    let s = state;
    for (const mv of moves) s = this.applyMove(s, mv);
    return { state: s, moves };
  }

  isSolved(state) {
    if (this._wasm) {
      const w = this._wasm;
      const n = this.stickerCount;
      new Uint32Array(w.memory.buffer, this._wstate, n).set(state);
      const r = w.puzzle_is_solved(this._wh, this._wstate);
      if (r >= 0) return r === 1;
    }
    for (let i = 0; i < state.length; i++) if (state[i] !== i) return false;
    return true;
  }

  // The Play Lab reads the metrics twice per move — the telemetry strip and the
  // spoken board summary both ask for the same state — and on the 2¹⁰ dekeract
  // (10 240 stickers) one call is tens of milliseconds. Every move returns a
  // new array, so the state's identity is a sound cache key: same array, same
  // answer; a new state always recomputes.
  metrics(state) {
    const hit = this._metricsCache;
    if (hit && hit.state === state) return hit.value;
    const value = this._metrics(state);
    this._metricsCache = { state, value };
    return value;
  }

  _metrics(state) {
    if (this._wasm) {
      const w = this._wasm;
      const n = this.stickerCount;
      new Uint32Array(w.memory.buffer, this._wstate, n).set(state);
      if (w.puzzle_metrics(this._wh, this._wstate, this._wout) === 0) {
        const out = new BigUint64Array(w.memory.buffer, this._wout, 6);
        return {
          stickers: Number(out[0]),
          in_place: Number(out[1]),
          cycles: Number(out[2]),
          order: Number(out[3]),
          parity: Number(BigInt.asIntN(64, out[4])),
          max_cycle: Number(out[5]),
        };
      }
    }
    const n = state.length;
    const seen = new Uint8Array(n);
    const lengths = [];
    let inPlace = 0;
    for (let i = 0; i < n; i++) {
      if (state[i] === i) inPlace++;
      if (seen[i]) continue;
      let len = 0, j = i;
      while (!seen[j]) { seen[j] = 1; len++; const nx = state[j]; if (nx >= n) break; j = nx; }
      lengths.push(len);
    }
    const gcd = (x, y) => { while (y) { [x, y] = [y, x % y]; } return x; };
    let order = 1n;
    let maxCycle = 0;
    for (const l of lengths) {
      if (l > maxCycle) maxCycle = l;
      const g = gcd(Number(order % BigInt(l)), l) || l;
      order = (order / BigInt(g)) * BigInt(l);
      if (order > 1000000000000000000n) order = 1000000000000000000n;
    }
    return {
      stickers: n,
      in_place: inPlace,
      cycles: lengths.length,
      order: Number(order),
      parity: (n - lengths.length) % 2 === 0 ? 1 : -1,
      max_cycle: maxCycle,
    };
  }

  // How close the board is, face by face. `isSolved` is sticker-exact, which
  // tells a learner nothing until the very last move; a face whose stickers all
  // belong to the same home face is already "one colour" and is the step the
  // board is asking for. Plain mosaics have no faces, so they report null.
  //
  // One colour is progress, not a solve: a face can show a single colour while
  // its stickers are still swapped inside it, so `settled` counts the faces
  // where every sticker is also back in its own home position.
  // Same cache for the face counts and the next-step hint: the hint searches
  // every face turn on the board, so one call is by far the most expensive read
  // the page makes, and it is made twice per move on the very same state.
  faceProgress(state) {
    const hit = this._fpCache;
    if (hit && hit.state === state) return hit.value;
    const value = this._faceProgress(state);
    this._fpCache = { state, value };
    return value;
  }

  _faceProgress(state) {
    if (this.family === 'mosaic') return null;
    const fc = this._faceCounts(state);
    // Which face the board is asking for next. A learner who is told to finish
    // one cell at a time still has to be told *which* cell: the first face that
    // is not even one colour is the step that shows progress, and once every
    // face is one colour the first face whose stickers are still swapped is the
    // one left to settle.
    let openFace = -1, monoFace = -1;
    for (let f = 0; f < fc.faces; f++) {
      if (fc.home[f]) continue;
      if (!fc.mono[f]) { if (openFace < 0) openFace = f; }
      else if (monoFace < 0) monoFace = f;
    }
    let next = null;
    const nf = openFace >= 0 ? openFace : monoFace;
    if (nf >= 0) {
      const axis = Math.floor(nf / 2), side = nf % 2;
      const step = this.bestTurn(state, fc);
      // One ply is the whole story most of the time. When every single turn
      // costs something, the board still has an answer one ply deeper - a
      // setup turn and the turn that pays - so the learner is not left to
      // guess where the counts alone cannot help.
      const pair = step ? null : this.bestTurnPair(state, fc);
      // And when even the pair is empty the board is not out of moves, it is
      // out of *cheap* moves: following the hint walks a learner into exactly
      // that position on nearly every scrambled board (476 of 480 in a fixed
      // walk on the 3×3, 473 of 480 on the 2⁴), so the silence is not an edge
      // case - it is where the guide usually goes quiet. One more ply answers
      // most of those, inside a node budget.
      const plan = step || pair ? null : this.bestTurnPlan(state, fc);
      next = {
        index: nf, axis, side,
        label: this.faceLabel(axis, side),
        ownTurn: this.faceTurn(axis, side),
        turn: step ? step.token : null,
        gain: step ? step.gain : null,
        pair,
        plan,
        mono: !!fc.mono[nf],
        away: fc.away[nf],
      };
    }
    return { faces: fc.faces, done: fc.done, settled: fc.settled, next };
  }

  // Per-face counts on their own, so the hint can score candidate turns without
  // recursing into the hint.
  _faceCounts(state) {
    const faces = this.dim * 2;
    const first = new Int32Array(faces).fill(-1);
    const mono = new Uint8Array(faces).fill(1);
    const home = new Uint8Array(faces).fill(1);
    const away = new Int32Array(faces);
    for (let i = 0; i < state.length; i++) {
      const f = this.axis[i] * 2 + this.side[i];
      const id = state[i];
      const colour = this.axis[id] * 2 + this.side[id];
      if (first[f] < 0) first[f] = colour;
      else if (first[f] !== colour) mono[f] = 0;
      if (id !== i) { home[f] = 0; away[f]++; }
    }
    let done = 0, settled = 0;
    for (let f = 0; f < faces; f++) {
      if (mono[f]) done++;
      if (home[f]) settled++;
    }
    return { faces, mono, home, away, done, settled };
  }

  // The face turn itself: the face's own slice moved on that axis's default
  // plane. Built as a move object, not a token, so a board whose face letter is
  // also a block letter (`B` on 4D) cannot produce an unplayable suggestion.
  faceMove(axis, side) {
    const plane = this.defaultPlaneForFace(axis);
    const na = this.dims[axis];
    return {
      kind: 'slice', plane,
      dir: baseDir(axis, side, plane[0], plane[1]),
      fixed: [[axis, side === 1 ? na - 1 : 0]],
    };
  }

  // The one turn the board is asking for right now, verified on the board
  // itself. A face's own turn is not that move: turning a face only shuffles
  // that face's own stickers, so a face that is not one colour stays that way
  // (on 2⁴ after `R(YZ)` the own turn of the named face drops the monochrome
  // count 4 → 2 and pushes 32 stickers away out to 46). So every face turn is
  // tried in both directions and the one that adds the most finished work wins:
  // more one-colour faces, then more really finished faces, then more stickers
  // home. A turn that would take any of those away is never suggested.
  bestTurn(state, base) {
    const base_ = base ?? this._faceCounts(state);
    let best = null;
    for (let a = 0; a < this.dim; a++) {
      for (const side of [0, 1]) {
        const own = this.faceMove(a, side);
        for (const mv of [own, this.inverseMove(own)]) {
          let st;
          try { st = this.applyMove(state, mv); } catch { continue; }
          const f = this._faceCounts(st);
          const gain = {
            faces: f.done - base_.done,
            settled: f.settled - base_.settled,
            away: awaySum(base_) - awaySum(f),
          };
          if (gain.faces < 0 || gain.settled < 0) continue;
          if (gain.faces === 0 && gain.settled === 0 && gain.away <= 0) continue;
          if (best && !betterGain(gain, best.gain)) continue;
          best = { token: this.labelForMove(mv), gain };
        }
      }
    }
    return best;
  }

  // The answer when no single turn adds anything: a setup turn that costs a
  // little, then the best turn from there. The promise is on the pair, not on
  // its halves - a face often has to be broken before it can be finished - and
  // the pair is only offered when it nets progress over the board as it stands,
  // never when it takes a count backwards. Checked on the board itself, like
  // `bestTurn`, and skipped on boards too big to search inside a frame.
  bestTurnPair(state, base) {
    if (this.family === 'mosaic') return null;
    if ((4 * this.dim) * (4 * this.dim) * state.length > TWO_PLY_BUDGET) return null;
    const base_ = base ?? this._faceCounts(state);
    const away0 = awaySum(base_);
    let best = null;
    for (let a = 0; a < this.dim; a++) {
      for (const side of [0, 1]) {
        const own = this.faceMove(a, side);
        for (const mv of [own, this.inverseMove(own)]) {
          let mid;
          try { mid = this.applyMove(state, mv); } catch { continue; }
          const step = this.bestTurn(mid);
          if (!step) continue;
          let fin;
          try { fin = this.applyToken(mid, step.token).state; } catch { continue; }
          const f = this._faceCounts(fin);
          const gain = {
            faces: f.done - base_.done,
            settled: f.settled - base_.settled,
            away: away0 - awaySum(f),
          };
          if (gain.faces < 0 || gain.settled < 0) continue;
          if (gain.faces === 0 && gain.settled === 0 && gain.away <= 0) continue;
          if (best && !betterGain(gain, best.gain)) continue;
          best = { first: this.labelForMove(mv), second: step.token, gain };
        }
      }
    }
    return best;
  }

  // The last resort before silence: a plan of up to three face turns whose
  // *net* effect over the board as it stands is progress. Same promise as
  // `bestTurn` and `bestTurnPair` - the net gain is measured on the board and
  // no face count ever goes backwards - but the search may look three plies
  // deep, and the intermediate moves are free to cost nothing while the plan as
  // a whole pays. Node-budgeted, so a board too big to search returns null in
  // one breath and the page keeps the plain line.
  bestTurnPlan(state, base, depth = 3, nodes = PLAN_NODES, scanBudget = PLAN_SCAN_BUDGET) {
    if (this.family === 'mosaic') return null;
    if (nodes * state.length > scanBudget) return null;
    const base_ = base ?? this._faceCounts(state);
    const away0 = awaySum(base_);
    let budget = nodes;
    const find = (st, left) => {
      for (let a = 0; a < this.dim; a++) {
        for (const side of [0, 1]) {
          const own = this.faceMove(a, side);
          for (const mv of [own, this.inverseMove(own)]) {
            if (budget-- <= 0) return null;
            let nx;
            try { nx = this.applyMove(st, mv); } catch { continue; }
            const f = this._faceCounts(nx);
            const gain = {
              faces: f.done - base_.done,
              settled: f.settled - base_.settled,
              away: away0 - awaySum(f),
            };
            if (gain.faces < 0 || gain.settled < 0) continue;
            const token = this.labelForMove(mv);
            if (gain.faces > 0 || gain.settled > 0 || gain.away > 0) return { tokens: [token], gain };
            if (left > 1) {
              const sub = find(nx, left - 1);
              if (sub) return { tokens: [token, ...sub.tokens], gain: sub.gain };
            }
          }
        }
      }
      return null;
    };
    return find(state, depth);
  }

  // The answer a quiet board still has, one ply further down: the same net-gain
  // promise as `bestTurnPlan`, a wider node budget and four plies instead of
  // three. Bounded by a higher scan budget so a board too big to search (the 3⁵,
  // the 2¹⁰ dekeract) returns null at once, and never called by the hint itself
  // - the learner asks for it, because it may take half a second.
  deepTurnPlan(state, base) {
    return this.bestTurnPlan(state, base, DEEP_DEPTH, DEEP_NODES, DEEP_SCAN_BUDGET);
  }

  // The move that works one face: its own label, plus the plane it turns on for
  // a board whose console needs a plane (4D+ turns `R` on the default YZ plane).
  faceTurn(axis, side) {
    return this.labelForMove(this.faceMove(axis, side));
  }

  stateHash(state) {
    if (this._wasm) {
      const w = this._wasm;
      const n = this.stickerCount;
      new Uint32Array(w.memory.buffer, this._wstate, n).set(state);
      const h = w.puzzle_hash(this._wh, this._wstate);
      return BigInt.asUintN(64, h).toString(16).padStart(16, '0');
    }
    let h = 0xcbf29ce484222325n;
    const mask = 0xffffffffffffffffn;
    for (let i = 0; i < state.length; i++) {
      const v = state[i];
      for (let b = 0; b < 4; b++) {
        h ^= BigInt((v >>> (8 * b)) & 0xff);
        h = (h * 0x100000001b3n) & mask;
      }
    }
    return h.toString(16).padStart(16, '0');
  }

  faceIdOfSticker(homeIndex) {
    if (this.family === 'mosaic') return homeIndex;
    return this.axis[homeIndex] * 2 + this.side[homeIndex];
  }

  scramble(seed, len = 20) {
    if (this._wasm) {
      const w = this._wasm;
      let r = w.puzzle_scramble(this._wh, BigInt(seed), len, this._wbuf, this._wbufCap);
      if (r < 0) {
        const need = -r;
        w.dealloc(this._wbuf, this._wbufCap);
        this._wbufCap = Math.max(need + 64, this._wbufCap * 2);
        this._wbuf = w.alloc(this._wbufCap);
        r = w.puzzle_scramble(this._wh, BigInt(seed), len, this._wbuf, this._wbufCap);
      }
      if (r >= 0) {
        const bytes = new Uint8Array(w.memory.buffer, this._wbuf, r);
        return JSON.parse(new TextDecoder().decode(bytes));
      }
    }
    return null;
  }
}
