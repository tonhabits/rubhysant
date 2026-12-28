# The RUBHYSANT Puzzle Universe

This document explains the mathematics and mechanics behind the 34 worlds: what a "twisty puzzle" is in RUBHYSANT, how each family is modelled, how moves are named, which solvers exist, and how higher dimensions are rendered.

## 1. One model for every world

Every puzzle — a 3×3 mosaic, a 7×7 cube, a tesseract, a torus — is represented as a finite set of **sticker positions**.

- A **state** is a permutation: `state[i]` is the home sticker currently sitting at position `i`. The solved state is the identity permutation.
- A **move** is also a permutation: `perm[i]` is the destination of the sticker at position `i`. Applying a move computes `new[perm[i]] = old[i]`.
- A **move sequence** is composition of permutations. This is why one engine can scramble, replay, verify, solve and measure every family.

Group telemetry (`group.rs`) decomposes any state into cycles and reports:

| Metric | Meaning |
| --- | --- |
| `stickers` | Number of sticker positions. |
| `in_place` | Stickers already home. |
| `cycles` | Number of cycles in the permutation (including fixed points). |
| `order` | LCM of cycle lengths, capped at 10¹⁸ — how many times the sequence must repeat to return to solved. |
| `parity` | `+1` if the permutation is even, `−1` if odd. |
| `max_cycle` | Length of the longest cycle. |

## 2. Families

### 2.1 Mosaic (2D)

An `n×n` grid of cells (`n` = 2…12). A move rotates a 2×2 block of cells by ±90°: `B(x,y)+` / `B(x,y)-`.

Three topologies:

- **Plane** — blocks must lie inside the board (`x, y ∈ [0, n−2]`).
- **Torus** — coordinates wrap modulo `n`; blocks may start anywhere (`x, y ∈ [0, n−1]`).
- **Klein bottle** — wrapping across the top/bottom boundary also reflects `x → n−1−x`. The board has only one side.

Stickers are indexed row-major: `index = y·n + x`. The 3×3 mosaic has 9 stickers and 9! = 362,880 states, which makes an exact BFS solver feasible for all three topologies.

### 2.2 Hypercube (3D–10D)

A D-dimensional hypercube is the Cartesian product of D intervals of lengths `dims[0..D]` (each 2…12, D = 2…10). A sticker lives on a facet: it has a **normal** `(axis a, side s)` and a **position** `coords[0..D]` where `coords[a]` is `0` (low side) or `dims[a]−1` (high side).

Sticker layout per axis `a`:

```
axis_cells[a] = product of dims[j] for j != a
offsets[a]    = sum of 2 * axis_cells[k] for k < a
index(a, s, coords) = offsets[a] + s * axis_cells[a] + cell(coords without axis a)
```

The total sticker count is `2 · Σ_a axis_cells[a]`:

| Puzzle | Stickers |
| --- | --- |
| 2×2×2 | 24 |
| 3×3×3 | 54 |
| 4×4×4 | 96 |
| 5×5×5 | 150 |
| 2⁴ tesseract | 64 |
| 3⁴ tesseract | 216 |
| 2⁵ penteract | 160 |
| 3⁵ penteract | 810 |
| 2⁶ hexeract | 384 |
| 2⁷ hepteract | 896 |
| 2⁸ octeract | 2,048 |
| 2⁹ enneract | 4,608 |
| 2¹⁰ dekeract | 10,240 |

A **slice move** `Slice { plane: [b, c], dir, fixed: [(a, v)] }` rotates the 2D plane `(b, c)` by ±90° for every sticker whose coordinate on the fixed axis `a` equals `v`. The rotation acts on coordinates:

```
u = 2·p[b] − (dims[b]−1)
v = 2·p[c] − (dims[c]−1)
dir = +1: (u', v') = (−v, u)
dir = −1: (u', v') = (v, −u)
p'[b] = (u' + dims[b]−1) / 2
p'[c] = (v' + dims[c]−1) / 2
```

Normals rotate too: a normal along `b` becomes a normal along `c` (sign depends on direction and side), and vice versa; normals along other axes are unchanged.

Constraints enforced by `permutation()`:

- `b < c`, both `< D`.
- `dims[b] == dims[c]` (the rotated plane must be square).
- Fixed axes must be distinct, not `b` or `c`, and `v < dims[a]`.
- **3×3 fixed-center rule**: for a uniform 3×3×3 cube, `is_uniform_cube()` is true (exactly 3 axes, all length 3) and middle slices (`v = 1`) are rejected; wide moves are rejected in notation parsing. For 4D+ hypercubes `is_uniform_cube()` is false, so inner slices are allowed — they are what makes 4D+ puzzles interesting.

