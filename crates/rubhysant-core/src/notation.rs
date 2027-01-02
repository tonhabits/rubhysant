//! Move notation: canonical tokens, human-friendly face/plane notation,
//! parsing and the generator palette used by the UI.

use crate::puzzle::{axis_from_letter, axis_letter, Move, Puzzle};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct MoveDef {
    pub token: String,
    pub label: String,
    pub group: String,
    pub subgroup: String,
    pub moves: Vec<Move>,
}

/// Canonical, unambiguous token: `XY@Z=2-`, `XY@+`, `B(0,1)+`.
pub fn canonical_token(mv: &Move) -> String {
    match mv {
        Move::Block { x, y, dir } => {
            format!("B({},{}){}", x, y, if *dir > 0 { "+" } else { "-" })
        }
        Move::Slice { plane, dir, fixed } => {
            let mut s = String::new();
            s.push(axis_letter(plane[0] as usize));
            s.push(axis_letter(plane[1] as usize));
            s.push('@');
            for (i, (a, v)) in fixed.iter().enumerate() {
                if i > 0 {
                    s.push(',');
                }
                s.push(axis_letter(*a as usize));
                s.push('=');
                s.push_str(&v.to_string());
            }
            s.push(if *dir > 0 { '+' } else { '-' });
            s
        }
    }
}

pub fn parse_canonical(puzzle: &Puzzle, token: &str) -> Result<Vec<Move>, String> {
    let t = token.trim();
    if let Some(rest) = t.strip_prefix("B(") {
        let close = rest.find(')').ok_or("token blok tidak valid")?;
        let inner = &rest[..close];
        let dir_ch = rest[close + 1..].chars().next().ok_or("arah blok hilang")?;
        let mut it = inner.split(',');
        let x: u16 = it
            .next()
            .ok_or("koordinat x hilang")?
            .trim()
            .parse()
            .map_err(|_| "koordinat x tidak valid")?;
        let y: u16 = it
            .next()
            .ok_or("koordinat y hilang")?
            .trim()
            .parse()
            .map_err(|_| "koordinat y tidak valid")?;
        let dir = match dir_ch {
            '+' => 1,
            '-' => -1,
            _ => return Err("arah blok harus + atau -".into()),
        };
        let mv = Move::Block { x, y, dir };
        puzzle.permutation(&mv)?;
        return Ok(vec![mv]);
    }
    let at = t.find('@').ok_or("token kanonik harus memuat '@'")?;
    let plane_s = &t[..at];
    let rest = &t[at + 1..];
    let pc: Vec<char> = plane_s.chars().collect();
    if pc.len() != 2 {
        return Err("bidang harus dua huruf sumbu, mis. XY".into());
    }
    let b = axis_from_letter(pc[0]).ok_or("sumbu bidang tidak dikenal")?;
    let c = axis_from_letter(pc[1]).ok_or("sumbu bidang tidak dikenal")?;
    if b >= c {
        return Err("bidang harus terurut (mis. XY, bukan YX)".into());
    }
    let mut chars: Vec<char> = rest.chars().collect();
    let dir_ch = chars.pop().ok_or("arah gerakan hilang")?;
    let dir = match dir_ch {
        '+' => 1,
        '-' => -1,
        _ => return Err("arah gerakan harus + atau -".into()),
    };
    let fixed_s: String = chars.into_iter().collect();
    let mut fixed = Vec::new();
    if !fixed_s.trim().is_empty() {
        for part in fixed_s.split(',') {
            let (a_s, v_s) = part.split_once('=').ok_or("format sumbu tetap harus A=nilai")?;
            let a_ch = a_s.trim().chars().next().ok_or("sumbu tetap hilang")?;
            let a = axis_from_letter(a_ch).ok_or("sumbu tetap tidak dikenal")?;
            let v: u16 = v_s.trim().parse().map_err(|_| "nilai sumbu tetap tidak valid")?;
            fixed.push((a, v));
        }
    }
    fixed.sort_by_key(|x| x.0);
    let mv = Move::Slice { plane: [b, c], dir, fixed };
    puzzle.permutation(&mv)?;
    Ok(vec![mv])
}

