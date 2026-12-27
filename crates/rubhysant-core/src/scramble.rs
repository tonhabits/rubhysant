//! Deterministic scramblers for every puzzle family.

use crate::notation::{canonical_token, label_for_move};
use crate::puzzle::{apply_perm, is_solved, Move, MosaicTopology, Puzzle, PuzzleKind};
use crate::rng::Rng;
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ScrambleMove {
    pub token: String,
    pub label: String,
    pub moves: Vec<Move>,
}

fn valid_planes(puzzle: &Puzzle) -> Vec<(u8, u8)> {
    let mut v = Vec::new();
    for b in 0..puzzle.dim {
        for c in (b + 1)..puzzle.dim {
            if puzzle.dims[b] == puzzle.dims[c] {
                v.push((b as u8, c as u8));
            }
        }
    }
    v
}

pub fn random_move(puzzle: &Puzzle, rng: &mut Rng) -> Option<Move> {
    match &puzzle.kind {
        PuzzleKind::Mosaic { size, topology } => {
            let n = *size as u64;
            let lim = match topology {
                MosaicTopology::Plane => n.saturating_sub(1),
                _ => n,
            };
            if lim == 0 {
                return None;
            }
            let x = rng.below(lim) as u16;
            let y = rng.below(lim) as u16;
            let dir = if rng.below(2) == 0 { 1 } else { -1 };
            Some(Move::Block { x, y, dir })
        }
        PuzzleKind::Hypercube { .. } => {
            let planes = valid_planes(puzzle);
            if planes.is_empty() {
                return None;
            }
            let (b, c) = planes[rng.below(planes.len() as u64) as usize];
            let others: Vec<u8> = (0..puzzle.dim as u8).filter(|&a| a != b && a != c).collect();
            if others.is_empty() {
                return None;
            }
            let a = others[rng.below(others.len() as u64) as usize];
            let dim = puzzle.dims[a as usize];
            let v = if puzzle.is_uniform_cube() && dim == 3 {
                if rng.below(2) == 0 { 0 } else { (dim - 1) as u16 }
            } else {
                rng.below(dim as u64) as u16
            };
            let dir = if rng.below(2) == 0 { 1 } else { -1 };
            Some(Move::Slice { plane: [b, c], dir, fixed: vec![(a, v)] })
        }
        PuzzleKind::Torus { dim, size } => {
            let d = *dim as usize;
            let n = *size as u64;
            let mut planes = Vec::new();
            for b in 0..d {
                for c in (b + 1)..d {
                    planes.push((b as u8, c as u8));
                }
            }
            let (b, c) = planes[rng.below(planes.len() as u64) as usize];
            let others: Vec<u8> = (0..d as u8).filter(|&a| a != b && a != c).collect();
            let a = others[rng.below(others.len() as u64) as usize];
            let v = rng.below(n) as u16;
            let dir = if rng.below(2) == 0 { 1 } else { -1 };
            Some(Move::Slice { plane: [b, c], dir, fixed: vec![(a, v)] })
        }
    }
}

fn same_layer(a: &Move, b: &Move) -> bool {
    match (a, b) {
        (
            Move::Slice { plane: p1, fixed: f1, .. },
            Move::Slice { plane: p2, fixed: f2, .. },
        ) => p1 == p2 && f1 == f2,
        (Move::Block { x: x1, y: y1, .. }, Move::Block { x: x2, y: y2, .. }) => x1 == x2 && y1 == y2,
        _ => false,
    }
}

fn same_plane(a: &Move, b: &Move) -> bool {
    match (a, b) {
        (Move::Slice { plane: p1, .. }, Move::Slice { plane: p2, .. }) => p1 == p2,
        _ => false,
    }
}

/// Generate `len` random moves, avoiding immediate cancellations and
/// consecutive turns of the same plane/layer.
pub fn scramble_moves(puzzle: &Puzzle, len: usize, seed: u64) -> Vec<Move> {
    let mut rng = Rng::new(seed);
    let mut out: Vec<Move> = Vec::with_capacity(len);
    let mut guard = 0usize;
    let max_guard = len.saturating_mul(40).max(200);
    while out.len() < len && guard < max_guard {
        guard += 1;
        let Some(mv) = random_move(puzzle, &mut rng) else {
            break;
        };
        if puzzle.permutation(&mv).is_err() {
            continue;
        }
        if let Some(prev) = out.last() {
            if *prev == mv || *prev == mv.inverse() || same_layer(prev, &mv) || same_plane(prev, &mv) {
                continue;
            }
        }
        out.push(mv);
    }
    // Never hand out a scramble that is already solved.
    let mut state = puzzle.solved_state();
    for mv in &out {
        if let Ok(perm) = puzzle.permutation(mv) {
            apply_perm(&mut state, &perm);
        }
    }
    if is_solved(&state) {
        if let Some(mv) = random_move(puzzle, &mut rng) {
            if out.last().map(|p| !same_layer(p, &mv)).unwrap_or(true) {
                out.push(mv);
            }
        }
    }
    out
}

pub fn scramble_defs(puzzle: &Puzzle, len: usize, seed: u64) -> Vec<ScrambleMove> {
    scramble_moves(puzzle, len, seed)
        .into_iter()
        .map(|mv| ScrambleMove {
            token: canonical_token(&mv),
            label: label_for_move(puzzle, &mv),
            moves: vec![mv],
        })
        .collect()
}

pub fn scramble_tokens(puzzle: &Puzzle, len: usize, seed: u64) -> Vec<String> {
    scramble_moves(puzzle, len, seed)
        .into_iter()
        .map(|mv| canonical_token(&mv))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::puzzle::PuzzleKind;

    #[test]
    fn deterministic_scrambles() {
        let p = Puzzle::new(PuzzleKind::Hypercube { dims: vec![3, 3, 3] }).unwrap();
        let a = scramble_tokens(&p, 20, 123);
        let b = scramble_tokens(&p, 20, 123);
        assert_eq!(a, b);
        assert_eq!(a.len(), 20);
        let c = scramble_tokens(&p, 20, 124);
        assert_ne!(a, c);
    }

    #[test]
    fn scramble_is_not_solved() {
        for (kind, len) in [
            (PuzzleKind::Hypercube { dims: vec![3, 3, 3] }, 20),
            (PuzzleKind::Hypercube { dims: vec![2, 2, 2, 2] }, 20),
            (PuzzleKind::Hypercube { dims: vec![2, 2, 2, 2, 2] }, 25),
            (PuzzleKind::Torus { dim: 3, size: 3 }, 28),
            (PuzzleKind::Mosaic { size: 3, topology: MosaicTopology::Klein }, 18),
        ] {
            let p = Puzzle::new(kind).unwrap();
            for seed in 0..10u64 {
                let moves = scramble_moves(&p, len, seed);
                assert!(!moves.is_empty());
                let mut s = p.solved_state();
                for mv in &moves {
                    p.apply_move(&mut s, mv).unwrap();
                }
                assert!(!is_solved(&s), "seed {} produced solved scramble", seed);
            }
        }
    }
}
