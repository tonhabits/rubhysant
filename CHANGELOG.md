# Changelog

All notable changes to RUBHYSANT are recorded here. Versions follow
`MAJOR.MINOR.PATCH`; releases ship Linux (`.tar.gz`) and Windows (`.zip`)
application archives plus the pinned WASM core and web bundle.

## [Unreleased]

### Added

- **A wrong-board algorithm cannot be saved either (QUALITY C16 completion, main product)**:
  C16's board tag was refused on Enter, but **Simpan algoritma** / **Save
  algorithm** reads the live console line (C15) through `consoleTokensNow()`
  and did not check the tag, so a line pasted from another board and saved
  without Enter stored its moves on the wrong board. A shared `boardTagError()`
  now guards both Enter and save, refusing with the same bilingual toast
  (`play.algWrongBoard` / `play.algWrongBoardSay`), no chip and the console
  line untouched; `consoleTokensNow()` returns no tokens for a foreign tag.
  Smoke types `R(YZ) U(XZ)'  # hyper-24` into the 2×2 console, presses save and
  requires no chip, the Tesseract 2⁴ toast and the line still in the field.
  `docs/PLAYING.md`, `docs/INSIGHTS-Q3.md` section 11 and `docs/QUALITY.md`
  C16 updated. Priority: main product (expansive rubik simulation — sharing
  algorithms across N-dimensional boards).

- **A copied algorithm names the board it was written for (QUALITY C16, main
  product)**: `⧉` (**Salin algoritma** / **Copy algorithm**) wrote a bare
  sequence — `R(YZ) U(XZ)'` — with nothing in the text saying which puzzle it
  came from, so a friend who pasted a tesseract line into a 3×3 console got a
  move list that could not play (the pre-fix page played the foreign line and
  left the board half turned: 2 moves landed on the wrong board). The copy now
  carries its board as a console comment — `R(YZ) U(XZ)'  # hyper-24` — the move
  console splits a `#` comment off before parsing
  (`splitConsoleComment` / `consoleBoardTag` in `web/js/notation.js`), and a line
  tagged for another board is refused with the board's own name (`Algoritma ini
  untuk papan Tesseract 3⁴`) and no move instead of a broken play. Two new
  bilingual keys (`play.algWrongBoard`, `play.algWrongBoardSay`); the
  `play-a11y` smoke copies a saved algorithm, requires the `# hyper-24` tag, pastes
  it back (+2 moves) and requires a line tagged `# hyper-34` to be refused with
  no move.

- **Saving an algorithm reads the line in the console, not the last one that ran
  (QUALITY C15, main product)**: **Simpan algoritma** / **Save algorithm** only
  ever saved the tokens of the last *executed* console entry, so an algorithm a
  player typed or edited in the field and pressed save on was either lost
  (`Papan masih kosong`) or replaced by the previous sequence — proof against the
  pre-fix page: typing `R' U2` into the 2⁴ console without Enter came back as
  `R(YZ) U(XZ)'`, the line that had been pasted before it. The live console text
  is now parsed with the same normalisation the Enter path uses
  (`consoleTokensNow()`), and the played tokens stay the fallback for an empty
  or half-typed field; `play-a11y` types a line, saves it without playing it and
  requires the chip to be exactly that line (`R(YZ)' U(XZ)2`) and to replay.

- **The notation key is pressable on a mosaic too (QUALITY C14, main product)**:
  the sample chips added in C13 existed only on 3D and 4D boards, so a mosaic
  board still showed the tile line (`Ubin: B(0,0)+ atau B(0,0)-`) with nothing
  to press. Mosaic boards now get their own **Coba:** / **Try:** row —
  `B(0,0)+`, `B(0,0)-` and, on a board of 3×3 or larger, `B(1,1)+`, taken from
  the board's own `mosaicSize` so the block always exists on it — and each chip
  writes its tile line into the console and plays it through the same macro
  path. The `play-a11y` smoke opens a Mosaic 3×3, requires the tile chips and
  the move landing.

- **The notation key is pressable (QUALITY C13, main product)**: the
  **Notasi papan ini** / **This board's notation** card explained the console's
  spelling but could only be read, so a learner still copied `R(YZ) U(XW)'` out
  by hand. A **Coba:** / **Try:** row now sits under the key with chips built
  from the board in front of the player — `R(YZ)`, `R(YZ)'`, `R(YZ)2` and
  `(R(YZ) U(XZ))*2` on the tesseract (`R`, `R'`, `R2`, `(R U)*2` on a 3×3) —
  and tapping one writes that line into the move console and plays it through
  the same macro path as a saved algorithm, so the notation can be watched and
  then edited. Two new bilingual keys (`play.notationTry`,
  `play.notationTryAria`); the `play-a11y` smoke opens the card, clicks the
  `R(YZ)` chip and requires the move to land and the console to fill.

## [0.4.44] - 2027-01-02

### Added