### 2.3 Torus (D-dimensional)

A D-dimensional periodic grid of size `n` per axis (`D` = 2…8, `n` = 2…8). Every cubie has `2D` stickers (one per axis and side). Slice moves rotate plane `(b, c)` on layer `a = v` exactly like a hypercube, but coordinates wrap with `rem_euclid(n)` instead of being bounded. Sticker index:

```
cubie = Σ_j coords[j] · n^j
index = (cubie · D + axis) · 2 + side
```

The 3D torus 3×3×3 has 162 stickers; the 5D torus 2⁵ has 320 stickers.

## 3. Notation

### 3.1 Canonical tokens

Canonical tokens are unambiguous and used for verification, storage and replay.

| Form | Example | Meaning |
| --- | --- | --- |
| Slice | `XY@Z=2-` | Rotate plane XY on the layer where Z = 2, direction −. |
| Slice (no fixed axis) | `XY@+` | Rotate plane XY across the whole puzzle (torus / 2D). |
| Block | `B(0,1)+` | Rotate the 2×2 block at (0,1) clockwise. |

### 3.2 Friendly notation

Friendly tokens are parsed into one or more canonical moves.

**3D cubes**

- Faces: `R L U D F B` (axis 0/1/2, high/low side).
- Modifiers: `'` (inverse), `2` (half turn = two quarter turns).
- Slice depth: `2R` = second layer from the R face; `3R`, etc.
- Wide moves: `Rw` = `R` + `2R` (requires side ≥ 3; not available on 3×3).
- Middle slices: `M` (like L), `E` (like D), `S` (like F) — only for odd cubes ≥ 5×5, because 3×3 centers are fixed.

**4D hypercubes**

- Faces: `R L U D F B` on axes X, Y, Z and `A K` on axis W (high/low).
- A rotation plane is required: `R(YZ)`, `U(XW)'`, `A(XY)2`.
- Depth prefixes work the same: `2R(YZ)`.

**5D+ hypercubes**

- Faces are written as axis + side: `X+`, `X−`, `Y+`, … (or `R`, `L`, … for the first three axes).
- Plane in parentheses: `X+(YZ)`, `W-(VU)2`.

**Mosaic**

- Only `B(x,y)+` / `B(x,y)-`.

### 3.3 Direction convention

The base direction of a face turn is derived from the orientation of the face normal relative to the rotation plane:

```
baseDir(axis a, side s, plane b, c) = −sign(s) · sign3(a, b, c)
```

where `sign(s)` is +1 for the high side and −1 for the low side, and `sign3` is the parity of the permutation `(a, b, c)`. This makes `R` on a 3D cube rotate the right face clockwise when looking at it from +X, matching WCA conventions.

## 4. Scramblers

`scramble_moves(puzzle, len, seed)` uses a deterministic SplitMix64 RNG seeded by `seed_from(&[...])` (FNV-1a over strings). It rejects:

- moves that are invalid for the puzzle (`permutation()` returns an error),
- immediate repeats and inverses of the previous move,
- consecutive turns of the same layer or the same plane.

It then replays the scramble and, if the result happens to be solved, appends one more valid move. The same seed always produces the same scramble on every platform and in both the Rust and JS engines.

For uniform 3×3 cubes, random moves only use outer faces (`v ∈ {0, 2}`); for 4D+ hypercubes any layer is allowed.

## 5. Solvers

| Puzzle | Method | Notes |
| --- | --- | --- |
| Mosaic 3×3 (plane / torus / Klein) | Exact BFS over 9! states | Precomputed distance table per topology; returns shortest token sequence. |
| 2×2×2 cube | Two-phase solver (`wasm-rubiks-solver`) | Facelet string conversion; odd corner parity handled by embedding into a 3×3 with one edge swap. |
| 3×3×3 cube | Two-phase solver with embedded pruning tables (`assets/pruning_tables.bin`) | Solution replayed on the native engine before being returned. |
| Everything else | — | "Dimensional meditation": the Codex explains why higher-dimensional solving is a research frontier. |

The solver is exposed in the UI as **Solver** and via `POST /api/sessions/{id}/solve`. Assisted completions are flagged (`assisted: true`), grant ¼ rewards, and are excluded from leaderboards.

