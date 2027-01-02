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

// A parse failure is a message the player reads, and the page is bilingual: the
// parser therefore throws a *key* (plus its numbers) that the UI prints through
// `t()`, never a fixed Indonesian sentence. Until this the whole console spoke
// Indonesian to an English player - the one place in the Play Lab that did.
export const NOTATION_ERRORS = [
  'notation.errIncomplete',
  'notation.errUnclosed',
  'notation.errStrayClose',
  'notation.errEmptyGroup',
  'notation.errCountNumber',
  'notation.errCountMin',
  'notation.errTooLong',
];

export class NotationError extends Error {
  constructor(code, vars) {
    super(code);
    this.name = 'NotationError';
    this.code = code;
    this.vars = vars;
  }
}

/** The inverse of a single console token: `R` ↔ `R'`, `R2` stays `R2`. */
export function invertToken(tok) {
  if (tok.endsWith("'")) return tok.slice(0, -1);
  if (tok.endsWith('2')) return tok;
  return tok + "'";
}

/**
 * Split off a `# …` comment.
 *
 * A saved algorithm travels as text - copied out of the library and pasted
 * into another console - and the sequence alone cannot say which board it was
 * written for: `R(YZ) U(XZ)'` means a tesseract, and on a 3x3 the same line is
 * a broken move. The copy therefore carries its board as a trailing comment
 * (`R(YZ) U(XZ)'  # hyper-24`), which is a comment here and not a move.
 */
export function splitConsoleComment(src) {
  const text = String(src ?? '');
  const at = text.indexOf('#');
  if (at < 0) return { body: text, comment: '' };
  return { body: text.slice(0, at), comment: text.slice(at + 1).trim() };
}

/** The board tag a pasted line carries, or '' when it carries none. */
export function consoleBoardTag(src) {
  return splitConsoleComment(src).comment;
}

/** Split a console line into the flat list of tokens it plays. */
export function expandConsoleTokens(src) {
  // Everything from `#` on is a note about the line, never a move.
  src = splitConsoleComment(src).body;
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
    if (!w) throw new NotationError('notation.errIncomplete');
    return w;
  };
  const readGroup = () => {
    i += 1; // the opening bracket
    const body = [];
    for (;;) {
      skipWs();
      if (i >= src.length) throw new NotationError('notation.errUnclosed');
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
        if (n === null) throw new NotationError('notation.errCountNumber');
        count = n;
        continue;
      }
      const n = readNumber();
      if (n !== null) { count = n; continue; }
      break;
    }
    if (!body.length) throw new NotationError('notation.errEmptyGroup');
    if (count < 1) throw new NotationError('notation.errCountMin');
    const seq = inverse ? body.slice().reverse().map(invertToken) : body;
    // A mistyped count like `(R U)*100000` must answer with the friendly "too
    // long" line, not blow the stack while building the list: the size is
    // checked before a single token is materialised.
    if (count * seq.length > MAX_CONSOLE_MOVES) throw new NotationError('notation.errTooLong', { n: MAX_CONSOLE_MOVES });
    const out = [];
    for (let k = 0; k < count; k += 1) for (const tok of seq) out.push(tok);
    return out;
  };
  const out = [];
  for (;;) {
    skipWs();
    if (i >= src.length) break;
    if (src[i] === ')') throw new NotationError('notation.errStrayClose');
    if (src[i] === '(') { out.push(...readGroup()); continue; }
    out.push(readWord());
    if (out.length > MAX_CONSOLE_MOVES) throw new NotationError('notation.errTooLong', { n: MAX_CONSOLE_MOVES });
  }
  if (out.length > MAX_CONSOLE_MOVES) throw new NotationError('notation.errTooLong', { n: MAX_CONSOLE_MOVES });
  return out;
}
