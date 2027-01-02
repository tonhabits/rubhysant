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
| **Stage** | WebGL2 canvas. Hover a sticker (3D–10D) to light its whole layer and show the turn arrow; on 4D+ the badge names the rotation plane (e.g. `U(XW)`). Drag the sticker and the layer follows the pointer, then snaps 90° with 150 ms easing (moves queue when you turn quickly); on 4D+ the drag direction chooses the face's rotation plane whose projected tangent matches the pointer. Drag empty space to orbit with inertia; scroll to zoom. On 4D+ puzzles, right-drag or Shift + drag rotates lens planes. |
| **HUD** | Mode chip, puzzle chip, par (for trials), timer (15 s inspection countdown with WCA-style **8 s** / **12 s** callouts, +2 s penalty when overrun, then solve time), move count, live TPS, FPS, solved status, WASM/JS engine badge. |
| **Move console** | Type moves and press Enter: `R U R' U'`, `R(YZ) U(XW)'`, `B(0,0)+`. Multiple tokens separated by spaces run in order. A group in brackets takes a repeat count — `(R U R' U')*6`, `(R U)6`, `(R(YZ) U(XZ))*120` — and `(R U)'` plays the group backwards, so a long algorithm is one command instead of a hundred tokens (at most 512 moves per command — a command past the cap, like `(R U)*100000`, is refused with that limit named rather than played); a command that cannot be read says why in the page's own language (unclosed bracket, stray bracket, empty group, a repeat with no count or a count below 1), never a fixed Indonesian line; face and plane letters are case-insensitive (`r` = `R`, `r(yz)'` = `R(YZ)'`), while the wide suffix `w` stays lowercase. On hypercube boards, `x` / `y` / `z` (optionally with `'` or `2`, any case) turn the view from the console too. |
| **Actions** | Scramble (free mode), **15s inspection** (I starts/cancels; while running a **Batalkan inspeksi** / **Cancel inspection** button appears and Esc cancels), Undo, Redo, Reset, Solver (when available), Share (copies the board link before a solve, and a result summary with time, moves, TPS and link after it; assisted runs say so), **Cara bermain** / **How to play** (interactive 4-step tour; also opens automatically once on first visit), **Panduan ND** / **ND guide** (4D+ only: the board's goal — how many stickers go back in order, how many faces are already one colour, how many are really finished — one colour is not a solve — and how to start from one cell — plus faces and planes, lens and projection, turning the view, console repeats — and a **Mulai panduan** / **Start the guide** button that closes the dialog and starts the guided walk from the step it named), Settings, Shortcuts, Report feedback. |
| **Left panel** | First-run guide (free play: four steps — pick puzzle, scramble, turn a sticker, solve — with `n/4` progress, a **Coba 2×2** / **Try 2×2** shortcut, and a persisted Hide button), puzzle picker (all 34 worlds), mode info (trial brief, event challenge, expedition, room members/chat/ready/start/rematch, replay details), and the current scramble sequence in friendly notation (`R`, `R'`, `R(YZ)`, `U(XW)`; mosaics keep `B(0,0)+`) with a **Salin scramble** / **Copy scramble** button that copies the same readable text. |
| **Right panel** | Move palette (grouped by face, with simple/complex/all filter, the **Putar Pandangan** / **Turn View** camera buttons and macros), lens sliders (with **Reset lensa** on 4D+ and **Reset kamera** for the orbit camera; both resets are spoken through the polite live region), group telemetry, history (with **Salin riwayat** / **Copy history** copying the friendly labels shown on the chips; clicking or activating a chip rewinds the board to that move, and the later moves stay on the redo stack for Ctrl+Y; past 40 moves a **Tampilkan semua (N)** / **Show all (N)** button expands every chip and becomes **Ringkas 40 terakhir** / **Show last 40**), skins. |

### Modes

