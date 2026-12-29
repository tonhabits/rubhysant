//! Group-theoretic telemetry: cycle decomposition, order, parity.

use crate::puzzle::{apply_perm, Move, Puzzle};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct GroupMetrics {
    pub stickers: usize,
    pub in_place: usize,
    pub cycles: usize,
    pub order: u64,
    pub parity: i32,
    pub max_cycle: usize,
}

pub fn cycle_lengths(perm: &[u32]) -> Vec<usize> {
    let n = perm.len();
    let mut seen = vec![false; n];
    let mut lengths = Vec::new();
    for i in 0..n {
        if seen[i] {
            continue;
        }
        let mut len = 0usize;
        let mut j = i;
        while !seen[j] {
            seen[j] = true;
            len += 1;
            let next = perm[j] as usize;
            if next >= n {
                break;
            }
            j = next;
        }
        lengths.push(len);
    }
    lengths
}

fn gcd(mut a: u64, mut b: u64) -> u64 {
    while b != 0 {
        let t = a % b;
        a = b;
        b = t;
    }
    a
}

pub fn lcm_capped(a: u64, b: u64) -> u64 {
    if a == 0 || b == 0 {
        return 0;
    }
    let g = gcd(a, b);
    let v = (a / g).saturating_mul(b);
    v.min(1_000_000_000_000_000_000)
}

pub fn permutation_order(perm: &[u32]) -> u64 {
    let mut order = 1u64;
    for len in cycle_lengths(perm) {
        order = lcm_capped(order, len as u64);
    }
    order
}

pub fn metrics(state: &[u32]) -> GroupMetrics {
    let n = state.len();
    let lengths = cycle_lengths(state);
    let cycles = lengths.len();
    let mut order = 1u64;
    let mut max_cycle = 0usize;
    for &l in &lengths {
        order = lcm_capped(order, l as u64);
        if l > max_cycle {
            max_cycle = l;
        }
    }
    let in_place = state.iter().enumerate().filter(|(i, &s)| s as usize == *i).count();
    let parity = if (n - cycles).is_multiple_of(2) { 1 } else { -1 };
    GroupMetrics { stickers: n, in_place, cycles, order, parity, max_cycle }
}

/// Order of the group element represented by a move sequence.
pub fn sequence_order(puzzle: &Puzzle, moves: &[Move]) -> u64 {
    let mut state = puzzle.solved_state();
    for mv in moves {
        if let Ok(perm) = puzzle.permutation(mv) {
            apply_perm(&mut state, &perm);
        }
    }
    permutation_order(&state)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::notation::parse_token;
    use crate::puzzle::PuzzleKind;

    #[test]
    fn sexy_move_has_order_six() {
        let p = Puzzle::new(PuzzleKind::Hypercube { dims: vec![3, 3, 3] }).unwrap();
        let mut all = Vec::new();
        for t in ["R", "U", "R'", "U'"] {
            all.extend(parse_token(&p, t).unwrap());
        }
        assert_eq!(sequence_order(&p, &all), 6);
    }

    #[test]
    fn r_move_order_four() {
        let p = Puzzle::new(PuzzleKind::Hypercube { dims: vec![3, 3, 3] }).unwrap();
        let r = parse_token(&p, "R").unwrap();
        assert_eq!(sequence_order(&p, &r), 4);
    }

    #[test]
    fn metrics_identity() {
        let s: Vec<u32> = (0..10).collect();
        let m = metrics(&s);
        assert_eq!(m.in_place, 10);
        assert_eq!(m.cycles, 10);
        assert_eq!(m.order, 1);
        assert_eq!(m.parity, 1);
    }
}