/// Parity of the permutation that sorts `(a, b, c)`.
pub fn sign3(a: usize, b: usize, c: usize) -> i32 {
    let arr = [a, b, c];
    let mut inv = 0;
    for i in 0..3 {
        for j in (i + 1)..3 {
            if arr[i] > arr[j] {
                inv += 1;
            }
        }
    }
    if inv % 2 == 0 {
        1
    } else {
        -1
    }
}

/// Base direction of a friendly face move: clockwise when viewed from outside.
pub fn base_dir(a: u8, side: u8, b: usize, c: usize) -> i8 {
    let s_sign = if side == 1 { 1 } else { -1 };
    (-s_sign * sign3(a as usize, b, c)) as i8
}

pub fn face_label(puzzle: &Puzzle, axis: u8, side: u8) -> String {
    let d = puzzle.dim;
    if d == 3 || d == 4 {
        let classic = match (axis, side) {
            (0, 1) => Some("R"),
            (0, 0) => Some("L"),
            (1, 1) => Some("U"),
            (1, 0) => Some("D"),
            (2, 1) => Some("F"),
            (2, 0) => Some("B"),
            (3, 1) => Some("A"),
            (3, 0) => Some("K"),
            _ => None,
        };
        if let Some(s) = classic {
            return s.to_string();
        }
    }
    format!("{}{}", axis_letter(axis as usize), if side == 1 { "+" } else { "-" })
}

fn parse_face_token(puzzle: &Puzzle, chars: &[char], pos: usize) -> Result<(u8, u8, usize), String> {
    if pos >= chars.len() {
        return Err("token kosong".into());
    }
    let c = chars[pos];
    let classic = match c {
        'R' => Some((0u8, 1u8)),
        'L' => Some((0, 0)),
        'U' => Some((1, 1)),
        'D' => Some((1, 0)),
        'F' => Some((2, 1)),
        'B' => Some((2, 0)),
        'A' => Some((3, 1)),
        'K' => Some((3, 0)),
        _ => None,
    };
    if let Some((a, s)) = classic {
        if (a as usize) < puzzle.dim {
            return Ok((a, s, pos + 1));
        }
        return Err(format!("sumbu '{}' tidak ada pada puzzle {}D", c, puzzle.dim));
    }
    if let Some(a) = axis_from_letter(c) {
        if pos + 1 < chars.len() && (chars[pos + 1] == '+' || chars[pos + 1] == '-') {
            if (a as usize) < puzzle.dim {
                return Ok((a, if chars[pos + 1] == '+' { 1 } else { 0 }, pos + 2));
            }
            return Err(format!("sumbu '{}' tidak ada pada puzzle {}D", c, puzzle.dim));
        }
    }
    Err(format!("wajah '{}' tidak dikenal", c))
}

