//! Core N-dimensional twisty puzzle model.
//!
//! A puzzle is a finite set of *sticker positions*. A state is a permutation
//! `state[i] = home sticker currently sitting at position i`. A move is a
//! permutation of positions; applying a move maps `new[perm[i]] = old[i]`.
//!
//! Three families share this model:
//! * `Mosaic`   – 2D grid with 2×2 block rotations (plane, torus or Klein bottle)
//! * `Hypercube`– D-dimensional cube/cuboid with slice rotations
//! * `Torus`    – D-dimensional periodic grid with wrap-around slice rotations

use serde::{Deserialize, Serialize};

pub const AXIS_LETTERS: [char; 10] = ['X', 'Y', 'Z', 'W', 'V', 'U', 'T', 'S', 'P', 'Q'];

pub fn axis_letter(a: usize) -> char {
    AXIS_LETTERS.get(a).copied().unwrap_or('?')
}

pub fn axis_from_letter(c: char) -> Option<u8> {
    AXIS_LETTERS.iter().position(|&x| x == c).map(|i| i as u8)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MosaicTopology {
    Plane,
    Torus,
    Klein,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "family", rename_all = "snake_case")]
pub enum PuzzleKind {
    Mosaic { size: u16, topology: MosaicTopology },
    Hypercube { dims: Vec<u16> },
    Torus { dim: u8, size: u16 },
}

#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Move {
    Slice {
        plane: [u8; 2],
        dir: i8,
        #[serde(default)]
        fixed: Vec<(u8, u16)>,
    },
    Block {
        x: u16,
        y: u16,
        dir: i8,
    },
}

impl Move {
    pub fn inverse(&self) -> Move {
        match self {
            Move::Slice { plane, dir, fixed } => Move::Slice {
                plane: *plane,
                dir: -dir,
                fixed: fixed.clone(),
            },
            Move::Block { x, y, dir } => Move::Block {
                x: *x,
                y: *y,
                dir: -dir,
            },
        }
    }
}

#[derive(Clone, Debug)]
pub struct Puzzle {
    pub kind: PuzzleKind,
    pub dim: usize,
    pub sticker_count: usize,
    /// Coordinates of every sticker position (length `dim`; for Mosaic `[x, y]`).
    pub coords: Vec<Vec<u16>>,
    /// Normal axis of every sticker position (0 for Mosaic).
    pub axis: Vec<u8>,
    /// Normal side of every sticker position: 0 = low, 1 = high (0 for Mosaic).
    pub side: Vec<u8>,
    /// Side lengths per axis (for Mosaic: `[n, n]`; for Torus: `[n; dim]`).
    pub dims: Vec<usize>,
    /// Sticker block offsets per axis (Hypercube only).
    pub offsets: Vec<usize>,
    /// Number of stickers per facet on each axis (Hypercube only).
    pub axis_cells: Vec<usize>,
    /// Torus size (0 otherwise).
    pub size: usize,
    /// Mosaic size (0 otherwise).
    pub mosaic_size: usize,
    pub topology: MosaicTopology,
}

