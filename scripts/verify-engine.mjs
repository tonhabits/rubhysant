#!/usr/bin/env node
// Cross-check the browser JS engine AND the Rust WASM core against fixtures
// exported by the Rust core.
//
//   cargo run -p rubhysant-cli -- export-fixtures --out fixtures.json
//   node scripts/verify-engine.mjs fixtures.json

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { PuzzleEngine } from '../web/js/engine.js';
import { setWasm } from '../web/js/wasm.js';

const here = dirname(fileURLToPath(import.meta.url));
const file = resolve(process.argv[2] || resolve(here, '..', 'fixtures.json'));
const doc = JSON.parse(readFileSync(file, 'utf8'));
const SAFE = 9007199254740991;

async function loadWasm() {
  try {
    const bytes = readFileSync(resolve(here, '..', 'web', 'assets', 'rubhysant_core.wasm'));
    const { instance } = await WebAssembly.instantiate(bytes, {});
    return instance.exports;
  } catch (e) {
    console.warn('WASM core not loaded:', e.message);
    return null;
  }
}

function checkAll(label) {
  let pass = 0;
  let fail = 0;
  const failures = [];
  for (const fx of doc.fixtures) {
    try {
      const eng = new PuzzleEngine(fx.kind);
      let state = eng.solvedState();
      for (const tok of fx.scramble) for (const mv of eng.parseToken(tok)) state = eng.applyMove(state, mv);
      const hash = eng.stateHash(state);
      if (hash !== fx.state_hash) throw new Error('state hash ' + label + '=' + hash + ' rust=' + fx.state_hash);
      const m = eng.metrics(state);
      for (const k of ['in_place', 'cycles', 'parity', 'max_cycle']) {
        if (Number(m[k]) !== Number(fx.metrics[k])) throw new Error(k + ' ' + label + '=' + m[k] + ' rust=' + fx.metrics[k]);
      }
      const wantOrder = Number(fx.metrics.order);
      if (wantOrder <= SAFE) {
        if (m.order !== wantOrder) throw new Error('order ' + label + '=' + m.order + ' rust=' + wantOrder);
      } else if (Math.abs(m.order - wantOrder) > Math.max(1, wantOrder) * 1e-12) {
        throw new Error('order ' + label + '=' + m.order + ' rust=' + wantOrder);
      }
      if (fx.solution && fx.solution.length) {
        let s2 = state;
        for (const tok of fx.solution) for (const mv of eng.parseToken(tok)) s2 = eng.applyMove(s2, mv);
        if (!eng.isSolved(s2)) throw new Error('solution did not reach solved state');
      }
      if (fx.solution && fx.solution.length && fx.solved_after_solution === false) throw new Error('rust fixture reports unsolved solution');
      let s3 = eng.solvedState();
      for (const tok of fx.scramble) s3 = eng.applyToken(s3, tok).state;
      if (eng.stateHash(s3) !== fx.state_hash) throw new Error('applyToken hash mismatch');
      eng.dispose?.();
      pass++;
    } catch (e) {
      fail++;
      failures.push(fx.puzzle_id + ': ' + e.message);
    }
  }
  console.log('RUBHYSANT ' + label + ' cross-check: ' + pass + '/' + doc.fixtures.length + ' puzzles match Rust (' + fail + ' failed)');
  for (const f of failures) console.log('  x ' + f);
  return fail === 0;
}

setWasm(null);
const jsOk = checkAll('JS');
const wasm = await loadWasm();
let wasmOk = true;
if (wasm) {
  setWasm(wasm);
  wasmOk = checkAll('WASM');
  const eng = new PuzzleEngine(doc.fixtures[0].kind);
  if (!eng._wasm) { console.log('  x WASM engine did not attach'); wasmOk = false; }
  eng.dispose();
} else {
  console.log('WASM core unavailable — skipped WASM cross-check');
}
process.exit(jsOk && wasmOk ? 0 : 1);