/// Parse human-friendly notation:
/// * 3D: `R`, `R'`, `R2`, `2R`, `Rw`, `M`, `E`, `S`, `R(YZ)`
/// * 4D: `R(YZ)`, `2R(YZ)'`, `A(XY)2`, `X+(YZ)`
/// * 5D+: `X+(YZ)`, `V-(XW)'`, `W+(XY)2`
pub fn parse_friendly(puzzle: &Puzzle, token: &str) -> Result<Vec<Move>, String> {
    if puzzle.is_mosaic() {
        return Err("mosaik hanya mendukung token B(x,y)+ / B(x,y)-".into());
    }
    let chars: Vec<char> = token.trim().chars().collect();
    if chars.is_empty() {
        return Err("token kosong".into());
    }
    let mut i = 0usize;
    let mut k: usize = 0;
    while i < chars.len() && chars[i].is_ascii_digit() {
        k = k * 10 + chars[i].to_digit(10).unwrap() as usize;
        i += 1;
    }
    if k == 0 {
        k = 1;
    }
    let (a, s, ni) = parse_face_token(puzzle, &chars, i)?;
    i = ni;
    let mut plane: Option<(usize, usize)> = None;
    if i < chars.len() && chars[i] == '(' {
        i += 1;
        if i + 1 >= chars.len() {
            return Err("bidang tidak lengkap".into());
        }
        let b = axis_from_letter(chars[i]).ok_or("sumbu bidang tidak dikenal")? as usize;
        let c = axis_from_letter(chars[i + 1]).ok_or("sumbu bidang tidak dikenal")? as usize;
        i += 2;
        if i >= chars.len() || chars[i] != ')' {
            return Err("kurung bidang tidak ditutup".into());
        }
        i += 1;
        if b == c {
            return Err("bidang harus dua sumbu berbeda".into());
        }
        plane = Some((b.min(c), b.max(c)));
    }
    let mut wide = false;
    if i < chars.len() && chars[i] == 'w' {
        wide = true;
        i += 1;
    }
    let mut modifier = 0i8;
    if i < chars.len() {
        match chars[i] {
            '\'' => {
                modifier = 1;
                i += 1;
            }
            '2' => {
                modifier = 2;
                i += 1;
            }
            _ => {}
        }
    }
    if i != chars.len() {
        let rest: String = chars[i..].iter().collect();
        return Err(format!("karakter sisa '{}' pada token '{}'", rest, token));
    }
    let d = puzzle.dim;
    let a = a as usize;
    let (b, c) = match plane {
        Some(p) => p,
        None => {
            if d == 3 {
                let others: Vec<usize> = (0..3).filter(|&x| x != a).collect();
                (others[0], others[1])
            } else {
                return Err(format!("puzzle {}D memerlukan bidang rotasi, mis. R(YZ)", d));
            }
        }
    };
    if b >= d || c >= d || b == c {
        return Err("bidang di luar dimensi".into());
    }
    if b == a || c == a {
        return Err("bidang tidak boleh memuat sumbu wajah".into());
    }
    let dims = &puzzle.dims;
    if dims[b] != dims[c] {
        return Err("bidang tidak persegi pada kuboid ini".into());
    }
    let na = dims[a];
    if k > na {
        return Err(format!("lapisan {} melebihi ukuran sumbu ({})", k, na));
    }
    if puzzle.dim == 3 && puzzle.is_uniform_cube() && na == 3 && k > 1 && k < na {
        return Err("irisan tengah kubus 3×3 tidak valid — center bersifat tetap".into());
    }
    let base = base_dir(a as u8, s, b, c);
    let make = |kk: usize| -> Result<Move, String> {
        let (val, dir) = if kk == 1 {
            (if s == 1 { (na - 1) as u16 } else { 0 }, base)
        } else if kk < na {
            (if s == 1 { (na - kk) as u16 } else { (kk - 1) as u16 }, base)
        } else {
            (if s == 1 { 0 } else { (na - 1) as u16 }, -base)
        };
        let mv = Move::Slice { plane: [b as u8, c as u8], dir, fixed: vec![(a as u8, val)] };
        puzzle.permutation(&mv)?;
        Ok(mv)
    };
    let mut seq: Vec<Move> = Vec::new();
    if wide {
        if d != 3 {
            return Err("gerakan lebar (w) hanya untuk puzzle 3D".into());
        }
        if k != 1 {
            return Err("gerakan lebar tidak bisa digabung dengan indeks lapisan".into());
        }
        if na < 3 {
            return Err("gerakan lebar memerlukan sisi >= 3".into());
        }
        seq.push(make(1)?);
        seq.push(make(2)?);
    } else {
        seq.push(make(k)?);
    }
    match modifier {
        1 => {
            seq.reverse();
            for m in seq.iter_mut() {
                *m = m.inverse();
            }
        }
        2 => {
            let copy = seq.clone();
            seq.extend(copy);
        }
        _ => {}
    }
    Ok(seq)
}