- **Free** — pick any puzzle, scramble as often as you like.
- **Trial** — enter from the Ladder (`#/ladder`). Fixed seed; earn 1–3 stars by par moves/time.
- **Daily** — one puzzle per UTC day, same scramble for everyone.
- **Event** — seasonal or community event challenges from the Arena.
- **Expedition** — community-made challenges from Commons or Studio.
- **Room** — live race against Archivists or friends; progress is broadcast in real time.
- **Replay** — watch any leaderboard run step by step (`#/play/<puzzle>?replay=<runId>`).

## Controls

### Mouse & touch

| Input | Action |
| --- | --- |
| Hover a sticker (3D–10D) | Highlight the whole layer that would turn and show the direction arrow + face/plane badge (`R` on 3D, `U(XW)` on 4D+) |
| Left drag on a sticker (3D–10D) | Rotate that layer live with the pointer; on 4D+ the drag direction selects the matching rotation plane; release snaps to one 90° turn with 150 ms easing |
| Left drag on empty stage | Orbit camera (yaw / pitch) |
| Right drag or Shift + drag (4D+) | Rotate lens planes |
| Mouse wheel | Zoom |
| 15s inspection button | Start a 15-second WCA-style countdown with 8 s / 12 s callouts; overrun gives a +2 s penalty on the solve timer and is announced; while running, a **Batalkan inspeksi** / **Cancel inspection** button appears in the Actions row, and both the button, `I`, and Esc cancel it, resetting the timer and button |
| Cara bermain / How to play | Opens the 4-step interactive tour (board/layers, camera/keyboard, console/hints, timer/inspection); ArrowLeft/ArrowRight move between steps, Esc closes; the first visit opens it automatically once |
| Move palette buttons | Apply a move (fast presses queue their animations) |
| Move console + Enter | Apply typed moves; `↑` / `↓` recall earlier commands and return to the draft; `( … )*N` repeats a group and `( … )'` reverses it |
| Lens sliders | Set any lens plane angle directly |
| Lens row ↺ button | Zero that lens plane only, leaving the other planes as they are; the reset is announced through the live region |

### Keyboard shortcuts