- **This board's notation, spelled out where the algorithm is written
  (QUALITY C11, main product)**: saving and copying an algorithm (A11/A13) only
  helps a player who can also *write* a new one, and the console takes a
  notation the Play Lab never showed next to it — `R(YZ) U(XW)'`, `(R U)*6`,
  `2R(YZ)`, `M`. A new **Notasi papan ini** / **This board's notation**
  `<details>` card sits under **Algoritma Saya** and reads the board it was
  opened on: its face letters (`L R D U B F K A` on the tesseract, `L R D U B F`
  on the 3×3), the planes that exist in this dimension (`XY XZ XW YZ YW ZW` on
  4D) with the example its default face uses (`R(YZ)`), the modifiers (`R'`
  reverse, `R2` half turn, `2R` inner slice, `Rw` wide, `M E S` middle slices on
  an odd 3×3) and the console's group syntax (`(R U)*6`, `(R U)'`, `x y z`).
  Mosaic boards list their own tile notation (`B(0,0)+`). Six new bilingual
  keys; `docs/PLAYING.md`, `docs/QUALITY.md` C10; the `play-a11y` smoke asserts
  the card names this board's faces and planes.

- **Your own algorithms, saved and replayable (main product)**: a 4D+ solve is
  the same short sequences played again and again — the Hypercubing software
  guide names macro support as the reason to pick Magic Cube 4D over
  Hyperspeedcube — yet RUBHYSANT's only macros were four hard-coded 3×3
  presets, so a hypercube solver retyped their own algorithm from memory every
  time. The right panel now carries **Algoritma Saya** / **My Algorithms**: a
  name field and **Simpan algoritma** / **Save algorithm** keep the sequence
  the console just played (or the moves on the board when the console was not
  used), each saved chip replays it through the same move path as the palette,
  and `✕` deletes it. Up to 12 sequences per board, stored on the device
  (`localStorage`, key `rubhysant_algs_v1`). A replayed algorithm is an
  ordinary move — streamed, paced, nothing marked. Priority: main product
  (expansive rubik simulation — 4D learnability).

### Fixed

- **A mistyped move command now answers in the player's language, and a huge
  repeat no longer crashes the console (main product)**: `web/js/notation.js`
  threw six hard-coded Indonesian sentences (`perintah tidak lengkap`, `kurung
  tidak ditutup`, …), so an English player who mistyped `(R U` read Indonesian,
  and `(R U)*100000` blew the stack while building the list (`Maximum call stack
  size exceeded`) instead of naming the 512-move limit the docs promise. The
  parser now throws a key (`NOTATION_ERRORS`, `NotationError` with its numbers),
  the Play Lab prints it through `t()`, and the group size is checked before a
  single token is materialised. Seven new bilingual keys; `scripts/test-notation.mjs`
  asserts each code and that both dictionaries carry it; the `play-a11y` smoke
  types `(R U` and requires the toast in the page's language with no stack
  trace.

- **The shared result summary now prints the time on the card**: the result
  card shows the time the server stored (`res.run.time_ms`) but **Bagikan** /
  **Share** built its text from the page's own stopwatch, so a player could
  share `2.09s · 11 langkah · 5.25 TPS` while the card in front of them read
  `2.19s · 5.03 TPS`. One number (`resultMs`) now feeds the card, the spoken
  result and the shared summary; the `play-a11y` smoke asserts the copied time
  and TPS match the card's chips.

- **A saved algorithm's tooltip no longer leaks engine tokens (main product)**:
  the chip tooltip printed the stored token list (`a.tokens.join(' ')`), which
  on a board played by hand rather than from the console could read
  `YZ@X=4+` — the same internal token A9/A10 removed from the scramble,
  history and copy buttons, and the opposite of what `⧉` copies. The tooltip
  and the aria-label now read the friendly sequence (`algSeqOf`). The
  `play-a11y` smoke rejects `@` in the tooltip of a saved 4D algorithm.

### Added

- **A saved algorithm can now leave the device (QUALITY A13, main product)**:
  the **Algoritma Saya** / **My Algorithms** library lived on one board in one
  browser, with the sequence hidden behind a tooltip — an algorithm a player
  invented on the 2⁴ was gone on the next machine, and there was no way to show
  or send it. Each saved chip now carries a `⧉` (**Salin algoritma** / **Copy
  algorithm**) button that copies the sequence in the friendly notation the
  console already accepts (`R(YZ) U(XZ)'`, never a canonical `@` token);
  pasting it back into the move console and pressing Enter replays the same
  moves, so an algorithm travels between machines and players, and the console
  is the import path for a sequence someone sent you. Three new bilingual keys;
  `docs/PLAYING.md`, `docs/QUALITY.md` A13.

### Changed

- **Cancel inspection with Esc (QUALITY C8, main product)**: pressing Escape
  during the 15 s inspection countdown now cancels it cleanly — the countdown
  stops, timer resets to 0.00s, callout and penalty clear, the inspection
  button re-enables, and the live region announces `Inspeksi dibatalkan.` /
  `Inspection cancelled.`; starting again runs the normal 15 s flow with the
  8 s / 12 s callouts. Smoke starts inspection, cancels via Escape, then
  restarts and requires the full countdown calls. `docs/PLAYING.md`,
  `docs/INSIGHTS-Q3.md` section 5 and `docs/QUALITY.md` C8 updated. Priority:
  main product (expansive rubik simulation — inspection flow control).

- **Inspection cancel on touch + `I` shortcut (QUALITY C9, main product)**:
  the C8 Escape cancel only existed on a keyboard — a phone or tablet player
  still had to watch a mistapped 15 s countdown, and the shortcut list stopped
  at Ctrl+K. While a countdown runs the Actions row now shows a visible
  **Batalkan inspeksi** / **Cancel inspection** button
  (`data-inspection-cancel="1"`, hidden when idle and on cancel/reset/timeout)
  and `I` toggles inspection — start when idle, cancel while running — with
  the button and both shortcuts listed in the shortcuts modal. Smoke clicks the
  button to cancel, restarts with `I`, cancels with Escape, and still requires
  the full 15 s flow with 8 s / 12 s callouts. `docs/PLAYING.md`,
  `docs/INSIGHTS-Q3.md` section 5 and `docs/QUALITY.md` C9 updated. Priority:
  main product (expansive rubik simulation — inspection flow control).

- **Full history beyond 40 moves (QUALITY C10, main product)**: a long 4D solve
  passes 40 moves quickly, and the history panel silently showed only the last
  40 chips — the earlier moves could be copied but not seen or rewound by
  clicking. When history exceeds 40 moves the panel now shows **Tampilkan semua
  (N)** / **Show all (N)** (`data-history-more="1"`, `aria-expanded`), expanding
  to every chip with **Ringkas 40 terakhir** / **Show last 40** to return to the
  compact tail; hidden at 40 moves or fewer and after Reset. Two new bilingual
  keys; smoke plays 43 moves on the 2×2 and asserts hidden at one move, the
  40-chip tail + count label, 43 chips when expanded, the toggle back, and Reset
  clearing it. `docs/PLAYING.md`, `docs/INSIGHTS-Q3.md` section 5 and
  `docs/QUALITY.md` C10 updated. Priority: main product (expansive rubik
  simulation — reviewing long N-dimensional solves).

## [0.4.43] - 2027-01-02

### Added

- **The 4D+ guide's last resort is the named face's own turn (main product)**:
  when the guided **Belajar** walk went quiet the panel offered only
  **Cari langkah lebih dalam** / **Search deeper**, and that search is empty on
  many boards too — measured on 24 scrambled boards per family, the walk went
  quiet on all of them and four plies answered nothing on 14 of those 24 on the
  2⁴, 9 on the 3×3, 6 on the 3⁴ and 9 on the 2⁵. Those boards were then truly
  stranded: a sentence and a search button that had already answered. The panel
  now remembers that the search came back empty (`coach.deep.empty`, one search
  per board) and swaps the button for **Putar wajah L sendiri (latihan)** /
  **Turn face L yourself (practice)** (`data-coach="own"`), which plays the
  named face's own turn through the same move path and announces
  `play.ndCoachOwnSay`. It is a plain practice turn and the guide does not count
  it: it promises nothing and it has a price — measured on 38 stuck boards
  across the four families, no face turn at all avoids making the board worse,
  so the named turn always costs at least one misplaced sticker and the
  one-colour face count can stay put or drop — and it marks nothing: scoring,
  the pace rule and the record rule are untouched. What it does is reopen the
  guide: on every stuck board measured the board had a turn, a pair or a plan
  again right after it (38 of 38 across 3×3, 2⁴, 3⁴ and 2⁵), which
  `scripts/test-hint.mjs` now asserts for each family (along with the price: no
  practice turn may claim a one-colour gain it does not have) and the
  `play-a11y` smoke checks in the browser. `docs/PLAYING.md` says all of that,
  including the cost. The guided walk itself still stops on the quiet board
  rather than breaking out of it: a walk that took the panel's way out on its
  own (six plateaus per walk) was measured to play 4.2–5.4 extra practice turns
  and end on exactly the same board on the 2⁴, 3³, 3⁴ and 2⁵. Priority: main
  product (expansive rubik simulation — 4D learnability).


### Changed

- **Friendly scramble notation in Play Lab (QUALITY A9, main product)**:
  the left-panel scramble sequence and **Salin scramble / Copy scramble** now
  show the same friendly notation players use in history and the move console
  — `R`, `R'`, `R(YZ)`, `M`, `U(XW)` — instead of canonical engine tokens
  such as `YZ@X=2+`. Canonical tokens remain for mosaics (`B(0,1)+`) where the
  compact block label does not round-trip, and the board/room stream still
  sends canonical tokens to the server. Smoke now asserts no `@` in displayed
  3D and 4D scrambles (`scramble sequence N friendly labels + copy`,
  `4D scramble N plane labels`); `docs/PLAYING.md`, `docs/INSIGHTS-Q3.md`
  section 9 and `docs/QUALITY.md` A9 updated. Priority: main product
  (expansive rubik simulation — readable scramble notation).

- **Copy history in player notation (QUALITY A10, main product)**: the
  **Salin riwayat / Copy history** button now copies the same friendly labels
  shown on the history chips (`R`, `R'`, `R(YZ)`, `M`, `U(XW)`) instead of
  canonical engine tokens (`YZ@X=2+`), so copied history pastes straight into
  the move console or a chat; mosaics keep canonical `B(0,1)+`. History chips
  themselves now normalize canonical solver/console tokens (`XZ@Y=1+`) through
  `playerLabelOf`, and move announcements use the same friendly label. The
  board, replay and server stream still use canonical tokens. Smoke clicks
  Copy history and asserts the clipboard text equals the chips and has no
  `@` for both 3D and 4D. `docs/PLAYING.md` and `docs/QUALITY.md` A10
  updated. Priority: main product (expansive rubik simulation — readable move
  history).

- **WCA inspection callouts (QUALITY C6, main product)**: during the 15 s
  inspection countdown the HUD now shows and announces `8 detik` / `8 seconds`
  when 7 s remain (8 s elapsed) and `12 detik` / `12 seconds` when 3 s remain
  (12 s elapsed), matching the WCA A3b judge calls; the callout clears when
  the first move starts the solve, inspection resets, or time runs out. Smoke
  records the inspection live region, visible callout and state attribute and
  requires both calls. `docs/PLAYING.md`, `docs/INSIGHTS-Q3.md` section 1 and
  `docs/QUALITY.md` C6 updated. Priority: main product (expansive rubik
  simulation — realistic inspection timing).

- **Share result summary + TPS chip (QUALITY C7, main product)**: after a
  solve, **Bagikan / Share** (Actions and result card) now copies a shareable
  result line — `RUBHYSANT — <puzzle> (<dim>D · <size>) · <time> · <moves>
  langkah · <tps> TPS · <link>`, plus `dibantu solver` / `solver-assisted` for
  assisted runs — instead of only the board URL; before solving it still
  copies the board link. The result card gains a TPS chip
  (`data-result="tps"`) next to time and moves. Smoke reads the TPS chip,
  clicks Share in the result modal and asserts the clipboard summary includes
  time, moves, TPS and the Play link with no canonical `@`.
  `docs/PLAYING.md`, `docs/INSIGHTS-Q3.md` section 10 and `docs/QUALITY.md`
  C7 updated. Priority: main product (expansive rubik simulation — shareable
  solve results).

## [0.4.42] - 2027-01-02

### Added

- **Direct hover and drag on 4D–10D hypercubes (QUALITY D5, main product)**:
  hovering a sticker on any hypercube now lights its whole cell layer and
  draws the turn arrow with the rotation plane in the badge (e.g. `U(XW)`),
  and dragging it rotates the layer live before snapping one 90° turn — the
  same direct manipulation 3D has had since the Q3 sprint. A 4D+ face has
  several valid rotation planes, so the drag direction selects the plane whose
  projected tangent best matches the pointer (near-edge-on planes with tiny
  tangents are avoided), the drag angle is clamped to 90° so one drag is one
  quarter turn, and the live preview also works in the 7D–10D billboards
  renderer. Release streams the canonical token the server already accepts.
  New smoke check `4D hover layer 1:1 (U(XW)) + arrow` / `4D drag turn →
  U(XW) + TPS …`; `docs/INSIGHTS-Q3.md` section 8 cites MagicCube4D,
  CubeSimulator 4D and Hyperspeedcube; `docs/PLAYING.md` and `docs/QUALITY.md`
  updated. Priority: main product (expansive rubik simulation — N-dimensional
  direct manipulation).

## [0.4.41] - 2027-01-02

### Added

- **Practice stats across sessions (QUALITY C5, main product)**: the Explorer
  Profile now carries a **Statistik Latihan / Practice Stats** card that reads
  the last 50 attempts (`/me/runs?limit=50`) and groups them by puzzle:
  sessions count, best time, rolling average of the last five, total TPS
  (moves per second of solve time), a faster/slower trend against the previous
  five attempts, and a sparkline of the last 12 attempts with an accessible
  `role="img"` label. Every completed run counts — practice laps included — so
  the card describes training rather than only records; the History card still
  shows the eight most recent attempts with their record/practice verdict.
  New bilingual `profile.practice.*` keys; `profile-lang` smoke requires the
  card, translated title, a row with sessions/Best/Avg 5/TPS wording, live TPS,
  sparkline bars and the chart label. `docs/PLAYING.md` and `docs/QUALITY.md`
  C5 updated. Priority: main product (expansive rubik simulation — training
  feedback across sessions).

- **Belajar walks a 4D+ board by itself**: the guided walk was honest but it
  cost one click per step — on a hypercube that is thirty presses to see where
  the board is going. The panel now has **Ikuti sampai selesai** / **Walk it to
  the end**, which plays the board's checked hint again and again (the board is
  asked afresh every pass, so nothing is pre-computed and no solver is
  involved), announcing each step's counts and stopping when the board is
  solved, when the board has no checked move left (the panel then says
  `Panduan berhenti: papan belum punya langkah yang menambah hitungan…`), when
  the learner takes the board back — a manual move, undo, rewind or reset —
  or at 80 steps. The same button turns into its own stop control
  (`aria-pressed`). Nothing is marked: scoring, the paced rule and the record
  rule are untouched. New bilingual keys `play.ndCoachAuto`,
  `play.ndCoachAutoStop`, `play.ndCoachQuiet`; `play-a11y` smoke presses the
  walk button on the 4D board and requires it to take the step count past a
  single step. Priority: main product (expansive rubik simulation — 4D
  learnability).

- **The guided walk has a way out of a quiet board**: following the 4D+
  **Belajar** guide walks a learner into a position where no turn, no pair and
  no three-move plan adds a face count — measured on 12 scrambled boards per
  family, every walk ended that way (12/12 on the 3×3, the 2⁴, the 3⁴ and the
  2⁵) — and the panel then only said the board had no move to offer. It now
  carries **Cari langkah lebih dalam** / **Search deeper**
  (`data-coach="deep"`): `PuzzleEngine.deepTurnPlan` searches one ply further
  (four moves, 15 000 nodes, its own scan budget) when the learner asks for it,
  announces the plan it found (`play.ndCoachDeepSay`) or that there is none
  (`play.ndCoachDeepNone`), and the guide plays it through the same step path
  as before. The plan is kept with the state it was searched on, so any move a
  player makes throws it away. A plan longer or shorter than three moves is
  described by the new `play.hintFacePlanN` line, which names every move it
  will play, instead of the three-move sentence that dropped the fourth. On a
  board too big to search (3⁵, the 2¹⁰ dekeract) the answer is immediate. The
  guide is not a solver run: nothing is marked, scoring and the paced rule
  apply as usual. `scripts/test-hint.mjs` checks the deep plan keeps the hint's
  promise (no face count backwards, the counts move, ≤4 moves, <500 ms) and
  that a 243-sticker board skips it in under 5 ms; `play-a11y` smoke lets the
  walk run to its quiet end, presses the button and requires every move of the
  plan to be named by the panel and spoken by the live region. Priority: main
  product (expansive rubik simulation — 4D learnability).

- **3×3 wide and middle-slice notation (main product)**: standard WCA-style
  `Rw`/`Lw`/`Uw`/`Dw`/`Fw`/`Bw` (with `'`/`2`) and `M`/`E`/`S` (with `'`/`2`)
  now parse, play and label on the 3×3 cube; middle-slice turns keep the six
  centers fixed like a real cube, while the outer layer of a wide turn moves
  normally. The Play palette gains **Lebar/Wide** and **Irisan/Slices** groups
  on 3×3, the `W`+face and `M`/`E`/`S` keyboard shortcuts work there, and
  `labelForMove` returns `M`/`E`/`S`. `scripts/test-notation.mjs` pins center
  preservation, inverse/half-turn identities, labels and rejected `2R`/2×2/4×4
  cases; Rust `parse_token`/`parse_friendly`/`permutation`/`label_for_move`
  implement the same semantics for the server and CLI. The JS engine bypasses
  the pinned WASM path for 3×3 middle-slice moves so the client stays correct
  until the core WASM is rebuilt. `docs/PLAYING.md`, `docs/QUALITY.md` A7 and
  the shortcut overlay strings updated.

### Fixed

- **Typed `B(XY)` / `B(XY)2` tokens reach the B face in the Rust parser**: the
  Rust `parse_token` sent every token starting with `B(` to the mosaic block
  reader, so a typed or replayed 4D B-face turn was rejected by the server/CLI.
  It now treats `B(...)` as a block only when the parentheses hold two numeric
  coordinates, so `B(XY)`, `B(XY)'` and `B(XY)2` parse as 4D B-face plane turns
  (matching the JS engine), while `B(0,1)+` stays a mosaic block.

## [0.4.40] - 2027-01-02

### Added

- **App icon set + true desktop packaging (QUALITY E5, E3 source)**: a new
  vector **RUBHYSANT app icon** (`docs/assets/rubhysant-icon.svg`, rendered
  512/256 PNG, multi-size 16–256 `.ico`, `.icns` and 64×64 raw RGBA) is now
  embedded in the native desktop window (`tao::window::Icon` via
  `with_window_icon`) and linked from the web client (`icon.svg`, `icon-192`,
  `icon-512`, `apple-touch-icon`, `favicon.ico`, `manifest.json`). Windows
  release builds use the GUI subsystem (`windows_subsystem = "windows"`) so
  double-clicking `rubhysant.exe` opens no console, while CLI subcommands call
  `AttachConsole` to keep terminal output. The Linux archive now carries
  `rubhysant.desktop` (`Terminal=false`, `Icon=rubhysant`), `rubhysant.png` and
  `rubhysant.ico`; the Windows archive carries the same icon files. New
  `scripts/test-desktop.mjs` statically verifies every asset, dimension,
  manifest link, desktop entry, Rust wiring and packaging step; `smoke-desktop.sh`
  checks the new archive files. Priority: main product (expansive rubik
  simulation — true desktop app and identity).
- **The N-dimensional guide starts the walk it describes**: `Panduan ND`
  named the face to work on next (`Langkah berikutnya: wajah L — 7 stikernya
  belum pulang ke tempatnya. Coba R(YZ)'`) and then left the learner to close
  the dialog and find **Belajar** on their own. The dialog now carries a
  **Mulai panduan langkah demi langkah** / **Start the step-by-step guide**
  button (`data-guide-start="nd"`, `ndguide.start`) that closes the guide and
  opens the board's guided walk on the same checked step, so a lost 4D player
  goes from "what do I press" to a played move in one dialog. The walk is the
  hint guide, not a solver run: scoring, the pace rule and the record rule are
  untouched. `play-a11y` smoke opens the guide, presses the button and
  requires the walk panel, the step it will play, and the dialog closed.
  Priority: main product (expansive rubik simulation — 4D learnability).
- **First-run guided flow (QUALITY C4)**: free Play Lab sessions now carry a
  persistent **Panduan pertama** / **First-run guide** card with four real
  steps — pick a puzzle, scramble the board, turn a sticker, solve the board —
  and a live `n/4` progress chip. Picking another world from the list or the
  **Coba 2×2** / **Try 2×2** shortcut marks step 1, the Scramble button marks
  step 2, the first move marks step 3, and a solve marks step 4; progress and
  the Hide choice persist in `localStorage` (`rubhysant_first_run_v1`), step
  labels carry screen-reader state, and completing all four shows a green
  completion line. New bilingual `firstrun.*` keys; `docs/QUALITY.md` marks C4
  done; `play-a11y` smoke walks 0/4 → 4/4 on the 2×2 board, checks persistence
  and hides the card. Priority: main product (expansive rubik simulation —
  first-run learnability).

- **Interactive "How to play" guide and 44 px touch targets**: a new 4-step
  tour (`tour.*` bilingual keys) opens automatically once on the first Play Lab
  visit, highlights the real board, camera/keyboard, console/hints and
  inspection controls, advances with Next/Arrow keys, closes with Skip/Esc, and
  reopens from the new **Cara bermain** / **How to play** action button; the
  seen flag lives in `localStorage` (`rubhysant_play_tour_v1`). On coarse
  pointers, action/move/group/filter/history-chip/skin/lens controls are at
  least 44×44 px. `docs/QUALITY.md` marks B3/B5 done; `play-a11y` smoke
  requires the guide to open, advance through all four highlighted targets,
  store the flag, reopen and close with Esc. Priority: main product (expansive
  rubik simulation — onboarding and accessibility).

- **Hover highlight, pointer-following drag-to-turn and layer-only animations**:
  the WebGL2 Play Lab now lights the whole layer under the pointer with a
  direction arrow and face badge; dragging a sticker rotates that layer live
  with the pointer and releases into the nearest 90° turn with 150 ms cubic
  easing, and rapid moves queue instead of cancelling each other. Slice
  animations now rotate only the moved layer with the old colours carried to
  the end (quads, billboards and mosaic blocks), and the sticker shader adds a
  bevel, lip highlight and sheen. Priority: main product (expansive rubik
  simulation — realistic cube feel).

- **15-second inspection timer, +2 s penalty and live TPS**: the Play Lab HUD
  gains a `15s inspection` button that counts down WCA-style, announces the
  start/overrun through the polite live region, adds a +2 s penalty when the
  first move lands after 15 s, starts the solve timer on the first move, and
  shows live turns-per-second beside the move count. New bilingual keys
  `play.tps`, `play.inspect`, `play.inspectAria`, `play.say.inspectionStart`,
  `play.say.inspectionOver`, `play.say.inspectionPenalty`. Priority: main
  product (expansive rubik simulation — timing and practice).

- **Visual documentation and play-quality bar (PENCAPAIAN ISTIMEWA)**:
  `docs/assets/` carries fresh WebGL2 Play Lab screenshots (3D hover
  highlight + 4D tesseract), an animated GIF (`play-turn.gif`, 719 KB, under
  the 5 MB cap) and a short WebM clip (`play-turn.webm`), all embedded
  directly in `README.md`. `docs/QUALITY.md` is the new core-experience
  checklist and `docs/INSIGHTS-Q3.md` records the WCA / csTimer / Grubiks /
  J Perm domain research; `play-a11y` smoke now proves hover layer + arrow,
  drag-to-turn snap, move queue, inspection penalty and TPS.
- **Belajar walks a 4D+ board too**: the Learn panel could only follow the
  server solver, and no solver covers the 4D–10D worlds, so a hypercube player
  pressed **Belajar** and nothing happened. The button is now on every board
  that has faces to read, and where the solver cannot go the guide follows the
  hint the board already checked — one turn, a pair or a three-move plan —
  re-reading the board after every step. The panel counts the steps it applied
  and prints the counts the board is on (`Langkah 1 dari panduan · 0/8 wajah
  sewarna, 0/8 selesai`), the step announces itself through the live region
  (`Panduan langkah 1: …`), and the guide is not a solver run: the moves land
  through the same path as the console, so scoring, the pace rule and the
  record rule are untouched. The hint chip and the guide now share one
  `hintLine()` / `hintGain()` pair so the two surfaces can never describe the
  same board differently. New bilingual keys `play.ndCoachIntro`,
  `play.ndCoachProgress`, `play.ndCoachSay`; `play-a11y` smoke opens Belajar on
  the 4D board and requires the applied step, the step count and the spoken
  line. Priority: main product (expansive rubik simulation — 4D learnability).

- **The hint button now says what the plan came to**: the `Putar N` / `Play N`
  button plays the turn, the pair or the three-move plan the board checked, and
  then reads the board again to report the promise against the result —
  `Rencana 3 langkah selesai: 4/8 wajah sewarna, 1/8 selesai — sesuai janji
  papan.` (`The 3-move plan finished: … — what the board promised.`) when the
  counts the chip named held or were beaten, and a `papan berubah, ikuti
  petunjuk baru` line when they did not. A learner who pressed the button used
  to see three moves land with no word on whether they helped; a solved board
  still speaks its own result instead. New bilingual keys `play.say.hintKept`
  and `play.say.hintMissed`; `play-a11y` smoke now requires the spoken plan
  result and the counts it landed on. Priority: main product (expansive rubik
  simulation — 4D learnability).

- **The hint chip carries a button that plays the step it names**: the next-step
  hint now answers with a checked turn, a pair or a three-move plan, and on a
  4D+ board every one of those tokens carries a plane (`D(XZ)`), so a learner who
  cannot type one yet had no way to take the step the board had just verified.
  A `Putar N` / `Play N` button sits beside the HUD chip and plays exactly the
  tokens the chip names, through the same `doToken` path as the console and
  move palette (so the history, the move stream and the solved check all see
  it), and it stays hidden when the board has no answer to give. New bilingual
  keys `play.hintPlay` and `play.hintPlayAria` (`Putar langkah yang disarankan:
  L, F', U`), and `play-a11y` smoke now presses the button on the 4D board and
  requires the history to grow by at most three moves with a labelled button.
  Priority: main product (expansive rubik simulation — 4D learnability).

### Fixed

- **4D B-face turns stream to the server again**: on 4D+ boards the B face is
  written `B(XY)`, but the Rust notation parser reads any token starting with
  `B(` as a mosaic block coordinate (`B(0,1)+`) and rejected it, so every
  streamed history containing a B-face turn returned 400 and stopped recording
  the run. `doToken` now streams the equivalent axis-letter spelling
  `Z-(XY)` (and keeps `'` / `2` modifiers) while the history chip and spoken
  label keep the familiar `B(XY)`; `play-a11y` smoke types `b` on the
  tesseract and requires the `B(XY)` label without a page error. Priority: main
  product (expansive rubik simulation — 4D play correctness).

## [0.4.39] - 2027-01-01

### Added

- **History chips rewind the board to that move**: main-product follow-up for
  the expansive rubik simulation. The Play Lab history listed the played moves
  as chips, but the only way back was Undo one move at a time, so a mistake
  five moves into an algorithm meant pressing Ctrl+Z five times. Each chip is
  now a button (click, tap, or Enter/Space) that rewinds the board to that
  move, pushes every later move onto the redo stack so Ctrl+Y / Ctrl+Shift+Z
  replays them, keeps the room progress and move-stream log in sync, and
  announces `Kembali ke gerakan N.` / `Rewound to move N.` through the polite
  live region. New bilingual keys `play.rewindAria`, `play.say.rewind`;
  `docs/PLAYING.md` documents the chip, and `play-a11y` smoke clicks the first
  chip in the 4D console run and requires one chip left, the spoken rewind, and
  Ctrl+Y restoring the next move. Priority: main product (expansive rubik
  simulation — Play Lab history controls).

- **A stuck board answers with two moves instead of silence**: the next-step
  hint looks one ply deep, so a board where every single face turn costs
  something named the cell to work on and then said `belum ada satu putaran yang
  menambah hitungan` — a guess left to the player. Measured over 400 scrambled
  positions per family, that is 3–4 % of boards (14 of 400 on the 3×3 and on the
  2⁴). `PuzzleEngine.bestTurnPair` now searches one ply further: every face
  turn, then the best turn from there, and it reports the pair that nets
  progress (`{ first, second, gain }`) — measured over the 400-board walk, 14 of
  14 stuck tesseract boards, 11 of 14 on the 3×3, 3 of 3 on the 3⁴ and 11 of 12 on
  the 2⁵ come back with a playable plan. The promise is on the pair, not on its halves
  (a face often has to be broken before it can be finished), so a pair is only
  offered when it nets progress and never when it takes a count backwards. The
  search costs (4·dim)² board scans, so it runs only on boards small enough to
  answer inside a frame (3×3, 4D, 2⁵ — 0.5–3.7 ms); the 3⁵ and the 2¹⁰ dekeract
  skip it in 0.01 ms and keep the plain line. The Play HUD chip
  (`Berikutnya D — belum ada satu putaran yang menambah; dua langkah: L lalu F'
  · 3 stiker pulang`), the telemetry strip (`L → F'`), the Panduan ND page and
  the spoken board summary all read it. New checks in `scripts/test-hint.mjs`
  pin the pair, its net gain, the big-board skip, and that the gate fails when
  the fallback is removed.

- **A board out of cheap moves answers with three moves**: `bestTurnPair` fixed
  the dead end only as a *position* — measured as a walk instead, following the
  hint led a learner straight into it. On a fixed walk of 480 scrambled boards
  the guide fell silent after 3.5 moves on the 3×3, 3.9 on the 2⁴ and 5.1 on the
  3⁴, and the fallback line still told the player to undo their last move.
  `PuzzleEngine.bestTurnPlan(state, base)` searches one ply further again: a
  plan of up to three face turns whose net effect over the board as it stands is
  progress, with no face count ever going backwards, node-budgeted at
  `PLAN_NODES = 2500` scans so the 3⁵ and the 2¹⁰ dekeract skip it outright.
  `faceProgress().next.plan` carries the tokens and the gain when both `turn`
  and `pair` are empty, and the Play HUD chip, the telemetry strip (`L → F' → U`),
  the Panduan ND page and the spoken board summary read it. Measured over the
  same walk it lifts 51–62 % of the positions that used to go silent and carries
  the follower to 5.7 (3×3), 5.6 (2⁴) and 7.3 (3⁴) moves — and it costs 0.01 ms at
  the median, 0.1 ms at worst, because it is measured once per board state.

### Fixed

- **The face hint no longer costs the biggest board a pause on every move**:
  the hint searches every face turn on the board, and the Play Lab reads it
  twice for the same state on every move — the telemetry strip and the spoken
  board summary (`metrics` the same way). On the 2¹⁰ dekeract (10 240 stickers)
  one call is tens of milliseconds, so those two reads came to ~48 ms per move
  on the largest puzzle in the catalog. `PuzzleEngine.metrics` and
  `faceProgress` now keep the last answer keyed on the state, which every move
  returns fresh, so the second read is free and a new state always recomputes
  (~14 ms per move on the 2¹⁰, ~0.5 ms on the 3⁶). New checks in
  `scripts/test-hint.mjs` pin both halves: the same state is answered once, and
  a new state is never answered from the old cache.

- **The next-step hint names a turn the board has checked**: the hint shipped
  one cycle ago named the first unfinished face *and* that face's own turn, and
  its own turn cannot help — turning a face only shuffles its own stickers, so
  a face that is not one colour stays that way. Measured on the 2⁴ tesseract
  after `R(YZ)`: the hinted `D(XZ)` dropped the monochrome count 4 → 2 and
  pushed the away stickers 32 → 46. On the 3×3 after `R U` it read `L` and
  made the board worse the same way. On top of that, the B face of a 4D board
  produced the token `B(XY)`, which the console rejected with `Koordinat blok
  tidak valid` because the parser sent every `B(`-token to the mosaic block
  reader. `PuzzleEngine.bestTurn` now tries every face turn in both directions
  and keeps the one that adds the most finished work (more one-colour faces,
  then more finished faces, then more stickers home), never one that takes a
  count backwards; `faceProgress().next` reports `turn` (null when no single
  turn adds anything), `ownTurn` and `gain`, and the guide, the HUD chip, the
  telemetry strip and the spoken summary say what the turn adds
  (`Langkah berikutnya: wajah D — 4 stikernya belum pulang. Putar R(YZ)':
  +2 wajah sewarna · 4 stiker pulang.`). The parser now reads `B(XY)` as the B
  face on the XY plane, so the history chip can be typed back in. New gate
  `scripts/test-hint.mjs` (every face-turn token round-trips, and 140 verified
  hints across 2⁴ / 3⁴ / 2⁵ / 3×3 never lower a face count), and `play-a11y`
  plays the hinted turn in the console and requires the counts to improve.

## [0.4.38] - 2027-01-01

### Added

- **The board names the cell to work on next**: two face counts tell a 4D
  learner how far along they are but not where to go — "pick one cell, turn until
  all its stickers match" left them scanning eight projected faces for the one
  the board was asking for. `PuzzleEngine.faceProgress(state)` now returns
  `next` (`{label, turn, mono, away}`: the first face that is not even one
  colour, or, when every face is one colour, the first whose stickers are still
  swapped) plus the turn that works it — `D(XZ)` on the 2⁴ tesseract, plain `D`
  on a 3×3. The Panduan ND page prints it (`Langkah berikutnya: wajah D — 4
  stikernya belum pulang ke tempatnya. Coba D(XZ).`), the Play HUD carries a
  `Berikutnya D — putar D(XZ) · 4 stiker` chip, the telemetry strip gains
  **Wajah berikutnya** / **Next face**, and the spoken board summary reads the
  hint out for a blind player. Hint only — solved check, scoring and the paced
  rule are untouched. `play-a11y` smoke requires the guide sentence, the strip
  item and the HUD chip on `hyper-24`.

- **Move console turns the board view on every hypercube**: main-product
  follow-up for the expansive rubik simulation. On 4D–10D boards the Play Lab's
  view buttons and `X` / `Y` / `Z` keys rolled the projection, but typing `z`
  or `X` in the move console did not: the console's view-token branch was
  still gated to 3D, and uppercase view letters fell through to the move parser
  as unknown faces. The console now turns the board view with `x` / `y` / `z`
  on every hypercube (optionally `'` for the opposite turn or `2` for a double
  turn, any case), and leaves the move history untouched. `docs/PLAYING.md`
  documents it, and `play-a11y` smoke types `z` and `Z` in the 4D console and
  requires the roll to advance by 0.35 each without adding a history chip.
  Priority: main product (expansive rubik simulation — Play Lab view controls).

- **The telemetry strip says which faces are really finished**: the Panduan ND
  guide tells a 4D learner that both face counts live in the telemetry panel, but
  the strip carried only the monochrome count — so after one `R(YZ)` on the 2⁴
  tesseract it read `Wajah sewarna 4/8`, the number the guide had just called
  `1/8` finished. The strip now shows **Wajah selesai** / **Finished faces**
  (`1/8`) right after **Wajah sewarna** (`4/8`), and the spoken board summary
  (`play.say.summary`) reads both out, so a blind player hears the same truth.
  `play-a11y` smoke requires a `\d+/8` finished-face count in the strip on
  `hyper-24`, and the gate was proved by serving a bundle without it.

- **One colour is progress, not a solve**: the face count told a 4D learner their
  board was at 4/8 after a single `R(YZ)`, which invites the reading that four
  cells are finished — a monochrome face can still have its stickers swapped
  inside it. `PuzzleEngine.faceProgress(state)` now also returns `settled`, the
  faces where every sticker is back in its own home position (after one `R(YZ)`
  on the 2⁴ tesseract: `4/8` one colour, `1/8` finished), and the Panduan ND
  page states both numbers and says in words that one colour is not a solve.
  `play-a11y` smoke requires the guide to name the really-finished count, not
  only the monochrome one.

- **A face that is already one colour is now a visible step**: the guide told a
  4D learner to finish one *cell* at a time, but the board only ever reported
  stickers in their exact home position — a number that stays at 0 until the very
  last move — so a learner turning a tesseract had no way to see whether a move
  helped. `PuzzleEngine.faceProgress(state)` counts the faces whose stickers all
  belong to the same face of the solved board (8 on the 2⁴ tesseract, 6 on a
  3×3; plain mosaics have no faces and report nothing), the telemetry panel
  shows it as **Wajah sewarna** / **Monochrome faces** (`3/8`), the spoken board
  summary reads it out, and the Panduan ND page opens with the current count.
  The solved check is unchanged — still sticker-exact. Bilingual `play.tel.faces`
  and `ndguide.progress`; `play-a11y` smoke requires the count in both the
  telemetry strip and the guide on `hyper-24`.

## [0.4.37] - 2027-01-01

### Added

- **The 4D guide names the goal**: the Panduan ND page listed the four controls
  but never said what the board is asking for, so a learner read which key moves
  which plane and still had nothing to aim at. The guide now opens with the goal
  of *this* board — `{stickers} stiker kembali rapi menjadi satu warna per sel`,
  read from the puzzle the page is showing (`64` on `hyper-24`) — and how to
  start when every cell looks scrambled at once: fix one cell, then move to the
  next. Bilingual `ndguide.goal`, and `play-a11y` smoke requires the goal line
  on `hyper-24`.

- **A proven race finish writes the record it earned**: a room race can be
  finished two ways — a `room` session completion and
  `POST /api/rooms/{id}/finish` — and both hand the server the same proof (the
  race board's tokens, replayed on it, with the same witnessed move stream). The
  prize was already the same through both doors; the *record* was not. The
  finish endpoint stored nothing, so an honest, streamed, human-paced race win
  left the racer on no board, in no Profile history and with nothing to replay,
  while the same race through a session completion wrote a `Run`, `stats.best`
  and a board place. The finish now stores the run under the same rule (clean,
  paced, watched, on the board the server drew at the gun at catalog length),
  counts the solve, evaluates achievements and answers with `run`, `recorded`,
  `witnessed`, `achievements`, `personal_best` and `leaderboard_place` — the
  same shapes the completion returns. A proven but unwatched finish still
  records nothing (`recorded: false`, no board row). Both doors share the daily
  race allowance and the one finish per round, so a race cannot pay twice.

- **A guide for 4D+ boards**: a first-time hypercube player had no way in — the
  solver does not cover these worlds and the shortcuts list named keys without
  saying what a lens plane or an `A` face is. Every 4D+ Play Lab page now carries
  a **Panduan ND** / **ND guide** button that opens one page explaining the four
  things a hypercube asks for: faces and planes (`A` / `K`, `R(YZ)`), the lens
  and the projection (Shift + drag, **Reset lensa**), turning the view (arrows,
  `X` / `Y` / `Z`, `Home`) and the console repeat syntax. Bilingual, reachable by
  its accessible name `Panduan dimensi N`, and `play-a11y` smoke opens it on
  `hyper-24` and requires four groups of ten rows.

- **The move console repeats an algorithm**: a big or hyper board is solved by
  running the same short algorithm over and over, but the console took exactly
  one move per token — `R U R' U'` six times meant typing 24 tokens, and on a
  4D+ board each of them also carries its own plane, so a long algorithm had to
  be retyped by hand. A group in brackets now takes a repeat count —
  `(R U R' U')*6`, `(R U)6`, `(R(YZ) U(XZ))*120`, with `*`, `×`, `x` or `^`
  before the number — and `(R U)'` plays the group backwards. Groups nest, one
  command is capped at 512 moves, and a malformed form (unclosed bracket, stray
  `)`, empty group, `*0`, a missing count) is refused with a toast instead of
  being half-played. The expansion lives in `web/js/notation.js`
  (`expandConsoleTokens`, `invertToken`) so it is testable without a browser:
  `node scripts/test-notation.mjs`. The console placeholders name the syntax and
  `play-a11y` smoke now types `(R U)*2` on `hyper-24` and requires four moves.

- **Copy the played move history**: main-product follow-up for the expansive
  rubik simulation. The history panel listed the played moves as chips, but
  there was no way to copy the canonical token sequence to share or reproduce
  a solve. A **Salin riwayat** / **Copy history** button now sits beside the
  history heading (`play.historyCopy`), disabled until the session has moves;
  clicking it copies the space-separated canonical tokens and confirms through
  a toast (`play.historyCopied`, reusing `play.copyFailed` /
  `play.manualCopy`). `docs/PLAYING.md` lists the button, and `play-a11y`
  smoke requires the named button to be enabled after the first clean run with
  its move chips rendered. Priority: main product (expansive rubik simulation —
  Play Lab history controls).

- **Lowercase move console tokens**: main-product follow-up for the expansive
  rubik simulation. The Play Lab console rejected lowercase notation (`r`,
  `r(yz)'`, `rw`, `xy@z=2-`) even though players type moves by hand on mobile
  keyboards that start lowercase; the parser only accepted uppercase face and
  plane letters. Typed tokens are now normalized before parsing: a lowercase
  leading face/axis letter becomes uppercase, plane letters inside `(...)` and
  canonical tokens containing `@` become uppercase, while the 3D wide suffix
  `w` stays lowercase. `docs/PLAYING.md` documents the case-insensitive entry,
  and `play-a11y` smoke types `r` and `r(yz)` in the 4D console and requires
  each to add an `R(YZ)` move to the history. Priority: main product
  (expansive rubik simulation — Play Lab move console).

## [0.4.36] - 2027-01-01

### Added

- **`[` / `]` rotate the active lens plane while its slider is focused**:
  main-product keyboard follow-up for the expansive rubik simulation. The
  bracket shortcuts rotated the active lens plane only when focus was outside
  the inputs; a keyboard player working a lens slider had to blur it first.
  A focused 4D+ lens slider now handles `[` / `]` itself, rotating that plane
  by ±0.2 rad and force-syncing its value, output and `aria-valuetext` even
  while focused; outside inputs the keys behave as before. `docs/PLAYING.md`
  notes the keys work while a slider is focused, and `play-a11y` smoke sets two
  planes, focuses the second slider, presses `[`, and requires the second at
  about 0.5 rad (`29°`) while the first keeps `0.4`. Priority: main product
  (expansive rubik simulation — N-dimensional lens controls).
- **`Home` resets the focused lens plane**: main-product keyboard follow-up
  for the expansive rubik simulation. The per-plane `↺` button zeroed one lens
  plane, but a keyboard player working a slider still had to leave it and
  press the button with a pointer, and `Home` while a slider was focused did
  nothing useful. On 4D+ lens sliders, `Home` now zeroes that slider's plane
  (updating its value, output and `aria-valuetext` even while focused) and
  `Shift+Home` resets every lens plane from inside the slider; outside inputs
  `Home` / `Shift+Home` keep resetting the camera / all lens planes.
  `docs/PLAYING.md` documents both keys, and `play-a11y` smoke sets two planes,
  focuses the second slider, presses `Home`, and requires the second at `0°`
  while the first keeps `0.4`. Priority: main product (expansive rubik
  simulation — N-dimensional lens controls).

### Fixed

- **Lens resets are announced through the live region**: the Play Lab speaks
  camera resets, but **Reset lensa**, a lens row's `↺` button and `Home` on a
  focused lens slider changed the projection silently for a screen-reader
  player. `resetLens()` now announces `Semua lensa dimensi direset.` / `All
  dimensional lenses reset.` and `resetLensPlane()` announces `Lensa XW
  direset.` / `Lens XW reset.` with the plane name (`play.say.lensReset`,
  `play.say.lensResetPlane`). `play-a11y` smoke requires the live region to
  name the global reset, the button's plane reset, and the focused-slider
  `Home` plane reset.

## [0.4.35] - 2027-01-01

### Added

- **The Play Lab shows the current scramble sequence**: main-product follow-up
  for the expansive rubik simulation. Scrambling a free run only flashed a
  toast with the move count, so the tokens that produced the board were not
  readable anywhere and could not be copied or reproduced. The left panel now
  shows the session's scramble tokens in a monospace block under **Urutan
  scramble** / **Scramble sequence** (`data-scramble="sequence"`), with a
  **Salin scramble** / **Copy scramble** button that copies the space-separated
  tokens and confirms through a toast; the block updates after Play Again and
  stays hidden when a session has no scramble. New keys
  `play.scrambleSequence`, `play.copyScramble`, `play.scrambleCopied`.
  `docs/PLAYING.md` lists the block and button, and `play-a11y` smoke requires
  the shown tokens to equal the session scramble, the copy button to carry its
  accessible name, and the sequence to update after Play Again. Priority: main
  product (expansive rubik simulation — Play Lab session controls).
- **A proven race finish is paid like a race**: a room race can be finished two
  ways — a `room` session completion and `POST /api/rooms/{id}/finish` — and
  both hand the server the same proof (the race board's tokens, replayed on it).
  The finish endpoint used to answer with the room alone and pay nothing, so an
  honest, streamed, human-paced race was worth `28 XP + 16 credits` on a cube-2
  through one endpoint and **0 XP** through the other, and the racer was never
  told where they placed. The payout now lives in one place (`pay_race`, with
  `pay_level_up` beside it) that both endpoints call, so a race finish takes the
  day's full prize while the `MAX_ROOM_PRIZES_PER_DAY` allowance lasts and a
  practice consolation otherwise, and the finish answers with
  `podium { rank, total, time_ms, moves, paced, witnessed, assisted }`,
  `room_progress` and `rewards` — the same shapes the session completion
  already returned. No `Run` is stored and no personal record is written by
  that path: a record still needs a `room` session completion.
- **Each lens plane has its own reset button**: main-product follow-up for the
  expansive rubik simulation. **Reset lensa** zeroed every projection plane at
  once, so returning one plane to neutral while keeping the others meant
  nudging its slider back by hand or losing the whole lens setup. Every
  `.lens-row` now carries a `↺` button named for its plane (`Reset lensa XW` /
  `Reset lens XW`, new key `play.lensResetPlane`), which zeroes that plane
  only, updates its output and `aria-valuetext`, marks the plane active, and
  leaves the other planes untouched. `docs/PLAYING.md` lists the row button,
  and `play-a11y` smoke sets two planes, clicks the first row's reset button,
  and requires the first at `0°` while the second keeps its value. Priority:
  main product (expansive rubik simulation — N-dimensional lens controls).
- **A 4D–10D board can be rolled like a 3D one**: the Play Lab's **Putar
  Pandangan** / **Turn View** button group and the `X` / `Y` / `Z` view keys
  were gated to `puzzle.dim === 3`, so on a hypercube the only view control a
  player had was the arrow keys — which yaw and pitch the camera but never
  roll it, even though the renderer's `rotateView(2, ±1)` already turned the
  projection around the view axis. The whole view group and the three keys are
  now open on every hypercube, `shortcuts.nav.4` reads `Putar pandangan papan`
  / `Turn the board view` instead of calling the board a 3D cube, and
  `docs/PLAYING.md` says `Z` rolls the 4D+ projection. `NdimRenderer` publishes
  the pose it applies (`data-pitch` / `data-yaw` / `data-roll` on the canvas,
  one attribute write per control move, not per frame) and `play-a11y` smoke
  now requires the `hyper-24` view group to offer six view turns, the **Z**
  button to roll the board to `0.35` and the `Z` key to take it to `0.70`.
  Priority: main product (expansive rubik simulation — N-dimensional controls).

### Fixed

- **The slower-run smoke solve is paced from the first run's stored time**: the
  `play-a11y` smoke proves a slower clean solve names the record it missed, but
  the first run reads the live region and prize panel between moves, so under
  load its stored time can exceed the second run's fixed 320 ms per move (a
  v0.4.34 archive smoke attempt measured 5.49 s then 4.30 s, so the server
  rightly reported `improved: true` and the check failed). The second run now
  adds a bounded pause after its first move, sized from the first run's stored
  `run.time_ms` (`first + 1.2 s` minus the base per-move sleep, capped at 8 s),
  so it always outlasts the record it is meant to miss.

## [0.4.34] - 2027-01-01

### Added

- **The Play Lab move console recalls earlier commands**: main-product
  follow-up for the expansive rubik simulation. A player who typed a long
  plane sequence like `R(YZ) U(XZ)'` had to retype it to tweak one token, and
  the console forgot every command once Enter cleared the input. `↑` now
  walks back through the commands typed in this session (skipping an immediate
  repeat) and `↓` walks forward, restoring whatever partial draft was in the
  box when recall started. The shortcuts overlay and `docs/PLAYING.md` list
  the keys, and `play-a11y` smoke requires `↑` to recall the 4D `R` command,
  stay put at the oldest entry, return to the draft on `↓`, and keep a new
  draft while recalling. Priority: main product (expansive rubik simulation —
  Play Lab controls).
- **The active lens plane is marked in the slider list**: main-product
  follow-up for the expansive rubik simulation. After the lens panel learned
  to remember the plane whose slider was focused or moved, `[` / `]` rotated
  that plane but nothing showed which row was active once focus left the
  slider. The active `.lens-row` now carries the `active` class (cyan label and
  output) and `aria-current="true"`; `syncLensActive()` runs on build, focus
  and input so the marker follows the chosen plane while `[` / `]` keep
  rotating it. `docs/PLAYING.md` names the active plane, and `play-a11y` smoke
  requires exactly the second lens row to be marked active/current after it is
  focused and rotated. Priority: main product (expansive rubik simulation —
  N-dimensional lens controls).
- **The result card names the row a record just took**: a clean run that fell
  short said how far away it was, but a run that *set* a record only said the
  time — where that time landed on the Ladder was another page, another
  puzzle's board and a manual look-up, and for a player outside the top 50 the
  board showed no row of their own at all. `POST /api/sessions/{id}/complete`
  now returns `leaderboard_place { scope, puzzle_id, rank, total }`, read after
  the run is stored from the same per-user best-run rule (`leaderboard_rows`)
  that `GET /api/leaderboards` serves, so the card and the board can never quote
  different numbers; a run that may not record (assisted, unpaced, unwitnessed,
  custom board, stale board, repeat-prize practice lap) holds no place and
  reports `null`. The Play card prints `Peringkat #3 dari 6 di papan Kubus
  2×2.` / `Rank #3 of 6 on the Cube 2×2 board.` under the record line
  (`data-board="place"`) and the polite live region speaks `Peringkat 3 dari
  6.` with the rest of the result. New keys `play.boardPlace`,
  `play.say.boardPlace` (1417/1418). `play-a11y` smoke now requires the card
  *and* the live region to name the exact place the completion reported
  (`board place Peringkat #3 dari 6`). Priority: main product (competition —
  the record has a standing).
- **The board answers with your own standing, not just the top rows**: the
  result card now names the row a record took (`leaderboard_place`), but the
  Arena board is where a player goes to confirm it and it stops at `limit`
  rows — anyone past the top 50 saw no row of their own and no answer to the
  number the card had just printed. `GET /api/leaderboards` now returns
  `me { rank, total }` for the signed-in caller (null when signed out or when
  the caller holds no row on that board), read from the same full list the
  rows are cut from, plus `total` for every scope, so both screens quote one
  standing. The Arena board prints `Peringkatmu #n dari m di papan ini.` /
  `You are rank #n of m on this board.` under the table whenever the caller's
  row is not among the visible ones. New key `arena.myPlace` (1419 in `id` and
  `en`). Verification: 80 server tests (new
  `the_board_reports_the_callers_own_standing`: two records on cube-2, a
  one-row page that does not contain the caller still reports her true rank and
  the full board size, a signed-out reader gets `me: null` and the same
  `total`, a scope with no row gives `me: null`, and the `xp` board reports the
  caller's place from the full user list).

## [0.4.33] - 2027-01-01

### Added

- **`Home` resets the camera and `Shift+Home` resets the lens**: main-product
  keyboard increment for the expansive rubik simulation. The Play Lab added
  **Reset kamera** and **Reset lensa** buttons, but a keyboard player had no key
  for either and the shortcuts overlay did not list them. `Home` now calls
  `resetCamera()` (announcing `play.say.cameraReset` through the polite live
  region and keeping lens angles intact), `Shift+Home` calls `resetLens()` on
  4D+ puzzles, and the shortcuts overlay lists both rows (`shortcuts.nav.8`,
  `shortcuts.nav.9`, `shortcuts.keys.shiftHome`). `docs/PLAYING.md` documents
  both keys. `play-a11y` smoke clears the live region, presses `Home`, requires
  the camera reset announcement with the lens angle unchanged, then presses
  `Shift+Home` and requires every lens slider back at 0. New keys
  `shortcuts.nav.8`, `shortcuts.nav.9`, `shortcuts.keys.shiftHome` (1416
  each). Priority: main product (expansive rubik simulation — keyboard
  controls).
- **Reset kamera brings the orbit camera back to its starting view**: main-product
  increment for the expansive rubik simulation. After orbiting, rolling or
  zooming a 3D or 4D–10D board there was no way back to the default camera pose
  except reloading the page, and the default pose logic lived inline in
  `NdimRenderer.setPuzzle`. `NdimRenderer` now owns `_defaultCameraPose()` and
  `resetCamera()` (same per-topology and per-dimension defaults, clears
  velocity and roll), the Play Lab lens header carries a **Reset kamera** /
  **Reset camera** button (`play.cameraReset`) that resets the camera without
  touching the lens angles and announces `play.say.cameraReset` through the
  polite live region, and `docs/PLAYING.md` names both reset buttons.
  `play-a11y` smoke opens `hyper-24`, moves the second lens plane, presses
  **Reset kamera**, and requires the camera reset announcement while the lens
  angle stays unchanged. New keys `play.cameraReset` and
  `play.say.cameraReset` (1413 each). Priority: main product (expansive rubik
  simulation — WebGL2 camera controls).
- **`[` / `]` rotates the active lens plane**: main-product increment for the
  expansive rubik simulation. On 4D+ puzzles the keyboard lens shortcuts always
  turned the first plane (`XW` on 4D, `XV` on 5D) even while the player was
  adjusting another plane with the sliders, and `docs/PLAYING.md` described the
  keys as previous/next plane. The lens panel now remembers the plane whose
  slider was focused or moved (`activeLensKey`), `[` / `]` rotate that plane
  and fall back to the first plane when nothing was chosen, and the shortcuts
  overlay says "Putar lensa dimensi aktif" / "Rotate the active dimensional
  lens" (`shortcuts.nav.6`). `docs/PLAYING.md` now describes the actual
  behaviour. `play-a11y` smoke opens `hyper-24`, focuses the second lens plane,
  moves it to 0.5 rad, presses `]`, and requires the first plane to stay at 0
  while the second moves to about 0.7 rad. Priority: main product (expansive
  rubik simulation — N-dimensional lens controls).
- **The N-dimensional move console teaches its notation and fills the
  plane**: main-product increment for the expansive rubik simulation. On 4D+
  puzzles the Play Lab move console still showed the 3D example
  `R U R' U'` and typing a bare face such as `R` failed with "Puzzle 4D
  memerlukan bidang rotasi", even though the keyboard shortcuts already picked
  the default rotation plane. The console placeholder now uses
  `play.consoleND` (`R(YZ) U(XZ)`) for 4D+ puzzles, and a bare face token
  (`R`, `U'`, `F2`, `A`, `K`…) expands through `engine.defaultPlaneForFace()`
  before `doToken()` just like the keyboard shortcuts, so `R` becomes `R(YZ)`
  on a 4D board while explicit `R(YZ)` keeps working. `play-a11y` smoke opens
  `hyper-24`, requires the 4D placeholder to name `R(YZ)`, types `R`, and
  requires the move history to record `R(YZ)`. New key `play.consoleND`
  (1411 each). Priority: main product (expansive rubik simulation — N-dimensional
  move entry).
- **Dimensional lens can be reset to neutral**: main-product increment for the
  N-dimensional simulation. On 4D–10D puzzles the Play Lab's lens sliders and
  right-drag could move every projection plane away from neutral with no way
  back except reloading or zeroing each slider by hand. The lens header now
  carries a **Reset lensa** / **Reset lens** button (`play.lensReset`), shown
  only when the puzzle has lens planes, that sets every plane back to 0°,
  freezes automatic lens drift (`_lensTouched = true`) and syncs the sliders,
  degree outputs and `aria-valuetext`. `play-a11y` smoke opens `hyper-24`,
  drives the first slider to 1.57 rad, presses reset, and requires every
  slider/output/`aria-valuetext` to read 0 / 0°. New key `play.lensReset`
  (1410 each). Priority: main product (expansive rubik simulation — WebGL2
  N-dimensional projection).
- **The result card names the row a record just took**: a clean run that fell
  short said how far away it was, but a run that *set* a record only said the
  time — where that time landed on the Ladder was another page, another
  puzzle's board and a manual look-up, and for a player outside the top 50 the
  board showed no row of their own at all. `POST /api/sessions/{id}/complete`
  now returns `leaderboard_place { scope, puzzle_id, rank, total }`, read after
  the run is stored from the same per-user best-run rule (`leaderboard_rows`)
  that `GET /api/leaderboards` serves, so the card and the board can never quote
  different numbers; a run that may not record (assisted, unpaced, unwitnessed,
  custom board, stale board, repeat-prize practice lap) holds no place and
  reports `null`. The Play card prints `Peringkat #3 dari 6 di papan Kubus
  2×2.` / `Rank #3 of 6 on the Cube 2×2 board.` under the record line
  (`data-board="place"`) and the polite live region speaks `Peringkat 3 dari
  6.` with the rest of the result. New keys `play.boardPlace`,
  `play.say.boardPlace` (1417/1418). `play-a11y` smoke now requires the card
  *and* the live region to name the exact place the completion reported
  (`board place Peringkat #3 dari 6`). Priority: main product (competition —
  the record has a standing).
- **The board answers with your own standing, not just the top rows**: the
  result card now names the row a record took (`leaderboard_place`), but the
  Arena board is where a player goes to confirm it and it stops at `limit`
  rows — anyone past the top 50 saw no row of their own and no answer to the
  number the card had just printed. `GET /api/leaderboards` now returns
  `me { rank, total }` for the signed-in caller (null when signed out or when
  the caller holds no row on that board), read from the same full list the
  rows are cut from, plus `total` for every scope, so both screens quote one
  standing. The Arena board prints `Peringkatmu #n dari m di papan ini.` /
  `You are rank #n of m on this board.` under the table whenever the caller's
  row is not among the visible ones. New key `arena.myPlace` (1419 in `id` and
  `en`). Verification: 80 server tests (new
  `the_board_reports_the_callers_own_standing`: two records on cube-2, a
  one-row page that does not contain the caller still reports her true rank and
  the full board size, a signed-out reader gets `me: null` and the same
  `total`, a scope with no row gives `me: null`, and the `xp` board reports the
  caller's place from the full user list).
- **The gap to the record is the server's number, not the page's stopwatch**:
  the new missed-record line was computed in the browser as `timeMs -
  personal_best.time_ms`, subtracting the page's own timer from a record the
  server stores — two clocks that disagree exactly when the server clamped (or
  floored) the run it judged, so the card could state a distance the server
  never recorded. `POST /api/sessions/{id}/complete` now returns
  `personal_best.gap_ms`: the stored `run.time_ms` minus the record that stood,
  `null` when the run improved the record or was not eligible for one at all
  (assisted, unpaced, unwitnessed, custom board, stale day/event). The card and
  the live region print that number and drop the client subtraction, and the
  gap line carries `data-pb="gap"`. The `play-a11y` smoke no longer settles for
  the words `Rekor tetap`: it requires the exact sentence
  `Rekor tetap 0:25.0 — terpaut 8.00s.` the completion reported, and fails when
  `gap_ms` is not `run.time_ms - time_ms`.
- **A clean run that misses the record says how far away it was**: the result
  card named a new personal best when one fell, but a clean, paced run that was
  slower than the record printed only its own time — the player had to remember
  the old best or reopen the Profile to know the gap. `POST /api/sessions/{id}/complete`
  already returned `personal_best { improved: false, time_ms, previous_ms }`;
  the Play result card now prints `Rekor tetap {time} — terpaut {gap}.` /
  `Record stays {time} — {gap} away.` and the polite live region speaks
  `Rekor tetap {time}, terpaut {gap}.` with the rest of the result. Assisted,
  unpaced, unwitnessed, custom-board and stale runs never claim the line
  (`res.recorded` gates it). New keys `play.recordMissed`,
  `play.say.recordMissed` (1407 each). `play-a11y` smoke now presses **Main
  Lagi** and plays a second, slower clean solve, requiring the card and the
  live region to name the missed record and gap. Follow-up to insight sources
  #2/#7 in `docs/INSIGHTS.md`.
- **The board names the record it is asking you to beat**: the Profile's
  **Kalahkan** / **Beat it** button opened the board but the board itself never
  said what time was being chased — a player arrived from a record row with no
  target in front of them, and the only place a personal best could be read was
  the Profile or the result card after the run. The Play HUD now carries the
  stored personal best for the open board (`data-pb="target"`, `Rekor 0:25.0` /
  `Record 0:25.0`, bilingual `play.recordTarget` + `play.recordTargetAria` for
  the spoken form) and refreshes the moment a completion replaces it, so the
  target a player was just told about is also the one they see while solving.
  It hides itself for a board with no record and in the replay theatre. The
  `solo-witness` smoke now fails unless the chip after a clean solve names the
  record the server stored, and `profile-lang` fails unless the board opened
  from a **Beat it** row names the same time the row read — proved by making
  the chip lie (`ms + 700`): both checks fail with the wrong time, the real
  build stays green.
- **The Profile record list reads in catalogue order and every record can be
  chased**: the Best Times card sorted by seconds, so a 2×2 record at 1.8 s
  always sat above a 5×5 record at nine minutes, the order said nothing about
  progress, and the twelve-row cut hid the rest. The list now follows the
  catalogue (2D to 7D) and shows every record, the header carries a
  `Rekor n/total papan` / `Records n/… boards` chip counting the boards that
  hold one at all, and each row has a **Kalahkan** / **Beat it** button
  (`aria-label` `Kalahkan: <papan>`) that opens the board so the record can be
  beaten. New keys `profile.records.count`, `profile.records.beat` (1399 each).
  The `profile-lang` smoke now presses that button and requires the live canvas
  label of the page it opens to name the board the button named — a board
  router that pointed elsewhere (proved with `#/play/cube-3` hard-coded) fails
  with `which is not the board it named: "Cube 3×3 — …" vs "Cube 2×2"`.
- **The result card names the personal best the run just broke**: `stats.best`
  was written server-side but only ever read back from `/api/me`, so the one
  moment a player beats their own record — the result card of the run that did
  it — said nothing about it. `POST /api/sessions/{id}/complete` now reports
  `personal_best: { puzzle_id, improved, time_ms, previous_ms }`, read just
  before the record is written: `improved` is true only for a `recorded` run that
  beat the stored best, `previous_ms` is the record it beat (`null` for the
  first one on a board), and `time_ms` is the stored best afterwards. A slower,
  assisted, unpaced, unwitnessed, custom-board or stale run reports
  `improved: false` and never claims a record it did not break. The Play result
  card shows a green `Rekor pribadi baru!` chip plus the time it beat
  (`Rekor sebelumnya 0:40.0` / `Rekor pertamamu di puzzle ini.`), and the polite
  live region speaks `Rekor pribadi baru: 0:25.0.` with the rest of the result,
  so a screen-reader player hears a record too. New keys
  `play.newBestPrev`, `play.newBestFirst`, `play.say.newBest` (1397 each).
  `solo-witness` smoke now fails unless a clean browser solve reports the record
  it broke and both the card and the live region name it; docs/API.md documents
  the field.

### Fixed

- **The Arena room-watch chat log announces new messages**: the *Tonton
  Langsung* / *Watch Live* room-watch modal still rendered its chat as a plain
  `<div>` while the Commons and Play room chat logs already announced new
  lines, so a screen reader user following a live race from the Arena heard
  nothing when racers or spectators spoke. The modal's `.room-chat` now carries
  `role="log"`, `aria-live="polite"`, `aria-relevant="additions"` and the
  existing `room.chat` label. `room-flow` smoke now opens the watch modal for
  the racing room, requires the labelled log to show a rendered chat message,
  and closes the modal. Follow-up to insight sources #2/#7 in
  `docs/INSIGHTS.md`.
- **Live chat logs announce new messages**: the Commons live-comms list and the
  Play room chat list were plain `<div>`s, so a screen reader user heard no
  announcement when a message arrived and could not tell the list was a chat
  log. Both containers are now labelled `role="log"` with `aria-live="polite"`
  and `aria-relevant="additions"` (`commons.chat` and `room.chat` labels), so
  new lines are read without re-announcing the history. `commons-a11y` smoke
  requires the Commons log wiring and `room-flow` requires the Play room chat
  log. Follow-up to insight sources #2/#7 in `docs/INSIGHTS.md`.
- **Each Manager location copy button names the path it copies**: the three
  icon-only copy buttons in the Manager *Lokasi & Data* card shared the same
  `title` (`Salin` / `Copy`), so a screen reader heard three identical buttons
  and could not tell whether pressing one copied the manager home, the versions
  folder or the user data directory. Every button now carries
  `aria-label` `Salin {label}` / `Copy {label}` (`mgr.loc.copyAria`) beside its
  title; `manager-a11y` smoke requires every icon-only Manager button to have a
  distinct accessible name. New key (1409 each). Follow-up to insight sources
  #2/#7 in `docs/INSIGHTS.md`.
- **The replay info box follows the language toggle**: the replay theatre's left
  panel still printed hard-coded English (`Replay Run`, `Mode`, `Puzzle`) and
  the raw server mode key (`free`), so Indonesian players saw an English info
  box on an otherwise Indonesian page. The heading now uses `play.replayRun`
  (`Putar Ulang Run` / `Replay Run`), the labels reuse `arena.col.mode` and
  `arena.col.puzzle`, and the mode value is rendered through the existing
  `profile.history.mode.*` map (falling back to the raw key only for an unknown
  mode). `play-a11y` smoke now requires the Indonesian replay info box to read
  `Putar Ulang Run`, `Mode`/`Puzzle`, and a translated mode rather than `free`.
  New key (1408 each). Follow-up to insight sources #2/#7 in `docs/INSIGHTS.md`.
- **The replay Play/Pause button follows the language toggle**: the replay
  theatre built its transport button with hard-coded English (`Play` / `Pause`),
  so Indonesian players saw an English control in the middle of the replay bar
  and a screen reader announced the English word too. The button now uses two
  bilingual keys, `play.replayPlay` (`Putar` / `Play`) and `play.replayPause`
  (`Jeda` / `Pause`), in the initial build, `stopReplay()` and `toggleReplay()`.
  `play-a11y` smoke opens a replay in Indonesian mode and requires the step
  slider to read `Langkah n dari m` and the transport button to flip
  `Putar` → `Jeda` → `Putar`. New keys (1405 each). Follow-up to insight sources
  #2/#7 in `docs/INSIGHTS.md`.
- **The Play Auto Rotate toggle reports its pressed state**: the button changed
  only its `.btn-soft` / `.btn-ghost` class when pressed, so a screen reader
  heard the same label before and after and could not tell whether auto rotation
  was on. `syncAutoBtn()` now sets `aria-pressed` from `renderer.autoRotate` on
  creation and on every toggle; `play-a11y` smoke checks the initial boolean,
  presses the button to confirm the state flips, and restores it. Follow-up to
  insight sources #2/#7 in `docs/INSIGHTS.md`.
- **The replay step slider announces its step and position**: the replay theatre's
  progress range carried only an `aria-label` (`Posisi langkah replay`), so a
  screen reader heard a bare number without the total; `stepReplay()` and
  `setReplayIndex()` now share `syncReplaySlider()`, which sets `aria-valuetext`
  to the existing bilingual `play.coachStep` phrase (`Langkah 3 dari 11` /
  `Step 3 of 11`) whenever the slider moves. `play-a11y` smoke opens a replay
  from `GET /api/me/runs` and requires the slider's `Step n of m` value. Also
  hardened `commons-a11y` smoke to wait for post actions to render before
  checking them after a slow Commons load exposed the race. Follow-up to insight
  sources #2/#7 in `docs/INSIGHTS.md`.
- **The Commons chat send button has a name and the post actions report their state**:
  the live-chat submit button carried only an `aria-hidden` send icon, so a
  screen reader announced an unnamed button; the post like button read out just
  its count (`3`) with no pressed state, and the comment toggle showed whether a
  thread was open only through the DOM. The chat button now carries
  `title` + `aria-label` (`commons.chat.send`), each like button has
  `aria-label` (`commons.likeAria`, e.g. `Like this post (3)`) and
  `aria-pressed`, and each comment toggle reports `aria-expanded`. `commons-a11y`
  smoke fails unless the chat submit is named, every like button is named and
  reports pressed, and every comment toggle reports expanded. New keys
  `commons.chat.send`, `commons.likeAria` (1401 each). Follow-up to insight
  sources #2/#7 in `docs/INSIGHTS.md`.
- **The Settings sliders expose their formatted value and link their readout**:
  every range row in the Settings modal had an `aria-label` but left its
  `<output>` readout unlinked and told a screen reader only the raw number, so
  "Move animation duration" read as `180` rather than `180 ms` and the visible
  percentage or degree sat outside the control. Each slider now has an id, an
  `aria-valuetext` carrying the same formatted string the player sees
  (`180 ms`, `45%`, `1.00×`, `45°`) updated on input, and an `<output for=...>`
  tied to that id; `shell-lang` smoke requires every rendered slider to be
  named, valued and linked to a matching readout. Follow-up to insight sources
  #2/#7 in `docs/INSIGHTS.md`.
- **The Manager docs chips are a real tablist**: the in-app docs row was a pile
  of `aria-pressed` chips whose open document lived only in the `.active`
  class — no tablist, no owner for the markdown panel below and no arrow-key
  move, so a screen reader heard fifty independent toggles and could not tell
  which panel they belonged to. The row is now a labelled `role="tablist"`
  (`aria-labelledby="mgr-docs-title"`) whose chips are `role="tab"` with an
  `id`, `aria-controls="mgr-doc-panel"` and a roving tabindex over a
  `role="tabpanel"` document body that names the tab that opened it (falling
  back to the card heading when a release note is opened from a version row),
  and the strip is built once while only its state is synced, wired with the
  shared `wireTablist()` so an arrow-key move keeps the focus. `manager-a11y`
  smoke asserts the wiring, the single selected tab, the roving tabindex and
  the arrow-key move.
- **The Play move groups are a real tablist and the palette swatches have names
  and a pressed state**: the group strip above the move grid showed the open
  group only through the `.active` class, so a screen reader heard a row of
  plain buttons and could not tell which grid it owned; the palette swatches
  were colour-only buttons carrying nothing but a `title`. The strip is now a
  labelled `role="tablist"` (`Kelompok gerakan` / `Move groups`) whose tabs own
  `id`, `aria-selected`, `aria-controls="play-move-grid"` and a roving tabindex
  over a `role="tabpanel"` grid named by the selected tab, wired with the shared
  `wireTablist()` and re-focusing the tab just chosen; the palette row is a
  labelled `role="group"` whose swatches carry the localized palette name and an
  `aria-pressed` that follows the worn palette. `wireTablist()` also falls back
  to `[role="tab"][aria-selected="true"]` when a strip's tabs are not `.tab`
  buttons, so an arrow-key move keeps the focus. `play-a11y` smoke asserts both.
- **The Arena leaderboard scope is a real tablist and the Settings tabs use the
  shared arrow-key wiring**: the scope strip (Daily / Weekly / All-time / XP)
  was a `role="tablist"` with no owning panel, no `aria-controls` and a roving
  tabindex that only looked right — it is now a labelled strip whose tabs point
  at `#arena-scope-panel`, a `role="tabpanel"` that names the open scope, and the
  strip is built once while only its state (and the puzzle filter beside it) is
  synced, so moving the scope with an arrow key keeps the focus there while the
  board is re-read. The Settings modal dropped its private copy of the arrow-key
  handler and calls the shared `wireTablist()` from `web/js/ui.js`. `arena-lang`
  smoke now checks the nested strip's tablist/tabpanel wiring and an arrow-key
  move, and `shell-lang` checks the settings tabs follow an arrow key.
- **The Bazaar categories are a real tablist and one tablist helper serves the
  whole client**: the last main page still reporting its category row as a pile
  of `aria-pressed` buttons is now a labelled `role="tablist"` (`bazaar.catAria`)
  whose categories are `role="tab"` with `aria-selected`,
  `aria-controls="bazaar-panel"` and a roving tabindex, over a `role="tabpanel"`
  market grid that names the open category; the tabs are built once and only
  their state is synced, so refreshing the market after a category change no
  longer drops the keyboard focus. Studio and Masukan dropped their private
  copies of the arrow-key handler and call the shared `wireTablist()` from
  `web/js/ui.js`. `bazaar-lang` smoke now fails unless the strip is a labelled
  tablist with one selected tab, a matching panel and a roving tabindex.
- **The Play 4D lens sliders have accessible names and degree values**: the
  rotation-lens range inputs for 4D+ puzzles had only a sibling `<label>` with
  the axis letters and no `for`/id, and the degree readout sat in an unrelated
  `<output>`, so a screen reader announced an unnamed slider with no value.
  Each slider now has an id linked to its axis label and output, an
  `aria-label` (`Lensa Dimensi XW` / `Dimensional Lens XW` from the existing
  `play.lens` key) and an `aria-valuetext` in degrees kept in sync on input and
  programmatic lens updates; `play-a11y` smoke opens `hyper-24` and requires
  all three lens sliders to be named and carry degree values. Follow-up to
  insight sources #2/#7 in `docs/INSIGHTS.md`.

## [0.4.32] - 2026-12-31

### Fixed

- **The Play accessibility gate waits for the announcement**: the `play-a11y`
  screen-reader check read the `role="status"` region the instant the completion
  response landed, so the same run could pass on a retry and fail on the first
  try; it now waits for the solved/result text before asserting.
- **The Commons channel strip is a real tablist and the Play move filter reports
  pressed state**: three cycles in a row named a control for a screen reader,
  and the audit of the rest of the client found the one primary page with no tab
  semantics at all — the Commons channel strip was a bare row of buttons whose
  state lived in a CSS class, the board below it had no labelled owner and there
  was no arrow-key navigation. The strip is now a labelled `role="tablist"`
  (`commons.channelAria`) whose channels are `role="tab"` with `aria-selected`,
  `aria-controls` and a roving tabindex, with the posts panel as a matching
  `role="tabpanel"`. The Play move filter (Semua / Sederhana / Kompleks) and the
  Manager documentation chips carry `aria-pressed`, and `wireTablist()` moved
  into `web/js/ui.js` so Arena no longer keeps its own copy. `commons-lang`
  smoke fails unless the strip is a labelled tablist with one selected tab, a
  matching panel and a roving tabindex; `play-a11y` requires all three move
  filters to report `aria-pressed`.
- **The Observatory rules card names the weekly rollover**: the card reads the
  whole rule set from `GET /api/rules` but still omitted the last number the
  endpoint publishes (`weekly_event_reset_day` / `weekly_event_reset_utc_hour`).
  It now prints it with the weekday rendered from the machine value in the
  player's language, the free-board line takes its allowance from the payload,
  and the endpoint test pins both weekly fields beside the two community
  allowances the card renders.

- **The Masukan board filters have accessible names and pressed state**: the
  status select, sort select and search input on the Feedback page had no
  `aria-label` (the search relied on its placeholder alone), and the kind
  filter chips plus the feedback-kind buttons reported only a visual `active`
  class, not `aria-pressed`. All of them now carry accessible names
  (`fb.filter.statusAria`, `fb.filter.sortAria`, `fb.search`) and
  `aria-pressed`; `feedback-lang` smoke verifies the filter selects/search names
  and that exactly one kind chip reports pressed. Follow-up to insight sources
  #2/#7 in `docs/INSIGHTS.md`.

- **The Bazaar filters and publish colour pickers have accessible names**: the
  category tabs, My Collection toggle and publish colour inputs reported state
  only visually or had no label, and the search input/sort select had no
  `aria-label`. Category tabs and the My Collection toggle now carry
  `aria-pressed`, the search input and sort select are named (`common.search`,
  `bazaar.sortAria`), and every skin/skyline colour picker has a bilingual
  label (`bazaar.f.colorAria`, `bazaar.f.accentAria`); `bazaar-lang` smoke
  verifies the filter names/pressed state and that every colour input is
  labelled. Follow-up to insight sources #2/#7 in `docs/INSIGHTS.md`.

- **The Commons forms give every field its own accessible name**: the comment
  input relied on its placeholder alone, and the Write Transmission and New
  Crew modals only had sibling `<label>` text (no `for`/id link), so a screen
  reader announced unlabeled selects, inputs and textareas. Every field now
  carries an `aria-label` reusing the existing bilingual labels (channel, tags,
  title, body, crew name, motto, comment), and a new `commons-a11y` smoke step
  opens both compose modals and requires every field to be labelled.

- **The Play a11y smoke survives the result announcement**: `announce()` clears
  the live region and writes the next text 40 ms later, so after the new result
  summary the `play-a11y` step could read the region during that gap. It now
  waits for the solved/result text before asserting it.

## [0.4.31] - 2026-12-31

### Added

- **The Play timer is findable and the result is spoken**: the HUD timer now
  carries `role="timer"` with a bilingual `aria-label`, and after the server
  answers `POST /api/sessions/{id}/complete` the page announces a result
  summary through the existing polite live region (`play.say.result`: `Hasil:
  {time}, {moves} langkah, +{xp} XP, +{credits} Kredit Prisma.` / `Result:
  {time}, {moves} moves, +{xp} XP, +{credits} Prism Credits.`), so a
  screen-reader player hears the outcome and rewards without hunting for the
  result modal. `play-a11y` smoke now requires the labelled timer and the
  result announcement. Insight cycle #7 in `docs/INSIGHTS.md`.

### Changed

- **The in-app rules card lists the two community allowances**: `GET /api/rules`
  publishes `max_boards_per_day` (4 community boards published per UTC day,
  shared between events and expeditions) and `max_community_prizes_per_day` (6
  full community board prizes per UTC day) next to the rest of the fairness
  constants, and the Observatory's *Aturan & Keadilan* / *Rules & Fair Play*
  card - the one place that claims to show the whole rule set - rendered ten
  rules that never mentioned either of them. Both were named where they are
  spent (the Studio forms, the Arena events head, the Commons expeditions
  card) but not where they are *read*. The card now carries two more lines
  (`obs.rules.community`, `obs.rules.boards`), fed from the same payload, and
  the `observatory-lang` smoke step requires the publishing line in English.

## [0.4.30] - 2026-12-31

### Changed

- **The race prize allowance is named where a room is created or joined**: a
  clean, paced race finish pays the full race prize at most
  `MAX_ROOM_PRIZES_PER_DAY` = 8 times per UTC day; the rest are practice laps.
  `GET /api/me` has published the rest as `prize_state.room_races_left` since
  v0.4.0, but the only reader in the client was the Play panel's fallback hint
  — reached *after* a room was entered — so a spent allowance was learned from
  the result card. The Arena's rooms tab now shows it next to the create-room
  form: a cyan `Hadiah balapan tersisa hari ini: N` while prizes remain, the
  amber `play.prize.room` chip once the day is spent, hidden when signed out,
  refreshed from a fresh `GET /api/me` in the same request as the room list.
  One new bilingual key (`arena.room.prizeLeft`), one shared
  `roomPrizeChip()` helper in `web/js/ui.js`; `arena-lang` smoke requires the
  chip in English.

### Fixed

- **The shared run buffer rotates by value, not by age**: `st.runs` (capped at
  6000) dropped its oldest rows on overflow — and the oldest rows are the
  records. `stats.best` keeps only a time per puzzle, so the run row is the
  artifact the all-time leaderboard, the event board, a replay URL and the
  Profile history read; after 6000 completions the fastest run on a puzzle was
  deleted by somebody else's practice lap and its replay answered `404`.
  `api::trim_runs` evicts practice laps first, then record runs, keeping a
  player's newest 20 attempts last of all, and the buffer never exceeds
  `MAX_RUNS`.

## [0.4.29] - 2026-12-31

### Changed

- **The community prize allowance is named before a board is opened**: v0.4.28
  bounded the full community prize at `MAX_COMMUNITY_PRIZES_PER_DAY` (6 a day,
  shared by event challenges and expeditions) and published the rest as
  `prize_state.community_prizes_left`, but the only place that number was read
  was the Play panel's prize hint — *after* a player had already picked a board
  from the Arena's events list or the Commons expeditions list. Both surfaces
  now carry the allowance: a cyan chip `Hadiah papan komunitas tersisa hari
  ini: N` while prizes remain and the amber `Jatah hadiah papan komunitas hari
  ini habis — putaran ini latihan.` once the day is spent (the existing
  `play.prize.community` key), refreshed from `GET /api/me` on the same read as
  the events/expeditions list so a lap played a moment ago is never advertised
  as paying again. One new bilingual key (`arena.ev.prizeLeft`), one shared
  `communityPrizeChip()` helper in `web/js/ui.js`; `arena-lang` and
  `commons-lang` smoke now require the chip in English.

## [0.4.28] - 2026-12-31

### Added

- **The daily streak is a number the player can see**: the daily board is the
  one board every explorer shares, and the run of days behind a player is what
  makes it a ritual — but `User.daily` (written only by a clean, server-watched
  daily clear) was readable only as today's best. `GET /api/daily` and
  `GET /api/universe` now publish `streak: {current, best, today_done}` from a
  new `daily_streak()` helper, and `GET /api/me` `prize_state` carries the same
  object so the Play page can show it beside the prize rules. Today stays open
  until UTC midnight, so a run that ended yesterday still counts as alive while
  today is unplayed; a missed day ends the run without erasing `best`. The
  Observatory daily card shows `Runtun N hari` (and the best run when it is
  longer), the Play daily board shows `Runtun harianmu: N hari`, and both are
  hidden at zero so a new player is never greeted by a nought. Two new
  bilingual keys (`obs.streak`/`obs.streakBest`, `play.streak`/`play.streakBest`).

### Fixed

- **A community board is a daily allowance on both sides**: anyone may publish
  an event or an expedition, and nothing bounded either side of that exchange —
  `POST /api/events` and `POST /api/expeditions` accepted any number of boards a
  day, and the "first clean clear of *someone else's* board" prize paid in full
  every time. Two accounts could therefore turn published boards into an endless
  faucet: a live probe paid **216 XP and 148 credits per event, forever**, and
  each board also put an entry on the Arena's events list and the Studio board
  that is never pruned. `MAX_BOARDS_PER_DAY` (4, shared by events and
  expeditions) now bounds publishing with `409 err.board.daily_max`, and
  `MAX_COMMUNITY_PRIZES_PER_DAY` (6, shared by event challenges and expeditions)
  bounds the full community prize: past the allowance a clear is a practice lap
  that pays the once-a-day consolation out of today's budget, no credits, no
  completion, no event clock and no record, while the challenge stays open for
  tomorrow. The spent allowance is announced *before* the first move
  (`prize_hint: {status: practice, reason: community_allowance}`) and reported
  as `community_prizes_left` / `boards_left` in `prize_state` and `GET /api/rules`.

- **The Studio says how many community boards are left today**: the publishing
  allowance was enforced only by the refusal. The Forge and Event Architect
  forms are long (title, description, puzzle, scramble length, par moves, par
  time, seed, skin) and a player learned `MAX_BOARDS_PER_DAY` only from the
  `409 err.board.daily_max` the publish button returned after the whole form was
  filled. Both forms now read `prize_state.boards_left` (and the published cap
  from `GET /api/rules`) before they are drawn and print
  `Sisa papan komunitas hari ini: N/4`, refreshing after each publish, and the
  publish button is disabled with `Jatah papan komunitas hari ini habis — coba
  lagi besok` once the day is spent. Signed-out visitors see nothing. The
  `studio-lang` smoke now reads that allowance on both forms.

- **The language smoke probes all settle boot before writing the language**: the
  `err-lang` guard from `e4fe8cd` is now a shared `settleBoot` helper used by
  `act-lang`, `chat-lang` and `title-lang` too. Each probe waits for the old
  page's boot to settle before writing `rubhysant_lang` and waits for the target
  URL plus its boot to settle before reading, so a late `boot()`
  `setLang(getLang())` can no longer overwrite the language mid-navigation.

## [0.4.27] - 2026-12-31

### Fixed

- **A racer who leaves cannot edit the podium**: `POST /api/rooms/{id}/leave`
  deleted the membership row, so a finish already on the round's board vanished
  from `Room.ranking`, the live board, the result card and the series point —
  and a solver-assisted or impossibly paced finish could be erased by leaving
  and rejoining the same board with a clean, empty row. A racer who already has
  a result for the current round keeps that row, flagged `left: true`: it stays
  on the podium (behind every racer still in the room) and in the result card
  as a `keluar` / `left` tag, it takes no seat (the 8-seat limit, the ready
  count, `member_count` and the chat door ignore it) and it no longer holds the
  race open — `refresh_room` closes the round when the racers still in the room
  are done, so one player walking out can neither freeze nor end a race for
  everyone else. Joining again revives the same row with its finish, `assisted`
  and `paced` flags intact, and a second completion of that round is refused
  with `409`; the next rematch drops the departed rows, and the series point
  only goes to a racer still in the room.

- **The `err-lang` smoke probe can no longer read the previous document**: the
  probe wrote `rubhysant_lang` on the old page and navigated immediately, but
  `boot()` calls `setLang(getLang())` after `GET /api/version` and a late call
  from the old page could write the previous language back to localStorage as
  the new page started, so the Indonesian probe occasionally saw English. The
  probe now waits for the current page's boot to settle before writing the
  language and waits for the new URL plus its boot to settle before importing
  `api.js` and reading the 401.

## [0.4.26] - 2026-12-31

### Fixed

- **The sign-in gate is a real ARIA tablist**: the three entry tabs (`Masuk` /
  `Daftar` / `Tamu`) sat in a `role="tablist"` with `role="tab"`, and that was
  all — every tab stayed in the Tab order, none of them said which one was
  selected, they had no `id`/`aria-controls`, the form below was not a
  `role="tabpanel"`, and the tab bar had no arrow-key handling at all. A screen
  reader therefore announced three unrelated tabs on the first screen of the
  app, with no panel and no way to switch between them by keyboard. Each tab
  now carries `aria-selected`, `id`/`aria-controls` and a roving `tabindex`
  (0 selected, -1 the rest), the card body is a `role="tabpanel"` labelled by
  the selected tab, `setAuthTab` keeps all of it in sync on click and on
  ArrowLeft/ArrowRight, and the tablist itself is labelled with a new bilingual
  key (`auth.tabsAria`). This finishes the wiring shipped for the Settings
  (v0.4.20), Arena (v0.4.23), Masukan (v0.4.24) and Studio (v0.4.25) tabs.

## [0.4.25] - 2026-12-31

### Added

- **The Studio tabs are wired as a tablist/tabpanel with roving tabindex**: the
  five Studio tabs had `role="tab"` and arrow-key support but every tab stayed
  in the Tab order, the tabs had no `id`/`aria-controls`, and the workspace was
  not a `role="tabpanel"`. Each tab now owns `id`/`aria-controls` and roving
  `tabindex` (0 selected, -1 others) and the workspace grid is a
  `role="tabpanel"` labelled by the selected tab; `studio-lang` smoke requires
  the `0|true|true` wiring on every tab.

### Fixed

- **A board that belonged to yesterday cannot write yesterday's record**: a
  daily session is dealt a board for one UTC day (`session.ref_id`), and a page
  left open past midnight kept being judged against that older day — the clear
  wrote `user.daily[<yesterday>]`, took a place on yesterday's daily board with
  a time set today, and (because the consolation budget is counted per day)
  stamped the stale date instead of today, so alternating a stale session with
  a fresh one reset `User.consolation_count` on every second clear and the
  10-a-day cap never applied. The completion now reports `stale_day: true` with
  `counted: false`, pays only the once-a-day consolation out of *today's*
  budget, writes no record for the older day and takes no row on that day's
  board; the Play panel warns while the board is still open
  (`Papan dari hari lain — hanya latihan`).

- **A session finished after its event closed cannot claim that event**:
  `POST /api/sessions` refuses an event that is not live, but the completion had
  no time check at all, so a session opened a minute before the close could be
  finished days later and still complete the challenge, add to the event clock,
  claim the event bonus and take rank #1 on a board that had already closed
  (the official weekly board's champion with it). Live probe on v0.4.23: a
  closed event's board paid **216 XP and 148 credits** for one clear. The
  completion now reports `event_progress.stale_event: true` with
  `counted: false`, pays only the consolation, leaves the challenge open,
  claims no bonus, records nothing, and the result card chips it
  (`Papan event sudah ditutup`).
## [0.4.24] - 2026-12-31

### Added

- **The Masukan board tabs are wired as a tablist/tabpanel with roving
  tabindex**: the Feedback tabs had `role="tab"` and arrow-key support but every
  tab stayed in the Tab order, the tabs had no `id`/`aria-controls`, and the
  content area was not a `role="tabpanel"`. Each tab now owns
  `id`/`aria-controls` and roving `tabindex` (0 selected, -1 others) and the
  content area is `role="tabpanel"` labelled by the selected tab; the
  `feedback-lang` smoke step requires the `0|true|true` wiring.

## [0.4.23] - 2026-12-31

### Added

- **The Arena tabs are wired as a tablist/tabpanel with roving tabindex**:
  the main Arena tabs and the leaderboard scope tabs had `role="tab"` and
  arrow-key support but every tab stayed in the Tab order, the tabs had no
  `id`/`aria-controls`, and the content area was not a `role="tabpanel"`. Each
  main tab now owns `id`/`aria-controls` and roving `tabindex` (0 selected, -1
  others), the content area is `role="tabpanel"` labelled by the selected tab,
  and the scope tabs also use roving `tabindex`; `arena-lang` smoke requires
  `tabIndex 0` and matching `aria-controls`/`aria-labelledby` ids on all three
  tabs.

## [0.4.22] - 2026-12-31

### Fixed

- **The Manager page no longer calls GitHub from the browser on load**: the
  version picker fetched `https://api.github.com/repos/tonhabits/rubhysant/releases`
  on every visit, so an unauthenticated rate limit (HTTP 403) surfaced as a page
  error — it failed the headless UI smoke twice in CI (runs `52919598871` and
  `52929898317`) while every check passed — and every visit leaked a third-party
  request. The picker now builds its list from the bundled
  `web/releases.json` manifest, which is updated with hashes in each release's
  proof commit; the GitHub merge path stays dormant for a future opt-in refresh.

## [0.4.21] - 2026-12-31

### Added

- **The move stream reports the pace while the board is still open**: a dozen
  fairness cycles made a streamed move log (`POST /api/sessions/{id}/move`) the
  only thing that lets a run become a record or take a prize — the server judges
  the pace by the moments the tokens landed on the wire — and then the player
  learned how it went *after* the run, from a chip on the result card. A quick
  tap, a lost request (`flushStream` swallowed the error and retried silently) or
  a solution posted in one burst all looked exactly the same while the moves were
  still being played. The move endpoint now answers with `paced` (the
  `paced_span_ok` verdict for the log it now holds) and `min_ms_per_move` beside
  the existing `logged` / `witnessed_ms`, and the Play panel prints it in the
  `Hadiah & keadilan` / `Prizes & fair play` block while the run is live:
  `Langkah terekam di server (n)`, `Langkah terekam, tapi temponya terlalu cepat
  untuk rekor`, or `Langkah belum terkirim - masih dicoba lagi` after a failed
  flush. The open-prize line now states the pace it always required (`minimal
  {ms} ms`, read from `prize_state.min_ms_per_move`), and the `solo-witness`
  smoke step asserts the chip appears mid-run (three new bilingual keys, 1361
  each). `docs/API.md` documents the fields.

- **A room race keeps its series score across rematches**: a race is played as a
  series (best of 3 or 5), and the room forgot every decided round the instant a
  rematch reset it — the players could read the podium of *this* board and
  nothing about who was ahead. `POST /api/rooms/{id}/rematch` now closes the
  round it clears: `Room.round_wins` records `{round, winner_id, winner_name,
  time_ms}` for each decided round (the last 32 kept) and `RoomView.series`
  publishes the tally (`[{user_id, name, wins}]`, most wins first). A point
  follows the race prize rule — the first clean, paced finisher in `ranking`
  order takes it, so an assisted or impossibly fast finish can win a round on
  the board and never a point. The Play room panel prints
  `Skor seri: <name> <wins> · …` under the standings (one new bilingual key,
  1362 each). `docs/API.md` documents both fields.

### Fixed

- **A record's time is the time the server watched, not the number typed at
  the end**: `elapsed_ms` on a completion was a claim, capped by the wall clock
  since the session started and nothing more, while the pace that decides
  *whether* a run may record is measured from the arrival clock of the move
  stream. Nothing tied the two together, so a run could stream a real, careful
  12.5-moves-per-second solution and then finish with `elapsed_ms: 50`: the
  record, `stats.best`, the speed achievements and rank #1 on the puzzle board
  would all carry a time the server had watched the run spend longer than. The
  span between the first and the last stamped move now floors the stored time
  (`run.time_ms >= last_move_at_ms - first_move_at_ms`, applied only when the log
  matches the submitted solution), so a claim shorter than the play the server
  watched is raised to it while an honest claim — which covers the whole solve,
  first move to finish — is kept exactly. Verification: `cargo test -p
  rubhysant-server` 69 passed (new
  `a_record_time_cannot_be_shorter_than_the_watched_stream`: a paced stream
  finished with `elapsed_ms: 1` stores the watched span in `run.time_ms`,
  `stats.best` and the leaderboard row, while a 31 337 ms claim on the same board
  is kept), `cargo test -p rubhysant-core` 23 passed, release build,
  `node scripts/smoke-ui.mjs --room-flow`, and a live release probe.

- **The series score is visible where a room is chosen**: `RoomView.series` was
  printed only on the Play page, while the Arena — the page where a player picks
  which room to enter — showed this board's podium and nothing about who was
  ahead. The Arena room card and the live-watch modal now print
  `Skor seri: <name> <wins> · …` under the standings, from the same
  `play.series` key, so "who is ahead 2-1" reads from the room list itself.
- **A race time cannot be shorter than the stream it was made of**: the solo
  board already floors a stored time by the span the server watched the moves
  land, but `POST /api/rooms/{id}/finish` only capped the claim against the race
  clock — so a racer who streamed a real, human-paced solve could hand in
  `time_ms: 1` and keep the 1 ms on the podium, in the live-watch modal and in
  every result card. The watched span is now a floor under the stored race time
  as well (an honest claim, first move to finish, is always the longer number),
  which the new `a_race_time_cannot_be_shorter_than_the_watched_stream` test
  pins down beside the 1 ms exploit it refuses.

- **The Manager page no longer falls back to a version from 2025**: when
  `GET /api/version` failed, the Manager page showed `0.2.0`; it now falls back
  to the version already loaded at boot (`app.version`) or `?`, so the chip
  never claims a version the running server is not.


## [0.4.20] - 2026-12-31

### Added

- **The Settings modal tabs are a real tablist/tabpanel**: the four tabs had
  `role="tab"` and `aria-selected` but the list had no accessible name, the
  panel had no `role="tabpanel"`/`id`/`aria-labelledby`, and every tab stayed in
  the Tab order. The list is now labelled by `settings.title`, each tab owns
  `id`/`aria-controls` and roving `tabindex` (0 for the selected tab, -1 for the
  rest, so arrow keys move and Tab exits), and the body is a
  `role="tabpanel"` wired back to the selected tab. `shell-lang` smoke requires
  the tablist label, matching `aria-controls`/`aria-labelledby` ids and
  `tabIndex 0` on the selected tab.

## [0.4.19] - 2026-12-31

### Fixed

- **The per-route title keeps the RUBHYSANT tagline**: v0.4.18 replaced
  `document.title` with `<route heading> — RUBHYSANT`, which dropped the
  `A Living Rubik Universe` / `Semesta Rubik yang Hidup` tagline the shell
  smoke step already required. `renderRoute` now sets
  `<route heading> — <shell.docTitle>` (for example `Explorer Profile —
  RUBHYSANT — A Living Rubik Universe`), so the route name and the tagline are
  both present in either language.

## [0.4.18] - 2026-12-31

### Added

- **Each route names its page in the browser tab and for screen readers**:
  `document.title` stayed the static `RUBHYSANT — Semesta Rubik yang Hidup`
  after navigation, so a screen-reader user switching routes heard no page
  change and tabs were indistinguishable. `renderRoute` now sets
  `document.title` to `<route heading> — RUBHYSANT` in the current language on
  every navigation and language toggle; the `profile-lang` smoke step requires
  the English Profile title (`Explorer Profile — RUBHYSANT`).

## [0.4.17] - 2026-12-31

### Added

- **Modals keep keyboard focus inside the dialog**: `openModal` moved focus into
  the dialog and closed on Escape, but Tab walked straight out of it into the
  page behind the backdrop. Every modal (Settings, Shortcuts, Notifications,
  Command Palette, confirm dialogs, page forms) now wraps Tab and Shift+Tab
  between its first and last visible focusable controls, and pulls focus back
  inside if it was outside; the `shell-lang` smoke step tabs off the last
  control of the open Settings modal and requires focus to land on the first.

## [0.4.16] - 2026-12-31

### Added

- **Keyboard focus is always visible**: only `.ladder-node` and
  `.puzzle-pick-item` had an explicit `:focus-visible` outline, so a keyboard or
  switch user tabbing through buttons, links, tabs, inputs, selects or textareas
  relied on the browser's default ring on a dark theme (and range inputs had
  `outline: none` with no replacement). The stylesheet now gives every button,
  link, `role="button"`, `role="tab"`, input, select and textarea a 2px cyan
  `:focus-visible` outline with 2px offset (insight #2: focus always visible);
  the `shell-lang` smoke step requires the button `:focus-visible` outline rule
  to be present in the shipped stylesheet.

## [0.4.15] - 2026-12-31

### Fixed

- **The footer and Profile show the version the server is actually running**:
  the footer translation strings hardcoded `RUBHYSANT v0.4.5` in both languages
  (so once `applyI18nDom()` ran, the fresh `index.html` version was overwritten
  with a version from eight releases ago) and the Profile settings row hardcoded
  `RUBHYSANT v0.1.0`. The footer strings now carry a `{version}` placeholder fed
  by `setAppVersion()` from `GET /api/version` during boot (re-applied on every
  language toggle), and the Profile row prints `RUBHYSANT v<app.version>`. The
  `profile-lang` smoke step requires the Profile row to equal the server's
  `/api/version`, and `shell-lang` requires the English footer to carry a real
  semver and never `v0.4.5`.

## [0.4.14] - 2026-12-31

### Added

- **Settings toggles announce their state, not just their label**: the Profile
  settings buttons for sound and auto-rotate changed their text between on and
  off but exposed no pressed state to a screen reader, and the Settings modal
  checkboxes had no switch role — a blind player heard a button whose label
  moved, not a toggle that is on or off (insight cycle #6: Blind Gaming's
  catalog rates screen-reader-first browser puzzles like Alembic 86/100 and
  Everrealm 88/100 on standard buttons and announced changes). Both Profile
  toggles now carry `aria-pressed` and update it on click, and every Settings
  modal toggle is a `role="switch"` checkbox with `aria-checked` kept in sync;
  the `profile-lang` and `shell-lang` smoke steps require the attributes and
  record their values.

## [0.4.13] - 2026-12-31

### Added

- **Every attempt on record can be watched again**: the History card showed what
  each attempt was worth, but there was no way to open it — the replay route
  (`GET /api/runs/{id}/replay`, `#/play/{puzzle_id}?replay={run_id}`) already
  existed and the Replay Theatre offered only the universe's best runs, so a
  practice lap could be read but never replayed. Each History row now carries a
  **Replay** button (reusing `play.replay`, with an aria-label naming the
  puzzle) that opens the Play page in replay mode for that run id; the
  `profile-lang` smoke step requires the button in English and records its
  count.
- **Every attempt stays on record, not just the records**: a dozen fairness
  cycles taught the server to judge a run by how and when it was played — solver
  assisted, a board the player drew, a pace no human holds, a practice lap
  because the board or the day's prize was already spent — and then the verdict
  vanished with the result card. The Profile could show only `stats.best`, which
  is records by definition, so every honest practice lap disappeared when the
  board closed (insight cycle #5: speedcubing timers, and the daily-puzzle apps
  that keep a session history, treat that history as the reason people come
  back). `GET /api/me/runs` returns the caller's own last attempts, newest
  first, with the `assisted` / `recorded` / `paced` marks the completion stored,
  a derived `practice` flag, a `total` and a `counted` tally, `limit` 1–50; the
  log is private (a token is required and no other player's run is ever
  returned). The Profile gains a **Riwayat** / **History** card that prints the
  last eight attempts — puzzle, mode, the reason chips (`Solver assisted`,
  `Impossible pace`, `Not counted as a record`, or `Record`), the time and when
  it happened — with nine new bilingual keys (1358 each). `docs/API.md`
  documents the endpoint.
- **The board says what it pays before the first move**: `prize_state` in
  `GET /api/me` says what today's rules still allow, but the panel's own guess
  from it knew nothing about a hand-drawn free board, an event you published, an
  event challenge you already cleared, or an expedition you conquered — a player
  only found out from a chip on the result card. `POST /api/sessions` now answers
  with `prize_hint` (`{"status": "open"|"practice", "reason"}`) built by
  `session_prize_hint` from the same fields the completion branches on
  (`free_prize_day`, `daily`, `progress`, `event_progress`,
  `expeditions_cleared`, the race allowance and the `custom_board` mark), so
  `own_event`, `event_cleared`, `own_expedition`, `expedition_cleared`,
  `custom_board`, `free_claimed`, `daily_claimed`, `trial_cleared` and
  `room_allowance` are named up front. The Play panel prints the matching line
  under `Hadiah & keadilan` / `Prizes & fair play` (five new bilingual keys,
  1343 each) and re-reads the rules from `GET /api/me` after a run, because the
  run just spent them. `docs/API.md` documents the block.
- **The fairness card names every mode that pays**: the Observatory's
  `Aturan & Keadilan` / `Rules & Fair Play` card listed the pace rule, the
  record rule, the free-board prize, the consolation budget, the race allowance
  and the reset hour — and said nothing about the four other boards that enforce
  a rule of their own, so a player who cleared an expedition for 3 XP had
  nowhere in the app to read why. The card now also carries the daily board
  (its first clean clear pays, a repeat only improves the best time), a trial
  (stars and prize on the first clean clear, cleared trials pay no second time),
  an event challenge (paid once, the bonus needs every challenge, your own
  event is always practice) and an expedition (first clean conquest by another
  explorer only). Four new bilingual keys (1347 each); the `observatory-lang`
  smoke step requires `expedition pays in full` in English and refuses the
  Indonesian lines.

### Changed

- `docs/LOOP-STATUS.md` was five releases stale (it still called v0.4.0 the
  latest release and listed candidates that shipped cycles ago); it is now the
  current snapshot — v0.4.12, the fair-play rule set, the Manager commands, the
  verification gates and the open candidates.

## [0.4.12] — 2026-12-31

### Added

- **The prize rules are told before the run, not after it**: every reward in
  the universe is bounded — a free board pays its prize once per puzzle per UTC
  day, the daily board pays the day's first clean clear, a cleared trial pays no
  second time, practice laps pay at most ten consolations a day and eight races
  pay in full per day — and the only place a player could read that was a chip on
  the result card, after the moves were spent. `GET /api/me` now publishes
  `prize_state` (the puzzles whose prize was paid today, whether the daily board
  has paid, the consolations and race prizes left, and the pace a record needs),
  read from the same counters the completion code branches on, and the Play panel
  shows it under `Hadiah & keadilan` / `Prizes & fair play` before the first move.
  The `play-a11y` smoke step requires the hint in both languages.

- **`rubhysant manager doctor`**: a one-command health check for the manager
  home, the chosen user data directory, the active-version pointer, installed
  versions and the bundled release manifest. `manager::doctor_checks(home,
  data_dir)` proves the manager home and data directory are writable with a real
  probe, reports a corrupt `data-dir.json` or `current.json` as a failure,
  warns when no version is active yet, and `--json` prints the checks for
  scripts; the command exits 1 when any check fails. New unit test
  `doctor_reports_healthy_home_and_broken_state` covers a fresh home and a
  corrupt pointer/choice pair. Also includes the test hardening from `944b299`
  (`manager_data_dir_guards_reject_bad_paths_before_storing_anything` now
  asserts the stored data-dir choice is unchanged instead of requiring it to be
  absent, so a developer with a saved choice is not a false failure).

### Fixed

- **A quick honest run keeps its record**: the Play page streamed its moves on a
  150 ms trailing debounce, so a player who moved faster than one move per
  150 ms had the whole history sent in a single request at the end. The server
  stamps every token in a request with that request's arrival time, so the run
  collapsed to a zero-length watched span and was judged `paced: false` — no
  record, no prize, only the practice consolation. A release probe of the exact
  play (19 moves over 2 s, ~110 ms apart, one flush at the end) came back
  `witnessed: true, paced: false, recorded: false, 2 XP, 0 credits`, while the
  same game streamed as each move landed recorded `paced: true, recorded: true,
  20 XP, 9 credits`. The stream is now flushed on every move (chained in order,
  as before), and the `solo-witness` smoke step plays a quick 110 ms-per-move
  run and requires that every move reached the server as its own accepted
  flush.

## [0.4.11] — 2026-12-30

### Added

- **The Manager can move the user data directory**: the stable data folder was
  only reachable through `RUBHYSANT_DATA_DIR` or `--data-dir`, so the page that
  shows the path had no way to change it. `POST /api/manager/data-dir`
  (owner-only) validates a path — absolute, no `..`, not a file, never inside
  `<home>/versions/`, created if missing and proved writable with a probe — and
  stores it in `<home>/data-dir.json`, which `serve` and `desktop` read on the
  next launch; `rubhysant manager data-dir [<path>]` does the same from the CLI,
  the Manager's **User data directory** block edits it in place, and
  `GET /api/manager` now reports `data_dir_custom` plus `running_data_dir` so the
  page can say honestly that the running server keeps writing to the folder it
  opened until it is restarted. Nothing is moved or deleted. New keys
  `mgr.dataDir.*` and `err.manager.data_dir_*` in both dictionaries (1325 keys
  each), a server test `manager_data_dir_guards_reject_bad_paths_before_storing_anything`,
  a manager unit test for validation and storage, and `manager-lang` smoke
  assertions on the new English labels.
- **Last week's official board stays on screen**: `GET /api/universe` now marks
  every active event with its `kind` (plus `title_en`, `starts_at` and
  `official`) and publishes `weekly_last` — the most recent weekly board that has
  closed, with its champion from the event leaderboard (`null` before one ends).
  The Observatory's events card tags the live weekly board and prints the line
  `Minggu lalu: <board> — juara <name>` / `Last week: <board> — won by <name>`, so
  the weekly cadence leaves a visible result instead of vanishing when the week
  rolls over. A new server test `last_weeks_official_board_stays_on_screen`
  locks the field, the leader and the no-champion case.

### Fixed

- **The official weekly board is labelled as one**: the Events card chose the
  kind chip with `ev.kind === 'official'`, so the board `seed::ensure_weekly_event`
  ships with `kind: "weekly"` (and `official: true`) was filed under
  **komunitas** / **community** next to the real community events. The chip is
  now three-way (`weekly board` / `official` / `community`) through the new
  `arena.ev.weekly` key, and the `arena-lang` smoke step asserts the English
  Events tab reads `weekly board`.
- **Polling the boards no longer rewrites `universe.json`**: the weekly rollover
  runs on `GET /api/universe` and `GET /api/events` (so the Observatory shows
  this week's board without anyone opening the Arena), and it used to take the
  write lock unconditionally - `AppState::write` marks the state dirty, so every
  open client's poll made the persist thread rewrite the whole state file every
  600 ms. `ensure_weekly_board` now reads first and only writes when the UTC week
  really has no board, and `AppState::is_dirty()` lets the new test
  `polling_the_boards_does_not_rewrite_the_state_file` fail if that regresses.
- **The user data directory cannot be the manager folder itself**: `POST
  /api/manager/data-dir` accepted `<home>` (the folder that holds
  `current.json` and `versions/`), which would have parked `universe.json` on
  top of the installed launcher. `validate_data_dir` now refuses it with
  `err.manager.data_dir_manager_home` before creating or storing anything.

## [0.4.10] — 2026-12-30

### Fixed

- **The LiveOps schedule re-evaluates on every tick instead of freezing at
  page load**: the Play schedule card captured the running/next/ended event once
  when `/api/events` returned, so an event that ended while the page was open
  kept showing `00:00:00` under `Berakhir dalam` and never moved to the history
  row. Event selection now lives in a pure `web/js/liveops.js`
  (`pickLiveops(events, nowAt)`) used on every one-second tick, so the active
  row hands over to the next upcoming event and the ended board appears under
  `Riwayat` / `History` at the boundary without a reload. No new i18n keys
  (both dictionaries stay at 1311). Verification: Node transition assertions
  (`liveops transition ok`: before/after boundaries, overlapping events,
  upcoming + last selection) and `node --check web/js/pages/play.js`.
- Also adds `docs/RELEASE-AUDIT.md`, the published-release audit against
  `web/releases.json` and `SHA256SUMS-packages` (all tags match; per-archive
  `.sha256` + archive-smoke proof present from v0.4.3 onward).

## [0.4.9] — 2026-12-30

### Added

- **The LiveOps schedule remembers the last board that ended**: the Play
  schedule card added in v0.4.8 showed the daily reset, the running or next
  event and the season, but once an event ended it vanished from the card with
  no trace of what was just played. It now also lists the most recent ended
  event from `GET /api/events` with its localized title and end date (using the
  existing `play.history` label, so both dictionaries stay at 1311 keys), and
  the row follows the language toggle (`Riwayat` / `History`). Verification:
  temporary smoke copy against a universe with an ended event asserts
  `Riwayat` + the Indonesian title in Indonesian and `History` + `Klein Knot`
  in English; `play-a11y` stays green, 11 routes.

## [0.4.8] — 2026-12-30

### Fixed

- **The Archivists' role titles follow the language toggle**: `Penjaga Fajar`,
  `Kurir Prisma`, `Penenun Mosaik` and the other nine simulated residents'
  titles were stored as bare Indonesian strings, so an English-mode player read
  them in the Arena XP board, the stand­ings, the online chips, the crew lists,
  a transmission by an Archivist and their own profile card. `User.title_key`
  now carries a `bot.title.*` key beside the title, every shape that reports a
  user's title (leaderboard rows, the XP board, the online list, crew members,
  the WebSocket presence/hello payloads, `author_title` on a transmission or an
  expedition) sends the key too, `titleText()` in `web/js/i18n.js` renders it in
  the current language with the stored title as the fallback (a title a player
  typed has no key and is shown as written), and `migrate_state` backfills the
  keys into a `universe.json` written before them. `bot.title.*` joins both
  dictionaries (1306 keys each) and `scripts/check-i18n.mjs` gates the 12 keys;
  a new server test `archivists_titles_carry_a_translatable_key` locks the
  seeded keys, the backfill and that a player-typed title is never claimed, and
  a new `title-lang` smoke step reads the XP ranking in English then Indonesian.
- **The Arena's Archivist tag and the Observatory's event list follow the
  language toggle**: the `arsiparis` tag on the XP ranking and the standings was
  a hard-coded Indonesian literal, and the Observatory's event rows printed the
  Indonesian `title` instead of the `title_en` the server already sends. The tag
  now goes through `t('arena.room.archivist')` and the row through `L(ev,
  'title')`.

### Added

- **An official weekly board (LiveOps cadence)**: the three seeded official
  events all end inside ten days of the seed, so a universe that kept running
  had no official event left at all. `seed::ensure_weekly_event` draws one
  weekly sprint per UTC week — same catalogue rotation every Monday 00:00 UTC,
  a server-drawn scramble, `title` / `title_en` in both languages and a few
  Archivists already on the board — and prunes weekly boards older than four
  weeks. It runs on server boot and on the first `GET /api/events` of the week,
  so a server left up for weeks still publishes one. `GET /api/rules` now
  publishes the reset window (`weekly_event_reset_day`, `weekly_event_reset_utc_hour`),
  `docs/API.md` documents the board, and the `arena-lang` smoke step asserts the
  English event card reads `Weekly Sprint`.
- **A LiveOps schedule on the Play page (insight cycle #3)**: a player had no way
  to see when the daily board and prizes rotate or how long the running event
  and season last without opening another page and doing the arithmetic. The
  Play left panel now carries a **Jadwal LiveOps** / **LiveOps schedule** card
  read from the server's own clock: the next UTC daily reset countdown (from
  `GET /api/rules` `daily_reset_utc_hour` + `server_time`), the running
  community event's end countdown or the next upcoming event's start countdown
  (from `GET /api/events`), and the season's days left, with a link to the
  Arena. Countdowns tick every second and the interval is cleared when the page
  is disposed; the five strings live in both dictionaries (1311 keys each) and
  the `play-a11y` smoke step now asserts **Reset harian** in Indonesian and
  **Daily reset** after switching to English.

## [0.4.7] — 2026-12-30

### Fixed

- **The Archivists' chat follows the language toggle**: the five seeded lines
  in the Commons live chat (`Selamat pagi, semesta. Prisma bersinar terang hari
  ini.`, `Ada yang mau balapan di room Sprint Harian? …`) were stored as bare
  Indonesian sentences, so an English-mode player read Indonesian in the chat
  box. `ChatMessage` now carries a language-neutral `key` (`chat.seed.welcome`,
  `chat.seed.room`, `chat.seed.skin`, `chat.seed.tip`, `chat.seed.event`) plus
  `vars` next to the sentence, `chatText()` in `web/js/i18n.js` renders the key
  in the current language with the stored sentence as the fallback, and
  `commons.js` shows a line through it. A line a player typed stays keyless and
  is shown as written. A `universe.json` written before the keys existed gets
  them backfilled on load (`seed::seed_chat_key` matches the five seeded
  sentences), `chat.seed.*` joins both dictionaries (1294 keys each) and
  `scripts/check-i18n.mjs` now scans the Rust server for every `chat.seed.*` key
  and fails when either dictionary is missing one (proved by renaming
  `chat.seed.event` in `en`: `missing en string for archived chat
  'chat.seed.event'`), a new server test
  `archivists_chat_carries_a_translatable_key` locks the seeded keys, the
  backfill and that a player-written line is never claimed by a seed key, and a
  new `chat-lang` smoke step reads the Commons chat in English then Indonesian
  (proved by making `chatText` ignore the key: `an English archived chat line
  still shows Indonesian text: "Selamat pagi"`).
- **API errors follow the language toggle**: every server message a player saw
  as a toast (`Puzzle tidak ditemukan`, `Room sudah penuh (maksimal 8
  penjelajah).`, `Kredit Prisma tidak cukup.`, the `Sesi tidak valid. Silakan
  masuk kembali.` sentinel and ~95 more) was written and shown in Indonesian
  whatever language the app was in. `ApiError` now carries the Indonesian
  sentence in `error` plus a language-neutral `err.*` key in `error_key` (159
  call sites across the API, one shared helper), `web/js/api.js` renders the key
  through the new `errorText()` in `i18n.js` and keeps the sentence as the
  fallback for messages built from a runtime value (a failed download, an
  invalid move token) or an older server, and the 101 `err.*` strings live in
  both dictionaries (1289 keys each). `scripts/check-i18n.mjs` now scans the
  Rust server for every `err.*` key and fails when either dictionary is missing
  one (proved by renaming `err.room.full` in `en`: `missing en string for API
  error 'err.room.full'`), a new server test
  `api_errors_carry_a_translatable_key` locks the shape (key + sentence on a
  fixed message, the `err.auth.session_invalid` sentinel, no key on a dynamic
  message), and a new `err-lang` smoke step reads the same wrong-password 401
  in English and then Indonesian (proved by making `errorText` ignore the key:
  `the English API error is not translated`).
- **Rank titles follow the language toggle**: the rank a level unlocks
  (`Pengembara` → `Penjelajah` → `Arsitek Dimensi` → `Penjaga Prisma` →
  `Arsiparis` → `Legenda Semesta`) was server-written text with no key, so an
  English-mode player read `Pengembara Baru · Penjelajah` under their name, saw
  `Lv 3 · Penjelajah` on the Play result card, read `Gelar: Penjelajah` in the
  level-up notification and `Rank title` rows on the XP ladder in Indonesian.
  Every shape that reports a rank now reports its key next to the sentence —
  `rank_key` in `public_user` and in the completion rewards, `rank_title_key`
  on the XP ladder, and the level-up notification carries the key in its own
  `rank` var, which `notifText()` already translates — with `rank.*` in both
  dictionaries (1188 keys each) and `rankText()` in `web/js/i18n.js` rendering
  the title in the current language while the Indonesian string stays as the
  fallback for old clients. `scripts/check-i18n.mjs` now also scans the Rust
  server for every `rank.*` key the server can emit and fails when either
  dictionary is missing one (proved by deleting `rank.legend` from `en`:
  `rank.legend exists in id but not in en`), a new server test
  `rank_titles_carry_a_translatable_key` locks the four shapes, and the
  `profile-lang` smoke step now also asserts the English profile title line reads
  `Wanderer` (proved by making `rankText` ignore the key: the run failed with
  `the English Profile shows no translated rank title`). The Arena's simulated
  rows also stopped printing a hard-coded `arsiparis` tag in English mode.

## [0.4.6] — 2026-12-30

### Fixed

- **The live activity feed follows the language toggle**: the Observatory's
  "Aktivitas Semesta" rows and the WebSocket activity broadcasts were written
  server-side as one Indonesian sentence (`Andi menaklukkan Kubus 3×3 dalam 3.0
  detik`, `… membuka event komunitas …`, `… menerbitkan … di Bazaar`), so an
  English-mode player read Indonesian in the feed. Every activity row now
  carries a language-neutral `key` (`act.solve`, `act.finish`, `act.event`,
  `act.bazaar`, `act.expedition`) plus the `vars` its sentence is built from and
  the `puzzle_id` it names, and `activityText()` in `web/js/i18n.js` renders it
  with the puzzle name taken from the catalogue in the player's language; the
  Indonesian `text` stays as the fallback for old clients. `scripts/check-i18n.mjs`
  now also scans the Rust server for every `act.*` key and fails when either
  dictionary is missing one, a new `act-lang` smoke step reads the feed in English
  and then in Indonesian, and a new server test
  `activity_rows_carry_a_translatable_key_and_its_vars` locks the broadcast and
  `GET /api/universe` shape.
- **Server notifications follow the language toggle**: every notification the
  universe writes — the welcome note, level-up, achievements, trial/daily/event/
  expedition rewards and their practice-lap explanations, season tier claims,
  Bazaar purchases, published works and expeditions, and both feedback notices —
  arrived as an Indonesian sentence whatever the app language was, because the
  server stored only text. A notification now carries a language-neutral `key`
  and the `vars` its sentence is built from, and `notifText()` in
  `web/js/i18n.js` renders the title as `t(key)` and the body as
  `t(key + ".body")`, translating a var that is itself a key (the `notif.why.*`
  reason a practice lap paid only a consolation) and looking up an achievement's
  name and description in the player's language. The stored Indonesian
  `title`/`body` stay as the fallback for old clients, exports and rows written
  before this (1177 keys in each language). The keys are gated three ways: new
  `notif_*` keys in both dictionaries, `scripts/check-i18n.mjs` now also scans the
  Rust server for every `notif.*` key it emits (title *and* body) and fails when
  either language is missing one, and a new `notif-lang` smoke step opens the
  notification bell in English on a fresh guest and requires the English welcome
  text, then switches back and requires the Indonesian one from the same stored
  row.
- **The app shell, auth gate and shared modals follow the language toggle too**:
  the i18n sweep had reached every page, but the chrome around them was still
  Indonesian in English mode — `index.html` hard-coded the whole auth gate
  (tagline, headline, features, stat labels, tab labels, field labels and
  placeholders, note, canvas aria), the whole sidebar (all ten route labels,
  the season label), the topbar command button, pill tooltips, icon-button
  titles/aria and the footer; `web/js/main.js` hard-coded the auth notes and
  fallback error, the command-palette rows, placeholder, aria labels and empty
  state, the notifications modal title and empty state, the race/feedback/
  level-up/achievement/sound toasts and the page-load error; and
  `web/js/settings-ui.js` was entirely Indonesian (settings modal title, four
  tabs, every control label, hint, option, reset confirm and toast, the whole
  keyboard-shortcuts modal). `setLang` only re-rendered the current page and
  never touched the static DOM. Now `index.html` carries `data-i18n`,
  `data-i18n-ph`, `data-i18n-aria`, `data-i18n-title` and `data-i18n-content`
  markers, `applyI18nDom()` in `web/js/i18n.js` applies them (document title and
  meta description included) and `setLang` calls it on every toggle, while the
  modal chrome and toasts go through new `shell.*`, `auth.*`, `settings.*`,
  `shortcuts.*`, `palette.*`, `notif.*` and `toast.*` keys (1124 keys in each
  language, 914 literal `t()` keys resolve). The shortcuts table now holds key
  names translated at render time. A new `shell-lang` smoke step loads the
  English shell, toggles the language live without a reload, opens the
  settings, shortcuts, notifications and command-palette surfaces (typing
  queries into the palette to reach the action rows), and drops the token to
  read the auth gate and its register tab; it then restores the session.
- **The last three pages follow the language toggle**: the Dimensional Ladder,
  the Observatory dashboard and the Commons hub still rendered Indonesian
  literals in English mode — the ladder's eyebrow, `Akta` column, `UJIAN 01 ·
  BERIKUTNYA` node chip and `Terbaik: …` line; the Observatory's
  `n stiker` / `permukaan` / `kuad` chips, `Terbaikmu: …`, `Belum dimainkan`,
  `Papan Harian`, the `LIVE FEED` / `PRESENCE` / `FAIR PLAY` / `EVENT AKTIF`
  eyebrows, `Belum ada penjelajah lain.`, the four quick-jump blurbs, the whole
  season banner (`n hari lagi`, `Kumpulkan XP musim …`, `XP musim · Tier n/m ·
  berikutnya n XP · semua terbuka`, `TIER TERBUKA`, `Lihat Hadiah`) and the
  events card (`n tantangan`, `Tidak ada event aktif saat ini.`, `Buka Arena →`);
  and the Commons hub's channel labels (`Pengumuman`, `Strategi`, `Karya`,
  `Tanya`, `Lore`, `Temuan`), `Buat Kru`, the chat placeholder and aria label,
  the empty states, `n komentar`, `Kirim pesan`, the transmission modal
  (`Kanal`, `Tag`, `Judul`, `Isi` and its placeholders), `Transmisi diterbitkan`,
  the crew card and its modal (`Gabung`, `anggota`, `Buat Kru`, `Nama kru`,
  `Motto`, `Dirikan Kru`, `Kru didirikan`), the expedition rows (`n dimainkan`,
  `Mainkan ekspedisi`) and the archivist tag. Those ~90 strings live in both
  dictionaries behind `ladder.*`, `obs.*` and `commons.*` keys (949 keys in
  each language, 824 literal `t()` keys resolve), the Commons channel table now
  holds key names translated at render time, and the dynamic labels go through
  `t(key, vars)`. Three new smoke steps (`ladder-lang`, `observatory-lang`,
  `commons-lang` — the last one also opens the New Crew modal) load each page in
  English and fail on an Indonesian marker or a missing English label.
- **The Explorer Profile follows the language toggle too**: the profile page —
  statistics, season tiers, inventory, best times, settings switches and the
  edit profile modal — was written in Indonesian literals behind 13 `t()` calls,
  so an English-mode player read `Penaklukan`, `Total langkah`, `Total waktu`,
  `Koleksi`, `Ujian tuntas`, `Waktu Terbaik`, `Belum ada item`, `Belum ada
  rekor`, `Pencapaian`, `Klaim`, `Diklaim`, `Terbuka`, `Terkunci`, the season
  Tier lines (`Tier n — …`, `XP musim · +Kredit Prisma · skin eksklusif`), the
  days-left chip, the settings switches (`Suara: Nyala/Mati`, `Bahasa: …`,
  `Putar Otomatis: …`), the `Akun` rows (`Tamu sementara`, `Terdaftar`), the
  logout confirm dialog, the claimed-reward toast and the edit modal (`Nama
  tampilan`, `Gelar`, `Bio`, including its aria labels). Those ~41 strings now
  live in both dictionaries behind `profile.*` keys (873 keys in each language,
  763 literal `t()` keys resolve), dynamic labels go through `t(key, vars)` and
  the inventory kind table reuses the existing `bazaar.kind.*` keys instead of
  a frozen Indonesian constant. A new `profile-lang` smoke step loads
  `#/profile` in English, reads the rendered page and opens the edit modal,
  failing when either still shows an Indonesian label (`Penaklukan`, `Waktu
  Terbaik`, `Suara:`, `Putar Otomatis`, `Bahasa:`, `Akun`, `Belum ada item`,
  `Nama tampilan`, `Gelar`, …) or is missing the English ones (`Achievements`,
  `Best Times`, `Settings`, `Sound:`, `Auto Rotate:`, `Language: English`,
  `Account`, `Registered`, `Display name`, `Title`, `Bio`).
- **The Bazaar follows the language toggle**: the shop page — the one page a
  player opens right after earning Prism Credits — was written in Indonesian
  literals behind 38 `t()` calls, so an English-mode player read `Koleksi Saya`,
  the category tabs (`Langit`, `Suara`, `Paket`), the sort select
  (`Populer`, `Terbaru`, `Harga`), every card's `oleh <name> · resmi` and
  `n diambil`, the empty states (`Koleksimu masih kosong`, `Tidak ada karya
  ditemukan` and their bodies), the rating chip (`Beri rating`, `Beri n
  bintang`, `Beri rating — <item>`, `Seberapa berkesan karya ini bagimu?`,
  `Rating tersimpan`) and the whole **Publish Work** modal (`Jenis karya`,
  `Nama karya`, `Deskripsi singkat…`, `Harga (Kredit Prisma)`, `Tag`, the
  soundscape fields `Bentuk gelombang` / `Frekuensi (Hz)` / `Tempo (BPM)` /
  `Tangga nada`, the template fields `Puzzle template` / `Panjang kocokan` /
  `Par langkah` / `Catatan template`, `Enam warna skin`, `Gradien langit (3)
  + aksen`, `Daftar item (dipisah koma)` and both toasts). Those ~45 strings
  now live in both dictionaries behind `bazaar.*` keys (832 keys in each
  language, 728 literal `t()` keys resolve) with the dynamic labels built
  through `t(key, vars)`; the kind table holds key names instead of a
  translated-at-import label, so the tabs follow a language switch. A new
  `bazaar-lang` smoke step loads `#/bazaar` in English, reads the market text
  and opens the publish modal, failing when either still shows an Indonesian
  label (`Koleksi Saya`, `Terbitkan Karya`, `Populer`, `Terbaru`, ` diambil`,
  `oleh `, `Jenis karya`, `Harga (Kredit…`, `Enam warna skin`, …) or is missing
  the English ones (`Popular`, `Newest`, `My Collection`, `Publish Work`,
  `Work type`, `Name`, `Price (Prism Credits)`, `Six skin colours`).
- **The Studio follows the language toggle, and so do the shared dialogs**: the
  workshop page — expedition forge, skin atelier, event architect, blueprints
  and the replay theatre — was written in Indonesian literals behind 42 `t()`
  calls, so an English-mode player read `Forge Ekspedisi`, `Atelier Skin`,
  `Arsitek Event`, `Blueprint Saya`, `Teater Replay` in the tab bar, the whole
  forge form (`Judul ekspedisi`, `Panjang kocokan`, `Par langkah`, `Par waktu
  (ms)`, `Seed (opsional)`, `Skin hadiah`, `Tanpa skin khusus`, `Terbitkan
  Ekspedisi`, `EKSPEDISI TERBARU`, `Belum ada ekspedisi`, `n dimainkan`, the
  placeholders), the skin atelier (`Warna skin (6)`, `Puzzle pratinjau`, `Nama
  skin`, `Harga`, `Tag`, `Terbitkan Skin`, the three tips, `Buka Bazaar`), the
  event architect (`Judul event`, `Durasi (jam)`, `Judul tantangan`, `Terbitkan
  Event`, `CATATAN` and its notes, `Lihat Event`), the blueprint list (`Simpan
  Blueprint`, `TERSIMPAN`, `Belum ada blueprint.`, `kocok n · par n / time`,
  `Hapus blueprint?`) and the replay theatre (`Memuat run…`, `Belum ada run
  untuk diputar ulang.`, `Putar`). Those ~60 strings now live in both
  dictionaries behind `studio.*` keys (780 keys in each language, 685 literal
  `t()` keys resolve) and go through `t()`/`t(key, vars)`; the tab bar keeps
  key names instead of a translated-at-import label, so it follows a language
  switch. The same pass fixes the shared chrome: the modal close button
  (`Tutup`) and the `confirmDialog` buttons (`Ya` / `Batal`) were hard-coded in
  `web/js/ui.js`, so every confirmation dialog in the app read Indonesian in
  English mode; they now use `common.close` / `common.cancel` / `ui.yes`. A new
  `studio-lang` smoke step loads the forge, skin and event tabs in English and
  fails when any of them still shows an Indonesian label or is missing the
  English ones (`Expedition Forge`, `Publish Expedition`, `Latest Expeditions`,
  `Skin Atelier`, `Skin colours (6)`, `Event Architect`, `Duration (hours)`).
- **The Arena follows the language toggle too**: the lobby — leaderboards,
  seasonal events and live rooms — was still written in Indonesian literals
  behind 78 `t()` calls, so an English-mode player read `Papan Peringkat`,
  `Room Langsung`, `Harian/Mingguan/Sepanjang Masa`, `Semua puzzle`,
  `Penjelajah`, `Gelar`, `Penaklukan`, `Belum ada run`, the whole event card
  (`● AKTIF`, `SEGERA`, `resmi/komunitas`, `n peserta`, `Hadiah`, `Ulangi`,
  `Gabung Event`, `★ Bonus tuntas diklaim`, `KLASEMEN EVENT`), the create-event
  modal (`Buat Event Komunitas`, field labels, placeholders, `Terbitkan
  Event`), and the room controls (status chips, `Buat Room`, `Nama room`,
  `Kode room`, `Quick Match mencari …`, `n nyata`, `n/m siap`, `Ronde n`,
  `Salin kode room`, `Tonton Langsung`, the chat box, `(kamu)`, `arsiparis`,
  `Balapan!`, `Main Lagi`). Those ~70 strings now live in both dictionaries
  behind `arena.*` keys (709 keys in each language, 613 literal `t()` keys
  resolve) and go through `t()`/`t(key, vars)`; the room status chips keep a
  key table instead of a translated-at-import string, and the shared
  `play.you` / `play.archivist` / `play.playAgain` / `play.assistedTitle` keys
  are reused instead of duplicated. A new `arena-lang` smoke step loads all
  three Arena tabs in English and fails when any of them still shows an
  Indonesian label or is missing the English ones (`Leaderboards`, `Daily`,
  `Weekly`, `All-Time`, `XP Ranking`, `Create Event`, `Create Room`, `Quick
  Match`).
- **The Masukan board follows the language toggle too**: the consumer feedback
  page — the surface the whole developer/consumer loop is fed from — rendered
  every label in Indonesian whatever language the app was set to: hero eyebrow
  and lead, the four-step flow strip, the three tabs, the filters and sort
  options (`Semua status`, `Terbaru`, `Terpopuler`), the search placeholder, the
  result card (`dukung`, `Kelola`, `Tanggapan pemilik:`, `Riwayat status`), the
  whole send-feedback modal (field labels, placeholders, aria labels, the
  technical-info note, the duplicate-suggestion head, both validation toasts,
  the success dialog and its buttons), the owner manage modal (status/priority
  labels, delivery chips, `Riwayat perubahan`, both toasts), the owner inbox
  (stat tiles, `Tandai Semua Dibaca`, `Tampilkan arsip`, the empty state) and
  the bulk bar (`Terapkan`, `N masukan diperbarui.`, `N dipilih`). Those ~90
  strings now live in both dictionaries behind `fb.*` keys (638 keys in each
  language, 543 literal `t()` keys resolve) and go through `t()`/`t(key, vars)`;
  the GitHub issue body and the Markdown export use the same translated
  labels instead of a private Indonesian copy. A new `feedback-lang` smoke step
  reloads `#/feedback` in English and fails when the rendered page still shows
  an Indonesian label (`MASUKAN KOMUNITAS`, `Kirim Masukan`, `Papan Komunitas`,
  `Semua status`, `Cari masukan`, `Tulis di aplikasi`, `Belum ada masukan`, …)
  or is missing the English ones (`Community Feedback`, `Feedback Board & Owner
  Inbox`, `My Feedback`, `All statuses`, `Send the First Feedback`).
- **The Manager follows the language toggle too**: the release manager — the
  page used to install, reinstall and switch release versions — was written
  entirely in Indonesian literals (13 `t()` calls in 416 lines). Every eyebrow,
  card title, lead paragraph, status chip (`Versi aktif`, `Skema data`,
  `Terpasang: n`, `Memasang …`), location row (`Home manager`, `Folder versi
  terpasang`, `Data pengguna`), the copy and launch-command buttons, the ten
  room cards, the release rows (`Pasang`, `Pasang ulang`, `Jadikan aktif`,
  `Catatan rilis`, `Unduh Linux`, `Terpasang/tersedia/● BERJALAN`), the docs
  panel and both success toasts now live in `web/js/i18n.js` behind `mgr.*` keys
  (502 keys in each language, 409 literal `t()` keys resolve); the room cards
  reuse the existing `nav.*` labels. A new `manager-lang` smoke step reloads
  `#/manager` in English (with the repository markdown panel excluded, since
  that is documentation, not chrome) and fails when the rendered page still
  shows an Indonesian label (`PEMILIH VERSI`, `LOKASI & DATA`, `Jadikan aktif`,
  `Catatan rilis`, `Pasang`, `Unduh Linux`, `tanpa GitHub`, …) or is missing the
  English ones (`Version Picker`, `Locations & Data`, `3D / WebGL Preview`,
  `In-App Docs`, `No GitHub needed`, `Data safe`, `Open Play Lab`).
- **The Codex follows the language toggle too**: the universe encyclopedia was
  written in one language only — every section heading, paragraph, table header,
  table note, list item, callout and the side navigation were Indonesian
  literals, so a player who switched the app to English read the whole Codex in
  Indonesian. Those 128 strings now live in both dictionaries
  (`web/js/i18n.js`, 422 keys each, 339 literal `t()` keys all resolve) and the
  page builds them through `t()` (the catalog counts, the act titles and the
  section search go through `t(key, vars)`/`L()` too). A new `codex-lang` smoke
  step reloads `#/codex` in English and fails when the rendered page still
  contains an Indonesian heading or label (`Berapa Banyak`, `Notasi Gerakan`,
  `Posisi yang mungkin`, `Ke Ruang Main`, …) or when it is missing the English
  ones (`Reachable positions`, `Move Notation`, `Explorer Secrets`,
  `To the Play Lab`).
- **The Play Lab speaks one language, not two**: switching the app to English
  left the primary gameplay page half Indonesian — telemetry labels (`Stiker`,
  `Di tempat`, `Siklus`, `Orde`, `Mesin`), the move-mode chips
  (`Semua/Sederhana/Kompleks`), group names (`Putar Pandangan`, `Lebar`,
  `Irisan`), the room panel (waiting/ready hints, copy-code toast, chat labels),
  the result card (`KLASEMEN ROOM`, `Naik level!`, `Main Lagi`, `Kembali ke
  Arena`, `Ujian Berikutnya`), the replay controls and the toasts were hard-coded
  strings, while the page around them used `t()`. Those 70 strings now live in
  both dictionaries (`web/js/i18n.js`, 294 keys each, all literal `t()` keys
  resolve) and the `play-a11y` smoke step reloads the Play page in English and
  fails when the rendered page still carries an Indonesian label
  (`Stiker/Siklus/Orde/Paritas/Mesin/Di tempat/Semua/Sederhana/Kompleks/...`)
  or when the telemetry does not read `Stickers`, `In place` and `Engine`.

## [0.4.5] — 2026-12-30

### Fixed

- **A missing translation no longer ships as its own key**: `t()` falls back to
  the key when a string is absent, so the Studio's Replay Theatre card rendered
  the literal heading `studio.replay` in both Indonesian and English. The key
  now exists in both dictionaries (`Teater Replay` / `Replay Theatre`), and a
  new gate keeps the class of bug out: `scripts/check-i18n.mjs` fails when the
  `id` and `en` dictionaries drift apart, when an entry is empty or duplicated,
  or when a literal `t('key')` used anywhere in `web/js` has no string in either
  language. CI runs it next to `node --check`, and the headless UI smoke now
  flags any rendered route text that still looks like an undefined key
  (`/\b(nav|tb|play|studio|…)\.[A-Za-z]/`). Verification: the gate fails on the
  pre-fix tree (`FAIL missing id string for t('studio.replay')`), passes after
  it (`i18n ok: 220 keys in id and 220 in en, 138 literal t() keys all
  resolve`), and the smoke names the leak when a rendered key is deleted
  (`rendered an undefined i18n key: obs.rules`); 52 server + 23 core tests,
  smoke-ui 11 routes + room-flow + room-duo + solo-witness + play-a11y.
- **Screen-reader smoke waits for the spoken text**: the `play-a11y` step read
  the live region after a fixed 200–250 ms sleep and flaked on a loaded machine
  (`the English board summary was not English: ""`). It now polls up to 2 s for
  the announcement after clicking **Baca papan** / **Read board**, so the gate
  tests the speech instead of the timer; two consecutive `--room-flow` runs
  passed.

## [0.4.4] — 2026-12-30

### Fixed

- **A prize needs a pace the server watched, not a time claim**: `recorded` already
  required `witnessed`, but every reward tier still paid full prizes on
  `paced` alone, so a script could open a board, wait out `moves * 80 ms`, and
  post an offline solution with no move stream to collect the free-board prize,
  daily prize, trial stars, event challenge/bonus and expedition clear (1380 XP
  and 586 credits a day on the free boards alone). Completion now derives
  `watched = witnessed && paced` and requires it for every counted tier; an
  unstreamed or mismatched run pays only the bounded practice consolation
  (`counted: false`, a tenth of the XP, no credits). `trial_progress`,
  `daily_progress`, `event_progress`, `expedition_progress` and
  `free_progress` now report `witnessed`, and the result card chips
  `Langkah tidak terekam` / `Moves not witnessed`. Verification: new server test
  `an_unwatched_solve_cannot_take_the_prize` (unstreamed free/daily/trial clears
  pay a tenth, `counted: false`, `witnessed: false`, no credits and leave the
  prize/trial/daily best untouched; the same boards streamed take the full
  prizes), 52 server + 23 core tests.

## [0.4.3] — 2026-12-30

### Added

- **Learn mode on the Play Lab**: a **Belajar** / **Learn** button asks the
  solver once and opens a step-by-step coach panel instead of auto-playing the
  whole answer. It shows `Langkah i dari N` and the next move; **Terapkan
  langkah berikutnya** applies exactly one move and advances the count, with
  the live region announcing each applied step and the next move. The session
  is still marked solver-assisted (no record), and any manual move, undo, redo
  or reset exits Learn mode. Driven by `docs/INSIGHTS.md` source #3 (TwistyCube
  and cube-coach apps). Verification: smoke UI `play-a11y` now opens Learn
  mode, applies one step, checks the move count and next-step text, and closes
  it.
- **Screen-reader play on the Play Lab**: the WebGL board is not readable, so
  Play now keeps a polite live region (`role="status" aria-live="polite"`) that
  announces every played move with a board summary (moves, stickers in place,
  cycles, order, parity), plus undo, redo, reset and the solved result. A
  **Baca papan** / **Read board** button in the telemetry panel reads the current
  board state aloud on demand. The console, keyboard shortcuts and move palette
  already work without a mouse. Driven by `docs/INSIGHTS.md` source #1/#2
  (screen-reader-first daily puzzles, WCAG 2.2 AA keyboard/spoken patterns).

- **In-app fairness rules card**: `GET /api/rules` publishes the constants the
  completion code actually branches on (`min_ms_per_move`, daily consolation
  and room-prize allowances, free prize cadence, UTC reset hour, and the list of
  conditions a record requires); `/api/version` advertises the `rules` feature
  and the Observatory renders an **Aturan & Keadilan** / **Rules & Fair Play**
  card from that endpoint, so a player who hits a prize cap can read why instead
  of guessing. Verification: new server test
  `rules_endpoint_publishes_the_enforced_numbers`, smoke UI observatory check
  (80 ms, 10, 8 shown, no undefined/NaN).

### Fixed

- **The spoken board speaks the player's language**: the live region added this
  cycle announced hard-coded Indonesian (`Dibatalkan.`, `Terpecahkan!`, `… stiker
  di tempat …`) even when the app was in English, so a screen-reader player in
  English mode heard a different language than the page they were reading. The
  announcements now go through `i18n` (`play.say.summary`, `play.say.solved`,
  `play.say.undo|redo|reset`, `play.say.even|odd|done`) in both dictionaries.
  `scripts/smoke-ui.mjs` proves it instead of assuming it: the `play-a11y` step
  now switches the app to English, reloads the Play page, clicks **Read board**
  and requires an English summary (`0 moves, 0 of 24 stickers in place, 3
  cycles, order 12, odd parity.`), so a regression back to hard-coded strings
  turns the gate red.
- **Solver help follows the board, not the session id**: the server marked only
  the session that called `/solve`, so a player could open a practice session
  with the same `seed` and `scramble_len` as a catalog session, ask the solver
  there, and stream that answer into the untouched catalog session as a clean,
  paced record. `session_solve` now marks every open session of that player with
  the same puzzle and scramble tokens (and any live room round that scramble
  belongs to) as `solver_used`. Verification: new server test
  `solver_help_cannot_be_laundered_through_a_copied_board` (practice copy with
  identical scramble is marked along with the clean session; a different
  scramble stays clean; streaming the copied solution into the clean session
  completes it `assisted: true`, `recorded: false`, empty `stats.best`).
- **Idle time is not a pace**: the watched span behind `witnessed` / `paced` was
  measured from the session start (or the room race gun) to the last streamed
  move, so opening a session, waiting out `moves * 80 ms`, and then posting the
  whole solution as one burst looked paced. `watched_span_ms` now measures from
  the first stamped move to the last, `paced_span_ok` requires the `moves - 1`
  gaps to average at least 80 ms, and both solo completion and room finishes
  (`room_witness_ms`) use that span. Verification: the pace tests stream moves
  one flush at a time with a simulated human gap between them, plus a burst
  test proving a wait-then-post solution is `witnessed` but not `paced` and
  cannot record or win a paced race.
- **Browser smoke covers the move stream**: `scripts/smoke-ui.mjs` gained a
  `solo-witness` step. It opens `#/play/cube-2` in the headless browser, solves
  the board the page was dealt (a scramble's inverse is a solution) one move at
  a time, and asserts the streamed flushes were accepted and the completion came
  back `witnessed: true, paced: true, recorded: true`. Nothing in the suite
  exercised the Play page's `/move` streaming against the server before, so a
  silent client regression would have cost every honest player their records.
- **A room race needs a witness, not just a claim**: the race board is public to
  the room once the gun fires, so a racer could read it, solve it offline with
  the bundled solver, wait out `moves * 80 ms` and post the proven solution for a
  paced-looking win and a full race prize - v0.4.1 only made the *solo* record
  require a pace the server watched. `RoomMember.witnessed` is now true only
  when one of that player's sessions in the round streamed a move log matching
  the submitted tokens (`POST /api/sessions/{id}/move`), and `RoomMember.paced`
  follows the span the server watched from the race start, so a finish posted
  without that stream (through `POST /api/rooms/{id}/finish`, or a session that
  streamed nothing or a shorter log) is `witnessed: false, paced: false`: it
  stays a finish, ranks behind every paced finish, does not `counted` in
  `room_progress` and pays only the practice consolation (a tenth of the XP, no
  credits). A start and a rematch reset both marks, and the Play page streams
  moves in a race too, so an honest race is unaffected. The live-watch list and
  the result card now tag an unwatched finish `Langkah tidak terekam` /
  `Moves not witnessed` instead of calling it an impossible pace. Verification:
  new server test `an_offline_solve_cannot_be_a_witnessed_race_win` (offline
  solve -> `witnessed: false`, 2 XP, no credits, no `counted`; the same board
  streamed -> `witnessed: true`, 28 XP + 16 credits, rank #1),
  `impossible_pace_cannot_win_a_room_race` and
  `a_room_race_prize_is_a_daily_allowance` now stream their moves, 49 server +
  23 core tests, release build, `node --check` on play.js and i18n.js, smoke-ui
  11 routes + room-flow + room-duo, and a live release probe: the exploit that
  used to win a race came back `witnessed: false, paced: false, xp: 3, credits:
  0` while the streamed racer took `witnessed: true, paced: true, 32 XP + 19
  credits` and rank #1.

- **Desktop app opens on a no-argument launch and never exits silently**: the
  release binary required a subcommand, so double-clicking it printed clap help
  and exited with code 2 ("opens then auto-closes"); a headless `desktop` launch
  also panicked inside GTK init (exit 134) with only raw stderr. `rubhysant`
  with no subcommand now opens the desktop app, missing `DISPLAY`/`WAYLAND_DISPLAY`
  is reported cleanly before GTK starts (exit 1, clear message), every start
  appends to `<data-dir>/desktop.log`, GTK/WebKit/WebView2 errors are caught
  with install hints, an error dialog is shown when a display exists, and the
  embedded server falls back to the default browser while staying alive.
- **Release-archive desktop smoke**: `scripts/smoke-desktop.sh` extracts the
  Linux archive, verifies binary + `web/` assets, runs both no-arg and `desktop`
  launches under `xvfb-run` (window present in the X tree, alive ≥ 8 s, internal
  `/api/version` ok and `/` 200) and checks the loud headless failure path; the
  release workflow runs it before upload, verifies Windows archive contents and
  emits per-archive `.sha256` files.


## [0.4.1] — 2026-12-30

### Added

- **Per-move submission with a server-watched pace**: the Play page now streams
  the board's move history to `POST /api/sessions/{id}/move` as moves land
  (debounced, full history so an undo shortens the log, flushed before
  `/complete`), and the server stamps each new token with its own arrival clock
  (`MoveStamp` + `Session.move_log`). Completion now reports `witnessed`: true
  only when the streamed log matches the submitted `moves` token-for-token, and
  `paced` for a witnessed run is the span the server watched
  (`last_move_at_ms - started_at_ms >= moves * 80 ms`) rather than the finish's
  time claim. `recorded` requires `witnessed`, so a run solved offline and
  posted at the end still pays its normal rewards but can no longer write a
  personal record, daily best, trial stars or leaderboard row; a stream that
  disagrees with the submission is neither witnessed nor paced. Verification:
  new server test `a_pace_the_server_watched_is_what_makes_a_record` (no
  stream -> pays but `witnessed: false`, `recorded: false`, empty `stats.best`;
  matching paced stream -> `witnessed: true`, `recorded: true`, writes
  `stats.best`; mismatched stream -> `witnessed: false`, `paced: false`;
  stream privacy `403`, invalid token `400`, undo truncation, post-finish
  `409`).

- **Solver audit on the room result card**: `RoomView.round_solver_names` now
  carries the display names behind the round's solver mark, and the result card
  lists `Solver dipakai oleh: <names> · Ronde <round>` under the room standings,
  so an assisted finish is reviewable (who asked for help, in which round)
  instead of only tagged `solver`. The names follow the round mark: they survive
  leave + rejoin and are cleared by a rematch. Verification: new server test
  `room_view_lists_who_used_the_solver_this_round` (empty before help, guest
  name after `/solve`, cleared after finish + rematch), 47 server + 23 core
  tests, release build, `node --input-type=module --check` on i18n.js and
  play.js, `scripts/smoke-ui.mjs` 11 routes + room-flow + room-duo.

- **Manager location & data card**: `#/manager` now renders a **Lokasi & Data**
  card from `GET /api/manager` showing the active manager version, manager home,
  versions folder, the stable user data directory (all copyable), the active
  version folder and a copyable launch command for the active build; it
  refreshes after every install or switch. Docs/MANAGER.md describes the card.
  Verification: `node --input-type=module --check web/js/pages/manager.js`,
  `scripts/smoke-ui.mjs` manager route + room-flow + room-duo.

### Fixed

- **One move stream flush on the wire at a time**: the Play page posted each move flush immediately, so a slow flush carrying an older, shorter history could land after a newer one; the server truncates its log to the shared prefix, so that late request cut the log back and the honest run finished with `witnessed: false` and no personal record. `flushStream` now chains its posts (`streamChain`), which `submitRun` also awaits, so the newest history is the last one the server holds. Verification: a live release probe replayed the order — a stale prefix flush arriving after the full history made `POST /api/sessions/{id}/complete` return `witnessed: false`, `recorded: false` for a 21-move cube-3 run, while the chained client order keeps `witnessed: true`.
- **The time clamp reads one clock**: `elapsed_since_ms` mixed its two readings —
  the millisecond branch called a live `now_ms()` while the second branch used
  the caller's `at` — and returned the larger of the two, so the second-granular
  path (which overstates by up to 999 ms) could win. Any state file whose second
  timestamp disagreed with its millisecond one, or a start/finish pair straddling
  a second boundary, handed the run a stall window it never had. `elapsed_since_ms`
  now takes the millisecond instant from the same reading as `at` and prefers the
  millisecond start, falling back to the second timestamp only for legacy state
  (`started_at_ms == 0`); the solo, room-session and room-finish clamps all pass
  that single reading. Verification: the `room_finish_time_clamped_to_elapsed`
  test that failed intermittently (stored `time_ms: 2000` instead of `1000` when
  the wall clock crossed a second between `start` and `finish`) is deterministic
  now — it backdates both clocks and asserts a range (`>= 1000` and `< 9000` for a
  9000 ms claim) instead of one exact millisecond — the other five clock tests use
  a new `backdate_room` helper that moves both clocks, 46 server + 23 core tests
  pass three runs in a row, and a live release probe with a deliberately stale
  second stamp (10 s in the past, millisecond stamp accurate) stored the 4 s the
  millisecond clock had really seen instead of the 10 s the second clock claimed.

- **A room race prize is a daily allowance**: a room can be opened, started and
  rematched by one account alone, and the race prize was uncapped, so a single
  player could loop a one-member room for `20 + 4·difficulty` XP and
  `10 + 3·difficulty` credits per lap forever (32 XP + 19 credits on a cube-3)
  and level up in seconds. `User.room_prize_day` / `room_prize_count` now allow
  `MAX_ROOM_PRIZES_PER_DAY` (8) full clean, paced race prizes per UTC day; every
  later race — and any assisted or unpaced finish — is a practice lap that pays
  the once-a-day consolation (no credits), and the completion reports
  `room_progress: {room_id, counted, prize_paid, races_today, assisted, paced}`.
  The result card chips a practice race (`Jatah hadiah balapan hari ini habis`
  or `Tidak masuk rekor` for assisted/unpaced). Verification: new server test
  `a_room_race_prize_is_a_daily_allowance` (eight laps pay 32 XP + 19 credits
  with `prize_paid: true`, the next two pay 3 XP + 0 credits with
  `prize_paid: false`, and a new UTC day opens the allowance again), 46 server +
  23 core tests, release build, `node --input-type=module --check` on i18n.js
  and play.js, `scripts/smoke-ui.mjs` 11 routes + room-flow + room-duo.

- **Practice consolations have a daily budget**: every consolation (a tenth of the
  prize, no credits) — hand-drawn free boards, same-day free repeats, own,
  repeat, assisted or unpaced expeditions, own/repeat/assisted events,
  repeat/assisted trials and repeat/assisted daily runs — was paid per clear with
  no cap in *count*, so a script could loop one solved board forever (2 XP a
  second on a hand-drawn cube-3, 7 XP on an own event, and so on).
  `User.consolation_day` / `User.consolation_count` now cap consolation payments
  at `MAX_CONSOLATIONS_PER_DAY` (10) per UTC day; past the budget a practice lap
  pays 0 XP and 0 credits, and the 1 XP floor for a free lap only applies when
  the consolation was actually paid. Also fixed the trial branch: an assisted or
  impossibly paced trial clear no longer pays the first-clear prize or credits
  (it pays the once-a-day consolation, quartered if assisted, and leaves the
  trial uncleared); `trial_progress` reports `consolation_paid`. Verification:
  new server test `practice_consolations_stop_after_the_daily_budget` (ten
  hand-drawn cube-3 clears pay 2 XP / 0 credits each, the next two pay 0 XP / 0
  credits), 45 server + 23 core tests, release build, `scripts/smoke-ui.mjs`
  11 routes + room-flow + room-duo.

- **A free board pays its prize once per puzzle per day**: a free session is
  drawn server-side, so it could record a personal best, but its reward had no
  cap at all - `10 + 5·difficulty` XP and `5 + 2·difficulty` credits on *every*
  completion. Since the moves only arrive with the finish, a script could create
  a free session, solve the drawn board with the bundled solver in a loop and
  collect **25 XP and 11 credits per pass on a 3×3 forever** (a level every few
  loops, and levels pay credits). The prize is now one clean, paced clear of a
  puzzle per UTC day: the first pays in full and is stamped on the new
  `user.free_prize_day`, a same-day repeat pays a tenth of the XP and no
  credits (it may still improve `stats.best` and still records), and an assisted
  or unpaced clear pays the same consolation. A free run always pays at least
  1 XP so a fair practice lap never reads `+0 XP`. The completion response
  reports `free_progress: {puzzle_id, date, counted, first_clear, prize_paid,
  assisted, paced}` and the result card shows `Hadiah puzzle ini sudah diklaim
  hari ini`. Verification: new server test
  `a_free_board_pays_its_prize_once_per_puzzle_per_day` (25 XP + 11 credits then
  2 XP + 0 credits on the same puzzle; a different puzzle the same day still
  pays 25 + 11; a stored earlier day pays again), 44 server + 23 core tests,
  `cargo build --release -p rubhysant-cli`, `node --input-type=module --check`
  on play.js and i18n.js, `scripts/smoke-ui.mjs` (11 routes + room-flow +
  room-duo ok), and a live probe on the release binary: three clean, paced
  cube-3 free clears paid 25 XP + 11 credits, 2 XP + 0, 2 XP + 0.

- **The daily challenge pays its prize once per day**: the daily board is one
  fixed scramble for everyone all UTC day, and the daily branch of
  `POST /api/sessions/{id}/complete` paid its full `25 + 4·difficulty` XP and
  `15 + 3·difficulty` credits on *every* clear, so a script could replay the
  same solved board for unlimited credits and season XP; an unpaced clear also
  kept the full credits. Now only the first clean, paced clear of the UTC day
  pays the prize and writes `user.daily`; a clean repeat still improves
  `best_time_ms`/`best_moves` but pays a tenth of the XP and no credits, and an
  assisted or unpaced clear pays the same consolation without touching the
  day's record. The response reports `daily_progress: {date, counted,
  first_clear, prize_paid, assisted, paced, best_time_ms, best_moves}` and the
  result card shows `Hadiah harian sudah diklaim` (or `Tidak masuk rekor` when
  the clear was assisted/unpaced). Verification: new server test
  `daily_first_clear_pays_the_prize_and_repeats_pay_a_consolation` (first clear
  pays the full prize and records 1200 ms; a clean 900 ms repeat pays a tenth
  and 0 credits while improving the best; an assisted clear pays a quarter of
  the consolation and leaves the 900 ms best), 43 server + 23 core tests,
  `node --input-type=module --check` on i18n.js and play.js, and
  `scripts/smoke-ui.mjs`.

- **A hand-drawn practice board is not a prize**: a free session may carry a
  `seed` and a `scramble_len` the player chose, which made it a board they drew.
  It could not become a personal record, but it still paid the full free reward,
  so a fresh account drew a one-move cube-7 (`scramble_len: 1`), flipped the one
  token and collected **50 XP and 21 credits per completion, forever** - a level
  per three clicks and an unlimited Prism Credit faucet. A board you drew is now
  a practice lap, exactly like your own expedition or your own event: a tenth of
  the XP, no credits, a `Papan latihan sendiri` note and a result-card chip
  (`custom_board: true` is echoed in the completion response). A free run on the
  board the server drew still pays `10 + 5·difficulty` XP and
  `5 + 2·difficulty` credits. Verification: new server test
  `a_hand_drawn_free_board_pays_a_practice_consolation` (three hand-drawn clears
  pay 2 XP / 0 credits each on a 3×3 and never a record; a server-drawn free run
  on the same puzzle still pays 20 XP + 9 credits and records), 42 server + 23
  core tests, release build, `node --check` on
  `web/js/i18n.js` / `web/js/pages/play.js`, smoke-ui 11 routes + room-flow +
  room-duo, and a live release-server probe: the same one-move 7×7 that paid
  50 XP + 21 credits per click now pays 5 XP + 0 credits.
- **An event author cannot farm their own event**: anyone may publish a community
  event, and the account that published it was paid the full challenge prize,
  the event bonus and a place on its own event board (216 XP and 148 credits on
  a cube-2, repeatable by publishing another event). Playing your own event is
  now playing a board you drew: `custom_board: true` so it cannot write a
  personal record, and the event branch pays only a tenth of the XP, no credits,
  no completion, no event clock and no bonus (`event_progress.own_event: true`,
  `counted: false`). A visitor clearing the same challenge still earns the full
  prize and bonus. Verification: new server test
  `event_author_cannot_claim_their_own_event_reward` (author's own clean paced
  clear pays a consolation with `own_event: true`, `completed` empty,
  `bonus_claimed: false`, 0 credits; a visitor gets 76 + 140 XP and 52 + 96
  credits; the event board holds only the visitor), 41 server + 23 core tests.

## [0.4.0] — 2026-12-30

### Added

- **Install and reinstall releases from the Manager page**: the server now
  exposes `POST /api/manager/install` (`{ "tag": "v0.4.0" }`). It is owner-only
  (`401`/`403`), validates the tag before any network access (`400`), then runs
  the same shared `rubhysant_server::manager::install` used by the CLI: download
  the platform archive and `SHA256SUMS-packages`, verify the sha256, extract into
  `<home>/versions/<tag>/` atomically (replacing an existing copy of the same
  tag), and rewrite `current.json`. A download, checksum or extraction failure
  answers `502` with the reason and leaves the installed versions untouched.
  The installer moved out of the CLI into the shared manager module, so CLI and
  server cannot drift; the user data directory is still never touched. The
  `#/manager` page now shows **Pasang** for versions not installed and **Pasang
  ulang** for a reinstall (plus **Jadikan aktif** for an installed inactive
  version), with a `Memasang …` chip while it runs. Verification: new manager
  test `install_verifies_checksum_and_switches_pointer` (installs a local
  `file://` release archive, checks pointer and untouched data dir, then proves
  a tampered checksum aborts without writing), extended
  `manager_endpoints_report_state_and_guard_switches` (install guards for
  anonymous/guest/unsafe tags), full server + core suites, release build,
  `node --input-type=module --check web/js/pages/manager.js`, and
  `scripts/smoke-ui.mjs`.

### Fixed

- **A community expedition cannot be farmed for infinite rewards**: every other
  board in the universe had been taught the record rule, but the expedition arm
  of `POST /api/sessions/{id}/complete` still paid its full reward on every
  clear and bumped `Expedition.completions` each time, and nothing marked a
  player's own expedition as a board they drew. Live release probe: a brand-new
  account published a one-token `cube-7` expedition (`scramble_len: 1`), solved
  it by inverting the single token and earned 39 XP **and** 24 credits per click,
  forever — a credit faucet into the Bazaar and a season-XP pump, with the
  expedition's completion counter inflated to match. An expedition is now a
  community board with the same rule as the rest of the universe: only the
  **first** clean, paced clear of *someone else's* expedition pays `15 + 3·diff`
  XP and `8 + 2·diff` credits and counts as a completion (`User.expeditions_cleared`
  records the clear); a repeat clear, an assisted or impossibly paced clear, or a
  run on an expedition you published yourself (marked `custom_board: true`, so it
  also can never write a personal record) pays a tenth of the XP, no credits and
  no completion. The completion response reports
  `expedition_progress: {expedition_id, counted, own_board, first_clear, completions}`
  and the result card shows the `Tidak masuk rekor` chip. Verification: new server
  test `expedition_own_board_or_repeat_clear_pays_a_consolation` (author's own
  board: 2 XP, 0 credits, 0 completions twice; a visitor's first clear: 21 XP,
  12 credits, 1 completion; the same visitor again: 2 XP, 0 credits, still 1
  completion), 39 server + 23 core tests, release build, `node --check
  web/js/pages/play.js`, `scripts/smoke-ui.mjs` (11 routes + room-flow + room-duo)
  and a live release run: the farmer's three clears paid 3 XP each with 0 credits
  and `completions: 0`, while a second account's first clear of that board paid
  39 XP + 24 credits and its repeat 3 XP + 0 credits.
- **An impossible pace cannot claim an event challenge**: the pacing rule covered
  personal records and the room podium, but the event branch of
  `POST /api/sessions/{id}/complete` still pushed the challenge id into
  `event_progress.completed`, added the reported time to `total_time_ms` and
  unlocked the event bonus, while the event board in `event_view` filtered on
  `!assisted` only. A script that read the event challenge board, solved it
  offline and posted the real solution with `elapsed_ms: 1` came back
  `paced: false, recorded: false` and still completed the challenge, claimed the
  120+ XP bonus and took rank #1 on that event's leaderboard with a total time of
  1 ms. An event clear now follows the same rule as every other record: only a
  clean, paced finish (`!assisted && paced`) completes the challenge, adds to the
  event clock and can unlock the bonus; anything else pays a tenth of the
  challenge reward (a quarter of that if assisted), leaves the challenge open and
  reports `event_progress.counted: false`. `event_leaderboard` now filters on
  `recorded` instead of `!assisted`, so the event board and the `scope=event`
  leaderboard agree with the record rule. The result card shows the
  `Tidak masuk rekor` chip for an uncounted event clear. Verification: new server
  test `impossible_pace_cannot_claim_an_event_challenge` (an instant clear leaves
  `completed` empty, `bonus_claimed: false`, `total_time_ms: 0` and no event board
  row, while the same challenge behind a real 30 s clock completes, claims the
  bonus and ranks #1), 38 server + 23 core tests, release build, `node --check`,
  `scripts/smoke-ui.mjs` (11 routes + room-flow + room-duo) and a live release
  probe: the instant event clear returned `counted: false`, 7 XP, an empty
  `my_completed`, `bonus_claimed: false` and an empty event leaderboard.
- **An impossible pace cannot win a room race**: the solo pacing rule stopped an
  instant solve from becoming a personal record, but the room podium still sorted
  on time alone. A racer could read the race board, solve it offline and post the
  proven solution at the gun: `POST /api/rooms/{id}/finish` accepted it, the race
  clock capped the stored time at ~1 ms and `RoomView.ranking` crowned it #1 over
  everyone who actually played. `RoomMember.paced` now records whether the stored
  race time covers the moves at `MIN_MS_PER_MOVE` (80 ms) — set by the finish
  endpoint, by the room session completion that already re-checks the pace, and
  reset by a start and a rematch — and `room_ranking` places an unpaced finish
  behind every paced finish, exactly like a solver-assisted one. The live room
  list and the result card tag it with the `Waktu tidak wajar` chip. Legacy
  membership rows and older state files default to paced. Verification: new
  server tests `impossible_pace_cannot_win_a_room_race` (a 1 ms proven finish
  ranks behind an honest 8 s finish, and a rematch clears the mark) and
  `room_ranking_puts_paced_finishes_before_impossible_paces`, 37 server + 23 core
  tests, release build, `node --check web/js/pages/play.js`,
  `scripts/smoke-ui.mjs` (11 routes + room-flow + room-duo), and a live release
  probe: the guest's 1 ms proven finish came back `paced: false` and ranked
  behind the host's 3 s finish.
- **A personal record needs a pace a player could hold**: the moves of a solo run
  only arrive with `POST /api/sessions/{id}/complete`, so the server never saw
  them land. A script could open a session, solve the server-drawn catalogue
  board offline and post the real solution within the same instant: the run came
  back clean, the clamped `time_ms` was ~1 ms, and 19 moves at 0.05 ms per move
  wrote `stats.best["cube-2"] = 1`, unlocked the record achievements and took
  rank #1. A completion is now `paced` when its reported span is at least
  `moves * 80 ms` (12.5 moves per second — past a human on the click/tap board,
  far slower than a script), a room finish is re-checked against the race-clock
  time that is actually stored, and `recorded` requires it next to the existing
  clean/server-drawn/catalogue-length rules. An unpaced run still pays its XP and
  credits but writes no `stats.best`, no daily best, no trial stars and no
  leaderboard place, and the result card shows the `Waktu tidak wajar` chip. The
  run carries a new `paced` field (legacy runs default to true). Verification:
  new server test `impossible_pace_cannot_write_a_personal_record` (instant
  completion of a clean free run, a 30 s run on the same board and an instant
  trial clear), the two existing record tests now backdate their clean session so
  the pace check is exercised honestly, 35 server + 23 core tests, release build,
  `node --check` on i18n.js / play.js / smoke-ui.mjs, smoke-ui 11 routes + room
  flow + room-duo, and a live release probe: the instant clean solve returned
  `paced: false, recorded: false` with 20 XP, an empty `stats.best` and no board
  row, while the same board solved behind a real 3 s clock recorded `3009 ms` and
  rank #1.
- **A personal record needs a board the player did not draw**: a free session may
  override `seed` and `scramble_len`, so a client could ask for a one-move board
  (or a board it had pre-computed offline) and submit the solution it already
  knew. The run came back clean and set `stats.best["cube-3"] = 1 ms`, unlocked
  `speed-of-thought` and `cube-cartographer`, and took rank #1 on the all-time
  `cube-3` leaderboard — all from one API call. `POST /api/sessions` now returns
  `custom_board` for any override, and a completion is `recorded` only when the
  run is clean, the board is server-drawn and the scramble is at least the
  catalog `scramble_len` (a user-built expedition can be shorter). `recorded`
  gates `stats.best` (and with it the record achievements) and the leaderboards;
  an unrecorded practice run still pays its normal XP and credits. Verification:
  new server test `client_drawn_board_cannot_write_a_personal_record` (custom
  `scramble_len`, client seed and a sub-catalog expedition board are refused,
  while a plain free run still records) and a live release probe where the same
  exploit that produced `stats.best {"cube-3":1}` now returns `recorded: false`,
  an empty `stats.best`, `['first-light']` only and no leaderboard row.
- **A room race is drawn at the start gun, not in the lobby**: the room's
  scramble and seed were generated when the room was created, so `GET /api/rooms`
  (and a lobby-mode session) published the board while the room was still
  `waiting`. A racer could pre-compute the solution, wait for the host to press
  Start and post a ~1 ms finish — a bigger hole than the fabricated-claim one
  the proof check closed, because the move list was a real solution. `POST
  /api/rooms/{id}/start` now draws a fresh seed and scramble from the start
  timestamp, `RoomView.scramble` is empty while a room is `waiting`, and the
  round's solver mark is cleared at the gun (a lobby solver call answered a board
  the race will never use, so it neither helps nor taints the racer). Verification:
  new server test `room_scramble_is_drawn_at_the_start_gun` plus updated round and
  race-integrity tests; live release probe: waiting `scramble` length 0, race
  board differs from the lobby board, `solver_used: false` after the gun, a
  pre-solve finish refused with `422`, a post-gun solve still completes.
- **A room race finish now has to prove the solve**: `POST /api/rooms/{id}/finish`
  accepted `{ "moves": 1, "time_ms": 1 }` and marked the member finished, so
  any racer could take rank #1 a couple of hundred milliseconds after the race
  started without touching the puzzle: the recorded time is capped at the race
  clock, and that clock is exactly what a fabricated finish claims. The endpoint
  now replays `tokens` against the room's scramble exactly like a session
  completion, refuses an empty or wrong move list with `422` without marking the
  member finished, and records the move count from the proof.
- **The solver mark belongs to the round, not to a membership row**: a racer who
  asked the server solver, left the room and joined again mid-race got a fresh
  member record with `solver_used: false` and could then finish as a clean run.
  The mark now lives on the room (`Room.round_solver`) and the per-member
  `solver_used` flag is derived from it, so leave + rejoin keeps it; only a
  rematch — or the start gun's fresh scramble — clears it. `POST
  /api/rooms/{id}/finish` also stops overwriting the mark with the client's
  `assisted` flag.
- **A solver-assisted run no longer writes a personal record**: the fairness
  rule kept assisted runs off the leaderboards, but they still wrote
  `stats.best`, upgraded the trial record (stars, best time, best moves) and
  overwrote `user.daily.best_time_ms`. Because most achievements are derived
  from `stats.best` and from cleared trials, a player who pressed Solver could
  still unlock a speed achievement or a record card. A run whose session or
  room member carries the solver mark is now recorded as a completion only:
  `stats.best`, the daily best and the trial record are left untouched (the
  trial stays uncleared, `stars` is 0 and the response reports
  `trial_progress.counted: false`), while a clean run on the same board still
  records normally. The Play result card shows a "Tidak masuk rekor" /
  "Not counted as a record" chip for those runs.
- **The Solver button can no longer launder a leaderboard place**: the
  `assisted` flag was only ever a client claim, so a player who pressed Solver
  (`POST /api/sessions/{id}/solve`) and then submitted `assisted: false` kept
  full rewards and a leaderboard row. The server now records the solver use on
  the session (`solver_used`) and on the room member for the current round, and
  the completion path stores `assisted: true`, quarters the rewards and keeps the
  run off every leaderboard whatever the body says. Swapping to a fresh session
  after asking for the solution no longer helps in a room race, because the
  member mark survives the round; a race start and a rematch clear it. The solve
  response announces `assisted: true` and the Play result card mirrors the
  server's verdict instead of its own flag.
- **Fast legit solves are no longer rounded down to 1 ms**: the server clamp for
  `POST /api/sessions/{id}/complete` and `POST /api/rooms/{id}/finish` compared
  client-claimed time against a second-granular `started_at`, so a solve inside
  the same wall-clock second was stored as 1 ms and a 1.6 s solve as 1.0 s.
  Sessions and rooms now record a millisecond `started_at_ms` (with a legacy
  fallback to the old seconds field) and `elapsed_since_ms` clamps against that
  clock, so a fast clean solve keeps its real time while a bogus claim is still
  capped. Sessions expose `started_at_ms` in `POST /api/sessions`.
- **A room race no longer crowns a solver win**: solver-assisted runs are
  excluded from every leaderboard in the product, but the room podium ignored
  that. `RoomMember` now carries `assisted`, which the room-session completion
  path (and `POST /api/rooms/{id}/finish`) sets from the run's own flag, and
  `RoomView.ranking` gives the shared podium order — finishers first,
  solver-assisted finishes behind every clean finish, then the fastest time,
  then live progress. A race start and a rematch clear the flag so the next
  round starts honest.
- The Room board, the live-watch modal, the room cards in the Arena and the
  result card all render that one order (via a new `orderRoomMembers` helper)
  instead of four copies of a local sort, and mark an assisted finish with a
  `solver` tag.

## [0.3.0] — 2026-12-30

### Added

- **In-app Manager state and version switch**: the server now exposes
  `GET /api/manager` (app version, manager home, stable data dir, versions dir,
  installed tags, active tag, `data_safe`) and `POST /api/manager/use`
  (`{ "tag": "v0.3.0" }`). Switching is owner-only, validates the tag as a safe
  path component (rejecting `..`, separators and blank names), answers `404`
  for a tag that is not installed, writes `current.json` atomically and never
  touches the user data directory. Added
  `manager_endpoints_report_state_and_guard_switches` covering public status,
  guest refusal (`403`), traversal tags (`400`), missing tag (`404`) and an
  owner switch.
- **Manager page wired to the live state**: `#/manager` loads `/api/manager`,
  shows the active manager version and installed count, marks each release as
  berjalan / aktif di manager / terpasang / tersedia, and offers a one-click
  **Jadikan aktif** button for installed versions that calls
  `POST /api/manager/use` and refreshes the status chips.
- Shared `rubhysant_server::manager` module now backs both the CLI
  (`rubhysant manager status|versions|install|use`) and the HTTP API, so the
  two cannot drift apart. One `valid_tag` rule is used by the endpoint and by
  `manager install` / `manager use`, which also now requires the target to be a
  directory (not any existing path).

### Fixed

- **Ghost rooms in the Arena**: rooms nobody can play any more are now pruned
  from the live list and from `universe.json` instead of piling up forever.
  `prune_stale_rooms` drops (a) a room with no human member left (a lobby whose
  host walked out, leaving only simulated Archivists, or a race abandoned
  mid-run), (b) a waiting or finished room idle past `ROOM_IDLE_TTL` (2 h, quiet
  measured from creation, race start and last chat message) and (c) a race
  abandoned past `ROOM_RACING_TTL` (6 h). Pruning runs on `GET /api/rooms`,
  room creation, quick match, joining by id and joining by code, so a stale
  lobby can no longer swallow a quick match or a code join.
- Verified on the live universe: the 30-hour-old `room_daily` lobby that had
  been listed in the Arena since yesterday was removed on the first listing and
  gone from `universe.json`. Added `stale_and_ghost_rooms_are_pruned_from_arena`
  and `room_with_only_simulated_members_is_pruned`.

### Verification

- `cargo test -p rubhysant-server` (23 tests, incl.
  `manager_endpoints_report_state_and_guard_switches` and
  `manager::tests::tag_must_be_a_safe_path_component`),
  `cargo test -p rubhysant-core` (23 tests), release build,
  `node --check web/js/pages/manager.js`, `scripts/smoke-ui.mjs --routes manager`
  (Manager route loads `/api/manager` with no page errors) and the 11-route +
  room-flow smoke.
- Note: the previous cycle committed this changelog entry (48568cf) before the
  manager code was committed, and the guards it described (owner `403`, `..`
  rejected as `400`) were not actually implemented. This cycle implements them
  and covers them with tests, so the released text now matches the code.

## [0.2.1] — 2026-12-30

### Fixed

- **Room chat membership**: `POST /api/rooms/{id}/chat` now rejects
  non-members with `403`, matching ready/progress/finish, while an unknown room
  still answers `404`; added `room_chat_requires_membership` and
  `room_chat_unknown_room_is_not_found`.
- **Room session time trust**: finishing a race through
  `POST /api/sessions/{id}/complete` now clamps the reported `elapsed_ms` to the
  server-side elapsed time since the room started, matching `room_finish`;
  added `room_session_complete_clamps_time_to_server_elapsed`.
- **Solo time trust**: the same server-clock rule now covers every non-room
  completion (free, daily, trial, event, expedition): the reported `elapsed_ms`
  is capped at the seconds the server has seen since the session was created, so
  a crafted request can no longer park a 1 ms personal best or leaderboard row;
  added `session_complete_clamps_solo_time_to_server_elapsed`.

### Verification

- `cargo test -p rubhysant-server` (19 tests), `cargo test -p rubhysant-core`
  (23 tests), release build, `scripts/smoke-ui.mjs` 11 routes + room flow.

## [0.2.0] — 2026-12-29

### Added

- **Manager / launcher** inside the single app (`#/manager`): release version
  picker backed by `web/releases.json` and the GitHub releases API, sha256
  verification, active-version switch, stable user data directory, live 3D
  preview of every main route and an in-app documentation reader.
- **CLI `rubhysant manager`**: `status`, `versions`, `install <tag>` and
  `use <tag>` — downloads the Linux/Windows archive, verifies sha256 against
  `SHA256SUMS-packages`, installs into a versions directory and switches the
  active pointer without touching user data.
- **Stable data directory**: `serve` and `desktop` default to
  `$RUBHYSANT_DATA_DIR` or the per-user data dir (`~/.local/share/rubhysant/data`
  on Linux, `%APPDATA%\rubhysant\data` on Windows) so reinstalling or switching
  versions never touches `universe.json`.
- **Universe schema versioning**: `UniverseState.schema_version` (current `2`)
  with a backup (`universe.json.bak-v<old>`) written before migrating older
  files.
- **Official server compatibility endpoint**: `GET /api/version` returns the app
  version, API/protocol version, minimum client, schema version and data dir;
  `GET /api/docs` and `GET /api/docs/{name}` serve the embedded README,
  CHANGELOG and `docs/*.md` for the in-app reader.
- **Release workflow** (`.github/workflows/release.yml`): matrix build on
  `ubuntu-latest` and `windows-latest` producing
  `rubhysant-v<tag>-linux-x86_64.tar.gz` and
  `rubhysant-v<tag>-windows-x86_64.zip` with binary, web bundle, README and
  `SHA256SUMS.txt`, attached to the GitHub Release with `SHA256SUMS-packages`.

### Changed

- Web client navigation and command palette include the Manager page.
- Release notes and README document the manager, data safety and release
  archives.

### Verification

- `cargo test -p rubhysant-core` (23 tests), `cargo test -p rubhysant-server`
  (new version/docs/migration tests), `cargo build --release -p rubhysant-cli`,
  `node scripts/smoke-ui.mjs` (all main routes + room flow + manager route).

## [0.1.0] — 2026-12-29

### Added

- First tagged release: 34 worlds from 2D to 10D, N-dimensional engine with
  scramblers, notation, solvers and group telemetry, WASM core, WebGL2 web
  client, self-hosted universe server (HTTP + WebSocket), desktop shell, CLI
  (`serve`, `desktop`, `catalog`, `scramble`, `solve`, `bench`,
  `export-fixtures`) and the perpetual feedback loop.
- Release assets: Linux binary, pinned `rubhysant_core.wasm`, web bundle,
  `SHA256SUMS`, plus Linux `.tar.gz` and Windows `.zip` application archives.

[0.4.0]: docs/RELEASE-v0.4.0.md
[0.3.0]: docs/RELEASE-v0.3.0.md
[0.2.1]: docs/RELEASE-v0.2.1.md
[0.2.0]: docs/RELEASE-v0.2.0.md
[0.1.0]: docs/RELEASE-v0.1.0.md