fn is_coord(s: &str) -> bool {
    let s = s.trim();
    let s = s.strip_prefix('-').unwrap_or(s);
    !s.is_empty() && s.chars().all(|c| c.is_ascii_digit())
}

/// `B(0,1)+` is a mosaic block; `B(XY)` on 4D+ is the B face on the XY plane.
fn is_block_token(t: &str) -> bool {
    let Some(rest) = t.strip_prefix("B(") else {
        return false;
    };
    let Some(close) = rest.find(')') else {
        return false;
    };
    let mut it = rest[..close].split(',');
    matches!((it.next(), it.next(), it.next()), (Some(x), Some(y), None) if is_coord(x) && is_coord(y))
}

pub fn parse_token(puzzle: &Puzzle, token: &str) -> Result<Vec<Move>, String> {
    let t = token.trim();
    if t.is_empty() {
        return Err("token kosong".into());
    }
    if is_block_token(t) || t.contains('@') {
        return parse_canonical(puzzle, t);
    }
    if puzzle.dim == 3 && !puzzle.is_mosaic() {
        let chars: Vec<char> = t.chars().collect();
        if !chars.is_empty() && matches!(chars[0], 'M' | 'E' | 'S') {
            let rest = &chars[1..];
            let mut modifier = 0i8;
            let ok = rest.is_empty()
                || (rest.len() == 1 && (rest[0] == '\'' || rest[0] == '2'));
            if ok {
                if rest.len() == 1 {
                    modifier = if rest[0] == '\'' { 1 } else { 2 };
                }
                let n = puzzle.dims[0];
                if puzzle.dims.iter().any(|&x| x != n) {
                    return Err("M/E/S hanya untuk kubus seragam".into());
                }
                if n.is_multiple_of(2) || n < 3 {
                    return Err("M/E/S memerlukan kubus ganjil >= 3×3".into());
                }
                let mut seq = if n == 3 {
                    let (a, side) = match chars[0] {
                        'M' => (0u8, 0u8),
                        'E' => (1u8, 0u8),
                        'S' => (2u8, 1u8),
                        _ => unreachable!(),
                    };
                    let others: Vec<usize> = (0..3).filter(|&x| x != a as usize).collect();
                    let (b, c) = (others[0], others[1]);
                    let mv = Move::Slice {
                        plane: [b as u8, c as u8],
                        dir: base_dir(a, side, b, c),
                        fixed: vec![(a, 1)],
                    };
                    puzzle.permutation(&mv)?;
                    vec![mv]
                } else {
                    let k = n.div_ceil(2);
                    let face = match chars[0] {
                        'M' => "L",
                        'E' => "D",
                        'S' => "F",
                        _ => unreachable!(),
                    };
                    let base = format!("{}{}", k, face);
                    parse_friendly(puzzle, &base)?
                };
                match modifier {
                    1 => {
                        seq.reverse();
                        for m in seq.iter_mut() {
                            *m = m.inverse();
                        }
                    }
                    2 => {
                        let copy = seq.clone();
                        seq.extend(copy);
                    }
                    _ => {}
                }
                return Ok(seq);
            }
        }
    }
    parse_friendly(puzzle, t)
}

/// Parse a whitespace-separated sequence of tokens into expanded moves.
pub fn parse_sequence(puzzle: &Puzzle, text: &str) -> Result<Vec<Move>, String> {
    let mut out = Vec::new();
    for tok in text.split_whitespace() {
        out.extend(parse_token(puzzle, tok)?);
    }
    Ok(out)
}