impl Puzzle {
    pub fn new(kind: PuzzleKind) -> Result<Self, String> {
        match &kind {
            PuzzleKind::Mosaic { size, topology } => {
                let n = *size as usize;
                let topology = *topology;
                if !(2..=12).contains(&n) {
                    return Err("ukuran mosaik harus 2..12".into());
                }
                let mut coords = Vec::with_capacity(n * n);
                for y in 0..n {
                    for x in 0..n {
                        coords.push(vec![x as u16, y as u16]);
                    }
                }
                let count = coords.len();
                Ok(Puzzle {
                    kind,
                    dim: 2,
                    sticker_count: count,
                    coords,
                    axis: vec![0; count],
                    side: vec![0; count],
                    dims: vec![n, n],
                    offsets: vec![],
                    axis_cells: vec![],
                    size: n,
                    mosaic_size: n,
                    topology,
                })
            }
            PuzzleKind::Hypercube { dims } => {
                let d = dims.len();
                if !(2..=10).contains(&d) {
                    return Err("dimensi harus 2..10".into());
                }
                let dims: Vec<usize> = dims.iter().map(|&x| x as usize).collect();
                if dims.iter().any(|&x| !(2..=12).contains(&x)) {
                    return Err("panjang sisi harus 2..12".into());
                }
                let mut axis_cells = Vec::with_capacity(d);
                for (a, _) in dims.iter().enumerate().take(d) {
                    let mut p = 1usize;
                    for (j, &dj) in dims.iter().enumerate() {
                        if j != a {
                            p *= dj;
                        }
                    }
                    axis_cells.push(p);
                }
                let mut offsets = Vec::with_capacity(d);
                let mut off = 0usize;
                for cell in axis_cells.iter().take(d) {
                    offsets.push(off);
                    off += 2 * cell;
                }
                let total = off;
                if total > 120_000 {
                    return Err("puzzle terlalu besar untuk dirender".into());
                }
                let mut coords = Vec::with_capacity(total);
                let mut axis = Vec::with_capacity(total);
                let mut side = Vec::with_capacity(total);
                for a in 0..d {
                    let others: Vec<usize> = (0..d).filter(|&j| j != a).collect();
                    let mut strides = Vec::with_capacity(others.len());
                    let mut s = 1usize;
                    for &o in &others {
                        strides.push(s);
                        s *= dims[o];
                    }
                    for sd in 0..2u8 {
                        for cell in 0..axis_cells[a] {
                            let mut c = vec![0u16; d];
                            for (j, &o) in others.iter().enumerate() {
                                c[o] = ((cell / strides[j]) % dims[o]) as u16;
                            }
                            c[a] = (sd as usize * (dims[a] - 1)) as u16;
                            coords.push(c);
                            axis.push(a as u8);
                            side.push(sd);
                        }
                    }
                }
                Ok(Puzzle {
                    kind,
                    dim: d,
                    sticker_count: total,
                    coords,
                    axis,
                    side,
                    dims,
                    offsets,
                    axis_cells,
                    size: 0,
                    mosaic_size: 0,
                    topology: MosaicTopology::Plane,
                })
            }
            PuzzleKind::Torus { dim, size } => {
                let d = *dim as usize;
                let n = *size as usize;
                if !(2..=8).contains(&d) {
                    return Err("dimensi torus harus 2..8".into());
                }
                if !(2..=8).contains(&n) {
                    return Err("ukuran torus harus 2..8".into());
                }
                let cubies = n.pow(d as u32);
                let total = 2 * d * cubies;
                if total > 120_000 {
                    return Err("puzzle terlalu besar untuk dirender".into());
                }
                let mut coords = Vec::with_capacity(total);
                let mut axis = Vec::with_capacity(total);
                let mut side = Vec::with_capacity(total);
                for cubie in 0..cubies {
                    let mut c = vec![0u16; d];
                    let mut rem = cubie;
                    for cj in c.iter_mut() {
                        *cj = (rem % n) as u16;
                        rem /= n;
                    }
                    for a in 0..d {
                        for sd in 0..2u8 {
                            coords.push(c.clone());
                            axis.push(a as u8);
                            side.push(sd);
                        }
                    }
                }
                Ok(Puzzle {
                    kind,
                    dim: d,
                    sticker_count: total,
                    coords,
                    axis,
                    side,
                    dims: vec![n; d],
                    offsets: vec![],
                    axis_cells: vec![],
                    size: n,
                    mosaic_size: 0,
                    topology: MosaicTopology::Torus,
                })
            }
        }
    }

    pub fn is_mosaic(&self) -> bool {
        matches!(self.kind, PuzzleKind::Mosaic { .. })
    }

    pub fn is_torus(&self) -> bool {
        matches!(self.kind, PuzzleKind::Torus { .. })
    }

    pub fn is_uniform_cube(&self) -> bool {
        matches!(self.kind, PuzzleKind::Hypercube { .. })
            && self.dims.len() == 3
            && self.dims.iter().all(|&d| d == self.dims[0])
    }

    pub fn cube_size(&self) -> Option<usize> {
        if self.is_uniform_cube() {
            Some(self.dims[0])
        } else {
            None
        }
    }