| Key | Action |
| --- | --- |
| `R L U D F B` | Face turns; on 4D+ each letter uses that face's default plane (e.g. `R(YZ)`), while the palette and console expose every plane |
| `A K` | Face turns on the W axis (4D+) |
| `Shift` + face | Prime (inverse) turn, e.g. `Shift+R` = `R'` |
| `Alt` + face | Double turn, e.g. `Alt+R` = `R2` |
| `W` then face | Wide move (`W R` = `Rw`, cubes ≥ 3×3) |
| `M E S` | Middle slices (odd cubes ≥ 3×3; centers stay fixed) |
| `X` / `Y` / `Z` | Rotate the view around the X / Y / Z axis (every dimension; `Z` rolls the 4D+ projection) |
| Arrow keys | Orbit camera |
| `[` / `]` | Rotate the active lens plane (focus or move a lens slider to pick it; works while a lens slider is focused; defaults to the first plane) |
| `+` / `-` | Zoom in / out |
| `Home` | Reset camera to the starting view (or reset the focused lens slider's plane on 4D+) |
| `Shift+Home` | Reset the dimensional lens (4D+); works while a lens slider is focused too |
| `Ctrl+Z` / `Cmd+Z` | Undo |
| `Ctrl+Shift+Z` / `Ctrl+Y` | Redo |
| `Space` | Toggle auto-rotate camera |
| `N` | Scramble / new session (free mode) |
| `0` | Reset session |
| `Enter` | Focus the move console (then Enter applies typed moves) |
| `↑` / `↓` in the console | Recall earlier typed commands / restore the draft |
| `?` or `H` | Shortcuts overlay |

| `I` | Start a 15 s inspection / cancel a running one |
| `Esc` | Close modal / overlay; cancel a running inspection |
| `Ctrl+K` / `Cmd+K` | Command palette (pages, puzzles, actions) |

Macros in the move palette: **Seksi** (`R U R' U'`), **Sune** (`R U R' U R U2 R'`), **T-Perm** (`R U R' U' R' F R2 U' R' U' R U R' F'`), **Superflip** (the classic 20-move flip). Use the **Sederhana / Kompleks / Semua** filter to show only simple face turns, advanced slices/wide moves, or everything.

## Settings & comfort

Open **Pengaturan** from the topbar or Play Lab. Settings persist in `localStorage` and apply live:

- **Fisika** — animation speed, easing curve, inertia after drag, multi-move animation.
- **Visual** — adaptive DPR / render scale, glow, trails, colorblind-safe palette, reduced motion, background intensity.
- **Kontrol** — drag-to-turn sensitivity, invert orbit, keyboard shortcuts on/off.
- **Layar sentuh** — on coarse pointers (`pointer: coarse`) action, move, group, filter, history-chip, skin-swatch and lens buttons are at least 44×44 px.
- **Audio** — master volume and mute (procedural WebAudio, no files).

The **?** shortcut (or the keyboard button) opens the full shortcut reference.

### Screen readers and keyboard

The telemetry panel counts **Wajah sewarna** / **Monochrome faces** next to the sticker count, so progress is visible before the last move: a face whose stickers all belong to the same face of the solved board already shows one colour (8 faces on the 2⁴ tesseract, 6 on a 3×3). One colour is progress, not a solve — the stickers inside a face can still be swapped — so right beside it the panel counts **Wajah selesai** / **Finished faces** (`1/8` after one `R(YZ)` on the tesseract, where four faces are one colour) and the Panduan ND page says the same in words. Both counts update on every move.

A count is not a plan, so the same pass names the cell to work on: **Wajah berikutnya** / **Next face** in the telemetry panel, the chip next to the puzzle name in the Play HUD (`Berikutnya D — putar R(YZ) · 4 stiker` / `Next D — turn R(YZ) · 4 stickers`) and the Panduan ND page all show the first face that is not finished together with a turn to play. The face is the first one that is not even one colour; once every face is one colour it is the first whose stickers are still swapped. The turn is **not** that face's own turn — turning a face only shuffles its own stickers, so a mixed face stays mixed. The engine tries every face turn in both directions and suggests the one that adds the most finished work (more one-colour faces, then more finished faces, then more stickers home); the guide prints what that turn adds (`+2 wajah sewarna · 4 stiker pulang`). When no single turn adds anything, the board answers one ply deeper: it searches every face turn, then the
best turn from there, and names the pair that nets progress (`Berikutnya D — belum ada satu putaran yang menambah;
dua langkah: L lalu F' · 3 stiker pulang` / `Next D — no single turn adds to the counts; two moves: L then F' ·
3 stickers home`). The promise is on the pair, not on its halves: a face often has to be broken before it can be
finished, so the first move of a pair may cost a little while the pair as a whole adds. The pair is only offered
when it nets progress and never when it takes a count backwards, and the search runs only on boards small enough
to answer inside a frame (3×3, 4D, 2⁵); on a 3⁵ or the 2¹⁰ dekeract the guide says so instead of naming a move that
would take the board backwards. When the pair is empty too the board looks one ply further and offers a **three-move plan** (`Berikutnya D — belum ada yang menambah dalam dua langkah; tiga langkah: L lalu F' lalu U · 5 stiker pulang` / `Next D — nothing adds within two moves; three moves: L then F' then U · 5 stickers home`). A learner who follows the hint is the real measure, so the plan is measured that way: on a fixed walk of 480 scrambled boards the guide used to fall silent after 3.5 moves on the 3×3, 3.9 on the 2⁴ and 5.1 on the 3⁴, and it now carries the same follower 5.7, 5.6 and 7.3 moves — it lifts 51–62 % of the positions where the pair had nothing to add. The plan is node-budgeted like the pair, so the 3⁵ and the 2¹⁰ dekeract still answer in one breath. Beside the chip sits a **Putar N** / **Play N** button that plays exactly the tokens the hint names — one turn, a pair or the three-move plan — through the same path as the console, so a learner who cannot type `D(XZ)` yet still gets the step the board checked; it is hidden when the board has no answer, and its accessible name lists the moves (`Putar langkah yang disarankan: L, F', U`). The button does not press and forget: once the tokens have landed the page reads the board again and says what the plan came to — `Rencana 3 langkah selesai: 4/8 wajah sewarna, 1/8 selesai — sesuai janji papan.` / `The 3-move plan finished: 4/8 one-colour faces, 1/8 finished — what the board promised.` when the counts the chip named held (or were beaten), and `… papan berubah, ikuti petunjuk baru.` when the board answered differently, so a learner always sees the outcome of the plan rather than three silent moves. The four turns `[ / ]` and the board stay untouched — this is a hint, not a move, and it never changes scoring or the paced rule. On 4D boards a face letter can also be the mosaic block letter, so the console accepts `B(XY)` as the B face on the XY plane, exactly as the history chip shows it. The hint is measured once per board state and reused for the rest of that move, so it costs nothing to read twice on the big boards.

The Play Lab can be played without a mouse: the console accepts moves (Enter to focus, type `R U R' U'`, Enter to run), every letter shortcut works, and the move palette is real buttons. Because the WebGL board itself is not readable, the page keeps a polite live region that announces each played move with the board summary (moves, stickers in place, faces one colour, faces finished, the next face and its turn, cycles, order, parity) and announces undo, redo, reset and the solved result. The **Baca papan** button in the telemetry panel reads the current board state aloud on demand. Settings persist locally and reduced motion is respected. See `docs/INSIGHTS.md` for the research behind this.

## Multiplayer rooms

Open **Arena → Live Rooms**:

- **Quick Match** joins the best waiting room for the chosen puzzle, or creates a real-player room with you ready.
- **Join by code** enters a 4-character room code shared by a friend.
- Inside a room: live member list, ready toggle, host **Start**, real-time progress bars, **room chat**, results and host **Rematch** (fresh scramble, next round). The puzzle board stays locked while the room is waiting or finished and resets to the race scramble the moment the host starts, so nobody can pre-solve the round.
- Real explorers and simulated Archivists share the same room model; real players are marked and counted separately.

## Feedback

Open **Masukan** in the left rail (or the topbar feedback button, or **Laporkan** in the Play Lab):

- Send a **feature**, **bug**, **idea** or **other** report; the current page and puzzle are attached automatically.
- Vote on items, filter by kind/status, sort by votes, and follow **Masukan Saya**.
- The universe owner sees **Kotak Masuk** with statuses (`new → triaged → planned → in_progress → fixed/closed/declined`), priorities, owner notes and GitHub issue links; status changes notify the submitter.

## Notation cheat sheet

### 3D cubes

| Token | Meaning |
| --- | --- |
| `R L U D F B` | Outer faces (right, left, up, down, front, back) |
| `R'` | Inverse (counter-clockwise) |
| `R2` | Half turn |
| `2R` | Second layer from the R face |
| `Rw` | Wide move: `R` + middle slice (cubes ≥ 3×3; centers stay fixed on 3×3) |
| `M E S` | Middle slices (odd cubes ≥ 3×3; 3×3 centers stay fixed) |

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
- The **active lens plane** — the plane that `[` / `]` rotate — is highlighted and marked current as soon as you focus or move its slider; it defaults to the first plane.
- **Skins** change the sticker palette. Equip skins from the Bazaar or Profile; the Play Lab also offers a quick skin row.

## Progression

- **XP & levels** — every accepted run grants XP. Levels unlock titles: Pengembara → Penjelajah → Arsitek Dimensi → Penjaga Prisma → Arsiparis → Legenda Semesta. Level-ups grant bonus Prism Credits.
- **Prism Credits** — earned from runs, trials, events, daily challenges and level-ups; spent in the Bazaar.
- **Ladder** — 34 trials across five acts. Each trial requires the previous one; stars depend on par moves/time.
- **Season** — seasonal XP unlocks tier rewards (credits, exclusive skins, titles) claimable in Profile.
- **Achievements** — 18 badges for milestones: first solve, 4D/5D/7D solves, Klein & torus solves, cuboid king, marathon, curator, architect, voice, seasoned, collector, act completions and more.
- **Expeditions** — community boards from the Studio. Only your first clean, paced clear of another explorer's expedition pays the full reward; a repeat clear, or a run on an expedition you published yourself (you picked that seed and scramble length), is a practice lap that pays a tenth of the XP and no credits, and does not count as a completion.
- **Daily & events** — separate leaderboards; event challenges can be replayed to improve your best time, and completing every challenge grants a bonus. A challenge only counts when the clear is clean (no Solver), paced (at least 80 ms per move) and watched by the server (your moves were streamed), and played on an event someone else published — an assisted, impossibly fast or own-event clear pays a small consolation (a tenth of the XP, no credits) and leaves the challenge open. The daily board is the same scramble all UTC day: its prize is paid once per day on the first clean, paced, witnessed clear, and a repeat to improve your best pays a tenth of the XP and no credits. Practice consolations (own boards, repeats, assisted or unpaced clears) are a courtesy, not an income: at most 10 of them pay anything per UTC day. A room race pays its full prize for the day's first 8 clean, paced, witnessed races; every race after that, or an assisted or unpaced finish, pays the same small consolation instead, and the Arena's rooms tab names the rest (`Hadiah balapan tersisa hari ini: N` / `Race prizes left today: N`) before a room is created or joined. A personal record also needs a pace the server watched: the Play page streams your moves as they land (`POST /api/sessions/{id}/move`), so the server measures the run with its own clock instead of trusting the finish's time claim. The watched span runs from your first move to your last, so idle time before you start is not counted as play: a run whose stream is missing, does not match the submitted moves, or lands all at once after a wait still pays a small practice consolation but can neither become a record nor take a prize - the free-board prize, daily prize, trial stars, event challenge and expedition clear all need a pace the server watched. A **room race** is judged the same way: the race board is visible to everyone in the room once the gun fires, so a finish only counts as paced when the server watched the moves land — the result card tags an unwatched finish `Langkah tidak terekam` (`Moves not witnessed`), it ranks behind every watched finish and it pays only the practice consolation. A finish posted by an API client is paid exactly like a race session: `POST /api/rooms/{id}/finish` hands the server the same proven move list and takes the same prize (or the same practice consolation) out of the same daily race allowance, and answers with the podium row it just wrote — plus the same personal record and board place a race session completion earns when the finish was clean, paced and witnessed (an unwatched finish records nothing). Leaving a room does not erase a result you already put on that round's board: your row stays on the podium (tagged `keluar` / `left`, ranked behind the racers still in the room, and out of the series point), and if you join again you walk back into the same result instead of a clean row over the same board.

- **The daily streak** — the daily board is the one board every explorer shares, so the run of days behind you is worth keeping. Every clean, watched daily clear stamps that UTC day, and `GET /api/daily` reports `streak: {current, best, today_done}`. Today stays open until UTC midnight, so a run that ended yesterday still reads as alive while today is unplayed; a missed day ends the run and leaves `best` standing. The streak is shown, never paid: the Observatory daily card and the Play daily board print it (`Runtun N hari` / `Daily streak: N days`, plus the best run when it is longer) and both are hidden at zero.

- **Community boards are an allowance, both ways** — anyone may publish a community event or expedition, so neither side of that exchange is unlimited. Publishing is `MAX_BOARDS_PER_DAY` (4) boards per UTC day across events and expeditions together (`409 err.board.daily_max` past that), and the full "first clear of another explorer's board" prize is paid `MAX_COMMUNITY_PRIZES_PER_DAY` (6) times per UTC day across event challenges and expeditions together: past the allowance a clear is a practice lap (today's consolation, no credits, no completion, no event clock, no record) and the challenge stays open for tomorrow. The spent allowance is announced before the first move on the Play panel (`Jatah hadiah papan komunitas hari ini habis`) and reported as `community_prizes_left` / `boards_left`.

## Solver etiquette

The **Solver** button asks the server for a solution from the current state and plays it for you. Assisted runs:

- are marked `assisted`,
- grant ¼ XP and credits,
- never appear on main leaderboards.

Use it to learn how a puzzle moves — then reset and solve it yourself for the record.

### Learn mode

Press **Belajar** / **Learn** in the Play Lab to follow the solution one step at a time instead of watching the Solver play it all at once. The panel shows `Langkah 1 dari N` and the next move; **Terapkan langkah berikutnya** / **Apply next step** plays just that move and advances the count, so you can read what each turn does on the board before moving on. The session is still marked solver-assisted (no personal record), and any manual move, undo, redo or reset exits Learn mode. Screen readers hear each applied step and the next move through the live region. This mode follows the cube-coach finding in `docs/INSIGHTS.md` (source #3).

On a 4D+ board no solver exists, so **Belajar** / **Learn** walks the board's own checked hint instead: one turn, a pair or a three-move plan, re-read after every step. The panel shows how many steps the guide has applied and the counts the board is on (`Langkah 1 dari panduan · 3/8 wajah sewarna, 1/8 selesai`), and **Terapkan langkah berikutnya** plays the hinted tokens exactly as the HUD hint button does. This guide is not a solver run — it marks nothing, so scoring and the paced rule apply as usual — and it stays open while you play your own moves, an undo or a rewind, because it simply reads the new position again.

Walking a hypercube by hand is one click per step, so the panel also carries **Ikuti sampai selesai** / **Walk it to the end**: one press plays the checked hint again and again, announcing each step's counts, until the board is solved, the board has no checked move left (the guide then says so and waits for a turn of your own), or you take the board back — a manual move, an undo, a rewind or a reset stops the walk at once, and the same button stops it too. The walk runs through the same move path as the console, so it is still not a solver run: nothing is marked and the paced rule applies as usual.

When the board runs out of cheap moves the panel offers **Cari langkah lebih dalam** / **Search deeper**: one ply further (a budgeted four-move search the learner asks for by name, because it can take up to half a second) and a plan that still pays — the panel names every move of it (`Berikutnya L — 4 langkah: A → B → C → D · 1 wajah sewarna, 0 selesai`) and `Terapkan langkah berikutnya` plays exactly those moves. On a board too large to search the button answers at once that the deeper search found nothing. It is still not a solver run: nothing is marked.

When the deeper search comes back empty too — measured on the boards where a walk goes quiet and four plies answer nothing, 14 of 24 on the 2⁴, 9 of 24 on the 3×3, 6 of 24 on the 3⁴ and 9 of 24 on the 2⁵ — the panel stops asking the board and offers the named face's own turn instead: **Putar wajah L sendiri (latihan)** / **Turn face L yourself (practice)** (`Latihan: L · panduan bertanya lagi ke papan setelah putaran ini`). It is a plain practice turn the learner plays by hand and the guide does not count it, so it makes no promise — and it has a price: on a board that is quiet *and* empty at four plies no face turn at all avoids making the board worse (measured on 38 stuck boards across the 2⁴, 3³, 3⁴ and 2⁵), so the turn the panel names always costs at least one misplaced sticker and the one-colour face count can stay put or drop. What it does do is reopen the guide — on every one of those 38 boards the board had a turn, a pair or a plan again right after it. The guided walk does not take this turn for you: it stops on the quiet board, says the counts are frozen, and leaves the choice to you.

## Saved algorithms (My Algorithms)

A higher-dimensional solve is the same handful of sequences played over and over,
so the right panel keeps **Algoritma Saya** / **My Algorithms** next to the
history: type a name, press **Simpan algoritma** / **Save algorithm**, and the
sequence just played in the console (or, with no console entry, the moves on
the board) is stored under that name. Tap the name to play it back, and `✕` to
delete it. The library holds up to 12 sequences per board, on this device (no
account needed, nothing uploaded).

A replayed algorithm is an ordinary move: it goes through the same move path as
the palette, so it is streamed and paced like any other turn and marks nothing
— only the server's solver can make a run assisted.

Because the library lives on one device, `⧉` (**Salin algoritma** / **Copy
algorithm**) writes the sequence out in the friendly notation the console
already takes (`R(YZ) U(XZ)'`, never a canonical `@` token) followed by the
board it was written for as a console comment — `R(YZ) U(XZ)'  # hyper-24`, so a
sequence you send a friend says which puzzle it belongs to. The comment is never
a move: paste that text into the console of the same board, press Enter, and the
same moves play again. Paste it into a *different* board and the console refuses
it and names the board it belongs to (`Algoritma ini untuk papan Tesseract 3⁴`)
instead of half-playing a 4D line on a 3×3. **Simpan algoritma** / **Save
algorithm** refuses the same foreign tag, so a pasted line cannot be saved onto
the wrong board either. Pasting into the console is also the way in for a
sequence someone sent you; the `#` note is optional when you type a line by
hand.

Under the library sits **Notasi papan ini** / **This board's notation**, and it
reads the board it was opened on rather than a generic key: the face letters
this puzzle has (`L R D U B F K A` on the tesseract, `L R D U B F` on the 3×3),
the planes that exist in this dimension (`XY XZ XW YZ YW ZW` on 4D) with the
example the default face uses (`R(YZ)`), then the modifiers — `R'` reverse, `R2`
half turn, `2R` inner slice, `Rw` wide (3×3+), `M E S` middle slices on an odd
3×3 — and the group syntax the console understands: `(R U)*6` repeats, `(R U)'`
inverts, and `x y z` turns the view on a hypercube. Mosaic boards list their own
tile notation (`B(0,0)+`) instead.

You do not have to copy those examples out by hand: the **Coba:** / **Try:**
row under the key is a set of chips built from the board itself — `R(YZ)`,
`R(YZ)'`, `R(YZ)2` and `(R(YZ) U(XZ))*2` on the tesseract (`R`, `R'`, `R2`,
`(R U)*2` on a 3×3). Mosaic boards get tile chips instead — `B(0,0)+`,
`B(0,0)-` and, on a board of 3×3 or larger, `B(1,1)+` — so the tile key is
pressable on every board family. Tap one and the line is written into the move
console and played, so you can watch what the notation means and then edit the
same command yourself.

## Practice stats in Profile

The Explorer Profile groups your last 50 attempts by puzzle in **Statistik Latihan / Practice Stats**: number of sessions, best time, average of the last five, live TPS (moves per second of solve time), a faster/slower trend against the previous five, and a sparkline of the last 12 attempts with an accessible label. Every completed run counts (practice laps included), while the History card still shows the eight most recent attempts with their record/practice verdict.

## Tips for higher dimensions

1. **Start with 2⁴ (Tesseract 2⁴).** Every axis has length 2, so each face is a single 2×2 block; it is the friendliest 4D puzzle.
2. **Use the lens.** Rotate `XW` and `YW` to separate the inner and outer cubes. A move like `R(YZ)` only twists the R face in the YZ plane; `R(XW)` twists it in a different plane entirely.
3. **Commutators.** `A B A' B'` moves a few stickers while restoring the rest. On 4D+, commutators between different planes are the basic building block.
4. **Watch telemetry.** When `in_place` stops rising, undo and try a different plane; when `cycles` drops, you are consolidating.
5. **Torus and Klein mosaics** wrap around: a block at the edge continues on the opposite side (and on Klein, mirrored). Rotate the camera to see the seam.
6. **7D–10D** use billboard mode: each sticker is a glowing point inside a skeleton of cubie edges. Use the lens sliders to bring a layer forward; the move palette is grouped by face, with one plane per face.
