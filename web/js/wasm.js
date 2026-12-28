// Loader for the Rust-compiled WebAssembly core (web/assets/rubhysant_core.wasm).
// The browser runs the exact same simulation code as the universe server;
// when WASM is unavailable the JS mirror in engine.js takes over seamlessly.

let mod = null;
let loading = null;

export function setWasm(m) { mod = m || null; }
export function wasm() { return mod; }

export async function initWasm() {
  if (mod) return mod;
  if (loading) return loading;
  loading = (async () => {
    try {
      if (typeof fetch !== 'function' || typeof WebAssembly === 'undefined') return null;
      const res = await fetch('/assets/rubhysant_core.wasm', { cache: 'force-cache' });
      if (!res.ok) return null;
      const bytes = await res.arrayBuffer();
      const { instance } = await WebAssembly.instantiate(bytes, {});
      const exp = instance.exports;
      if (!exp || !exp.memory || typeof exp.puzzle_new !== 'function') return null;
      mod = exp;
      return mod;
    } catch (e) {
      console.warn('[rubhysant] WASM core unavailable, using JS engine:', e?.message || e);
      return null;
    } finally {
      loading = null;
    }
  })();
  return loading;
}

