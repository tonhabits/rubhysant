//! Built-in solvers.
//!
//! * 3×3 Mosaic (plane / torus / Klein): exact BFS over the 9! state space.
//! * 2×2×2 and 3×3×3 cubes: two-phase solver with embedded pruning tables.
//!
//! Other puzzles are intentionally left to the explorer — the Codex explains
//! why higher-dimensional solving is a research frontier.

use crate::notation::{canonical_token, parse_token};
use crate::puzzle::{apply_perm, is_solved, Move, MosaicTopology, Puzzle, PuzzleKind};
use std::collections::{HashMap, VecDeque};
use std::sync::{Arc, Mutex, OnceLock};
use wasm_rubiks_solver::{CubeState, DominoSolver};

const FACT: [u32; 10] = [1, 1, 2, 6, 24, 120, 720, 5040, 40320, 362880];

fn lehmer_encode(p: &[u32]) -> u32 {
    let n = p.len();
    let mut code = 0u32;
    for i in 0..n {
        let mut c = 0u32;
        for j in (i + 1)..n {
            if p[j] < p[i] {
                c += 1;
            }
        }
        code = code * (n - i) as u32 + c;
    }
    code
}

fn lehmer_decode(mut code: u32, n: usize) -> Vec<u32> {
    let mut digits = vec![0u32; n];
    for i in (0..n).rev() {
        let base = (n - i) as u32;
        digits[i] = code % base;
        code /= base;
    }
    let mut avail: Vec<u32> = (0..n as u32).collect();
    let mut out = Vec::with_capacity(n);
    for &d in &digits {
        out.push(avail.remove(d as usize));
    }
    out
}

struct MosaicTable {
    dist: Vec<u16>,
    best: Vec<u8>,
    moves: Vec<Move>,
}

fn mosaic_moves(topology: MosaicTopology) -> Vec<Move> {
    let n = 3u16;
    let lim = match topology {
        MosaicTopology::Plane => n - 1,
        _ => n,
    };
    let mut out = Vec::new();
    for y in 0..lim {
        for x in 0..lim {
            for dir in [1i8, -1] {
                out.push(Move::Block { x, y, dir });
            }
        }
    }
    out
}

fn build_mosaic_table(topology: MosaicTopology) -> MosaicTable {
    let puzzle = Puzzle::new(PuzzleKind::Mosaic { size: 3, topology }).expect("mosaic 3");
    let moves = mosaic_moves(topology);
    let perms: Vec<Vec<u32>> = moves.iter().map(|m| puzzle.permutation(m).unwrap()).collect();
    let total = FACT[9] as usize;
    let mut dist = vec![u16::MAX; total];
    let mut best = vec![u8::MAX; total];
    let mut queue = VecDeque::with_capacity(total);
    dist[0] = 0;
    queue.push_back(0u32);
    let mut state = vec![0u32; 9];
    let mut next = vec![0u32; 9];
    while let Some(code) = queue.pop_front() {
        let d = dist[code as usize];
        let cur = lehmer_decode(code, 9);
        for (mi, perm) in perms.iter().enumerate() {
            for i in 0..9 {
                next[perm[i] as usize] = cur[i];
            }
            let nc = lehmer_encode(&next);
            if dist[nc as usize] == u16::MAX {
                dist[nc as usize] = d + 1;
                best[nc as usize] = mi as u8;
                queue.push_back(nc);
            }
        }
    }
    let _ = &mut state;
    MosaicTable { dist, best, moves }
}

fn mosaic_table(topology: MosaicTopology) -> Arc<MosaicTable> {
    static TABLES: OnceLock<Mutex<HashMap<u8, Arc<MosaicTable>>>> = OnceLock::new();
    let key = match topology {
        MosaicTopology::Plane => 0u8,
        MosaicTopology::Torus => 1,
        MosaicTopology::Klein => 2,
    };
    let map = TABLES.get_or_init(|| Mutex::new(HashMap::new()));
    let mut guard = map.lock().unwrap();
    if let Some(t) = guard.get(&key) {
        return t.clone();
    }
    let table = Arc::new(build_mosaic_table(topology));
    guard.insert(key, table.clone());
    table
}

