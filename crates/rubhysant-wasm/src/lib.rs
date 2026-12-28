//! WebAssembly bridge for the RUBHYSANT core engine.
//!
//! Exposes a tiny C ABI so the web client can run the exact same Rust
//! simulation code as the server: token parsing, move application, group
//! telemetry, state hashing and deterministic scrambles. No wasm-bindgen
//! runtime is required; the JS side only needs WebAssembly + TextEncoder.

use rubhysant_core::{metrics, parse_token, scramble_tokens, state_hash, Puzzle, PuzzleKind};
use std::cell::RefCell;
use std::collections::HashMap;

thread_local! {
    static PUZZLES: RefCell<Vec<Option<Puzzle>>> = const { RefCell::new(Vec::new()) };
    static TOKEN_CACHE: RefCell<HashMap<(u32, String), Vec<Vec<u32>>>> = RefCell::new(HashMap::new());
    static SCRATCH: RefCell<Vec<u32>> = const { RefCell::new(Vec::new()) };
}

#[no_mangle]
pub extern "C" fn alloc(size: usize) -> *mut u8 {
    let layout = std::alloc::Layout::from_size_align(size.max(1), 8).expect("layout");
    unsafe { std::alloc::alloc(layout) }
}

#[no_mangle]
pub unsafe extern "C" fn dealloc(ptr: *mut u8, size: usize) {
    if ptr.is_null() {
        return;
    }
    let layout = std::alloc::Layout::from_size_align(size.max(1), 8).expect("layout");
    std::alloc::dealloc(ptr, layout);
}

#[no_mangle]
pub extern "C" fn version() -> u32 {
    1
}

#[no_mangle]
pub unsafe extern "C" fn puzzle_new(kind_ptr: *const u8, kind_len: usize) -> u32 {
    if kind_ptr.is_null() || kind_len == 0 {
        return 0;
    }
    let bytes = std::slice::from_raw_parts(kind_ptr, kind_len);
    let Ok(kind) = serde_json::from_slice::<PuzzleKind>(bytes) else {
        return 0;
    };
    let Ok(puzzle) = Puzzle::new(kind) else {
        return 0;
    };
    PUZZLES.with(|cell| {
        let mut list = cell.borrow_mut();
        list.push(Some(puzzle));
        list.len() as u32
    })
}

#[no_mangle]
pub extern "C" fn puzzle_free(handle: u32) {
    PUZZLES.with(|cell| {
        let mut list = cell.borrow_mut();
        if let Some(slot) = list.get_mut(handle.saturating_sub(1) as usize) {
            *slot = None;
        }
    });
}

fn with_puzzle<R>(handle: u32, f: impl FnOnce(&Puzzle) -> R) -> Option<R> {
    if handle == 0 {
        return None;
    }
    PUZZLES.with(|cell| {
        let list = cell.borrow();
        list.get(handle as usize - 1).and_then(|slot| slot.as_ref()).map(f)
    })
}

#[no_mangle]
pub extern "C" fn puzzle_sticker_count(handle: u32) -> u32 {
    with_puzzle(handle, |p| p.sticker_count as u32).unwrap_or(0)
}

#[no_mangle]
pub unsafe extern "C" fn puzzle_solved(handle: u32, out_ptr: *mut u32) -> i32 {
    let Some(n) = with_puzzle(handle, |p| p.sticker_count) else {
        return -1;
    };
    if out_ptr.is_null() {
        return -1;
    }
    let out = std::slice::from_raw_parts_mut(out_ptr, n);
    for (i, slot) in out.iter_mut().enumerate() {
        *slot = i as u32;
    }
    0
}

