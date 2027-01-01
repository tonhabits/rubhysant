// Move console notation helpers.
//
// A big or hyper board is solved by running the same short algorithm over and
// over, but the console takes exactly one move per token: `R U R' U'` six times
// means typing 24 tokens, and on a 4D+ board each of them carries its own plane.
// A parenthesised group takes a repeat count — `(R U R' U')*6`, `(R U)6`, and
// `(R U)'` for the inverse — and expands into the flat token list the move loop
// already plays. Groups nest, and the expansion is bounded so a mistyped count
// cannot freeze the board.

export const MAX_CONSOLE_MOVES = 512;

/** The inverse of a single console token: `R` ↔ `R'`, `R2` stays `R2`. */
export function invertToken(tok) {
  if (tok.endsWith("'")) return tok.slice(0, -1);
  if (tok.endsWith('2')) return tok;
  return tok + "'";
}

/** Split a console line into the flat list of tokens it plays. */
export function expandConsoleTokens(src) {
  let i = 0;
  const isWs = (c) => /\s/.test(c);
  const skipWs = () => { while (i < src.length && isWs(src[i])) i += 1; };
  const readNumber = () => {
    let n = 0;
    let digits = 0;
    while (i < src.length && src[i] >= '0' && src[i] <= '9') { n = n * 10 + (src.charCodeAt(i) - 48); i += 1; digits += 1; }
    return digits ? n : null;
  };
  const readWord = () => {
    let w = '';
    let depth = 0;
    while (i < src.length) {
      const ch = src[i];
      if (depth === 0 && isWs(ch)) break;
      if (ch === '(') depth += 1;
      else if (ch === ')') { if (depth === 0) break; depth -= 1; }
      w += ch;
      i += 1;
    }
    if (!w) throw new Error('perintah tidak lengkap');
    return w;
  };
  const readGroup = () => {
    i += 1; // the opening bracket
    const body = [];
    for (;;) {
      skipWs();
      if (i >= src.length) throw new Error('kurung tidak ditutup');
      if (src[i] === ')') { i += 1; break; }
      if (src[i] === '(') { body.push(...readGroup()); continue; }
      body.push(readWord());
    }
    let inverse = false;
    let count = 1;
    for (;;) {
      const ch = src[i];
      if (ch === "'") { inverse = !inverse; i += 1; continue; }
      if (ch === '*' || ch === '×' || ch === 'x' || ch === 'X' || ch === '^') {
        i += 1;
        const n = readNumber();
        if (n === null) throw new Error('ulangi grup perlu angka, mis. (R U)*6');
        count = n;
        continue;
      }
      const n = readNumber();
      if (n !== null) { count = n; continue; }
      break;
    }
    if (!body.length) throw new Error('grup kosong');
    if (count < 1) throw new Error('jumlah ulangan harus minimal 1');
    const seq = inverse ? body.slice().reverse().map(invertToken) : body;
    const out = [];
    for (let k = 0; k < count; k += 1) out.push(...seq);
    return out;
  };
  const out = [];
  for (;;) {
    skipWs();
    if (i >= src.length) break;
    if (src[i] === ')') throw new Error('kurung tutup tanpa pembuka');
    if (src[i] === '(') { out.push(...readGroup()); continue; }
    out.push(readWord());
    if (out.length > MAX_CONSOLE_MOVES) throw new Error('perintah terlalu panjang (maks ' + MAX_CONSOLE_MOVES + ' gerakan)');
  }
  if (out.length > MAX_CONSOLE_MOVES) throw new Error('perintah terlalu panjang (maks ' + MAX_CONSOLE_MOVES + ' gerakan)');
  return out;
}