    /// Sticker index for a given normal `(axis, side)` and position coordinates.
    pub fn index_of(&self, axis: u8, side: u8, coords: &[u16]) -> usize {
        match &self.kind {
            PuzzleKind::Mosaic { size, .. } => {
                let n = *size as usize;
                coords[1] as usize * n + coords[0] as usize
            }
            PuzzleKind::Hypercube { dims } => {
                let d = dims.len();
                let a = axis as usize;
                let mut cell = 0usize;
                let mut stride = 1usize;
                for o in 0..d {
                    if o != a {
                        cell += coords[o] as usize * stride;
                        stride *= dims[o] as usize;
                    }
                }
                self.offsets[a] + side as usize * self.axis_cells[a] + cell
            }
            PuzzleKind::Torus { dim, size } => {
                let d = *dim as usize;
                let n = *size as usize;
                let mut cubie = 0usize;
                let mut stride = 1usize;
                for &coord in coords.iter().take(d) {
                    cubie += coord as usize * stride;
                    stride *= n;
                }
                (cubie * d + axis as usize) * 2 + side as usize
            }
        }
    }

    /// Permutation of a move: `perm[i]` is the destination position of the
    /// sticker currently at position `i`.
    pub fn permutation(&self, mv: &Move) -> Result<Vec<u32>, String> {
        let n = self.sticker_count;
        let mut perm: Vec<u32> = (0..n as u32).collect();
        match mv {
            Move::Block { x, y, dir } => {
                if !self.is_mosaic() {
                    return Err("gerakan blok hanya berlaku untuk mosaik".into());
                }
                if *dir != 1 && *dir != -1 {
                    return Err("arah gerakan tidak valid".into());
                }
                let n = self.mosaic_size as i32;
                let (x, y) = (*x as i32, *y as i32);
                match self.topology {
                    MosaicTopology::Plane => {
                        if x < 0 || y < 0 || x + 1 >= n || y + 1 >= n {
                            return Err("blok di luar papan".into());
                        }
                    }
                    _ => {
                        if x < 0 || x >= n || y < 0 || y >= n {
                            return Err("blok di luar papan".into());
                        }
                    }
                }
                let norm = |mut xx: i32, mut yy: i32| -> (i32, i32) {
                    match self.topology {
                        MosaicTopology::Plane => (xx, yy),
                        MosaicTopology::Torus => (xx.rem_euclid(n), yy.rem_euclid(n)),
                        MosaicTopology::Klein => {
                            while yy < 0 {
                                yy += n;
                                xx = n - 1 - xx;
                            }
                            while yy >= n {
                                yy -= n;
                                xx = n - 1 - xx;
                            }
                            (xx.rem_euclid(n), yy)
                        }
                    }
                };
                let cells = [norm(x, y), norm(x + 1, y), norm(x + 1, y + 1), norm(x, y + 1)];
                let idx = |(cx, cy): (i32, i32)| (cy as usize) * (n as usize) + cx as usize;
                for k in 0..4 {
                    let src = idx(cells[k]);
                    let dst = idx(cells[(k + if *dir == 1 { 1 } else { 3 }) % 4]);
                    perm[src] = dst as u32;
                }
            }
            Move::Slice { plane, dir, fixed } => {
                if *dir != 1 && *dir != -1 {
                    return Err("arah gerakan tidak valid".into());
                }
                let (b, c) = (plane[0] as usize, plane[1] as usize);
                if b >= self.dim || c >= self.dim || b >= c {
                    return Err("bidang rotasi tidak valid".into());
                }
                match &self.kind {
                    PuzzleKind::Mosaic { .. } => {
                        return Err("gerakan slice tidak berlaku untuk mosaik".into())
                    }
                    PuzzleKind::Hypercube { dims } => {
                        if dims[b] != dims[c] {
                            return Err("bidang rotasi tidak persegi pada kuboid ini".into());
                        }
                        let mut seen = vec![false; self.dim];
                        for &(a, v) in fixed {
                            let a = a as usize;
                            if a >= self.dim || a == b || a == c {
                                return Err("sumbu tetap tidak valid".into());
                            }
                            if v >= dims[a] {
                                return Err("nilai sumbu tetap di luar batas".into());
                            }
                            if seen[a] {
                                return Err("sumbu tetap ganda".into());
                            }
                            seen[a] = true;
                        }
                        let nb = dims[b] as i32;
                        let nc = dims[c] as i32;
                        let skip_centers = self.dim == 3
                            && dims.iter().all(|&d| d == 3)
                            && fixed.len() == 1
                            && fixed[0].1 == 1;
                        for (i, p) in self.coords.iter().enumerate().take(n) {
                            let mut ok = true;
                            for &(a, v) in fixed {
                                if p[a as usize] != v {
                                    ok = false;
                                    break;
                                }
                            }
                            if !ok {
                                continue;
                            }
                            if skip_centers {
                                let ax = self.axis[i] as usize;
                                if (0..self.dim).all(|j| j == ax || p[j] == 1) {
                                    continue;
                                }
                            }
                            let mut q = p.clone();
                            let u = 2 * p[b] as i32 - (nb - 1);
                            let v = 2 * p[c] as i32 - (nc - 1);
                            let (u2, v2) = if *dir == 1 { (-v, u) } else { (v, -u) };
                            q[b] = ((u2 + (nb - 1)) / 2) as u16;
                            q[c] = ((v2 + (nc - 1)) / 2) as u16;
                            let (na, ns) = rotate_normal(self.axis[i], self.side[i], b, c, *dir);
                            perm[i] = self.index_of(na, ns, &q) as u32;
                        }
                    }
                    PuzzleKind::Torus { dim, size } => {
                        let d = *dim as usize;
                        let nn = *size as i32;
                        let mut seen = vec![false; d];
                        for &(a, v) in fixed {
                            let a = a as usize;
                            if a >= d || a == b || a == c {
                                return Err("sumbu tetap tidak valid".into());
                            }
                            if v as usize >= *size as usize {
                                return Err("nilai sumbu tetap di luar batas".into());
                            }
                            if seen[a] {
                                return Err("sumbu tetap ganda".into());
                            }
                            seen[a] = true;
                        }
                        for (i, p) in self.coords.iter().enumerate().take(n) {
                            let mut ok = true;
                            for &(a, v) in fixed {
                                if p[a as usize] != v {
                                    ok = false;
                                    break;
                                }
                            }
                            if !ok {
                                continue;
                            }
                            let mut q = p.clone();
                            let u = 2 * p[b] as i32 - (nn - 1);
                            let v = 2 * p[c] as i32 - (nn - 1);
                            let (u2, v2) = if *dir == 1 { (-v, u) } else { (v, -u) };
                            q[b] = (((u2 + (nn - 1)) / 2).rem_euclid(nn)) as u16;
                            q[c] = (((v2 + (nn - 1)) / 2).rem_euclid(nn)) as u16;
                            let (na, ns) = rotate_normal(self.axis[i], self.side[i], b, c, *dir);
                            perm[i] = self.index_of(na, ns, &q) as u32;
                        }
                    }
                }
            }
        }
        Ok(perm)
    }