#[no_mangle]
pub unsafe extern "C" fn puzzle_apply_token(
    handle: u32,
    state_ptr: *mut u32,
    token_ptr: *const u8,
    token_len: usize,
) -> i32 {
    let Some(n) = with_puzzle(handle, |p| p.sticker_count) else {
        return -1;
    };
    if state_ptr.is_null() || token_ptr.is_null() || token_len == 0 {
        return -2;
    }
    let token_bytes = std::slice::from_raw_parts(token_ptr, token_len);
    let Ok(token) = std::str::from_utf8(token_bytes) else {
        return -2;
    };
    let state = std::slice::from_raw_parts_mut(state_ptr, n);
    let token = token.trim();
    with_puzzle(handle, |puzzle| {
        let key = (handle, token.to_string());
        let perms = TOKEN_CACHE.with(|cache| {
            let mut cache = cache.borrow_mut();
            if let Some(hit) = cache.get(&key) {
                return Some(hit.clone());
            }
            let Ok(moves) = parse_token(puzzle, token) else {
                return None;
            };
            let mut compiled = Vec::with_capacity(moves.len());
            for mv in &moves {
                match puzzle.permutation(mv) {
                    Ok(perm) => compiled.push(perm),
                    Err(_) => return None,
                }
            }
            if cache.len() > 1024 {
                cache.clear();
            }
            cache.insert(key, compiled.clone());
            Some(compiled)
        });
        let Some(perms) = perms else {
            return -2;
        };
        SCRATCH.with(|scratch| {
            let mut buf = scratch.borrow_mut();
            if buf.len() != n {
                buf.resize(n, 0);
            }
            for perm in &perms {
                for i in 0..n {
                    buf[perm[i] as usize] = state[i];
                }
                state.copy_from_slice(&buf);
            }
        });
        perms.len() as i32
    })
    .unwrap_or(-1)
}

#[no_mangle]
pub unsafe extern "C" fn puzzle_metrics(handle: u32, state_ptr: *const u32, out_ptr: *mut u64) -> i32 {
    let Some(n) = with_puzzle(handle, |p| p.sticker_count) else {
        return -1;
    };
    if state_ptr.is_null() || out_ptr.is_null() {
        return -1;
    }
    let state = std::slice::from_raw_parts(state_ptr, n);
    let m = metrics(state);
    let out = std::slice::from_raw_parts_mut(out_ptr, 6);
    out[0] = m.stickers as u64;
    out[1] = m.in_place as u64;
    out[2] = m.cycles as u64;
    out[3] = m.order;
    out[4] = m.parity as i64 as u64;
    out[5] = m.max_cycle as u64;
    0
}

#[no_mangle]
pub unsafe extern "C" fn puzzle_hash(handle: u32, state_ptr: *const u32) -> u64 {
    let Some(n) = with_puzzle(handle, |p| p.sticker_count) else {
        return 0;
    };
    if state_ptr.is_null() {
        return 0;
    }
    let state = std::slice::from_raw_parts(state_ptr, n);
    state_hash(state)
}

#[no_mangle]
pub unsafe extern "C" fn puzzle_is_solved(handle: u32, state_ptr: *const u32) -> i32 {
    let Some(n) = with_puzzle(handle, |p| p.sticker_count) else {
        return -1;
    };
    if state_ptr.is_null() {
        return -1;
    }
    let state = std::slice::from_raw_parts(state_ptr, n);
    let solved = state.iter().enumerate().all(|(i, &s)| s as usize == i);
    if solved { 1 } else { 0 }
}

#[no_mangle]
pub unsafe extern "C" fn puzzle_scramble(
    handle: u32,
    seed: u64,
    len: u32,
    out_ptr: *mut u8,
    out_cap: usize,
) -> i32 {
    let Some(tokens) = with_puzzle(handle, |p| scramble_tokens(p, len as usize, seed)) else {
        return -1;
    };
    let Ok(json) = serde_json::to_string(&tokens) else {
        return -1;
    };
    let bytes = json.as_bytes();
    if out_ptr.is_null() || out_cap < bytes.len() {
        return -(bytes.len() as i32);
    }
    std::ptr::copy_nonoverlapping(bytes.as_ptr(), out_ptr, bytes.len());
    bytes.len() as i32
}

