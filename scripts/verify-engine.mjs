#!/usr/bin/env node
// Cross-check the browser JS engine against fixtures exported by the Rust core.
//
//   cargo run -p rubhysant-cli -- export-fixtures --out fixtures.json
//   node scripts/verify-engine.mjs fixtures.json
//
// For every puzzle in the catalog the Rust core exports a deterministic
// scramble, the resulting state hash, group metrics and (when available) a
// solver solution. The JS mirror must reproduce the exact same state hash and
// metrics, and its own replay of the solution must reach the solved state.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { PuzzleEngine } from '../web/js/engine.js';

const here = dirname(fileURLToPath(import.meta.url));
const file = resolve(process.argv[2] || resolve(here, '..', 'fixtures.json'));
const doc = JSON.parse(readFileSync(file, 'utf8'));
const SAFE = 9007199254740991;

let pass = 0;
let fail = 0;
const failures = [];

for (const fx of doc.fixtures) {
  try {
    const eng = new PuzzleEngine(fx.kind);
    let state = eng.solvedState();
    for (const tok of fx.scramble) {
      for (const mv of eng.parseToken(tok)) state = eng.applyMove(state, mv);
    }
    const hash = eng.stateHash(state);
    if (hash !== fx.state_hash) throw new Error(`state hash js=${hash} rust=${fx.state_hash}`);
    const m = eng.metrics(state);
    for (const k of ['in_place', 'cycles', 'parity', 'max_cycle']) {
      if (Number(m[k]) !== Number(fx.metrics[k])) throw new Error(`${k} js=${m[k]} rust=${fx.metrics[k]}`);
    }
    const wantOrder = Number(fx.metrics.order);
    if (wantOrder <= SAFE) {
      if (m.order !== wantOrder) throw new Error(`order js=${m.order} rust=${wantOrder}`);
    } else if (Math.abs(m.order - wantOrder) > Math.max(1, wantOrder) * 1e-12) {
      throw new Error(`order js=${m.order} rust=${wantOrder}`);
    }
    if (fx.solution && fx.solution.length) {
      let s2 = state;
      for (const tok of fx.solution) for (const mv of eng.parseToken(tok)) s2 = eng.applyMove(s2, mv);
      if (!eng.isSolved(s2)) throw new Error('solution did not reach solved state in JS engine');
    }
    if (fx.solution && fx.solution.length && fx.solved_after_solution === false) throw new Error('rust fixture reports unsolved solution');
    pass++;
  } catch (e) {
    fail++;
    failures.push(`${fx.puzzle_id}: ${e.message}`);
  }
}

console.log(`RUBHYSANT engine cross-check: ${pass}/${doc.fixtures.length} puzzles match Rust (${fail} failed)`);
for (const f of failures) console.log('  x ' + f);
process.exit(fail ? 1 : 0);