    pub fn apply_move(&self, state: &mut [u32], mv: &Move) -> Result<(), String> {
        let perm = self.permutation(mv)?;
        apply_perm(state, &perm);
        Ok(())
    }

    pub fn solved_state(&self) -> Vec<u32> {
        (0..self.sticker_count as u32).collect()
    }
}

/// Rotate a face normal `(axis, side)` in the plane `(b, c)`.
pub fn rotate_normal(axis: u8, side: u8, b: usize, c: usize, dir: i8) -> (u8, u8) {
    let sign = if side == 1 { 1i8 } else { -1i8 };
    let a = axis as usize;
    let (na, nsign) = if a == b {
        (c as u8, if dir == 1 { sign } else { -sign })
    } else if a == c {
        (b as u8, if dir == 1 { -sign } else { sign })
    } else {
        (axis, sign)
    };
    (na, if nsign > 0 { 1 } else { 0 })
}

/// Apply a permutation: `new[perm[i]] = old[i]`.
pub fn apply_perm(state: &mut [u32], perm: &[u32]) {
    let n = state.len();
    let mut new = vec![0u32; n];
    for i in 0..n {
        new[perm[i] as usize] = state[i];
    }
    state.copy_from_slice(&new);
}

pub fn inverse_perm(perm: &[u32]) -> Vec<u32> {
    let mut inv = vec![0u32; perm.len()];
    for (i, &p) in perm.iter().enumerate() {
        inv[p as usize] = i as u32;
    }
    inv
}

pub fn is_solved(state: &[u32]) -> bool {
    state.iter().enumerate().all(|(i, &s)| s as usize == i)
}