fn solve_mosaic3(puzzle: &Puzzle, state: &[u32]) -> Result<Vec<String>, String> {
    let table = mosaic_table(puzzle.topology);
    let mut cur = state.to_vec();
    let mut code = lehmer_encode(&cur);
    if table.dist[code as usize] == u16::MAX {
        return Err("state mosaik tidak dapat dijangkau dari keadaan terpecahkan".into());
    }
    let mut out = Vec::new();
    let mut guard = 0;
    while code != 0 && guard < 100 {
        guard += 1;
        let mi = table.best[code as usize];
        if mi == u8::MAX {
            return Err("tabel solver mosaik tidak lengkap".into());
        }
        let mv = table.moves[mi as usize].inverse();
        puzzle.apply_move(&mut cur, &mv)?;
        out.push(canonical_token(&mv));
        code = lehmer_encode(&cur);
    }
    if !is_solved(&cur) {
        return Err("solver mosaik gagal mencapai keadaan terpecahkan".into());
    }
    Ok(out)
}

fn cube_solver() -> Option<&'static DominoSolver> {
    static SOLVER: OnceLock<Option<DominoSolver>> = OnceLock::new();
    SOLVER
        .get_or_init(|| DominoSolver::try_from_bytes(include_bytes!("../assets/pruning_tables.bin")))
        .as_ref()
}

fn face_letter(axis: u8, side: u8) -> Option<char> {
    match (axis, side) {
        (1, 1) => Some('U'),
        (0, 1) => Some('R'),
        (2, 1) => Some('F'),
        (1, 0) => Some('D'),
        (0, 0) => Some('L'),
        (2, 0) => Some('B'),
        _ => None,
    }
}

/// Convert a 2×2×2 or 3×3×3 state into the standard U-R-F-D-L-B facelet string.
pub fn facelet_string(puzzle: &Puzzle, state: &[u32]) -> Result<String, String> {
    let n = puzzle.cube_size().ok_or("bukan kubus seragam")?;
    if n != 2 && n != 3 {
        return Err("konversi facelet hanya untuk 2×2×2 dan 3×3×3".into());
    }
    let faces: [(u8, u8, char); 6] = [
        (1, 1, 'U'),
        (0, 1, 'R'),
        (2, 1, 'F'),
        (1, 0, 'D'),
        (0, 0, 'L'),
        (2, 0, 'B'),
    ];
    let mut out = String::with_capacity(54);
    for (fa, fs, fl) in faces {
        for r in 0..3usize {
            for c in 0..3usize {
                if n == 2 && (r == 1 || c == 1) {
                    out.push(fl);
                    continue;
                }
                let (row, col) = if n == 2 { (r / 2, c / 2) } else { (r, c) };
                let (x, y, z) = match (fa, fs) {
                    (1, 1) => (col, n - 1, row),
                    (0, 1) => (n - 1, n - 1 - row, n - 1 - col),
                    (2, 1) => (col, n - 1 - row, n - 1),
                    (1, 0) => (col, 0, n - 1 - row),
                    (0, 0) => (0, n - 1 - row, col),
                    (2, 0) => (n - 1 - col, n - 1 - row, 0),
                    _ => unreachable!(),
                };
                let idx = puzzle.index_of(fa, fs, &[x as u16, y as u16, z as u16]);
                let home = state[idx] as usize;
                let letter = face_letter(puzzle.axis[home], puzzle.side[home])
                    .ok_or("stiker tidak berada di wajah luar")?;
                out.push(letter);
            }
        }
    }
    Ok(out)
}

