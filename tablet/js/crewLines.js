// Crew speech kept in data (data/gen/phrases.json, key "crew"): one small lookup so story edits stop colliding with code.
// line('tern.alongside', { eta: '12 minutes' }) picks one entry (stable per call site seed) and fills {names}; no key gives the fallback.
let P = null;
export async function loadCrewLines() { try { P = (await (await fetch(new URL('../../data/gen/phrases.json', import.meta.url))).json()).crew || {}; } catch (e) { P = {}; } }
const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
/** key: dotted path in `crew`; vars fill {name}; seed picks one of a list (default: a rolling pick). */
export function line(key, vars = {}, fallback = '', seed = null) {
  let n = P; for (const k of key.split('.')) n = n && n[k];
  const pool = Array.isArray(n) ? n : typeof n === 'string' ? [n] : [];
  const t = pool.length ? pool[(seed == null ? (Math.random() * pool.length) | 0 : hash(seed)) % pool.length] : fallback;
  return String(t).replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
}
