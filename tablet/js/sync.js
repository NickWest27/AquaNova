// Keeps this iPad in step with the iPhone PED through one secret GitHub gist (see utils/ledgerSync.js).
// Nothing here is a save. Saves are logbook entries and the exit save only.
import { getConfig, syncLogbook, publishActive, pushStatus, flush, autoSyncAllowed, resetPace } from '../../utils/ledgerSync.js';
import { saveManager, gameState, restoreSim } from './persist.js';
import { sim, clockText, AURA_CODES } from './sim.js';
import { eng, SYSTEMS } from './engineering.js';
import { LINKS, linkState } from './commsModel.js';
import missionManager from '../../game/systems/missionManager.js';
import { dlog } from '../../utils/log.js';

export const syncState = { status: getConfig() ? 'idle' : 'off', at: null, error: null };
const listeners = new Set();
export const onSyncChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const set = (status, error = null) => { syncState.status = status; syncState.error = error; if (status === 'ok') syncState.at = new Date(); listeners.forEach((fn) => fn(syncState)); };

// What the phone should flag (owner, 2026-11-28): the things you would want to know while the iPad sleeps.
function alerts(s) {
  const out = [];
  try {
    const e = eng();
    if (e.general) out.push({ k: 'bad', t: 'General alarm' });
    if (e.fire) out.push({ k: 'bad', t: `Fire, ${e.fire.comp === 'fwd' ? 'forward' : 'aft'} compartment` });
    for (const c of ['fwd', 'aft']) if (e.leak && e.leak[c]) out.push({ k: 'bad', t: `Flooding, ${c === 'fwd' ? 'forward' : 'aft'} compartment` });
    for (const x of SYSTEMS) { const h = e.health[x.id]; if (h < 50) out.push({ k: h <= 0 ? 'bad' : 'warn', t: `${x.name} ${h <= 0 ? 'offline' : 'damaged'} (${Math.round(h)}%)` }); }
  } catch (err) { /* engineering not loaded yet */ }
  if (!s.docked && !LINKS.some((L) => L.tx && linkState(L).up)) out.push({ k: 'warn', t: 'No surface link' });
  if (s.sonar && s.sonarActive) out.push({ k: 'warn', t: 'Active sonar: we can be heard' });
  return out;
}
export function buildStatus() {
  const s = sim.s, lb = saveManager.getActiveLogbook();
  return {
    t: new Date().toISOString(), logbook: lb ? lb.name : '',
    location: s.at ? s.at.name : 'Open water', lat: +s.lat.toFixed(4), lon: +s.lon.toFixed(4),
    clock: clockText(), docked: !!s.docked,
    depth: Math.round(s.depth), heading: Math.round(s.heading), speed: +s.speed.toFixed(1),
    battery: Math.round(s.battery), oxygen: Math.round(s.oxygen), hull: Math.round(s.hull),
    destination: s.wpt ? s.wpt.name : null,
    wpt: s.wpt ? { name: s.wpt.name || 'Destination', lat: +s.wpt.lat.toFixed(4), lon: +s.wpt.lon.toFixed(4) } : null,   // for the phone's Nav map
    pois: (s.pois || []).map((p) => ({ n: p.name, t: p.type, lat: +p.lat.toFixed(4), lon: +p.lon.toFixed(4) })),
    craft: [
      ...(s.rov ? [{ k: 'Remora', lat: +s.rov.lat.toFixed(4), lon: +s.rov.lon.toFixed(4) }] : []),
      ...(s.shuttle && s.shuttle.state === 'out' ? [{ k: 'Tern', lat: +s.shuttle.lat.toFixed(4), lon: +s.shuttle.lon.toFixed(4) }] : []),
      ...(s.auras || []).filter((w) => !w.dead).map((w) => { const k = sim.auraSeen(w); return { k: (AURA_CODES[w.n - 1] || 'A' + w.n) + (w.dark ? '?' : ''), lat: +k.lat.toFixed(4), lon: +k.lon.toFixed(4) }; }),   // no link: the last known position
    ],
    objectives: (gameState.getProperty('mission.objectives') || []).filter((o) => o.status !== 'waiting').map((o) => ({ text: o.description, done: o.status === 'completed', m: o.missionId })),   // as the iPad PED shows them: done and current steps
    upcoming: (gameState.getProperty('mission.objectives') || []).filter((o) => o.status === 'waiting').length,
    missions: Object.fromEntries([...new Set((gameState.getProperty('mission.objectives') || []).map((o) => o.missionId))].map((id) => [id, (missionManager.missions.get(id) || {}).name || id])),
    alerts: alerts(s), sonar: !s.sonar ? 'off' : s.sonarActive ? 'active' : 'passive',
    discoveries: gameState.getProperty('mission.discoveries') || [],
    away: sim.away ? { t: new Date(sim.away.real || Date.now()).toISOString(), maxH: sim.away.maxH, armClock: sim.away.armClock, clock: sim.away.clock, from: sim.away.from, plan: sim.away.plan, stop: sim.away.stop ? sim.away.stop.kind : null, nm: +sim.away.nm.toFixed(1) } : null,   // "crew has the con": the phone works out where the ship should be from this
  };
}

let busy = false, again = false;
let lastAt = 0;
/** manual = the player tapped Sync now: ignore error backoff. A rate limit still holds. */
export async function syncNow({ remount = false, manual = false } = {}) {
  if (!getConfig()) { set('off'); return false; }
  if (manual) resetPace();
  if (busy) { again = true; return false; }
  busy = true; set('syncing');
  try {
    const lb = saveManager.getActiveLogbook();
    if (!lb) throw new Error('No logbook');
    const beforeCheckpoint = lb.checkpoint && lb.checkpoint.timestamp;
    const merged = await syncLogbook(lb);
    Object.assign(lb, merged);
    saveManager.saveBookshelf();
    if (remount && merged.checkpoint && merged.checkpoint.timestamp !== beforeCheckpoint) { await saveManager.mountActiveLogbook(); restoreSim(); dlog('sync: loaded newer exit save'); }
    await publishActive(lb.id);
    await pushStatus(lb.id, buildStatus());
    await flush();                          // one request carries every changed file
    lastAt = Date.now();
    set('ok');
    return true;
  } catch (e) {
    console.warn('Sync failed:', e.message);
    set('error', e.message);
    return false;
  } finally { busy = false; if (again) { again = false; requestSync(1500); } }
}

let timer = null;
/** Sync soon. Several requests inside the delay become one. */
export function requestSync(delay = 4000) { clearTimeout(timer); timer = setTimeout(() => { if (autoSyncAllowed()) syncNow(); }, delay); }

export function startSync() {
  // Reads are conditional (free when nothing changed). Writes happen only when something changed.
  setInterval(() => { if (!document.hidden && getConfig() && autoSyncAllowed()) syncNow(); }, 20000);
  document.addEventListener('visibilitychange', () => {
    if (!getConfig() || !autoSyncAllowed()) return;
    if (document.hidden || Date.now() - lastAt > 15000) syncNow();   // leaving: push at once. Returning: not more than every 15 s
  });
}

/** At boot: wait for the first sync, but never longer than a few seconds (offline play must stay fast). */
export async function syncAtBoot() {
  if (!getConfig()) return;
  await Promise.race([syncNow({ remount: true }), new Promise((r) => setTimeout(r, 6000))]);
}
