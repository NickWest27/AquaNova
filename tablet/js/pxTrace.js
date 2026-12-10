// Shared by the pixel pages (owner, B-009 and B-011, 2026-12-10).
// 1. A bearing line that fades (sonar and AURA pages): bright while the contact is heard, dimmer for a weak contact, and after the contact is lost it
//    dies away over a time that also follows its strength. The NAV page draws no bearing lines at all: icons and vectors only.
//    strength: contact.strength (0..1) when the tracking session supplies it; until then a stand-in from how many listeners hear it.
// 2. What an AURA on a run is doing: a heading line from the AURA towards its goal, as long as it will travel in the next 5 minutes.
import { toward } from './sim.js';

const RAMPS = {
  grey: ['#283040', '#424E63', '#637387', '#8A9BB0', '#BAC8D9'],
  teal: ['#0E3B4A', '#145466', '#1C7082', '#258E9E', '#5CD1D4'],
  hot: ['#873B1E', '#B05023', '#D66B27', '#F28E2B', '#FFE066'],   // the picked contact
};
/** a palette colour for brightness a (0..1), or null when it is too faint to draw */
export function tone(a, ramp = 'grey') { if (!(a > 0.08)) return null; const r = RAMPS[ramp]; return r[Math.min(r.length - 1, Math.floor(a * r.length))]; }
/** how strong a contact is, 0.15..1: its own strength when it has one, else more listeners, a stronger line */
export function strengthOf(c) {
  const sg = c && (typeof c.sig === 'number' ? c.sig : typeof c.strength === 'number' ? c.strength : null);   // `sig` (0..1) from the tracking session: 0.5 is heard at half its range
  if (sg != null) return Math.max(0.15, Math.min(1, sg));
  const n = c && c.heardBy ? c.heardBy.length : c && c.lines ? c.lines.length : 1;
  return Math.max(0.15, Math.min(1, 0.45 + 0.25 * (n - 1)));
}
/** how long a line lasts after the contact is lost (game seconds): 8 s for the faintest, about a minute for the strongest */
export const lingerS = (strength) => 8 + 52 * strength;
/** brightness now: live, the strength; lost, the strength dying away over lingerS since it was last heard */
export function fadeAlpha(strength, sinceHeardS) { if (sinceHeardS <= 0) return strength; return strength * Math.max(0, 1 - sinceHeardS / lingerS(strength)); }

// lines the page drew last time, so a lost one can be drawn fading (the NAV-chart based pages, which have no memory of their own)
const ghosts = new Map();
export function noteLine(id, rec, now) { ghosts.set(id, { ...rec, heard: now }); }
/** lines not live this frame that still show: [{ id, rec, alpha }]. liveIds: the ones noted this frame. */
export function fading(liveIds, now) {
  const out = [];
  for (const [id, g] of ghosts) {
    if (liveIds.has(id)) continue;
    const al = fadeAlpha(g.strength, now - g.heard);
    if (al <= 0.08) ghosts.delete(id); else out.push({ id, rec: g, alpha: al });
  }
  return out;
}

/** an AURA's run: { brg, nm } the way it is heading and how far it goes in the next 5 minutes (not past its goal), or null when it is not on a run */
export function auraAim(w) {
  if (!w || w.dead || w.dark || w.arrived || !w.moving || !(w.kt > 0)) return null;
  if (!['trail', 'task', 'search', 'reach', 'recall'].includes(w.mode)) return null;
  const goal = w.mode === 'trail' ? w.trail && w.trail.last : w.route && w.route.length ? w.route[w.route.length - 1] : null;
  const dist = goal ? toward(w, goal).nm : Infinity;
  const nm = Math.min(dist, ((w.superKt && w.super ? w.superKt : w.kt) * 5) / 60);
  return nm > 0.02 ? { brg: w.heading, nm } : null;
}

/** Data an AURA delivered late (after the link came back): the record says how many seconds old (`rec.late`); drawn with the stale look, not as current. What an AURA still holds, with no link, never
 *  reaches the contact list at all (tracking keeps it in the AURA's store: `auraStores()`), so there is nothing to hide: the AURA page says "STORED n: NO LINK". */
export const lateData = (c) => { const r = c && (c.rec || c); return !!(r && r.late > 0); };