## 6. Rendering N dimensions

The renderer (`web/js/renderer.js`) is a custom WebGL2 pipeline with no 3D library.

### 6.1 Geometry

- **Mosaic** — each cell is a quad on a parametric surface:
  - Plane: flat square.
  - Torus: `((R + r·cos v)·cos u, (R + r·cos v)·sin u, r·sin v)`.
  - Klein bottle: figure-8 immersion with `u = 2π·y/n`, `v = 2π·x/n`.
- **Quads mode (3D–6D)** — each sticker is drawn as solid quads: for a sticker on axis `a`, the remaining `D−1` tangent axes generate `C(D−1, 2) · 2^(D−3)` quads (1 for 3D, 6 for 4D, 24 for 5D, 80 for 6D). A dark core cube is drawn for 3D cubes.
- **Billboards mode (7D–10D)** — stickers are rendered as soft point sprites at their projected centers, with a translucent cubie-grid skeleton for spatial context.

### 6.2 Projection

1. Apply lens rotations: for each lens plane `(i, j)` with angle θ, rotate coordinates `(p[i], p[j])`.
2. Iterative perspective from the highest dimension down to 3D:
   ```
   for k = D−1 … 3:
       scale = f / max(dist − p[k], 0.25)
       p[0..k] *= scale
   ```
   with `dist = 3.6 + 0.22·(D−4)` and `f = 1.9 − 0.03·(D−4)`.
3. Orbit camera (yaw, pitch, distance) and a 42° perspective matrix.

### 6.3 Lens planes

For D ≥ 4 the renderer exposes lens planes `(i, D−1)` for `i < D−1`, plus `(i, D−2)` for `i < D−2` when D ≥ 5. Default angles open the inner cells so the puzzle reads as a 4D+ object. Dragging with the right mouse button (or Shift + drag) adjusts the first two lens planes; the sliders in the Play Lab expose every plane.

### 6.4 Animation

`animateMove(move, prevState, newState, ms)` stores the inverse permutation and the move plane. During the animation, each sticker's geometry is drawn from its previous position, rotated by `ease(t)·dir·90°` around the move plane, while its color comes from the new state. This gives a smooth twist for slices and 2×2 block rotations for mosaics.

## 7. The catalog

34 puzzles across five acts, each with a trial, par moves/time, difficulty 1–10, accent color, render mode and solver flag.

| Act | Theme | Puzzles |
| --- | --- | --- |
| I — Fajar | First steps | Mosaik 3×3, Kubus 2×2, Kuboid 2×2×3, Mosaik 4×4, Kubus 3×3, Kuboid 2×3×3 |
| II — Cakrawala Ketiga | Big cubes & cuboids | Kuboid 2×2×4, Kubus 4×4, Kuboid 3×3×4, Kuboid 3×4×4, Kubus 5×5, Kuboid 3×3×5, Kubus 6×6, Kuboid 4×4×5, Kubus 7×7 |
| III — Gerbang Keempat | 4D & topology | Mosaik Torus 3×3, Mosaik Klein 3×3, Torus 3×3×3, Tesseract 2⁴, Hiperkuboid 2×2×3×3, Tesseract 3⁴, Tesseract 4⁴, Mosaik Torus 4×4, Mosaik Klein 4×4, Torus 4D 2⁴ |
| IV — Melampaui Bayangan | 5D–6D | Penteract 2⁵, Torus 5D 2⁵, Penteract 3⁵, Hexeract 2⁶, Hexeract 3⁶ |
| V — Yang Tak Terjangkau | 7D–10D | Hepteract 2⁷, Octeract 2⁸, Enneract 2⁹, Dekeract 2¹⁰ |

The full list with sticker counts, render modes and solver availability is rendered dynamically in the Codex inside the app (`#/codex`).

## 8. Why these numbers?

For an N×N×N cube the number of reachable positions grows super-exponentially: 2×2 has 3.67 million, 3×3 has 4.3×10¹⁹, 4×4 about 7.4×10⁴⁵, 5×5 about 2.8×10⁷⁴, 6×6 about 1.6×10¹¹⁶. Higher-dimensional puzzles explode even faster because each new axis multiplies the number of facets and the number of independent slice layers. RUBHYSANT does not enumerate state spaces for these puzzles — it manipulates permutations directly, which is O(stickers) per move regardless of how astronomically large the state space is.
