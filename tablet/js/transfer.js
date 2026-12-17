// Sending a report to UOA takes time: upload, a wait for UOA to answer, then the reply downloads.
// Speed depends on the link (laser fast, satellite medium, HF slow) and on signal strength (dB).
// If the link drops the transfer stalls; after 40 s without a link it fails. Times are real seconds.
// One transfer at a time. The progress bar sits on the stage so it shows in every scene.
import { canTransmit, activeLink } from './commsModel.js';
import { sim } from './sim.js';
import { gameState } from './persist.js';
import { buildReport, markReported } from './reports.js';
import { say } from './notify.js';
import { dataTick, dataDone } from './audio.js';
import { el } from './util.js';
import missionManager from '../../game/systems/missionManager.js';

const UP_S = { 1: 18, 2: 7, 3: 45 };     // base seconds to upload at full strength, by link number
const DOWN_S = { 1: 8, 2: 3, 3: 20 };    // base seconds for the reply
const LATENCY_S = { 1: 3, 2: 2, 3: 4 };  // extra delay before UOA answers (signal travel)
const STALL_FAIL_S = 40;
export const xfer = { job: null, count: 0 };
let timer = 0, bar = null, lastTick = 0, hideTimer = 0, lastBeep = 0;

const speed = (L, st) => Math.max(0.3, Math.min(1.15, (st.dB == null ? 0 : st.dB) / L.base));
const secs = (n) => `${Math.max(1, Math.ceil(n))} s`;
const emit = () => document.dispatchEvent(new CustomEvent('xfer-change'));

function paint() {
  const j = xfer.job; if (!j || !bar) return;
  const pct = Math.round(j.p * 100);
  bar.className = `xfer ${j.phase}${j.stalled ? ' stalled' : ''}`;
  bar.querySelector('.xf-title').textContent = j.incoming && j.phase === 'down' ? `INCOMING · ${j.incoming.msg.from}` : j.incoming && j.phase === 'done' ? 'MESSAGE RECEIVED' : j.phase === 'up' ? `UPLINK · ${j.label}` : j.phase === 'wait' ? `AWAITING UOA · ${j.label}` : j.phase === 'down' ? `DOWNLINK · ${j.label}` : j.phase === 'done' ? 'REPORT SENT' : 'TRANSFER FAILED';
  bar.querySelector('.xf-fill').style.width = `${j.phase === 'wait' ? 100 : pct}%`;
  const eta = j.phase === 'up' ? (1 - j.p) * j.upS / j.f : j.phase === 'down' ? (1 - j.p) * j.downS / j.f : 0;
  bar.querySelector('.xf-note').textContent = j.stalled ? 'Signal lost. Holding.' : j.phase === 'wait' ? 'Report delivered. Waiting for an answer…' : j.phase === 'done' ? 'Report sent.' : j.phase === 'fail' ? j.why : `${pct}% · ${j.dB} dB · ${secs(eta)} left`;
}
function hideSoon(ms) { clearTimeout(hideTimer); hideTimer = setTimeout(() => { if (bar) bar.remove(); xfer.job = null; emit(); }, ms); }

function finishUp(j) {
  const t = j.text;
  if (j.kind === 'science' || !j.kind) markReported(j.ids || []);
  document.dispatchEvent(new CustomEvent('report-sent', { detail: { kind: j.kind || 'science' } }));
  j.phase = 'done'; j.p = 1; dataDone(true); paint(); emit(); hideSoon(3000);   // no read receipt: UOA answers only when it has something to say
  say('comms', 'Report is out, Captain.');
}
function step() {
  const j = xfer.job; if (!j) return;
  if (sim.held) { lastTick = Date.now(); return; }   // no logbook loaded: time stands still
  const now = Date.now(), dt = Math.min(1.5, (now - lastTick) / 1000); lastTick = now;
  if (j.phase === 'done' || j.phase === 'fail') return;
  const t = canTransmit(), L = t.L;
  j.stalled = !(t.ok && L.n === j.n);   // the link must stay up, on the same source
  if (j.stalled) {
    j.stallFor = (j.stallFor || 0) + dt;
    if (j.incoming && j.stallFor > STALL_FAIL_S) { xfer.job = null; if (bar) bar.remove(); emit(); return; }   // incoming mail: it waits for the next link
    if (j.stallFor > STALL_FAIL_S) { j.phase = 'fail'; j.why = 'No link for 40 s. Report not sent.'; dataDone(false); say('comms', 'We lost the link, Captain. The report did not go. Bring the antenna up and I will send it again.', 'error'); paint(); emit(); hideSoon(6000); return; }
    paint(); return;
  }
  j.stallFor = 0; j.dB = t.st.dB; j.f = speed(L, t.st);
  if (j.phase === 'up') { j.p = Math.min(1, j.p + dt * j.f / j.upS); if (j.p >= 1) finishUp(j); }
  else if (j.phase === 'wait') { j.waitLeft -= dt; if (j.waitLeft <= 0) { j.phase = 'down'; j.p = 0; lastBeep = now; dataTick(false); } }
  else if (j.phase === 'down') {
    j.p = Math.min(1, j.p + dt * j.f / j.downS);
    if (j.p >= 1) { j.phase = 'done'; dataDone(true); deliverReply(j); paint(); emit(); hideSoon(4000); return; }
  }
  if ((j.phase === 'up' || j.phase === 'down') && now - lastBeep > 3000) { lastBeep = now; dataTick(j.phase === 'up'); }
  paint(); emit();
}