/// Friendly label for a single move.
pub fn label_for_move(puzzle: &Puzzle, mv: &Move) -> String {
    match mv {
        Move::Block { x, y, dir } => format!("B{}{}{}", x, y, if *dir > 0 { "+" } else { "-" }),
        Move::Slice { plane, dir, fixed } => {
            if fixed.len() == 1 && !puzzle.is_mosaic() {
                let (a, v) = fixed[0];
                let a = a as usize;
                if a < puzzle.dim {
                    let dim = puzzle.dims[a];
                    let (b, c) = (plane[0] as usize, plane[1] as usize);
                    if b < puzzle.dim
                        && c < puzzle.dim
                        && b != a
                        && c != a
                        && puzzle.dims[b] == puzzle.dims[c]
                    {
                        if puzzle.dim == 3
                            && matches!(puzzle.kind, crate::puzzle::PuzzleKind::Hypercube { .. })
                            && puzzle.dims.iter().all(|&d| d == 3)
                            && v == 1
                        {
                            let name = match a {
                                0 => "M",
                                1 => "E",
                                _ => "S",
                            };
                            let side_m = if a == 2 { 1 } else { 0 };
                            let base_m = base_dir(a as u8, side_m, b, c);
                            let dir_s = if *dir == base_m { "" } else { "'" };
                            return format!("{}{}", name, dir_s);
                        }
                        let (side, k) = if v as usize == dim - 1 {
                            (1u8, 1usize)
                        } else if v == 0 {
                            (0u8, 1usize)
                        } else {
                            let k1 = dim - v as usize;
                            let k0 = v as usize + 1;
                            if k1 < k0 {
                                (1u8, k1)
                            } else {
                                (0u8, k0)
                            }
                        };
                        let base = base_dir(a as u8, side, b, c);
                        let dir_s = if *dir == base { "" } else { "'" };
                        let plane_s = if puzzle.dim >= 4 {
                            format!("({}{})", axis_letter(b), axis_letter(c))
                        } else {
                            String::new()
                        };
                        let k_s = if k > 1 { k.to_string() } else { String::new() };
                        return format!("{}{}{}{}", k_s, face_label(puzzle, a as u8, side), plane_s, dir_s);
                    }
                }
            }
            canonical_token(mv)
        }
    }
}

