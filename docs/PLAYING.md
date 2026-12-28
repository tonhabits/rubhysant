# Playing RUBHYSANT

## Getting in

Open the server URL (default `http://127.0.0.1:8787`). You can:

- **Masuk / Sign in** with an existing account,
- **Daftar / Register** a new explorer (150 Prism Credits + three starter items),
- **Tamu / Guest** to explore immediately with a temporary account.

The auth screen shows a live tesseract 3⁴ rotating behind the form.

## The Play Lab

`#/play/<puzzleId>` is the workbench:

| Area | What it does |
| --- | --- |
| **Stage** | WebGL2 canvas. Drag to orbit the camera; scroll to zoom. On 4D+ puzzles, drag with the right mouse button or Shift + drag to rotate the lens planes. |
| **HUD** | Mode chip, puzzle chip, par (for trials), timer, move count, FPS, solved status. |
| **Move console** | Type moves and press Enter: `R U R' U'`, `R(YZ) U(XW)'`, `B(0,0)+`. Multiple tokens separated by spaces run in order. |
| **Actions** | Scramble (free mode), Undo, Reset, Solver (when available), Share. |
| **Left panel** | Puzzle picker (all 34 worlds) and mode info: trial brief, event challenge, expedition, room, or replay details. |
| **Right panel** | Move palette (grouped by face), lens sliders, group telemetry, history, skins. |

### Modes

- **Free** — pick any puzzle, scramble as often as you like.
- **Trial** — enter from the Ladder (`#/ladder`). Fixed seed; earn 1–3 stars by par moves/time.
- **Daily** — one puzzle per UTC day, same scramble for everyone.
- **Event** — seasonal or community event challenges from the Arena.
- **Expedition** — community-made challenges from Commons or Studio.
- **Room** — live race against Archivists or friends; progress is broadcast in real time.
- **Replay** — watch any leaderboard run step by step (`#/play/<puzzle>?replay=<runId>`).

## Controls

| Input | Action |
| --- | --- |
| Left drag on stage | Orbit camera (yaw / pitch) |
| Right drag or Shift + drag (4D+) | Rotate lens planes |
| Mouse wheel | Zoom |
| Move palette buttons | Apply a move |
| Move console + Enter | Apply typed moves |
| `Ctrl+K` / `Cmd+K` | Command palette (pages, puzzles, actions) |
| Lens sliders | Set any lens plane angle directly |

## Notation cheat sheet

### 3D cubes

| Token | Meaning |
| --- | --- |
| `R L U D F B` | Outer faces (right, left, up, down, front, back) |
| `R'` | Inverse (counter-clockwise) |
| `R2` | Half turn |
| `2R` | Second layer from the R face |
| `Rw` | Wide move: `R` + `2R` (cubes ≥ 4×4; not on 3×3) |
| `M E S` | Middle slices (odd cubes ≥ 5×5 only; 3×3 centers are fixed) |

### 4D hypercubes

Faces: `R L U D F B` on axes X, Y, Z and `A K` on axis W. A rotation plane is required:

```
R(YZ)     rotate the R face in the YZ plane
U(XW)'    inverse rotation of the U face in the XW plane
A(XY)2    half turn of the A face in the XY plane
2R(YZ)    second layer from R
```

### 5D+ hypercubes

Faces are axis + side: `X+`, `X-`, `Y+`, … with the rotation plane in parentheses:

```
X+(YZ)    W-(VU)2
```

### Mosaics

```
B(0,0)+   rotate the 2×2 block at (0,0) clockwise
B(1,1)-   counter-clockwise
```

### Canonical tokens

The server stores and verifies canonical tokens: `XY@Z=2-` (plane XY, fixed axis Z = 2, direction −) and `B(0,1)+`. The UI shows friendly labels; both forms are accepted in the move console.

## Reading the puzzle

- **Telemetry** shows the group-theoretic fingerprint of the current state: stickers, stickers in place, cycles, order (how many repetitions return to solved), parity and longest cycle.
- **Lens sliders** (`XY`, `XZ`, `XW`, `YW`, …) control how higher dimensions fold into 3D. Rotating a lens plane "opens" the inner cells; if two stickers look stacked, they are separated along a higher axis.
- **Skins** change the sticker palette. Equip skins from the Bazaar or Profile; the Play Lab also offers a quick skin row.

## Progression

- **XP & levels** — every accepted run grants XP. Levels unlock titles: Pengembara → Penjelajah → Arsitek Dimensi → Penjaga Prisma → Arsiparis → Legenda Semesta. Level-ups grant bonus Prism Credits.
- **Prism Credits** — earned from runs, trials, events, daily challenges and level-ups; spent in the Bazaar.
- **Ladder** — 34 trials across five acts. Each trial requires the previous one; stars depend on par moves/time.
- **Season** — seasonal XP unlocks tier rewards (credits, exclusive skins, titles) claimable in Profile.
- **Achievements** — 18 badges for milestones: first solve, 4D/5D/7D solves, Klein & torus solves, cuboid king, marathon, curator, architect, voice, seasoned, collector, act completions and more.
- **Daily & events** — separate leaderboards; event challenges can be replayed to improve your best time, and completing every challenge grants a bonus.

## Solver etiquette

The **Solver** button asks the server for a solution from the current state and plays it for you. Assisted runs:

- are marked `assisted`,
- grant ¼ XP and credits,
- never appear on main leaderboards.

Use it to learn how a puzzle moves — then reset and solve it yourself for the record.

## Tips for higher dimensions

1. **Start with 2⁴ (Tesseract 2⁴).** Every axis has length 2, so each face is a single 2×2 block; it is the friendliest 4D puzzle.
2. **Use the lens.** Rotate `XW` and `YW` to separate the inner and outer cubes. A move like `R(YZ)` only twists the R face in the YZ plane; `R(XW)` twists it in a different plane entirely.
3. **Commutators.** `A B A' B'` moves a few stickers while restoring the rest. On 4D+, commutators between different planes are the basic building block.
4. **Watch telemetry.** When `in_place` stops rising, undo and try a different plane; when `cycles` drops, you are consolidating.
5. **Torus and Klein mosaics** wrap around: a block at the edge continues on the opposite side (and on Klein, mirrored). Rotate the camera to see the seam.
6. **7D–10D** use billboard mode: each sticker is a glowing point inside a skeleton of cubie edges. Use the lens sliders to bring a layer forward; the move palette is grouped by face, with one plane per face.