fn solve_cube(puzzle: &Puzzle, state: &[u32]) -> Result<Vec<String>, String> {
    let facelets = facelet_string(puzzle, state)?;
    let cube = match CubeState::from_facelets(&facelets) {
        Ok(c) => c,
        Err(e) => {
            // A 2×2×2 can have an odd corner permutation (there are no edges to
            // constrain parity). Embed it into a 3×3×3 with one edge swap so the
            // two-phase solver accepts it; the corner moves still solve the 2×2.
            if puzzle.cube_size() == Some(2) {
                let mut chars: Vec<char> = facelets.chars().collect();
                chars.swap(19, 10);
                let alt: String = chars.into_iter().collect();
                CubeState::from_facelets(&alt).map_err(|_| e)?
            } else {
                return Err(e);
            }
        }
    };
    if cube.is_solved() {
        return Ok(Vec::new());
    }
    let solver = cube_solver().ok_or("tabel solver 3×3 gagal dimuat")?;
    let sol = solver.solve(&cube).ok_or("solver tidak menemukan solusi")?;
    let tokens: Vec<String> = sol.iter().map(|m| m.to_str().to_string()).collect();
    // Safety check: replay the solution on our own engine.
    let mut check = state.to_vec();
    for t in &tokens {
        for mv in parse_token(puzzle, t)? {
            puzzle.apply_move(&mut check, &mv)?;
        }
    }
    if !is_solved(&check) {
        return Err("verifikasi solusi gagal".into());
    }
    Ok(tokens)
}

/// Returns friendly tokens that solve `state`, or an error when no solver is
/// available for the puzzle.
pub fn solve_tokens(puzzle: &Puzzle, state: &[u32]) -> Result<Vec<String>, String> {
    if is_solved(state) {
        return Ok(Vec::new());
    }
    match &puzzle.kind {
        PuzzleKind::Mosaic { size: 3, .. } => solve_mosaic3(puzzle, state),
        PuzzleKind::Hypercube { .. } => {
            if let Some(n) = puzzle.cube_size() {
                if n == 2 || n == 3 {
                    return solve_cube(puzzle, state);
                }
            }
            Err("solver otomatis belum tersedia untuk puzzle ini — gunakan meditasi dimensional".into())
        }
        _ => Err("solver otomatis belum tersedia untuk puzzle ini — gunakan meditasi dimensional".into()),
    }
}

pub fn solver_available(puzzle: &Puzzle) -> bool {
    match &puzzle.kind {
        PuzzleKind::Mosaic { size: 3, .. } => true,
        PuzzleKind::Hypercube { .. } => matches!(puzzle.cube_size(), Some(2) | Some(3)),
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::scramble::scramble_moves;

    #[test]
    fn lehmer_roundtrip() {
        let p = vec![3u32, 0, 4, 1, 2];
        let c = lehmer_encode(&p);
        assert_eq!(lehmer_decode(c, 5), p);
    }

    #[test]
    fn solve_mosaic3_all_topologies() {
        for topo in [MosaicTopology::Plane, MosaicTopology::Torus, MosaicTopology::Klein] {
            let p = Puzzle::new(PuzzleKind::Mosaic { size: 3, topology: topo }).unwrap();
            for seed in 0..5u64 {
                let mut s = p.solved_state();
                for mv in scramble_moves(&p, 14, seed) {
                    p.apply_move(&mut s, &mv).unwrap();
                }
                let sol = solve_tokens(&p, &s).unwrap();
                for t in &sol {
                    for mv in parse_token(&p, t).unwrap() {
                        p.apply_move(&mut s, &mv).unwrap();
                    }
                }
                assert!(is_solved(&s), "mosaic {:?} seed {} unsolved", topo, seed);
            }
        }
    }

    #[test]
    fn solve_cube_2_and_3() {
        for n in [2usize, 3] {
            let p = Puzzle::new(PuzzleKind::Hypercube { dims: vec![n as u16; 3] }).unwrap();
            for seed in 0..3u64 {
                let mut s = p.solved_state();
                for mv in scramble_moves(&p, if n == 2 { 11 } else { 20 }, seed + 100) {
                    p.apply_move(&mut s, &mv).unwrap();
                }
                let sol = solve_tokens(&p, &s).unwrap();
                assert!(!sol.is_empty());
                for t in &sol {
                    for mv in parse_token(&p, t).unwrap() {
                        p.apply_move(&mut s, &mv).unwrap();
                    }
                }
                assert!(is_solved(&s), "cube {} seed {} unsolved", n, seed);
            }
        }
    }
}