/** Starts a report. Returns { ok, why, eta } where why is 'busy', 'link' or 'docked'. */
missionManager.clock = () => sim.s.clock;   // delayed messages and follow-on missions run on the ship's clock, in the saved state (owner, 2026-12-17)
missionManager.stamp = () => ({ gameClock: sim.s.clock, at: Date.now(), via: activeLink().label });   // every message that comes in carries when (game time) and which link
/** What the Aqua Nova sends is kept too, so the COMMS page shows what goes as well as what comes (owner, 2026-12-08). */
export function logSent(subject, text, L = null) {
  const list = gameState.getProperty('mission.outbox') || [];
  gameState.updateProperty('mission.outbox', [...list, { id: `out-${Date.now()}-${list.length}`, to: 'UOA Operations', subject, text, via: (L || activeLink()).label, gameClock: sim.s.clock, at: Date.now(), read: true }].slice(-30));
}
export function startReport(kind = 'science') {   // 'science' | 'position' | 'action' (reports.js)
  if (xfer.job && xfer.job.phase !== 'done' && xfer.job.phase !== 'fail') return { ok: false, why: 'busy' };
  const t = canTransmit();
  if (!t.ok) return { ok: false, why: 'link', L: t.L, st: t.st };
  clearTimeout(hideTimer);
  const L = t.L, f = speed(L, t.st), rep = buildReport(kind, L.label);
  xfer.job = { phase: 'up', p: 0, n: L.n, label: L.label, dB: t.st.dB, f, upS: UP_S[L.n] || 20, downS: DOWN_S[L.n] || 8, kind, ids: rep.ids || [], text: rep.text };
  bar ||= el('div', { class: 'xfer', style: 'pointer-events:none' }, el('div', { class: 'xf-title' }), el('div', { class: 'xf-track' }, el('div', { class: 'xf-fill' })), el('div', { class: 'xf-note' }));
  lastTick = Date.now(); lastBeep = 0;
  clearInterval(timer); timer = setInterval(step, 250);
  logSent(rep.subject, xfer.job.text, L);
  paint(); emit(); dataTick(true);
  return { ok: true, L, eta: xfer.job.upS / f };
}
// ---- incoming mail (owner, 2026-12-02: "UOA has speedy replies... it didn't even have to download") ----
// A reply from UOA comes some game minutes after the report (people read it first), and then downloads over the link like anything else.
// No link: it waits for one. The queue is saved, so a reload keeps it.
const INQ = 'mission.incoming';
const inq = () => gameState.getProperty(INQ) || [];
/** Queue a message from UOA: it arrives gameMin game minutes from now, once there is a link, after a download. */
export function queueIncoming(msg, gameMin = 20) {
  if (inq().some((q) => q.msg.id === msg.id) || (gameState.getProperty('mission.inbox') || []).some((m) => m.id === msg.id)) return;
  gameState.updateProperty(INQ, [...inq(), { msg, at: sim.s.clock + gameMin * 60 }]);
}
missionManager.linkQueue = queueIncoming;
function deliverReply(j) {
  if (!j.incoming) return;
  gameState.updateProperty(INQ, inq().filter((q) => q.msg.id !== j.incoming.msg.id));
  missionManager.sendMessage(j.incoming.msg);
}
setInterval(() => {
  if (sim.held) return;
  if (xfer.job && xfer.job.phase !== 'done' && xfer.job.phase !== 'fail') return;
  const due = inq().find((q) => sim.s.clock >= q.at); if (!due) return;
  const t = canTransmit(); if (!t.ok) return;
  clearTimeout(hideTimer);
  const L = t.L, f = speed(L, t.st);
  xfer.job = { phase: 'down', p: 0, n: L.n, label: L.label, dB: t.st.dB, f, upS: 1, downS: DOWN_S[L.n] || 8, incoming: due };
  bar ||= el('div', { class: 'xfer', style: 'pointer-events:none' }, el('div', { class: 'xf-title' }), el('div', { class: 'xf-track' }, el('div', { class: 'xf-fill' })), el('div', { class: 'xf-note' }));
  lastTick = Date.now(); lastBeep = 0; clearInterval(timer); timer = setInterval(step, 250); paint(); emit(); dataTick(false);
}, 1000);
/** What the progress bar says now (the pixel Comms page draws its own): { phase, stalled, p (0..1), title, note }, or null with no transfer. */
export function xferInfo() {
  const j = xfer.job; if (!j) return null;
  const pct = Math.round(j.p * 100), eta = j.phase === 'up' ? (1 - j.p) * j.upS / j.f : j.phase === 'down' ? (1 - j.p) * j.downS / j.f : 0;
  const title = j.incoming && j.phase === 'down' ? `INCOMING · ${j.incoming.msg.from}` : j.incoming && j.phase === 'done' ? 'MESSAGE RECEIVED' : j.phase === 'up' ? `UPLINK · ${j.label}` : j.phase === 'wait' ? `AWAITING UOA · ${j.label}` : j.phase === 'down' ? `DOWNLINK · ${j.label}` : j.phase === 'done' ? 'REPORT SENT' : 'TRANSFER FAILED';
  const note = j.stalled ? 'Signal lost. Holding.' : j.phase === 'wait' ? 'Report delivered. Waiting for an answer…' : j.phase === 'done' ? 'Report sent.' : j.phase === 'fail' ? j.why : `${pct}% · ${j.dB} dB · ${secs(eta)} left`;
  return { phase: j.phase, stalled: !!j.stalled, p: j.phase === 'wait' ? 1 : j.p, title, note };
}
/** A revert, a logbook switch or an eject puts the ship back or away: a report on its way belongs to the old moment, so it is dropped (the outbox and the reply queue are in the saved state). */
export function resetTransfer() { clearInterval(timer); timer = null; clearTimeout(hideTimer); if (bar) bar.remove(); xfer.job = null; emit(); }
export const transferring = () => !!xfer.job && xfer.job.phase !== 'done' && xfer.job.phase !== 'fail';