pub fn state_hash(state: &[u32]) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for &v in state {
        for b in v.to_le_bytes() {
            h ^= b as u64;
            h = h.wrapping_mul(0x0000_0100_0000_01b3);
        }
    }
    h
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cube3() -> Puzzle {
        Puzzle::new(PuzzleKind::Hypercube { dims: vec![3, 3, 3] }).unwrap()
    }

    #[test]
    fn sticker_counts() {
        assert_eq!(cube3().sticker_count, 54);
        let t4 = Puzzle::new(PuzzleKind::Hypercube { dims: vec![2, 2, 2, 2] }).unwrap();
        assert_eq!(t4.sticker_count, 64);
        let t5 = Puzzle::new(PuzzleKind::Hypercube { dims: vec![3, 3, 3, 3, 3] }).unwrap();
        assert_eq!(t5.sticker_count, 810);
        let tor = Puzzle::new(PuzzleKind::Torus { dim: 3, size: 3 }).unwrap();
        assert_eq!(tor.sticker_count, 162);
        let mos = Puzzle::new(PuzzleKind::Mosaic { size: 3, topology: MosaicTopology::Plane }).unwrap();
        assert_eq!(mos.sticker_count, 9);
    }

    #[test]
    fn moves_are_permutations_and_invert() {
        let p = cube3();
        let mv = Move::Slice { plane: [0, 1], dir: -1, fixed: vec![(2, 2)] };
        let perm = p.permutation(&mv).unwrap();
        let mut seen = vec![false; p.sticker_count];
        for &d in &perm {
            assert!(!seen[d as usize]);
            seen[d as usize] = true;
        }
        let mut s = p.solved_state();
        p.apply_move(&mut s, &mv).unwrap();
        assert!(!is_solved(&s));
        p.apply_move(&mut s, &mv.inverse()).unwrap();
        assert!(is_solved(&s));
        let mut s2 = p.solved_state();
        for _ in 0..4 {
            p.apply_move(&mut s2, &mv).unwrap();
        }
        assert!(is_solved(&s2));
    }

    #[test]
    fn f_move_cycles_expected_stickers() {
        let p = cube3();
        let f = Move::Slice { plane: [0, 1], dir: -1, fixed: vec![(2, 2)] };
        let perm = p.permutation(&f).unwrap();
        let src = p.index_of(1, 1, &[0, 2, 2]);
        let dst = p.index_of(0, 1, &[2, 2, 2]);
        assert_eq!(perm[src] as usize, dst);
    }

    #[test]
    fn torus_wraps() {
        let p = Puzzle::new(PuzzleKind::Torus { dim: 3, size: 3 }).unwrap();
        let mv = Move::Slice { plane: [0, 1], dir: 1, fixed: vec![(2, 0)] };
        let perm = p.permutation(&mv).unwrap();
        let src = p.index_of(2, 1, &[0, 0, 0]);
        let dst = p.index_of(2, 1, &[2, 0, 0]);
        assert_eq!(perm[src] as usize, dst);
    }

    #[test]
    fn mosaic_klein_wraps() {
        let p = Puzzle::new(PuzzleKind::Mosaic { size: 3, topology: MosaicTopology::Klein }).unwrap();
        let mv = Move::Block { x: 2, y: 2, dir: 1 };
        let perm = p.permutation(&mv).unwrap();
        // cells: (2,2) -> (0,2) -> (2,0) -> (0,0) -> (2,2)
        assert_eq!(perm[2 * 3 + 2] as usize, 2 * 3 + 0);
        assert_eq!(perm[2 * 3 + 0] as usize, 0 * 3 + 2);
        assert_eq!(perm[0 * 3 + 2] as usize, 0);
        assert_eq!(perm[0] as usize, 2 * 3 + 2);
    }

    #[test]
    fn catalog_scrambles_round_trip() {
        for def in crate::catalog::catalog() {
            let p = Puzzle::new(def.kind.clone()).unwrap();
            let scramble = crate::scramble::scramble_tokens(&p, 8, 4242);
            assert!(!scramble.is_empty(), "{} has no scramble tokens", def.id);
            let mut s = p.solved_state();
            let mut applied = Vec::new();
            for tok in &scramble {
                let moves = crate::notation::parse_token(&p, tok)
                    .unwrap_or_else(|e| panic!("{} token {}: {}", def.id, tok, e));
                for mv in moves {
                    p.apply_move(&mut s, &mv).unwrap();
                    applied.push(mv);
                }
            }
            for mv in applied.iter().rev() {
                p.apply_move(&mut s, &mv.inverse()).unwrap();
            }
            assert!(is_solved(&s), "{} scramble did not round-trip to solved", def.id);
        }
    }
}
