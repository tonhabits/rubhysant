#!/usr/bin/env node
// Benchmark the JS mirror against the Rust WASM core in Node.
//   node scripts/bench-engine.mjs

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { PuzzleEngine } from '../web/js/engine.js';
import { setWasm } from '../web/js/wasm.js';

const here = dirname(fileURLToPath(import.meta.url));
const wasmBytes = readFileSync(resolve(here, '..', 'web', 'assets', 'rubhysant_core.wasm'));
const { instance } = await WebAssembly.instantiate(wasmBytes, {});
const wasm = instance.exports;

const cases = [
  { name: 'cube-3', kind: { family: 'hypercube', dims: [3, 3, 3] }, tokens: ['R', 'U', "R'", "U'", 'F', 'D', 'L', 'B'], iters: 4000 },
  { name: 'hyper-34', kind: { family: 'hypercube', dims: [3, 3, 3, 3] }, tokens: ['R(YZ)', 'U(XW)', "F(XW)'", 'A(XY)', 'L(YW)', "D(XZ)'"], iters: 1500 },
  { name: 'hyper-35', kind: { family: 'hypercube', dims: [3, 3, 3, 3, 3] }, tokens: ['R(YZ)', 'U(XW)', "F(XW)'", 'A(XY)', 'L(YW)', "D(XZ)'"], iters: 200 },
  { name: 'hyper-26', kind: { family: 'hypercube', dims: [2, 2, 2, 2, 2, 2] }, tokens: ['R(YZ)', 'U(XW)', "F(XW)'", 'A(XY)'], iters: 400 },
  { name: 'hyper-210', kind: { family: 'hypercube', dims: [2, 2, 2, 2, 2, 2, 2, 2, 2, 2] }, tokens: ['R(YZ)', 'U(XW)', "F(XW)'", 'A(XY)'], iters: 300 },
];

function bench() {
  const out = [];
  for (const c of cases) {
    const eng = new PuzzleEngine(c.kind);
    let state = eng.solvedState();
    for (let i = 0; i < 20; i++) state = eng.applyToken(state, c.tokens[i % c.tokens.length]).state;
    const t0 = performance.now();
    for (let i = 0; i < c.iters; i++) state = eng.applyToken(state, c.tokens[i % c.tokens.length]).state;
    const tApply = performance.now() - t0;
    const t1 = performance.now();
    let m;
    for (let i = 0; i < c.iters; i++) m = eng.metrics(state);
    const tMetrics = performance.now() - t1;
    const t2 = performance.now();
    let h;
    for (let i = 0; i < c.iters; i++) h = eng.stateHash(state);
    const tHash = performance.now() - t2;
    out.push({ name: c.name, iters: c.iters, apply: tApply, metrics: tMetrics, hash: tHash, stickers: eng.stickerCount, engine: eng._wasm ? 'wasm' : 'js', order: m.order, hashVal: h });
    eng.dispose();
  }
  return out;
}

setWasm(null);
const js = bench();
setWasm(wasm);
const w = bench();
console.log('RUBHYSANT engine benchmark (lower is better)\n');
let mismatches = 0;
for (let i = 0; i < cases.length; i++) {
  const a = js[i], b = w[i];
  const sp = (x, y) => (x / Math.max(y, 0.001)).toFixed(1) + '×';
  console.log(a.name + ' (' + a.stickers + ' stickers, ' + a.iters + ' iters)');
  console.log('  applyToken : JS ' + a.apply.toFixed(1) + ' ms  WASM ' + b.apply.toFixed(1) + ' ms  → ' + sp(a.apply, b.apply) + ' faster');
  console.log('  metrics    : JS ' + a.metrics.toFixed(1) + ' ms  WASM ' + b.metrics.toFixed(1) + ' ms  → ' + sp(a.metrics, b.metrics) + ' faster');
  console.log('  stateHash  : JS ' + a.hash.toFixed(1) + ' ms  WASM ' + b.hash.toFixed(1) + ' ms  → ' + sp(a.hash, b.hash) + ' faster');
  if (a.hashVal !== b.hashVal) { mismatches++; console.log('  !! hash mismatch between JS and WASM'); }
}
if (mismatches) {
  console.error('FAIL: ' + mismatches + ' engine state hash mismatch(es) between JS and WASM');
  process.exit(1);
}