/// The generator palette for a puzzle, grouped for the UI.
pub fn basic_moves(puzzle: &Puzzle) -> Vec<MoveDef> {
    let mut out = Vec::new();
    if puzzle.is_mosaic() {
        let n = puzzle.mosaic_size as u16;
        let lim = match puzzle.topology {
            crate::puzzle::MosaicTopology::Plane => n.saturating_sub(1),
            _ => n,
        };
        for y in 0..lim {
            for x in 0..lim {
                for dir in [1i8, -1] {
                    let mv = Move::Block { x, y, dir };
                    if puzzle.permutation(&mv).is_err() {
                        continue;
                    }
                    out.push(MoveDef {
                        token: canonical_token(&mv),
                        label: format!("B{}{}{}", x, y, if dir > 0 { "+" } else { "-" }),
                        group: "Blok".into(),
                        subgroup: String::new(),
                        moves: vec![mv],
                    });
                }
            }
        }
        return out;
    }
    let dim = puzzle.dim;
    let dims = puzzle.dims.clone();
    let is_cube = dims.iter().all(|&x| x == dims[0]);
    let planes_for = |a: usize| -> Vec<(usize, usize)> {
        let mut v = Vec::new();
        for b in 0..dim {
            for c in (b + 1)..dim {
                if b == a || c == a || dims[b] != dims[c] {
                    continue;
                }
                if dim >= 5 && is_cube {
                    if a != dim - 1 {
                        if c != dim - 1 {
                            continue;
                        }
                    } else if !(b == 0 && c == 1) {
                        continue;
                    }
                }
                v.push((b, c));
            }
        }
        v
    };
    let push_moves = |a: usize, s: u8, b: usize, c: usize, k: usize, out: &mut Vec<MoveDef>| {
        let face_tok = face_label(puzzle, a as u8, s);
        let plane_suffix = if dim >= 4 {
            format!("({}{})", axis_letter(b), axis_letter(c))
        } else {
            String::new()
        };
        let k_prefix = if k > 1 { k.to_string() } else { String::new() };
        let group = if k == 1 {
            face_tok.clone()
        } else {
            format!("{}{}", k, face_label(puzzle, a as u8, 1))
        };
        let subgroup = if dim >= 4 {
            format!("{}{}", axis_letter(b), axis_letter(c))
        } else {
            String::new()
        };
        for modifier in ["", "'", "2"] {
            let token = format!("{}{}{}{}", k_prefix, face_tok, plane_suffix, modifier);
            if let Ok(moves) = parse_friendly(puzzle, &token) {
                let label = if dim >= 4 {
                    format!(
                        "{}{}·{}{}{}",
                        k_prefix,
                        face_tok,
                        axis_letter(b),
                        axis_letter(c),
                        modifier
                    )
                } else {
                    token.clone()
                };
                out.push(MoveDef {
                    token,
                    label,
                    group: group.clone(),
                    subgroup: subgroup.clone(),
                    moves,
                });
            }
        }
    };
    // Outer face moves (k = 1).
    for a in 0..dim {
        for s in 0..2u8 {
            for (b, c) in planes_for(a) {
                push_moves(a, s, b, c, 1, &mut out);
            }
        }
    }
    // Inner slices for 3D and 4D.
    if dim == 3 || dim == 4 {
        let skip_inner = dim == 3 && is_cube && dims[0] == 3;
        if !skip_inner {
            for (a, &size) in dims.iter().enumerate().take(dim) {
                for k in 2..size {
                    for (b, c) in planes_for(a) {
                        push_moves(a, 1, b, c, k, &mut out);
                    }
                }
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::puzzle::PuzzleKind;

    fn cube3() -> Puzzle {
        Puzzle::new(PuzzleKind::Hypercube { dims: vec![3, 3, 3] }).unwrap()
    }

    #[test]
    fn friendly_3d_roundtrip() {
        let p = cube3();
        for tok in ["R", "R'", "R2", "L", "U", "D", "F", "B", "R(YZ)"] {
            let moves = parse_token(&p, tok).unwrap_or_else(|e| panic!("{}: {}", tok, e));
            assert!(!moves.is_empty(), "{}", tok);
        }
        let r = parse_token(&p, "R").unwrap();
        assert_eq!(label_for_move(&p, &r[0]), "R");
        let rp = parse_token(&p, "R'").unwrap();
        assert_eq!(label_for_move(&p, &rp[0]), "R'");
        assert!(parse_token(&p, "2R").is_err());
        let p5 = Puzzle::new(PuzzleKind::Hypercube { dims: vec![5, 5, 5] }).unwrap();
        let m = parse_token(&p5, "M").unwrap();
        assert_eq!(label_for_move(&p5, &m[0]), "3L");
        let rw = parse_token(&p5, "Rw").unwrap();
        assert_eq!(rw.len(), 2);
        let rwp = parse_token(&p5, "Rw'").unwrap();
        assert_eq!(rwp.len(), 2);
        let mut s = p5.solved_state();
        for mv in rw.iter().chain(rwp.iter()) {
            p5.apply_move(&mut s, mv).unwrap();
        }
        assert!(crate::puzzle::is_solved(&s));
    }

    #[test]
    fn friendly_4d() {
        let p = Puzzle::new(PuzzleKind::Hypercube { dims: vec![3, 3, 3, 3] }).unwrap();
        for tok in ["R(YZ)", "R(YW)'", "A(XY)2", "2R(YZ)", "K(YZ)", "X+(YZ)", "W-(XY)'"] {
            let moves = parse_token(&p, tok).unwrap_or_else(|e| panic!("{}: {}", tok, e));
            assert!(!moves.is_empty(), "{}", tok);
        }
        let r = parse_token(&p, "R(YZ)").unwrap();
        assert_eq!(label_for_move(&p, &r[0]), "R(YZ)");
        for tok in ["B(XY)", "B(XY)'", "B(XY)2"] {
            let moves = parse_token(&p, tok).unwrap_or_else(|e| panic!("{}: {}", tok, e));
            assert!(!moves.is_empty(), "{}", tok);
        }
        let b = parse_token(&p, "B(XY)").unwrap();
        assert_eq!(label_for_move(&p, &b[0]), "B(XY)");
        let b2 = parse_token(&p, "B(XY)2").unwrap();
        assert_eq!(b2.len(), 2);
    }

    #[test]
    fn cube3_wide_and_slices_keep_centers() {
        let p = cube3();
        for tok in ["Rw", "Rw'", "Rw2", "Lw", "M", "M'", "M2", "E", "E'", "E2", "S", "S'", "S2"] {
            let moves = parse_token(&p, tok).unwrap_or_else(|e| panic!("{}: {}", tok, e));
            assert!(!moves.is_empty(), "{}", tok);
            let want = if tok.contains('w') && tok.ends_with('2') {
                4
            } else if tok.contains('w') || tok.ends_with('2') {
                2
            } else {
                1
            };
            assert_eq!(moves.len(), want, "{}", tok);
        }
        assert!(parse_token(&p, "2R").is_err());
        let m = parse_token(&p, "M").unwrap();
        assert_eq!(label_for_move(&p, &m[0]), "M");
        let mp = parse_token(&p, "M'").unwrap();
        assert_eq!(label_for_move(&p, &mp[0]), "M'");
        let mut s = p.solved_state();
        p.apply_move(&mut s, &m[0]).unwrap();
        for i in 0..p.sticker_count {
            let ax = p.axis[i] as usize;
            if (0..p.dim).all(|j| j == ax || p.coords[i][j] == 1) {
                assert_eq!(s[i], i as u32, "center {} moved", i);
            }
        }
        p.apply_move(&mut s, &mp[0]).unwrap();
        assert!(crate::puzzle::is_solved(&s));
        for tok in ["Rw", "M", "E", "S"] {
            let mut s = p.solved_state();
            for mv in parse_token(&p, tok).unwrap() {
                p.apply_move(&mut s, &mv).unwrap();
            }
            for mv in parse_token(&p, &format!("{}'", tok)).unwrap() {
                p.apply_move(&mut s, &mv).unwrap();
            }
            assert!(crate::puzzle::is_solved(&s), "{} + {} not solved", tok, tok);
            let mut s2 = p.solved_state();
            for mv in parse_token(&p, &format!("{}2", tok)).unwrap() {
                p.apply_move(&mut s2, &mv).unwrap();
            }
            for mv in parse_token(&p, &format!("{}2", tok)).unwrap() {
                p.apply_move(&mut s2, &mv).unwrap();
            }
            assert!(crate::puzzle::is_solved(&s2), "{}2 twice not solved", tok);
        }
    }

    #[test]
    fn canonical_roundtrip() {
        let p = cube3();
        let mv = Move::Slice { plane: [0, 1], dir: -1, fixed: vec![(2, 2)] };
        let tok = canonical_token(&mv);
        assert_eq!(tok, "XY@Z=2-");
        let back = parse_canonical(&p, &tok).unwrap();
        assert_eq!(back, vec![mv]);
    }

    #[test]
    fn basic_moves_are_valid() {
        let p = cube3();
        let defs = basic_moves(&p);
        assert!(defs.len() >= 18);
        for d in &defs {
            for mv in &d.moves {
                p.permutation(mv).unwrap();
            }
        }
        let t4 = Puzzle::new(PuzzleKind::Hypercube { dims: vec![3, 3, 3, 3] }).unwrap();
        let defs4 = basic_moves(&t4);
        assert!(defs4.len() > 72);
        for d in &defs4 {
            for mv in &d.moves {
                t4.permutation(mv).unwrap();
            }
        }
    }

    #[test]
    fn cuboid_planes() {
        let p = Puzzle::new(PuzzleKind::Hypercube { dims: vec![2, 3, 3] }).unwrap();
        assert!(parse_token(&p, "R").is_ok());
        assert!(parse_token(&p, "L").is_ok());
        assert!(parse_token(&p, "U").is_err());
        assert!(parse_token(&p, "F").is_err());
    }
}
