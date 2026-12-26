import '../../utils/debugPanel.js';
import * as traffic from './traffic.js';
import { desigOf } from './sonar.js'   // passive sonar: contacts, sweep and scan run every step
import { loadReputation } from './reputation.js';
import { installs as econInstalls, resupply as econResupply, money as econMoney, supplies as econSupplies } from './economy.js';
import './arms.js';   // other ships' rounds and decoys (owner, 2026-12-03)
import './distress.js';   // Nicole's distress call: a helper ship alongside (owner, 2026-12-20)
import { openQuote, takeCargo } from './quote.js';   // the port quote pop-up (owner, 2026-12-03)
import { initGenerator, startOffers } from './missionGen.js';
import { dlog } from '../../utils/log.js';
import { sim, clockText, toward, auraName, shipCruising, AURA_LOST_MIN, AURA_LPI_NM, cruiseLinkNm } from './sim.js';
import { createScene } from './scene.js';
import { say, hush, unreadCount, waitingCallers, openCrewId, callChirp, inPerson as crewHere, stats as notifyStats } from './notify.js';
import { seafloor } from './seafloor.js';
import { fileScan, scanned } from './findings.js';
import './survey.js';   // site surveys run on the sim clock
import * as E from './engineering.js';   // the ship's systems, damage and repairs
import './trials.js';   // pushing the trials in the Trials AO: records, and a risk of light damage
import './rov.js';
import { SHUTTLE_NAME, shuttle, BAY_SAFE_KT, bay, opPlan, bayWhy, bayDoorsOpen, aurasWaiting } from './bayops.js';
import './tern.js';
import './commsModel.js';
import { resetTransfer } from './transfer.js';
import { cancelDock } from './dock.js';   // report replies wait in its incoming queue and download over the link
import { tickLab, SAMPLE_KINDS, awardSurveyBonus, samples as labSamples } from './science.js';
import { el, $, toast, pad, modal, frameThrottle, viewProbe, TAP_GUARD_MS, autoRetroScroll } from './util.js';
import { ICONS } from './ui.js';
import { startSync, syncAtBoot } from './sync.js';
import { getPlayer, setPlayer, fill } from './player.js';
import { runIntake } from './intake.js';
import { startAria } from './aria.js';
import { applyFit, portrait, getBezel } from './art.js';
import { fullSize, measure } from './screenInfo.js';
import { BEZEL_CASE } from './pxFit.js';
import { drawBezel } from './pxFit.js';
import { armAway, catchUp, wakeNow, briefing, onWake, AWAY_CAPS, skipTime, peekAway, note as awayNote } from './away.js';
import { isCommissioned, excuse, startLocked, haveAuras } from './unlocks.js';
import { isOpen, visit, LOCKED } from './rooms.js';
sim.cruiseGate = sim.cruiseGate || []; sim.cruiseGate.push(() => (isCommissioned('cruise') ? null : 'commission'));   // super cruise is commissioned in the trials area
import { initMissionLog } from './missionLog.js';
import { startChoice, MISSION_SHELVED } from './newGame.js';
import { faceSideOf } from './dialogueSide.js';
import { line as crewLine, loadCrewLines } from './crewLines.js';
import { applyStart, activeStart, takeStartScene } from './startBlock.js';
import { debriefReady, lastEnded } from './reports.js';
import { initAudio, updateHum, chirp, ping, sfx, sfxLoop, getSound } from './audio.js';
import { tick as commissionTick, lessonDesig } from './commission.js';
import { look, tabOf, lessonOn, LESSONS } from './lessonFlag.js';
import { gameState, saveManager, loadGame, liveNav, startExitSave, saveBeforeSleep, checkpoint, restoreSim, isEjected } from './persist.js';
import './guard.js';   // the guard watch on 156.8, 121.5 and 243.0 (comms)
import { makeJournalEntry } from '../../utils/ledgerSync.js';

const STATIONS = {
  nav: { title: 'Navigation', icon: 'nav' }, helm: { title: 'Helm', icon: 'helm' }, sys: { title: 'Systems', icon: 'sys' },
  sensors: { title: 'Sensors', icon: 'sensors' }, comms: { title: 'Comms', icon: 'comms' }, log: { title: 'Logbook', icon: 'log' }, ped: { title: 'PED', icon: 'more' },
  lab: { title: 'Science Lab', icon: 'sensors' }, eng: { title: 'Engineering computer', icon: 'sys' }, aura: { title: 'AURAs', icon: 'sensors' }, remora: { title: 'Remora (Science ROV)', icon: 'helm' }, bay: { title: 'Launch Bay control', icon: 'helm' },
  crew: { title: 'Communicator', icon: 'comms', hidden: true }, // opened from the pin, not the dock
  manual: { title: "Captain's Manual", icon: 'log', hidden: true },   // the book on the bridge desk
  main: { title: 'Main display', icon: 'nav', hidden: true },   // a tap on the bridge desk's centre display (owner, 2026-12-01)
  shipmap: { title: 'Ship map', icon: 'nav', hidden: true },   // the wall screen in the hub, aft of the Engineering door (owner, 2026-12-06)
};
const FILES = { sys: 'systems', main: 'mainDisplay' };
// The first time a station opens (owner, 2026-12-02: "each station needs its own tutorial"), the crew member who runs it shows its controls
// on a card: a few steps, the manual chapter, and Got it. The ? in the station's header shows it again at any time.
const BRIEFS = {
  helm: { who: 'helm', ch: 'Helm and navigation', lines: [
    'The panel is the ship: speed, depth and heading, the horizon, and the sea floor ahead.',
    'Tap the compass card to order a heading.',
    'Port and Stbd turn 10°. Fast and Slow change power a tenth at a time. Up and Dn change depth 50 m. Srfc takes her up; Stop stops her.',
    'NOE follows the sea floor; Cruise is super cruise. For docking and exact depths, ask me on the communicator.'] },
  nav: { who: 'helm', ch: 'Helm and navigation', lines: [
    'The big chart. Drag it to move; + and − zoom.',
    'Tap a place to pick it, then Plot a course. I steer round the land. LNAV on the bridge desk turns my steering on and off.',
    'A course does not set a speed: give me one, on the Helm or on the communicator.',
    'Search pattern sets out a search box for the Tern, or for an AURA once we have them.'] },
  sys: { who: 'engineering', ch: 'Engineering', lines: [
    'The ship at a glance: power, air, the hull and every system.',
    'Switches turn the lights and the big loads on and off.',
    'Repairs, valves and the work list are on the engineering computer, down in Engineering.'] },
  eng: { who: 'engineering', ch: 'Engineering', lines: [
    'Seven cards at the bottom: Life support, Ballast, Propulsion, Repairs, Emergency, Reactor, Electronics. Tap one; tabs above pick a system inside it.',
    'The ship shows that system: its pipes, pumps and valves where they sit in the hull.',
    'Tap a pump, valve, breaker or door on the ship to switch it. Green is running or open, red is stopped or shut.',
    'The strip under the ship has the reading, the health and REPAIR. Repairs is the work list: repairs first, then fitting, in your order (▲ ▼).',
    'My teams mend systems, not the hull. The hull is the dry dock\'s work, at Woods Hole.'] },
  sensors: { who: 'sensors', ch: 'Sonar and the sensors', lines: [
    'The scope shows what we hear. Tap a contact for what we know: then ID scan. Send AURA comes with the AURAs.',
    'PASSIVE SONAR listens; ACTIVE SONAR pings: it hears twice as far, but everyone hears it.',
    'PASSIVE SWEEP: one slow 360° listen round the ship. Silent: nobody hears us do it.',
    'MAPPING charts the sea floor 4 nm round us. Active map sweep charts 8 nm in one pulse, but it is loud.',
    'At a site: Passive scan listens and looks and files what we observe. Active survey pings it for 30 minutes and charts it in detail.'] },
  aura: { who: 'sensors', ch: 'AURAs', lines: [
    'Launch sends a drone out of its tube. The ship must be at 8 knots or less.',
    'Each card is one AURA: charge, range, and what it is doing.',
    'Orders: Investigate (tap a site), Search…, Relay to the surface, or Recall. Manual control lets you fly it.',
    'Out of link range they follow the lost-link steps and find their own way home.'] },
  comms: { who: 'communications', ch: 'Communications', lines: [
    'Links shows which channels reach the surface from where we are.',
    'Controls raises the antennas and the buoy, and Transmit report sends our reports and findings. The antenna needs 15 m or shallower.',
    'Contacts is the radio: hail a station or a ship.',
    'Mail is our inbox. Orders arrive there: read them, then Accept mission.'] },
  lab: { who: 'science', ch: 'The science lab', lines: [
    'Samples lists what Remora has brought aboard.',
    'Analysis: tap Analyse beside a sample. Each instrument runs one job at a time, and it takes time.',
    'A finding earns a grant once UOA has it: send it from Comms, Transmit report.',
    'Upgrades: spend the grants on research. Some upgrades the engineers fit at sea, some need the dry dock.'] },
  remora: { who: 'science', ch: 'The launch bay, Remora and the Tern', lines: [
    'Launch sends her out through the bay. Keep the ship at 8 knots or less while her doors are open.',
    'Drive her with the speed, heading and depth taps, or Go to a site. To floor holds her 1.5 m off the bottom.',
    'Tools: Sample collector (5 min), Core drill (15 min), Magnetometer. Floor tools work within 3 m of the bottom.',
    'She is on a 500 m tether: keep the ship close. Auto return brings her alongside; then Recover.'] },
  bay: { who: 'security', ch: 'The launch bay, Remora and the Tern', lines: [
    'Every craft in the bay: Remora, the Tern and the four AURA tubes, with their charge and state.',
    'The doors open to the sea: 8 knots or less while anything is going in or out.',
    'The Tern: set pilots and passengers, then Launch. Once she is out: Send to…, Fetch, Recall, Take aboard.',
    'Supply run sends the Tern to the nearest friendly dock for stores.'] },
};
const BRIEF_WHO = { helm: 'Marcus Chen', engineering: 'Chief Doyle', sensors: 'Alex Torres', communications: 'Nicole Brooks', science: 'Dr. Patel', security: 'Lt. Washington' };
function briefCard(name, b, close) {
  const face = portrait(b.who, 'brief-face');
  return el('div', { class: 'st-brief', role: 'dialog', 'aria-label': 'How this station works' },
    el('div', { class: 'brief-hd face-' + faceSideOf(b.who) }, face, el('div', {}, el('b', { text: (STATIONS[name] || {}).title || name }), el('small', { text: BRIEF_WHO[b.who] || '' }))),
    el('ol', { class: 'brief-list' }, ...b.lines.map((t) => el('li', { text: t }))),
    el('div', { class: 'row' }, el('button', { class: 'btn primary', text: 'Got it', onclick: close }),
      el('button', { class: 'btn', text: 'Read the manual', onclick: () => { close(); ctx.manualAt = b.ch; openStation('manual'); } })));
}
const WHERE = { bridge: 'Bridge', quarters: 'Quarters', walkway: 'Main corridor', walkway2: 'The hub', science: 'Science Lab', medbay: 'Medbay', launchbay: 'Launch Bay', engineering: 'Engineering', drydock: 'Dry dock' };   // the back button returns to the room you came from
const SYSTEM_TEXT = {
  communicator_tutorial: ['Communicator ready', 'Pin on. Tap the badge in the top-right corner to talk to your crew. ARIA, your executive officer, is waiting to hear from you.'],
};
const modules = {};
let tickN = 0;
// stamp each new message with the game date and time it arrived (the mission code knows nothing of the game clock)
document.addEventListener('comms-message', () => {
  const list = gameState.getProperty('mission.inbox') || [], last = list[list.length - 1];
  if (last && last.gameClock == null) gameState.updateProperty('mission.inbox', list.map((m, i) => i === list.length - 1 ? { ...m, gameClock: Math.round(sim.s.clock) } : m));
});
// a mission has a crew member speak. A line with `where` is said only when the Captain is in that room (the ship tour: the quarters tour in the quarters, the bridge in the bridge); otherwise it waits for him to walk in (B-064).
const waitingSay = () => gameState.getProperty('progress.pendingSay') || [];
document.addEventListener('crew-say', (e) => {
  const d = { ...e.detail, text: e.detail.text.replace(/\{lesson\}/g, lessonDesig) }, here = viewProbe.room ? viewProbe.room() : null;
  if (d.where && here !== d.where) gameState.updateProperty('progress.pendingSay', [...waitingSay(), { role: d.role, text: d.text, where: d.where, notice: d.notice }]);
  else say(d.role, d.text, 'mission', d.notice ? { notice: d.notice } : {});
});
document.addEventListener('location-enter', (e) => {
  const loc = e.detail && e.detail.location, due = waitingSay().filter((x) => x.where === loc);
  if (!due.length) return;
  gameState.updateProperty('progress.pendingSay', waitingSay().filter((x) => x.where !== loc));
  due.forEach((x, i) => setTimeout(() => say(x.role, x.text, 'mission', x.notice ? { notice: x.notice } : {}), 400 + i * 600));
});
let scene, current = null, missions = null, boarded = false;
const pendingModals = [];
let zoom = 1;
try { localStorage.removeItem('aquaNova_zoom'); } catch (e) { /* ignore */ }   // the text size setting is gone (owner, 2026-12-02): everyone at 1
const applyZoom = () => document.documentElement.style.setProperty('--zoom', zoom);
applyZoom();

// ---------- mission state helpers ----------
const objectives = () => gameState.getProperty('mission.objectives') || [];
const objStatus = (id) => (objectives().find((o) => o.id === id) || {}).status;
const hasPed = () => gameState.getProperty('progress.got_ped') === true;   // the PED lies on the bed until you take it
const commsLocked = () => ['active', 'waiting'].includes(objStatus('meetTheCrew_pickup_communicator'));   // not picked up yet (the step waits its turn behind 'find the communicator' since 2026-11-27)
// Real play is silent (no chirps, no ARIA) until the communicator pin is picked up. Automated tests skip the sign-in and are not hushed unless ?intake=1.
hush.fn = () => commsLocked() && !(navigator.webdriver && !/[?&]intake=1/.test(location.search));

viewProbe.fn = () => boarded && !!scene && scene.where === 'bridge' && !current && !ped && !comm;
viewProbe.room = () => (boarded && scene ? scene.where : null);   // the room the Captain is in (notify.inPerson: the crew there just speak)
viewProbe.bridge = () => boarded && !!scene && scene.where === 'bridge';   // the Captain is on the bridge (a station open or not): the crew who sit there talk to him in person

const flag = (k) => { if (gameState.getProperty('tutorial.' + k) !== true) { gameState.updateProperty('tutorial.' + k, true); gameState.updateProperty('progress.flags', { ...(gameState.getProperty('progress.flags') || {}), [k]: true }); } };   // saved, so a reload does not forget what the Captain has done   // lesson steps watch these
// Helm Lesson (under way, B-112): an ordered heading counts while that step is open (the compass card, the Port and Stbd keys, the communicator: all end in sim.setHeading)
{ const was = sim.setHeading; sim.setHeading = (h) => { was(h); if (!sim.s.docked && objStatus('helmLesson_heading') === 'active') flag('ordered_heading'); }; }
// ...and while the lesson runs, touching bottom or a bank does her no harm: the helm says so and she carries on
sim.lessonGrace = (kind) => { if (!objectives().some((o) => o.missionId === 'helmLesson' && o.status !== 'completed') || Math.hypot((sim.s.lat - 41.5223) * 60, (sim.s.lon + 70.6709) * 45) > 3) return false; say('helm', 'Easy, Captain, we touched. No harm done. Ease the power, turn back toward the buoys and try again.', 'mission'); return true; };
const ctx = {
  flag, closePed: () => closePed(),
  place: () => (current ? STATIONS[current.name].title : WHERE[scene.where] || scene.where),   // for bug notes
  openScene: (name) => openScene(name),
  closeComm: () => closeComm(),
  openComm: () => { closePed(); if (!comm) toggleComm(); },   // the PED's communicator button: a backup to the pin
  commReady: () => !$('#pin').hidden, commUnread: () => $('#pin').classList.contains('unread'),
  refreshScene: () => { scene && scene.update(); syncUI(); },
  zoom(d) { zoom = d === 0 ? 1 : Math.min(1.5, Math.max(0.8, +(zoom + d).toFixed(2))); applyZoom(); try { localStorage.setItem('aquaNova_zoom', zoom); } catch (e) { /* ignore */ } fit(); },
  objectives: () => objectives().map((o) => ({ text: o.description, done: o.status === 'completed' })),
};

// Keeps pickup, locks and similar UI in step with the mission. Runs at most once per frame.
let firstUI = true;
const syncUI = frameThrottle(() => {
  if (!scene) return;
  const locked = commsLocked();
  const readLog = gameState.getProperty('progress.read_welcome') === true;
  const inside = scene.inQuarters;
  scene.showItems({ pin: inside && locked && objStatus('meetTheCrew_find_communicator') === 'completed', ped: inside && !hasPed() });   // pin on the desk, PED on the bed: before or after the logbook
  scene.glow('Pick up communicator', inside && readLog); scene.glow('Pick up PED', inside && readLog);   // only after the logbook says what to do
  scene.glow('LOGBOOK', inside && locked && !readLog);   // a new game: the laptop glows until the welcome entry is read
  const toQuarters = locked && !!getPlayer() && objStatus('meetTheCrew_find_communicator') !== 'completed';   // told to report to quarters: light the way
  scene.glow('TO THE MAIN CORRIDOR ▼', toQuarters); scene.glow('QUARTERS', toQuarters);
  $('#ped-btn').hidden = !hasPed();   // the PED button stays in its corner over a station too, framed as everywhere (owner, 2026-11-29)
  const unread = (gameState.getProperty('mission.inbox') || []).filter((m) => !m.read).length;
  scene.glow('COMMS', unread > 0 && !(gameState.getProperty('mission.logged') || []).length);   // the first orders only (owner, 2026-12-02): after that Nicole's call is enough
  const pin = $('#pin');
  const quiet = firstUI; firstUI = false;   // the first pass only restores state: no chirp on load
  if (pin.hidden === locked) return;
  pin.hidden = locked;
  if (!locked) { pin.classList.remove('ring'); void pin.offsetWidth; pin.classList.add('ring'); if (!quiet) chirp(); }
});
document.addEventListener('pin-pulse', () => { const pin = $('#pin'); if (pin.hidden) return; pin.classList.remove('ring'); void pin.offsetWidth; pin.classList.add('ring'); });   // a crew line that is not shown: the pin pulses

// ---------- scene scaling: one picture (CLAUDE.md, owner 2026-12-07) ----------
// The whole game is one 4:3 picture: 320 x 240 art times the biggest whole number n that fits the safe area in device pixels, centred. The
// room stage (1920 x 1440) and the station pages, PED, communicator and corner buttons (1024 x 768) are all scaled to that box. Everything
// outside it is the bezel (Display > Monitor bezel) or plain dark; nothing else is drawn there.
const PAGE_W = 1024, PAGE_H = 768, ART_W = 320, ART_H = 240;
let bezCv = null;
export const picture = { left: 0, top: 0, w: 0, h: 0, n: 1 };
function fit() {
  const ae = document.activeElement;   // the iPad keyboard shrinks the visible area: keep the picture as it is while a text field has the keyboard (owner, 2026-12-09)
  if (picture.w && ae && /^(INPUT|TEXTAREA)$/.test(ae.tagName)) return;
  // B-099: the screen is the box the game paints in. window.innerHeight and the fixed body were both about 32 CSS px short of the real screen on the iPad in the Home Screen app, which put
  // the picture high and left a strip under the bezel. screenInfo.fullSize() takes the largest of the window, 100vh, 100lvh and (in the Home Screen app) the screen; the body (and the bezel)
  // fill it. The picture is centred in what the player can see: below the top safe-area inset (the status bar covers it) down to the bottom of the painted area (the home bar overlays, so the
  // bottom inset is not taken off), and between the left and right insets. n is the biggest whole number that fits that region.
  const { T, R, L } = measure(), full = fullSize(), vw = full.w, vh = full.h, W = vw - L - R, H = vh - T, dpr = window.devicePixelRatio || 1;
  Object.assign(document.body.style, { bottom: 'auto', right: 'auto', width: vw + 'px', height: vh + 'px' });
  document.documentElement.style.background = document.body.style.background = getBezel() ? BEZEL_CASE : '';   // the same colour as the bezel under it, so no strip can show
  if (W <= 0 || H <= 0) return;
  const n = Math.max(1, Math.floor(Math.min((W * dpr) / ART_W, (H * dpr) / ART_H))), bw = (ART_W * n) / dpr, bh = (ART_H * n) / dpr;
  const snap = (v) => Math.round(v * dpr) / dpr, left = snap(L + (W - bw) / 2), top = snap(T + (H - bh) / 2);   // centred in the visible region (B-099 round 3)
  Object.assign(picture, { left, top, w: bw, h: bh, n });
  const root = document.documentElement.style;
  root.setProperty('--pic-l', left + 'px'); root.setProperty('--pic-t', top + 'px'); root.setProperty('--pic-w', bw + 'px'); root.setProperty('--pic-h', bh + 'px');
  const wrap = $('#scene-wrap'), stage = $('#stage');
  if (wrap) Object.assign(wrap.style, { position: 'absolute', left: left + 'px', top: top + 'px', width: bw + 'px', height: bh + 'px', margin: '0' });
  if (stage) stage.style.transform = `scale(${bw / 1920})`;
  const tf = `translate(${left}px, ${top}px) scale(${bw / PAGE_W})`;
  for (const b of ['#station', '#ped-pop', '#comm-pop', '#hud'].map((q) => $(q)).filter(Boolean)) b.style.transform = tf;
  drawFrame(vw, vh, left, top, bw / ART_W);
}
/** The bezel: a pixel monitor case from the picture's edge to the screen's edge, in art pixels of the picture's size (pxFit.js drawBezel). */
function drawFrame(vw, vh, left, top, k) {
  if (!getBezel()) { if (bezCv) bezCv.hidden = true; return; }
  if (!bezCv) { bezCv = Object.assign(document.createElement('canvas'), { id: 'bezel' }); $('#app').append(bezCv); }
  const sx = Math.ceil(left / k), sy = Math.ceil(top / k), BW = sx + ART_W + Math.ceil((vw - left - ART_W * k) / k), BH = sy + ART_H + Math.ceil((vh - top - ART_H * k) / k);
  if (bezCv.width !== BW || bezCv.height !== BH || bezCv._s !== sx + ',' + sy) { bezCv.width = BW; bezCv.height = BH; bezCv._s = sx + ',' + sy; drawBezel(bezCv.getContext('2d'), BW, BH, sx, sy, 'AQUA NOVA'); }
  Object.assign(bezCv.style, { left: left - sx * k + 'px', top: top - sy * k + 'px', width: BW * k + 'px', height: BH * k + 'px' });
  bezCv.hidden = false;
}

// ---------- PED: a pop-up on top of the current screen, not a station ----------
let ped = null;
async function togglePed() {
  if (ped) return closePed();
  flag('opened_ped');
  const root = $('#ped-pop'), body = el('div', { class: 'st-body' });
  // The PED is a handheld: the PDA frame sits around it.
  root.replaceChildren(el('div', { class: 'ped-panel pda' },
    el('div', { class: 'pda-screen' },
      body),
    pdaFrame,
    el('div', { class: 'ped-corner tr' }), el('div', { class: 'ped-corner bl' })));   // one frame, decoded at start and reused: a new <img> each time showed the PED without its frame for a moment (owner, 2026-11-29)
  root.onclick = (e) => { if (e.target === root || e.target.classList.contains('ped-panel') || e.target.classList.contains('ped-corner')) closePed(); };   // tap outside the PDA, or on its frame (the panel now fills the stage, so there is no 'outside' left; owner, 2026-12-04)
  root.hidden = false;
  try {
    modules.ped ||= await import('./stations/ped.js');
    ped = { api: modules.ped.mount(body, ctx) }; ped.api.update();
  } catch (e) { console.error('PED failed', e); toast('Could not open the PED', 'error'); root.hidden = true; }
}
function closePed() {
  if (!ped) return;
  try { ped.api.destroy(); } catch (e) { console.error(e); }
  ped = null; $('#ped-pop').hidden = true; $('#ped-pop').replaceChildren();
}

// ---------- Communicator: a voice channel, shown as a blurred overlay over the current screen ----------
let comm = null;
const pdaFrame = el('img', { class: 'pda-frame', src: 'assets/pda-frame-43.webp', alt: '', draggable: 'false', decoding: 'sync' }); try { pdaFrame.decode().catch(() => {}); } catch (e) { /* older browsers decode on show */ }
// a brief ship note on the bridge's overhead panel for a new or lost sonar contact (owner, 2026-11-29)
const contactNote = (what, d) => viewProbe.bridge && viewProbe.bridge() && document.dispatchEvent(new CustomEvent('notice', { detail: { text: what, sub: d && d.brg != null ? `BEARING ${String(Math.round(((d.brg % 360) + 360) % 360)).padStart(3, '0')}°` : 'BEARING UNKNOWN' } }));   // two lines: what, then the bearing (owner, 2026-11-29)
const BRIDGE_CREW = new Set(['executiveOfficer', 'helm', 'sensors', 'communications']);   // they sit (or stand, ARIA) on the bridge
// When the communicator opens by itself (a crew member calls), it ignores taps for TAP_GUARD_MS, so one meant for what was underneath does not close it or pick a line.
document.getElementById('comm-pop').addEventListener('click', (e) => { const t = +(e.currentTarget.dataset.opened || 0); if (Date.now() - t < TAP_GUARD_MS) { e.stopPropagation(); e.preventDefault(); } }, true);
async function toggleComm(who = null, face = false, called = false) {   // called: the crew member opened the line (only what answers them is offered)   // face: the Captain tapped them in the same room, so no communicator is needed
  if (comm) { if (!who) return closeComm(); closeComm(); }   // opened on someone: start again on them
  if (commsLocked() && !face) return;
  if (!face) gameState.updateProperty('tutorial.communicator_opened', true); // "First Contact" step 3 (talking face to face does not count)
  const root = $('#comm-pop'), body = el('div', { class: 'st-body' });
  root.replaceChildren(el('div', { class: 'comm-panel' },
    el('div', { class: 'comm-top' }, el('small', { class: 'comm-live', text: '● voice channel open' })),
    body));
  root.onclick = (e) => { if (e.target.closest('button, .comm-reply, .comm-head, .comm-you, .comm-who-label, .rd-box')) return; if (comm && comm.api.advance && comm.api.advance()) return; closeComm(); };   // a tap anywhere but a button or text closes it, unless more lines are waiting: then it goes on to the next (owner, 2026-12-04)
  root.hidden = false;
  try {
    modules.crew ||= await import('./stations/crew.js');
    comm = { api: modules.crew.mount(body, ctx, { who, face: face && commsLocked(), called }) };   // before the pin: only the person in front of him
    const inPerson = who && (face || crewHere(who));   // in the same room as the Captain (notify.inPerson): no communicator, no squelch   // owner, 2026-11-29: the people beside him on the bridge do not use the communicator
    if (inPerson) root.querySelector('.comm-live').textContent = scene.where === 'bridge' ? '● on the bridge' : '● in person'; else sfx('radioSquelch', 0.7);
  } catch (e) { console.error('Communicator failed', e); toast('Could not open the communicator', 'error'); root.hidden = true; }
}
function closeComm(interrupted = false) {
  if (!comm) return;
  try { comm.api.destroy(); } catch (e) { console.error(e); }
  comm = null; $('#comm-pop').hidden = true; $('#comm-pop').replaceChildren();
  // someone called while the line was busy (owner, 2026-12-02: Nicole's "incoming message" waited unseen behind ARIA's): they come on next
  clearTimeout(nextCallT); if (interrupted) return; nextCallT = setTimeout(() => {
    if (comm || commsLocked() || (navigator.webdriver && !/[?&]callin=1/.test(location.search))) return;
    const id = waitingCallers()[0]; if (id) callOpen(id);
  }, 1600);
}
/** A crew member comes on: in person if they are in the room (no chirp), on the communicator with a chirp if not. */
function callOpen(id) { $('#comm-pop').dataset.opened = String(Date.now()); callChirp(id); toggleComm(id, false, true); }
let nextCallT = null;

// ---------- stations ----------
/** Nothing is loaded (the logbook is ejected): the Captain stays at the Logbooks page until one is loaded (owner, 2026-12-17). One plain line says why. */
// What runs on real time belongs to the moment it was started in: a revert or an eject drops it (a docking sequence, a report on its way); what matters to the game is in the saved state.
for (const ev of ['game-reverted', 'game-held']) document.addEventListener(ev, () => { cancelDock(); resetTransfer(); });
const logbookLocked = () => { if (!isEjected()) return false; document.dispatchEvent(new CustomEvent('logbook-locked')); return true; };
async function openStation(name) {
  if (isEjected() && name !== 'log') { logbookLocked(); return; }
  if (isEjected() && current && current.name === 'log') return;
  if (name === 'ped') return togglePed();
  if (name === 'crew') return toggleComm();
  if (current) closeStation();
  const def = STATIONS[name]; if (!def) return;
  if (!isCommissioned(name)) { if (hush.fn()) return; else say('aria', excuse(name)); return; }   // before the pin ARIA cannot speak: a note instead   // ARIA explains: she sees what is and is not commissioned
  const firstTime = gameState.getProperty('tutorial.opened_' + name) !== true;
  flag('opened_' + name);
  // the first time, whoever runs it shows the controls on a card (owner, 2026-12-02); the ? in the header shows it again
  if (name === 'log') gameState.updateProperty('progress.read_welcome', true);
  const root = $('#station');
  const chips = el('div', { class: 'st-chips' });
  const body = el('div', { class: 'st-body' });
  const brief = BRIEFS[name], toggleBrief = () => { const old = root.querySelector('.st-brief'); if (old) { old.remove(); return; } root.append(briefCard(name, brief, () => root.querySelector('.st-brief')?.remove())); };
  root.replaceChildren(el('header', { class: 'st-head' },
    el('button', { class: 'btn st-back', 'aria-label': 'Back', onclick: closeStation }, el('span', { class: 'st-arrow', text: '‹' }), el('span', { class: 'st-where', text: ' ' + (WHERE[scene.where] || 'Back') })), el('div', { class: 'st-title', text: def.title }), chips,
    brief ? el('button', { class: 'btn chip st-help', text: '?', 'aria-label': 'How this station works', onclick: toggleBrief }) : null), body);
  root.hidden = false; document.body.classList.add('has-line');
  if (firstTime && brief && !(navigator.webdriver && !/[?&]brief=1/.test(location.search))) setTimeout(() => { if (current && current.name === name && !root.querySelector('.st-brief')) toggleBrief(); }, 500);
  try {
    modules[name] ||= await import(`./stations/${FILES[name] || name}.js`);
    current = { name, api: modules[name].mount(body, ctx), chips };
    current.api.update(); updateChips();
  } catch (e) { console.error('Station failed', name, e); toast('Could not open ' + def.title, 'error'); root.hidden = true; document.body.classList.remove('has-line'); }
}
function closeStation() {
  if (!current) return;
  if (logbookLocked()) return;
  const leaving = current.name;
  try { current.api.destroy(); } catch (e) { console.error(e); }
  current = null; if (leaving === 'eng' && objStatus('seaTrialsAO_eng') === 'active') flag('left_eng'); document.body.classList.remove('has-line'); $('#station').hidden = true; $('#station').replaceChildren(); $('#ped-btn').hidden = !hasPed();   // "check out the engineering computer" is done when he leaves it, not when he opens it (B-085) $('#station').hidden = true; $('#station').replaceChildren(); $('#ped-btn').hidden = !hasPed();
  scene.update(); syncUI();
}
function updateChips() {
  if (!current) return;
  const s = sim.s;
  const txt = `SPD ${s.speed.toFixed(1)} · DEP ${Math.round(s.depth)} · HDG ${pad(s.heading)}`;
  if (current.chips.textContent !== txt) current.chips.textContent = txt;
}
// a power-assisted door between rooms (opens, then shuts behind), and the engine room's own noise while the Captain is in it
const ROOMS = ['bridge', 'walkway', 'walkway2', 'quarters', 'science', 'medbay', 'launchbay', 'engineering', 'drydock'];
let lastRoom = null, engineLoop = null;
// Where each sound is heard (owner, 2026-11-27): a room's own sounds only in that room (sonar blips and the depth warning on the bridge,
// the hatches, flooding and launches in the launch bay); the hull, the alarms, the drive, doors and the communicator everywhere.
const HEARD_IN = { sonarContact: 'bridge', sonarLost: 'bridge', depthAlarm: 'bridge', teletype: 'bridge',
  torpedoLaunch: 'launchbay', hatchOpen: 'launchbay', hatchClose: 'launchbay', airlockFlood: 'launchbay', airlockDrain: 'launchbay', bayFlood: 'launchbay', bayPump: 'launchbay' };
const heardHere = (name, room = HEARD_IN[name]) => !room || lastRoom === room;
const play = (name, vol = 1, room) => (heardHere(name, room) ? sfx(name, vol) : 0);
function roomSound(name) {
  if (!ROOMS.includes(name)) return;
  const walk = (r) => r === 'walkway' || r === 'walkway2';   // the two walkways join with no door between them
  if (lastRoom && lastRoom !== name && !(walk(lastRoom) && walk(name)) && lastRoom !== 'drydock' && name !== 'drydock') { sfx('doorOpen'); setTimeout(() => sfx('doorClose'), 1300); }   // through the door, and it shuts behind (owner, 2026-11-27)
  lastRoom = name;
  if (name === 'engineering' && !engineLoop) engineLoop = sfxLoop('engineRoom', 0.8);
  else if (name !== 'engineering' && engineLoop) { engineLoop.stop(); engineLoop = null; }
}
/** Through the airlock between the launch bay and the dock (owner, 2026-12-10): the pressure sound, the hatch, then the other room. */
let airlockBusy = false;
function airlockTo(room) {
  if (airlockBusy) return; airlockBusy = true;
  sfx('airlockDrain', 0.8); setTimeout(() => sfx('hatchOpen', 0.9), 1300);
  setTimeout(() => { airlockBusy = false; openScene(room); }, 2400);
}
document.addEventListener('manny-splash', () => { if (document.querySelector('.scene.drydock:not([hidden])')) airlockTo('launchbay'); });   // B-060: Splash now ends the yard work and takes the Captain back aboard, still docked
function openScene(name) {
  if (name !== 'log' && logbookLocked()) return;
  if (name === 'bridge' && !isOpen('bridge')) name = 'enter-bridge';   // the bridge's doors open it directly: before the pin they are locked (rooms.js)
  if (name.startsWith('enter-')) {   // a door into a room the story may not have opened yet
    const room = name.slice(6);
    if (!isOpen(room)) { const o = ctx.objectives().find((x) => !x.done), t = o ? o.text.split(/(?<!\bDr)(?<!\bLt)(?<!\bMr)\.\s+(?=[A-Z])/)[0].replace(/[.\s]+$/, '').replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase()) : 'carry on with what we are doing'; const line = (LOCKED[room] || 'That door stays shut for now, {captain}. For now I suggest we {task}.').replace('{task}', t); if (hush.fn()) return; say('aria', line); return; }   // before the pin the door just stays shut: ARIA has not been met (owner, 2026-12-04)
    name = room;
  }
  visit(name);   // the people who work here are now on the communicator
  if (name === 'launchbay' && commsLocked() && gameState.getProperty('progress.met.yardForeman') && !gameState.getProperty('progress.met.security')) setTimeout(() => toggleComm('security', true), 1200);   // coming aboard from the Dry Dock: Washington meets him here
  if (name === 'science' && !gameState.getProperty('progress.labIntro')) {   // the first time in: Dr. Patel shows the Captain round (owner, 2026-12-02)
    gameState.updateProperty('progress.labIntro', true);
    const remora = (gameState.getProperty('mission.objectives') || []).some((o) => o.missionId === 'remoraCheckout' && o.status !== 'completed');
    setTimeout(() => say('science', `Welcome to my lab, Captain. ${remora
      ? 'This is where the science happens. On the left, past the specimen tank, is the ROV station: that is Remora, our science ROV. She works on a 500 metre tether, collects and drills, and brings it all home to us. The big console at the back is the lab computer, where we analyse what she brings. Shall we start with Remora? Tap the ROV station to launch her. Keep us at 8 knots or less while her doors are open.'
      : 'The ROV station on the left runs Remora, our science ROV. The big console at the back is the lab computer: samples, analysis and research. Come and see me whenever you like.'}`, 'mission'), 900);
  }
  roomSound(name);
  if (name.startsWith('talk-')) { const id = name.slice(5); if (gameState.getProperty(`contacts.crew.${id}`)) gameState.updateProperty(`contacts.crew.${id}.known`, true); return toggleComm(id, true); }   // a tap on a crew member in a room: talk to them in person (no communicator needed; owner, 2026-11-29) (meeting them in person makes them reachable)
  if (['bridge', 'walkway', 'walkway2', 'science', 'medbay', 'launchbay', 'engineering'].includes(name)) setTimeout(() => document.dispatchEvent(new CustomEvent('location-enter', { detail: { location: name } })), 0);
  if (name === 'quarters') {
    closeStation(); scene.show('quarters');
    document.dispatchEvent(new CustomEvent('location-enter', { detail: { location: 'quarters' } }));
  } else if (name === 'bridge') { closeStation(); scene.show('bridge'); gameState.updateProperty('progress.been_bridge', true); }
  else if (name === 'walkway') { closeStation(); scene.show('walkway'); }
  else if (name === 'walkway2') { closeStation(); scene.show('walkway2'); }
  else if (name === 'sleep') sleepDialog();
  else if (name === 'sleepAway') sleepDialog();
  else if (name === 'science') { closeStation(); scene.show('science'); }
  else if (name === 'launchbay') { closeStation(); scene.show('launchbay'); }
  else if (name === 'medbay') { closeStation(); scene.show('medbay'); }
  else if (name === 'medbay-station') say('aria', 'The medbay equipment is not commissioned yet, Captain.');
  else if (name === 'bay-airlock') {   // the airlock door LAUNCH BAY 2: the way out to the dock (owner, 2026-12-10). Only in the dry dock for now; harbours and ports come later.
    if (!(sim.outOfWater && sim.outOfWater())) say('engineering', 'The outer door leads to a pier, Captain, and we are not alongside one that is dry. Underway the Tern takes you to a port.');
    else airlockTo('drydock');
  }
  else if (name === 'drydock-sub') airlockTo('launchbay');   // tap the submarine: back aboard
  else if (name === 'lab-samples' || name === 'lab-analysis' || name === 'lab-research') { ctx.labTab = name.slice(4); ctx.labOnly = true; openStation('lab'); }   // a bench shows only its own page
  else if (name === 'lab') { ctx.labTab = 'samples'; ctx.labOnly = false; openStation('lab'); }
  else if (name.startsWith('main-')) { ctx.mainTab = name.slice(5); openStation('main'); }   // the centre display: the Main display page, on the page the desk shows   // the main computer offers all three
  else if (name === 'engineering') { closeStation(); scene.show('engineering'); }
  else if (name === 'drydock') { closeStation(); scene.show('drydock'); }
  else if (name === 'eng-bench') say('engineering', 'The workbench is not set up yet, Captain. Use the console for the ship\'s systems.');
  else if (name === 'pickup-ped') { gameState.updateProperty('progress.got_ped', true); setTimeout(() => { const b = $('#ped-btn'); if (!b) return; b.classList.add('first-pulse'); setTimeout(() => b.classList.remove('first-pulse'), 4600); }, 300); }   // the PED icon appears and pulses a few times (owner, 2026-12-05)
  else if (name === 'pickup') document.dispatchEvent(new CustomEvent('item-pickup', { detail: { itemId: 'communicator' } }));
  else openStation(name);
  syncUI();
}

// ---------- sleep: jump the game clock forward ----------
// ---- AURA lost-link reports (owner, 2026-11-30). Nicole reports what the ship knows: when the link went, what the protocol says the AURA
// should be doing by now, and, when it is back, the AURA's own account of what it did. Map: the last known position with a '?'. ----
function auraDoing(m) {
  const poi = m.target != null ? sim.s.pois.find((p) => p.id === m.target) : null, lost = m.reachFor != null ? sim.s.auras.find((q) => q.n === m.reachFor) : null;
  return { escort: 'holding formation', task: `investigating ${poi ? poi.name : 'a site'}`, search: 'running a search pattern', trail: 'investigating a contact', relay: 'relaying for us', recall: 'coming home', manual: 'under manual control', reach: `reaching toward ${lost ? auraName(lost) : 'a lost AURA'} as a relay` }[m.mode] || 'on its order';
}
const pad3b = (n) => String(Math.round(((n % 360) + 360) % 360)).padStart(3, '0');
/** What the ship knew when the telemetry went: what the AURA was doing, the contact or site, and why the link dropped. */
function noteLoss(w) {
  const f = w.loss; if (!f) return;
  if (f.mode === 'trail' && f.trail) {
    const a = traffic.traffic.active.find((x) => String(x.v.id) === f.trail.id), d = desigOf('ship:' + f.trail.id) || desigOf(f.trail.id);
    f.contact = { id: f.trail.id, desig: d, brg: a ? a.brg : null, name: a && a.v.ident ? a.v.name : null };
  } else if (f.mode === 'task' && f.target != null) { const p = sim.s.pois.find((q) => q.id === f.target); if (p) f.contact = { site: p.name, brg: toward(sim.s, p).brg }; }
  f.why = ['trail', 'task', 'search'].includes(f.mode) ? 'its work took it out past our link range' : sim.s.speed > 12 ? 'we left it behind' : 'it fell outside our link range';
}
/** A helper for a lost AURA: a free one with its own link and the charge for it; nobody if a known hostile is near the lost one's last position. */
function reachHelper(w) {
  const s = sim.s, k = sim.auraSeen(w);
  if (traffic.traffic.active.some((a) => a.v.stance === 'hostile' && a.v.ident && toward(a, k).nm < 3)) return { why: 'hostile' };
  const h = s.auras.filter((q) => q !== w && q.mode === 'escort' && !q.dark && !q.dead && !q.arrived && (q.bat == null ? 100 : q.bat) >= 40 && sim.auraLink(q).raw).sort((a, b) => toward(a, k).nm - toward(b, k).nm)[0];
  return h ? { helper: h } : { why: 'none' };
}
// Alex (sensors) runs the AURAs and offers to send a second one out as a relay; the Captain decides (owner, 2026-11-30). While the
// Captain sleeps, ARIA decides for him. The offer stands until it is answered, the lost AURA is back, or the helper is no longer free.
sim.reachOffer = () => { const o = sim.s.reachOffer; if (!o) return null; const lost = sim.s.auras.find((q) => q.n === o.lost); if (!lost || !lost.dark) { sim.s.reachOffer = null; return null; } const r = reachHelper(lost); return r.helper ? { lost, helper: r.helper } : null; };
sim.acceptReach = () => { const o = sim.reachOffer(); sim.s.reachOffer = null; if (!o) return null; sim.reachFor(o.helper.n, o.lost.n); return o; };
sim.declineReach = () => { const o = sim.reachOffer(); sim.s.reachOffer = null; return o; };
function offerReach(w) {
  const s0 = sim.s;   // once per loss: not again while an offer stands, a helper is already out, or Alex asked in the last 10 minutes
  if ((s0.reachOffer && s0.reachOffer.lost === w.n) || s0.auras.some((q) => q.mode === 'reach' && q.reachFor === w.n) || s0.clock - (w.offerAt || -1e9) < 600) return;
  w.offerAt = s0.clock;
  const r = reachHelper(w);
  if (!r.helper) { if (r.why === 'hostile') say('sensors', `There is a hostile near ${auraName(w)}'s last position, Captain. I am not sending another AURA after it.`); return; }
  sim.s.reachOffer = { lost: w.n, at: sim.s.clock };
  if (sim.away) {   // the Captain is asleep: ARIA has the con and makes the call
    const o = sim.acceptReach(); if (o) awayNote(`ARIA sent ${auraName(o.helper)} out as a relay toward ${auraName(o.lost)}.`);
    return;
  }
  say('sensors', `Captain, I can send ${auraName(r.helper)} out along ${auraName(w)}'s last bearing as a relay. It stays inside our own link, so we will not lose two. Your call: tell me on the communicator, or use the AURA page.`, 'mission', { notice: 'SENSORS: RELAY?' });
}
// ---- AURA lost telemetry (owner, 2026-11-30). Uncrewed craft have telemetry; the Tern has comms. Nicole reports what the ship knows:
// when the link went, what the protocol says the AURA should be doing by now, and, when it is back, the AURA's own account. ----
function auraComms({ aura: w, kind, via, loss }) {
  const n = auraName(w), hhmm = (t) => clockText(t);
  // Alex reports the control link (owner, 2026-12-09: not Nicole). Routine link changes are not worth a call each: none while the ship is in super cruise
  // (the flow noise drowns the link, it is expected), and the rest at most one every ten minutes, in different words each time.
  if (kind === 'manual-lost' || kind === 'lpi') {
    const now = sim.s.clock;
    if (shipCruising() && !loss) return;
    if (now - (auraComms.at || -1e9) < 600) return;
    auraComms.at = now; auraComms.n = ((auraComms.n || 0) + 1) % 3;
    const out = sim.s.auras.filter((q) => !sim.auraLink(q).raw).map((q) => auraName(q)), who = out.length > 1 ? `${out.slice(0, -1).join(', ')} and ${out[out.length - 1]}` : n;
    if (kind === 'lpi') { say('sensors', [`${who} ${out.length > 1 ? 'are' : 'is'} past the control link, Captain. On LPI: orders only, no manual flying.`, `Captain, ${who} drifted out of the ${sim.auraLink(w).max}-mile link. Still with us over LPI.`, `${who}: LPI only now, Captain. It will keep ${auraDoing(w)}.`][auraComms.n]); return; }
    say('sensors', [`Captain, ${n} has lost the control link: no manual control${loss ? ', and its super cruise has dropped out' : ''}. It holds where it is until we are closer.`, `${n} dropped off the control link and has stopped, Captain. Slow down or close the range and I will get it back.`, `Lost the link to ${n}, Captain. It is holding position.`][auraComms.n], 'mission'); return;
  }
  if (kind === 'lost') {
    noteLoss(w); const f = w.loss || {}, k = f.from ? toward(sim.s, f.from) : null;
    say('sensors', `Captain, we have lost telemetry with ${n}. Last contact ${f.from ? `at ${hhmm(f.from.at)}, bearing ${pad3b(k.brg)}, ${k.nm.toFixed(1)} miles` : 'just now'}, ${auraDoing(f)}. Its protocol is to try LPI, then quietly try to return to us on an intercept of our course. If it has not checked in within ${AURA_LOST_MIN} minutes it will surface and call. I will let you know as soon as we re-establish telemetry.`, 'mission', { notice: `${n.toUpperCase()}: NO TELEMETRY` });
    offerReach(w);
    return;
  }
  if (kind === 'overdue-surface') { say('sensors', `Still no telemetry from ${n}, Captain, and it has been ${AURA_LOST_MIN} minutes. It will be falling back to the surface to call us, and we only hear that at periscope depth or with a relay up. I will let you know when we re-establish telemetry.`, 'mission'); return; }
  if (kind === 'overdue-ping') { say('sensors', `${2 * AURA_LOST_MIN} minutes and still nothing from ${n}, Captain. It will be falling back to a single ping every ${AURA_LOST_MIN} minutes as it heads our way. A ping only tells us where it is; it is not a link. Alex is listening for it. I will let you know when we re-establish telemetry.`, 'mission'); return; }
  if (kind === 'relinked') {
    const f = loss || {}, st = f.steps || [];
    const means = { link: 'on the control link', lpi: 'via LPI', surface: 'on the surface' }[via] || '';
    // what it saw while we could not hear it: identifications by camera come in now
    const saw = Object.entries(f.saw || {}); let found = '';
    for (const [id, v] of saw) { const a = traffic.traffic.active.find((x) => String(x.v.id) === String(id)); if (a) a.v.ident = true; }
    const c = f.contact;
    if (c && c.id != null && (f.saw || {})[c.id]) { const v = f.saw[c.id]; found = ` ${n} positively identified the contact optically as the ${v.name}, ${v.label.toLowerCase()}, ${v.faction}.`; if (w.trail) w.trail.said = true; }
    else if (c && c.id != null && !c.name) found = ` ${n} did not get close enough to identify the contact.`;
    const others = saw.filter(([id]) => !c || String(id) !== String(c.id)).map(([, v]) => `the ${v.name}`);
    if (others.length) found += ` On the way it also saw ${others.join(' and ')}.`;
    const what = c && (c.desig != null || c.id != null) ? `investigating a contact we detected${c.brg != null ? ` at bearing ${pad3b(c.brg)}°` : ''}${c.desig ? ` (${c.desig})` : ''}` : c && c.site ? `investigating ${c.site}${c.brg != null ? `, bearing ${pad3b(c.brg)}°` : ''}` : auraDoing(f);
    if (w.mode === 'trail' && f.contact && (f.saw || {})[f.contact.id]) { w.mode = 'escort'; w.trail = null; w.route = null; }   // its look is done: back to the screen
    const now = w.mode === 'recall' ? `is now coming home${w.low ? ' on a low battery' : ''}` : `is now returning to ${auraDoing(w)}`;
    say('sensors', `Captain, ${n} is back ${means} and ${now}. It lost the link while it was ${what}: ${f.why || 'it fell outside our link range'}.${found}${via === 'lpi' ? ` On LPI (${AURA_LPI_NM * sim.lpiFactor(w)} miles, any depth, shorter at speed) it takes orders only: no manual flying until it is inside the control link.` : via === 'surface' ? ' It is calling from the surface, so we hear it only near periscope depth or with a relay up.' : ''}`, 'mission', { notice: `${n.toUpperCase()}: TELEMETRY BACK` });
  }
}

function sleepDialog() {
  // One tap per choice (owner, 2026-11-28: better buttons). Both kinds run the passage with the XO in charge and end with the XO's briefing.
  const s = sim.s;
  const kt = Math.max(s.speed, s.throttle * sim.maxKt());
  const eh = s.wpt && kt > 0.5 && !s.docked ? sim.etaHours() : null;
  const eta = eh == null ? null : Math.min(96, Math.ceil(eh * 10) / 10 + 0.1);
  const fmt = (h) => { const m = Math.round(h * 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
  const big = (text, fn, cls = '') => el('button', { class: `btn sl-btn ${cls}`, text, onclick: fn });
  let close = () => {};
  const jump = (h) => { close(); saveBeforeSleep(); showBriefing(skipTime(h)); ping(); liveNav(); syncUI(); scene.update(); };
  const real = (cap) => { close(); saveBeforeSleep(); armAway(cap); awayScreen(cap); syncUI(); };
  const status = `${clockText()}${s.docked ? ' · docked: shore power charges the ship' : s.wpt ? ` · ${s.wpt.name}${eta ? ` in ${fmt(eta)}` : ''}` : ' · no course set'}`;
  // A toggle, Time warp or Sleep, then one tap on a length starts it (owner, 2026-11-30: tidier; "Until 06:00" removed).
  const NOTE = { warp: 'Time warp: the time passes at once. The XO runs the ship and briefs you.', sleep: 'Sleep runs in real time: one hour asleep is one hour of game time, so you can close the app and the time passes while you are away. When you come back the game catches up. The crew keep the con for up to the length you pick.' };
  const warpB = big('Time warp', () => pick('warp')), sleepB = big('Sleep', () => pick('sleep'));
  const note = el('p', { class: 'sl-note' }), lens = el('div', { class: 'sl-row' });
  const pick = (k) => {
    warpB.classList.toggle('primary', k === 'warp'); sleepB.classList.toggle('primary', k === 'sleep'); note.textContent = NOTE[k];
    lens.replaceChildren(...(k === 'warp' ? [eta && big(`Until arrival · ${fmt(eta)}`, () => jump(eta), 'primary'), ...[1, 2, 4, 8, 12].map((h) => big(`${h} h`, () => jump(h)))] : [eta && big(`Until arrival · ${fmt(eta)}`, () => real(eta), 'primary'), ...AWAY_CAPS.map((h) => big(`${h} h`, () => real(h)))]).filter(Boolean));   // owner, B-004: sleep until we get there, as time warp does
  };
  const body = el('div', { class: 'sl' },
    el('p', { class: 'sl-status', text: status }),
    el('div', { class: 'sl-mode' }, warpB, sleepB),
    note,
    el('div', { class: 'sl-h', text: 'How long' }),
    lens);
  pick('sleep');   // Sleep is the default (owner, 2026-12-04)
  close = modal({ title: 'Sleep', body, actions: [{ label: 'Cancel' }] });
}

// "Crew has the con" screen: shown while the app is open and the Captain sleeps. Closing the app is fine.
let awayClose = null;
function awayScreen(cap) {
  // owner, 2026-12-02: no "Wake up now" button to tap by mistake. The good-night words, then the screen fades to black with Zs drifting
  // across it until the app is closed. Coming back to the app asks whether he wants the con (onWake -> stillAsleep). To wake with the app
  // still open: press and hold the screen (a tap only shows that hint).
  const hint = el('div', { class: 'zz-hint', text: 'Press and hold to wake' });
  const ov = el('div', { class: 'zz', role: 'dialog', 'aria-label': 'Asleep' },
    el('div', { class: 'zz-words' }, el('b', { text: 'Good night, Captain' }), el('p', { text: `The crew have the con for up to ${cap} hours. You can close the app now. When you open it again I will catch the ship up, tell you where we are, and ask whether you want the con.` })),
    el('div', { class: 'zz-sky' }, ...Array.from({ length: 9 }, (_, i) => el('span', { class: 'zz-z', text: 'Z', style: `top:${8 + ((i * 37) % 80)}%;animation-delay:${(i * 1.7).toFixed(1)}s;font-size:${18 + ((i * 13) % 28)}px` }))),
    hint);
  let held = null, hintT = null;
  const wake = () => { close(); const rep = wakeNow(); syncUI(); scene.update(); showBriefing(rep); };
  ov.addEventListener('pointerdown', (e) => { e.preventDefault(); hint.classList.add('on'); clearTimeout(hintT); held = setTimeout(wake, 1500); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((n) => ov.addEventListener(n, () => { clearTimeout(held); clearTimeout(hintT); hintT = setTimeout(() => hint.classList.remove('on'), 2500); }));
  const close = () => { clearTimeout(held); clearTimeout(hintT); ov.remove(); if (awayClose === close) awayClose = null; };
  document.body.append(ov); requestAnimationFrame(() => ov.classList.add('dark'));
  awayClose = close;
}
/** Back while the crew have the con: where we are, then Take the con (the XO's briefing) or Keep sleeping. */
function stillAsleep(rep) {
  const s = sim.s, a = rep.away, b = briefing(rep);
  const kt = Math.max(s.speed, s.throttle * sim.maxKt()), eh = s.wpt && kt > 0.5 ? sim.etaHours() : null;
  const left = Math.max(0, a.maxH - rep.elapsedS / 3600);
  const fmt = (h) => { const m = Math.round(h * 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
  const lines = [b.lines[1], a.stop && a.stop.kind !== 'cap' ? b.lines.find((l) => /^\d\d:\d\d: (we arrived|Helm stopped|the |we lost)/.test(l)) : null,
    eh != null ? `${s.wpt.name} in about ${fmt(eh)}.` : null, `The crew keep the con for up to ${fmt(left)} more.`].filter(Boolean);
  awayClose = modal({ title: 'Still asleep, Captain', body: el('div', {}, ...lines.map((t) => el('p', { text: t })), el('p', { class: 'sl-h', text: 'Would you like the con?' })),
    actions: [{ label: 'Keep sleeping', run: () => { awayClose = null; awayScreen(Math.max(1, Math.round(left))); } },
      { label: 'Take the con', primary: true, run: () => { awayClose = null; const r = wakeNow(); syncUI(); scene.update(); showBriefing(r); } }] });
}
/** The situation report after a sleep or a time warp (owner, B-008): ARIA speaks it on the communicator, in the first person, not a popup. */
function showBriefing(rep) {
  if (!rep) say('aria', 'Good morning, {captain}. Nothing to report. The ship is as you left her.', 'mission', { key: 'briefing' });
  else say('aria', 'Good morning, {captain}. ' + briefing(rep).lines.join(' '), 'mission', { key: 'briefing' });
  ping(); liveNav(); syncUI(); scene && scene.update();
}

// ---------- status line (no buttons: stations open from hotspots in the rooms) ----------
function buildDock() {
  const dock = $('#dock');
  const status = el('div', { class: 'dock-status' });
  const st = { clock: el('span'), pos: el('span'), obj: el('span'), eng: el('span'), bat: el('span') };
  status.append(st.clock, st.pos, el('span', { class: 'sp' }), st.obj, st.eng, st.bat);   // the hull and the systems in a few words (damage step 2)
  dock.replaceChildren(status);
  return st;
}

// ---------- mission events ----------
function showSystemDialogue(id) {
  const t = SYSTEM_TEXT[id]; if (!t) return;
  const run = () => modal({ title: t[0], body: el('p', { text: t[1] }), actions: [{ label: 'OK', primary: true }] });
  if (boarded) run(); else pendingModals.push(run);
}
document.addEventListener('show-dialogue', (e) => { if (e.detail.characterId === 'system') showSystemDialogue(e.detail.dialogueId); });
document.addEventListener('comms-message', (e) => {
  // Nicole's notice lasts only while that message is unread (owner, 2026-11-27): read it at the Comms station first and she has nothing to say.
  const inbox = gameState.getProperty('mission.inbox') || [], m = inbox[inbox.length - 1], id = m && m.id;
  const unread = () => { const x = (gameState.getProperty('mission.inbox') || []).find((q) => q.id === id); return !!x && !x.read; };
  const mayday = /MAYDAY|distress/i.test(String(e.detail.subject || ''));   // a distress call may interrupt; ordinary mail waits its turn
  if (boarded) say('comms', mayday ? 'Captain, sorry to interrupt: a MAYDAY has come in.' : 'Captain, we have an incoming message.', 'mission', { urgent: mayday, notice: mayday ? 'MAYDAY' : 'INCOMING MESSAGE', key: 'mail-' + id, valid: id ? unread : undefined, keep: mayday ? `A MAYDAY has come in from ${e.detail.from}. I have it at my console.` : `We have an incoming message from ${e.detail.from}. I am holding it at my console.` });
  syncUI();
});
// Sea Trials' optional "meet your crew" step: a line opened to anyone but ARIA
document.addEventListener('crew-talk', (e) => { const id = e.detail && e.detail.id; if (id && id !== 'executiveOfficer') flag('talked'); });
// Time-critical mail (owner, 2026-12-02: "will the game pause if I'm sleeping or in time warp?"). A distress call wakes the Captain from a live "XO has the con" (a time skip already stops for any offer: away.js runCatchUp).
sim.on((type, data) => {
  if (type !== 'mission-offer' || sim.muted) return;
  const urgent = /distress|mayday|sinking|survivor|disabled/i.test(String(data && data.name || '')) || !!(data && data.distress);
  if (urgent && sim.away) setTimeout(() => { if (!sim.away) return; if (awayClose) { awayClose(); awayClose = null; } const r = wakeNow(); syncUI(); scene.update(); showBriefing(r); say('aria', 'Sorry to wake you, {captain}. A distress call has come in, and it will not wait.', 'mission'); }, 300);
});
const etaText = (h) => { const m = Math.max(1, Math.round((h || 0) * 60)); return m >= 90 ? `${Math.floor(m / 60)} hours ${m % 60} minutes` : `${m} minutes`; };
let lastReportAt = -1e9; document.addEventListener('report-sent', () => { lastReportAt = Date.now(); });
// The first grants paid (owner, 2026-12-02): Dr. Patel says once what they are for, and why sampling one place again pays little
document.addEventListener('grants-paid', (e) => {
  if (gameState.getProperty('progress.grantTalk')) return; gameState.updateProperty('progress.grantTalk', true);
  const { n, total } = e.detail || {};
  setTimeout(() => say('science', `UOA has paid our first grants, Captain: ${n === 1 ? "one finding" : `${n} findings`}, ${econMoney(total)} in all. The team is thrilled. That money is ours to spend: I would put it into research, the lab upgrades that make us better at all of this. Lieutenant Washington will tell you to keep some for supplies, and he is right: food, spares, sample gear and scrubbers all come out of the stores, and a resupply costs money. One thing to know: UOA pays for what is new. A kind of sample from a place we have not analysed before earns the full $10,000; the same thing again earns $1,000. New places, Captain.`, 'mission'), 6000);
});
// A new mission starts quietly (owner, 2026-11-27): it is in the PED under Missions and Tasks, and its orders come by mail.
document.addEventListener('mission-notify', (e) => {
  if (!boarded || e.detail.tutorial) return;   // tutorial steps are ticked off in the PED without ARIA announcing them
  if (e.detail.subtitle === 'Objective Complete') {   // ARIA keeps it short: done, and what is next
    const all = objectives(), open = all.filter((o) => o.status !== 'completed' && !(lessonOn() && (o.id === 'seaTrials_rest' || o.id === 'seaTrials_crew'))), next = open.find((o) => LESSONS.includes(o.missionId)) || open[0], done = all.find((o) => o.description === e.detail.title && o.status === 'completed');
    // ARIA is the XO: she reports and proposes, she does not order the Captain about (owner, 2026-12-05). Only the goal is spoken (the first sentence of the task), never the screen directions.
    const goal = next && next.description.split(/(?<!\bDr)(?<!\bLt)(?<!\bMr)\.\s+(?=[A-Z])/)[0].replace(/[.\s]+$/, '').replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
    if (done && done.id === 'seaTrialsAO_speed') return;   // the jets trial goes on: Marcus and Doyle speak for it (B-128)
    say('aria', done && done.doneSay ? done.doneSay : crewLine(goal ? 'aria.done' : 'aria.doneLast', { goal }, goal ? `Logged, {captain}. Next on our list is to ${goal}.` : 'Logged, {captain}.', e.detail.title), 'mission', { hold: false, key: 'objective-done' }); return;   // key: several at once leave only the latest (owner, 2026-12-02)
  }
  if (e.detail.subtitle !== 'Mission Complete!') return;   // no "New Mission Started" from ARIA
  // ARIA congratulates the Captain once the mission is done. Most missions end with the report to UOA, so she waits a few seconds to come in
  // after Nicole's "Report is out". This only speaks: the report's transfer and UOA's reply mail keep their own timing (transfer.js).
  const name = e.detail.title;
  setTimeout(() => {   // decided after the wait: the report-sent event can reach the mission manager before it reaches the line below
    const reported = Date.now() - lastReportAt < 15000;   // did this mission end with the report going out?
    const lines = reported ? [
      `Well done, {captain}. ${name} is complete, and UOA has your report.`,
      `That is ${name} finished and reported, {captain}. A good piece of work. The crew did well, and so did you.`,
      `${name} is complete and the report is with UOA, {captain}. Nicely done.`,
    ] : [
      `Well done, {captain}. ${name} is complete.`,
      `That is ${name} finished, {captain}. A good piece of work. The crew did well, and so did you.`,
      `${name} is complete, {captain}. Nicely done.`,
    ];
    let h = 0; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    say('aria', lines[h % lines.length], 'mission');
  }, 5000);
});   // objectives live in the PDA Tasks, not the communicator

function firstVisit(poi) {
  const seen = gameState.getProperty('progress.areasExplored') || [];
  const key = poi.name.toLowerCase().replace(/\s+/g, '_');
  if (seen.includes(key)) return;
  gameState.updateProperty('progress.areasExplored', [...seen, key]);
  try { saveManager.addJournal(makeJournalEntry(`Arrived at ${poi.name}. ${poi.text}`)); } catch (e) { console.warn('journal', e); }   // a note in the PED journal, not the logbook (owner, 2026-11-27)
}

// ---------- boot ----------
/** Lesson steps that watch a flag are re-checked now and then, so a step the Captain has already done (or that was missed) still counts.
 *  Charting a Course (to Vineyard Ledge): the flags below come from the ship's own state, so being there already counts. */
// Lesson flags that come from ship state rather than from a button press.
let limitsWarned = false;   // the en-route limits reminder, once a session
function syncLessonFlags() {
  if (!missions) return;
  const s = sim.s, ledge = (p) => p && p.name === 'Vineyard Ledge';
  // a destination at the ledge counts however it was made: the charted place, or a Lat/Long or bearing waypoint within half a mile (owner, 2026-11-29)
  const LP = s.pois.find(ledge), dest = s.wpt || (s.fixes && s.fixes[s.fixes.length - 1]), atLedge = (p) => !!p && (ledge(p) || (LP && p.lat != null && toward(p, LP).nm < 0.5));
  if (atLedge(dest) || (ledge(s.at) && objStatus('navLesson_plot'))) { flag('plotted_ledge'); }
  if (ledge(s.at) && objStatus('navLesson_arrive') === 'active') flag('arrived_ledge');
  if (s.auras && s.auras.length) flag('aura_out');
  // Sea Trials: the commissioning trip to the Trials AO
  // mission areas: a box on the chart for every active mission that names one ("area" in its JSON)
  sim.missionAreas = [...missions.activeMissions].map((id) => missions.missions.get(id)).filter((m) => m && m.area).map((m) => m.area);
  const box = (sim.missionAreas || []).find((a) => a.name === 'TRIALS AO') || (missions.missions.get('seaTrials') || {}).area;
  const inAO = (p) => !!(p && box && p.lat >= box.lat0 && p.lat <= box.lat1 && p.lon >= box.lon0 && p.lon <= box.lon1);
  if (inAO(s.wpt || (s.plotted && s.fixes.length ? s.fixes[s.fixes.length - 1] : null)) || (inAO(s) && objStatus('seaTrials_plot'))) flag('plotted_ao');
  if (inAO(s) && objStatus('seaTrials_arrive') === 'active') flag('arrived_ao');
  if (['active', 'waiting'].includes(objStatus('seaTrials_arrive')) && !limitsWarned && (s.depth > 305 || s.speed > 15.5)) { limitsWarned = true; say('aria', `${s.depth > 305 ? 'We are below 300 metres' : 'We are over 15 knots'}, Captain. Our orders are 15 knots and 300 metres until we reach the trials area.`, 'error'); }
  const ledgePoi = s.pois.find(ledge); if (ledgePoi && scanned(ledgePoi)) { flag('scanned'); flag('scanned_ledge'); }   // a scan filed by the ship or by an AURA
  // commissioning on the way home (owner, 2026-12-02): the trip out teaches rest and time; Remora at the ledge; the reef by Woods Hole
  if (s.speed >= 4) flag('underway');
  const r = s.rov, rf = r && !r.lost && seafloor.ready ? seafloor.depthAt(r.lat, r.lon) : null; if (rf != null && rf - r.depth <= 3) flag('rov_floor');   // within a tool's reach of the bottom
  const reef = (p) => p && p.name === 'Mystic Reef', RP = s.pois.find(reef);
  if ((dest && (reef(dest) || (RP && dest.lat != null && toward(dest, RP).nm < 0.5))) || (reef(s.at) && objStatus('mysticReef_arrive'))) flag('plotted_reef');
  if (reef(s.at)) flag('arrived_reef');
  // the page in front of the Captain: the open station's, or the one on his desk. It counts after a few seconds (lessonFlag.js).
  look(current ? ({ helm: 'hlm', sys: 'sys', eng: 'eng', sensors: tabOf.sensors || 'snr', main: tabOf.main, comms: 'comms' }[current.name] || null) : scene && scene.where === 'bridge' && scene.console ? scene.console.current : null);
  commissionTick(objStatus, flag);
  missions.checkTriggers();
}
let started = null;   // started: the logbook's start block when this boot applied it (docs/LOGBOOK_CAMPAIGNS.md)   // the Mission seed, when this boot applied it (a new Mission game starts on the bridge, not in the logbook)
async function boot() {
  const btn = $('#board-btn'), info = $('#splash-info');
  try {
    info.textContent = 'Loading charts, crew and saved game…';
    await sim.loadPois();
    seafloor.load().then((ok) => ok && sim.touch());      // sea floor data loads in the background
    await loadGame();                       // saveManager + GameState + sim restore
    started = await applyStart().catch((e) => { console.warn('Start block failed', e); return null; });   // a campaign logbook's own start (money, standings, crew, rooms, place...)
    try { await loadReputation(); } catch (e) { console.warn('reputation not loaded', e); }
    try { await traffic.load(); } catch (e) { console.warn('traffic not loaded', e); }   // after the save: the world seed and the sunk ships live in it
    Object.keys(gameState.getProperty('progress.flags') || {}).forEach((k) => gameState.updateProperty('tutorial.' + k, true));   // lesson flags come back with the save
    await syncAtBoot();                     // pick up journal notes and tasks from the phone
    try {
      missions = (await import('../../game/systems/missionManager.js')).default;
      await loadCrewLines(); await missions.init(); initMissionLog(); startAria(); try { await initGenerator(); if (started && started.offers && started.offers !== 'off') startOffers(started.offers.firstMinutes ?? 10); } catch (e) { console.warn('Generator unavailable', e); }
      {   // The Captain has been on the bridge (an older save, or the tour is done): the whole bridge crew is reachable
        const un = (gameState.getProperty('progress.stationsUnlocked') || []).map((x) => String(x).toLowerCase());
        const onBridge = un.includes('helm') || un.includes('sys') || (gameState.getProperty('mission.completedIds') || []).includes('shipTour') || objStatus('shipTour_bridge') === 'completed';
        if (onBridge) for (const id of ['sensors', 'communications', 'security']) if (!gameState.getProperty(`contacts.crew.${id}.known`)) gameState.unlockCrewMember(id);
      }
    } catch (e) { console.warn('Missions unavailable', e); }
    if (!sim.s.at && !gameState.getProperty('navigation.location')) { const d = sim.dockPoi(); if (d) { sim.s.lat = d.lat; sim.s.lon = d.lon; sim.s.at = d; sim.s.docked = true; } }
    btn.disabled = false; btn.textContent = 'Board the Aqua Nova'; info.textContent = '';
    try { const sc = $('#start-choice'); if (sc && !MISSION_SHELVED) { sc.append(startChoice()); sc.hidden = false; } } catch (e) { console.warn('Start choice not shown', e); }   // Campaign or Mission (newGame.js)
  } catch (e) { console.error('Boot failed', e); info.textContent = 'Startup failed. Triple-tap the top-left corner for the log.'; return; }

  btn.addEventListener('click', () => {
    initAudio();                            // sound may start only after a tap
    $('#splash').hidden = true; $('#shell').hidden = false;
    scene = createScene($('#stage'), { onOpen: openScene });
    const st = buildDock();
    new ResizeObserver(fit).observe($('#scene-wrap')); window.addEventListener('resize', fit); window.addEventListener('bezel-change', fit); applyFit(); fit();
    // coming back to the page (owner, 2026-12-08: the game sometimes came back shrunk into the left half until the iPad was turned): iOS can
    // report the old or a half size for a moment, with no resize after it. Fit again a few times as it settles, and tell every screen to refit.
    const refit = () => { for (const ms of [0, 120, 400, 1000]) setTimeout(() => { fit(); window.dispatchEvent(new Event('resize')); }, ms); };
    window.addEventListener('pageshow', refit); window.addEventListener('focus', refit); window.addEventListener('orientationchange', refit);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refit(); });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', fit);
    document.addEventListener('focusout', () => setTimeout(() => { if (!/^(INPUT|TEXTAREA)$/.test((document.activeElement || {}).tagName || '')) { fit(); window.dispatchEvent(new Event('resize')); } }, 350));   // the keyboard is down: fit again
    boarded = true;
    const awayRep = peekAway();   // the app was closed while the crew had the con: catch up, but ask before waking (owner, 2026-11-28)
    if (awayRep) pendingModals.push(() => stillAsleep(awayRep));
    onWake((rep) => { if (awayClose) { awayClose(); awayClose = null; } stillAsleep(rep); });   // or it was only in the background
    sim.start(); startExitSave(); startSync();
    gameState.addObserver(syncUI);
    $('#pin').addEventListener('click', toggleComm);
    // A crew member with something to say opens the line to them (owner, 2026-11-27), unless the Captain is already talking to someone.
    // Automated tests keep the old behaviour (the pin glows) unless they ask with ?callin=1.
    const callIn = !navigator.webdriver || /[?&]callin=1/.test(location.search);
    // Crew wait their turn (owner, 2026-12-02): a call opens the line if nobody is talking; if a conversation is going they wait, and come on
    // when it closes (closeComm), unless it is urgent: then they interrupt. Someone in the same room just speaks; from elsewhere it chirps.
    document.addEventListener('crew-call', (e) => {
      if (!callIn || commsLocked()) return;
      const { id, urgent } = e.detail || {};
      if (comm && !(urgent && openCrewId() !== id)) return;   // busy: they wait in line
      if (comm) closeComm(true);
      callOpen(id);
    });
    document.addEventListener('inbox-change', () => $('#pin').classList.toggle('unread', unreadCount() > 0));
    $('#ped-btn').hidden = !hasPed(); $('#ped-btn').addEventListener('click', togglePed);
    // sound effects (sfx.js, 2026-11-27): the moments that should be heard
    const sfxAt = {};
    sim.on((type, data) => {
      if (type === 'general-alarm' && data.on) play('generalAlarm');
      else if (type === 'bump') { if (data && data.damage) play(data.damage >= 10 ? 'crash' : 'impact'); }   // only a real hit (not the map-edge stop or the AO warning)
      else if (type === 'eng-fire') play('fireAlarm');
      else if (type === 'eng-leak') play('collisionAlarm');
      else if (type === 'cruise-on') play('powerUp');
      else if (type === 'cruise-spooled') play('cruiseEngage');
      else if (type === 'eng-blow') play('ballastBlow');
      else if (type === 'eng-relayc') {   // the sensors and comms relay (engineering.js relayCState): what it does to the sonar, the radio and the AURA link
        if (data.state === 'degraded') say('engineering', 'Captain, the sensors and comms relay is degraded. Our own sonar and the radio have half their range' + (haveAuras() ? ', and the AURA control link is halved.' : '.'), 'mission');
        else if (data.state === 'failed') say('engineering', 'Captain, the sensors and comms relay has failed. Our sonar is out, we have no radio carrier' + (haveAuras() ? ', and the AURAs have lost their control link. They will come home.' : '.'), 'error', { urgent: true });
        else say('engineering', 'The sensors and comms relay is back, Captain. Sonar, radio and the AURA link are at full range.');
      }
      else if (type === 'tern-hull') {   // the Tern's hull (bayops.js hitTern): Washington says what happened
        if (data.kind === 'knock') say('security', `Captain, the Tern has knocked the shallows. Her hull is at ${data.hull} percent.`, 'warn');
        else if (data.kind === 'degraded') say('security', `Captain, the Tern's hull is at ${data.hull} percent. She is slower until she is mended in the bay.`, 'mission');
        else if (data.kind === 'failed') say('security', 'Captain, the Tern is disabled: her hull has failed, and she is drifting. We have to go to her.', 'error', { urgent: true });
        else if (data.kind === 'repaired') say('security', 'The Tern is mended, Captain. Her hull is back to full.');
      }
      else if (type === 'rov-wear') {   // Remora's tether (rov.js): Dr. Patel says so
        if (data.kind === 'degraded') say('science', "Captain, Remora's tether is worn. It can only take half its line until it is mended in the bay.", 'mission');
        else say('science', "Remora's tether is back to full strength, Captain.");
      }
      else if (type === 'eng-repair-start') { if (!data.away) say('engineering', `Aye, Captain. ${data.n > 1 ? 'A second team is' : 'A team is'} on the ${data.name}. ${data.cap < 100 ? `They will bring it to ${data.cap} percent at sea, and the rest needs the dry dock.` : 'They will have it back to full.'}`); }   // the crew say they have started; while the Captain sleeps the briefing says what was done
      else if (type === 'eng-hull') {   // the hull under 60% and deep water (engineering.js): Doyle says what is happening and what helps
        if (data.kind === 'flood') say('engineering', `Captain, the hull is at ${data.hull} percent and we are ${data.depth} metres down. Water is getting in, and she will climb more slowly. Come up above 100 metres, or the crew will keep the damage down as far as they can.`, 'mission');
        else if (data.kind === 'sinking') say('engineering', `Captain, the hull can no longer hold her at ${data.depth} metres. We are sinking, and the helm cannot stop her. Emergency blow brings her to the surface.`, 'error', { urgent: true });
      }
      else if (type === 'sonar-ping' && Date.now() - (sfxAt.ping || 0) > 5000) { sfxAt.ping = Date.now(); play('sonarPing'); }   // active sonar pings (a full sweep is a quiet mapping sweep now)
      // more of the library wired in (owner, 2026-11-27)
      else if (type === 'cruise-off') play('powerDown');
      else if (type === 'depth-cap') play('depthAlarm');
      else if (type === 'sonar-contact' && sim.s.clock - (sfxAt.contact ?? -1e9) > 4) { sfxAt.contact = sim.s.clock; play('sonarContact', 0.7); contactNote(data && data.desig ? (data.regained ? `${data.desig} REGAINED` : `NEW CONTACT ${data.desig}`) : 'NEW CONTACT', data); }   // at most one blip (and note) every 4 game seconds
      else if (type === 'tma-solution' && viewProbe.bridge && viewProbe.bridge()) document.dispatchEvent(new CustomEvent('notice', { detail: { text: `${data.desig || 'CONTACT'} SOLUTION`, sub: `RANGE ABOUT ${Math.round(data.nm)} NM` } }));   // TMA has a range (owner, 2026-11-29)
      else if (type === 'sonar-lost' && sim.s.clock - (sfxAt.lost ?? -1e9) > 4) { sfxAt.lost = sim.s.clock; play('sonarLost', 0.6); contactNote(data && data.desig ? `${data.desig} FADED` : 'CONTACT FADED', data); }
      else if (type === 'round-incoming') play('depthAlarm', 0.9);   // a round has been sent at us
      else if (type === 'ship-hit') play('impact', 1);
      else if (type === 'quote-accepted') play('chaChing', 0.9);
      else if (type === 'docked-resupply') { if (!sim.away && !(sim.outOfWater && sim.outOfWater())) { setTimeout(() => openQuote({ where: data.where, kind: 'ship' }), 1500); } }   // the quote waits for the lines to be made fast
      else if (type === 'decoy-away') play('decoyLaunch', 0.9);   // the decoy is meant to be heard from anywhere in the ship
      else if (type === 'bay-launched') play(data && data.craft === 'aura' ? 'torpedoLaunch' : 'bubbles', 0.8, 'launchbay');   // an AURA leaves its tube; the Tern or Remora clears the bay
      else if (type === 'aura-recovered') { play('bubbles', 0.8, 'launchbay'); setTimeout(() => play('dockClamps', 0.7, 'launchbay'), 1200); }   // an AURA is back in its tube: the water drains, the clamps latch (owner, 2026-12-09)
    });
    // diving and surfacing, and the hull at depth
    let wasDeep = null, nextCreak = 0;
    sim.on((type) => {
      if (type !== 'tick') return;
      const s = sim.s, deep = s.depth > 3;
      if (wasDeep !== null && deep !== wasDeep && !s.docked) play(deep ? 'bubbles' : 'splash', 0.7);   // vents open as she goes under; she breaks the surface
      wasDeep = deep;
      if (s.depth >= 400 && s.clock >= nextCreak) { if (nextCreak) play('hullCreak', Math.min(1, 0.4 + (s.depth - 400) / 500)); nextCreak = s.clock + 90 + Math.random() * 150; }   // the hull talks below 400 m, every few minutes
    });
    document.addEventListener('comms-message', () => play('teletype', 0.6));   // a message coming in
    // The launch bay cycle (owner, 2026-11-27): hatches are quick, equalising the pressure takes most of the cycle. Cues are at fractions of the op
    // (game time, so they follow time compression). Launch: inner hatch open, close, flood, outer hatch open, the craft goes, outer hatch closes.
    // Recovery: outer hatch open, the craft comes in, outer hatch closes, pump out, inner hatch open, close. Heard only in the launch bay.
    // The cues come from the bay computer's own steps (bayops.js opPlan), so what you hear matches what the screen says (owner, 2026-12-02).
    // One cue track per launch bay (owner, 2026-12-03: the Tern's and Remora's bays cycle on their own, at the same time if need be).
    const bayCues = {};
    const bayVol = () => (heardHere('bayFlood') ? 1 : 0);   // only in the launch bay (the loop keeps running, so walking in you hear it)
    const cueBay = (key, op) => {
      let bayCue = bayCues[key];
      if (bayCue && bayCue.op !== op) {   // the op ended (or a new one began)
        if (bayCue.loop) bayCue.loop.stop();
        if (!op && key !== 'rov' && bayCue.op.kind === 'launch' && bayCue.op.t >= bayCue.op.dur) setTimeout(() => play('hatchClose'), 2500);   // the craft is away: outer doors shut (not Remora's: her tether holds them open)
        bayCue = bayCues[key] = null;
      }
      const PLAN = opPlan(op); if (!PLAN) return;
      const f = op.t / (op.dur + (op.air || 0));
      if (!bayCue) {   // joined mid-cycle (a reload): skip what is past, but pick up a flood or pump that is still running
        const plan = PLAN, past = plan.filter(([at]) => at < f - 0.02), stopAt = (plan.find(([, w]) => w === 'stop') || [1])[0];
        bayCue = bayCues[key] = { op, done: new Set(past.map(([at, w]) => at + w)), loop: null };
        const lp = past.find(([, w]) => w.startsWith('loop:')); if (lp && f < stopAt) bayCue.loop = sfxLoop(lp[1].slice(5), bayVol());
      }
      for (const [at, what] of PLAN) {
        if (f < at || bayCue.done.has(at + what)) continue;
        bayCue.done.add(at + what);
        if (what === 'stop') { if (bayCue.loop) { bayCue.loop.stop(); bayCue.loop = null; } }
        else if (what.startsWith('loop:')) bayCue.loop = sfxLoop(what.slice(5), bayVol());
        else play(what, 1, 'launchbay');
      }
      if (bayCue.loop && bayCue.loop.setVol) bayCue.loop.setVol(bayVol() * (getSound().fx ?? 0.8));   // walking into or out of the bay
    };
    sim.on((type) => {
      if (type !== 'tick') return;
      const ops = bay().ops; for (const k of ['rov', 'shuttle']) cueBay(k, ops[k] || null);
    });
    sim.on((type, data) => {
      if (type === 'tick') {
        const s = sim.s;
        document.body.classList.toggle('general-alarm', !!(s.eng && s.eng.general)); document.body.classList.toggle('casualty', !!(s.eng && s.eng.casualty)); if (!current || tickN % 10 === 0) scene.update(); /* under a station page the room is hidden: refresh it every 2 s, not 5 times a second (performance, 2026-11-30) */ updateChips(); current && current.api.update(); ped && ped.api.update(); updateHum(s.speed);
        if (++tickN % 5 === 0) { liveNav(); if (sim.s.wpt || sim.s.plotted) flag('plotted'); syncLessonFlags(); if (awardSurveyBonus()) say('science', 'The first survey is done, Captain, and it earns its own grant: $30,000, on top of the grants for each finding. UOA pays it with our next report: Comms, Transmit report.', 'mission'); for (const q of tickLab()) say('science', `Analysis of sample #${q.id} (${SAMPLE_KINDS[q.kind].label.toLowerCase()}) is done: ${q.result} Finding filed. The grant comes when we send our findings to UOA.`, 'mission'); }            // about once a second
        const t = `${s.lat.toFixed(3)}°N ${Math.abs(s.lon).toFixed(3)}°W`;
        if (st.pos.textContent !== t) st.pos.textContent = t;
        const ck = clockText() + (s.docked ? ' · DOCKED' : ''); if (st.clock.textContent !== ck) st.clock.textContent = ck;
        const o = ctx.objectives().find((x) => !x.done); const ot = o ? 'Objective: ' + o.text : '';
        if (st.obj.textContent !== ot) st.obj.textContent = ot;
        const b = `BAT ${Math.round(s.battery)}%`; if (st.bat.textContent !== b) st.bat.textContent = b;
        const eg = E.stateLine(s); if (st.eng.textContent !== eg) st.eng.textContent = eg;
      } else if (type === 'enter') { say('helm', `We are at ${data.name}, Captain.`, '', { notice: `Arrival at ${data.name}` }); firstVisit(data); }
      else if (type === 'sleep-start') flag('slept');
      else if (type === 'mission-ended') setTimeout(() => { if (debriefReady()) say('comms', crewLine('debrief.offer', { mission: (lastEnded() || {}).name }, 'Captain, the mission is closed. Do you want me to send them a debrief?'), 'mission', { key: 'debrief', valid: debriefReady, choices: ['Send the debrief', 'No debrief'] }); }, 1500);   // an offer after a generated mission ends (B-025)
      else if (type === 'rov-sample' && data && data.kind === 'rock') flag('cored');
      else if (type === 'remora-aboard') flag('rov_aboard');
      else if (type === 'arrived') { flag('arrived'); say('helm', data && data.handback ? `Sea buoy, Captain: that is the end of the ${data.handback} channel. LNAV is off and the helm is yours. ${data.held ? `She is holding course and ${Math.round(data.kt)} knots.` : 'All stop.'}` : data && data.held ? `We are at the waypoint, Captain. Holding course and ${Math.round(data.kt)} knots. Give me the word and I will stop her.` : 'Destination reached, Captain.'); }
      else if (type === 'lnav-off' && !(data && data.quiet)) say('helm', `LNAV off, Captain. Holding ${String(Math.round(sim.s.targetHeading)).padStart(3, '0')}.`, '', { feedback: true, quiet: true, notice: 'LNAV OFF' });   // whatever ended it: a steering key, the compass, an order, a new Route
      else if (type === 'sonar-sweep') flag('swept');
      else if (type === 'aura-found') { const fresh = fileScan(data.poi); say('sensors', fresh ? `${auraName(data.aura)} has finished investigating ${data.poi.name}. Scan filed, Captain.` : `${auraName(data.aura)} re-checked ${data.poi.name}. Nothing new.`, 'mission'); }
      else if (type === 'rov-sample') { say('science', `Remora has a ${SAMPLE_KINDS[data.kind].label.toLowerCase()} sample from ${data.site}, Captain. Storage ${data.stored} of ${data.store}.${data.full ? ' She is full. Bring her home so we can unload her.' : ' Bring her home when you have what you came for, and she will deliver it to the lab.'}`, '', { action: true }); }
      else if (type === 'rov-arrived') say('science', `Remora is on station at ${data.name}, Captain. Take her down to the floor and take your sample.`, '', { action: true });
      else if (type === 'cruise-spooled') say('helm', 'Drive is spooled. Super cruise, Captain. Hold on to something.', '', { action: true });
      else if (type === 'cruise-off' && data.why === 'throttle') say('helm', 'New power setting: dropping out of super cruise, Captain.', '', { action: true });
      else if (type === 'general-alarm') { document.body.classList.toggle('general-alarm', data.on); if (!data.on && data.casualty) say('aria', 'General alarm cancelled, Captain. Damage control is still on the fire or flooding, so the red light stays on until it is over.', ''); if (data.on && data.by === 'auto') say('aria', 'General alarm, Captain. All hands to emergency stations. Damage control teams are closing up.', 'error'); }
      else if (type === 'general-alarm-clear') say('aria', 'The casualty is over, Captain. Fire and flooding are clear. Give the order when you want to secure from general alarm.', '');
      else if (type === 'eng-report') {   // one report from Chief Doyle: what hit us, what is hurt, what he is doing about it (owner, 2026-12-08)
        const CN = { fwd: 'bow', mid: 'midships', aft: 'aft' }, LK = { fwd: 'bow, forward of the bridge bulkhead', aft: 'aft compartments, behind the midship bulkhead' }, BK = { fwd: 'bridge bulkhead', aft: 'midship bulkhead' };
        const p = [`We just ${data.kind === 'shoal' ? 'ran aground' : 'touched bottom'} there, Captain. Hull damage ${Math.round(data.damage)}%, and the ${data.system} took the worst of it: ${data.hp}% left.`];
        if (data.hp < 100 && data.system && !(data.leak && data.team && data.system === 'Bulkheads')) p.push(`No team is on the ${data.system} yet: assign one at the engineering computer, or tell me, Captain: Repairs, Assign a repair team.`);   // B-088: repair teams never start by themselves
        if (data.fire) p.push(`We have a fire ${data.fire === 'mid' ? 'midships' : data.fire === 'aft' ? 'aft' : 'forward'}. ${E.eng().armed ? 'Suppression is on it.' : 'Suppression is off: discharge it by hand.'}`);
        if (data.leak) p.push(`We have flooding in the ${LK[data.leak]}. I am securing the ${BK[data.leak]} and ${data.team ? `sending ${data.took ? `the ${(E.SYSTEMS.find((x) => x.id === data.took) || {}).name || 'other'} team` : 'a crew'} to patch the leak, about ${Math.round(E.PATCH_S / 60)} minutes` : 'we have no spares left to patch it with: we need supplies'}.`);
        say('engineering', p.join(' '), 'error', { notice: data.leak ? `FLOODING ${data.leak === 'fwd' ? 'BOW' : 'AFT'}` : data.fire ? 'FIRE' : 'DAMAGE' });
      }
      else if (type === 'eng-sealed') say('engineering', `The leak is plugged, Captain. ${data.rest ? 'The team is moving on to the other one.' : 'The pumps are clearing the water and the team stays on the Bulkheads to finish the repair.'}`, '');
      else if (type === 'casualty-over') say('engineering', 'Fire and flooding are all clear, Captain. The red light is off.', '');
      else if (type === 'eng-fire-out') say('engineering', data.auto ? 'Fire suppression has put the fire out, Captain.' : 'Fire is out, Captain.', '');
      else if (type === 'eng-bulkhead-auto') say('engineering', `The ${data.c === 'fwd' ? 'bridge' : 'midship'} bulkhead is shut, Captain. The flooding is contained and the bilge pump is holding it.`, '');
      else if (type === 'eng-repaired') say('engineering', data.partial != null ? `${data.name} is patched up to ${data.partial}%, Captain. That is as far as we can take it at sea; the rest needs a dock.` : `${data.name} back to full, Captain.${!E.eng().repairs.length && sim.s.hull < 99.5 ? ` That is all my teams can do. The hull is still at ${Math.round(sim.s.hull)}%: that is the dry dock's work, not ours.` : ''}`, data.partial != null ? 'mission' : '');
      else if (type === 'research-done') say('science', `Research complete: ${data.name}, Captain. ${data.where === 'dock' ? `It is unlocked; the yard fits it when we are alongside at ${sim.dockPoi() ? sim.dockPoi().name : 'the base'}.` : 'It is unlocked and on Chief Doyle\'s work list to fit.'}`, 'mission');
      else if (type === 'eng-cruise-lost') say('engineering', 'The fusion drive is down, Captain. Super cruise is out until it is back.', 'error');
      else if (type === 'survey-start') { /* told by the SONAR page */ }
      else if (type === 'survey-done') say('sensors', `Survey of ${data.name} complete, Captain. The sea floor is charted in detail round it, and the survey is filed in Findings.`, 'mission', { notice: 'SURVEY COMPLETE' });
      else if (type === 'survey-stopped' && data.why !== 'captain') say('sensors', `Survey of ${data.name} broken off, Captain: ${data.why === 'moved' ? 'we moved off station' : data.why === 'fast' ? 'we picked up speed' : 'we left the site'}.`, 'error');
      else if (type === 'rov-snapped') say('security', `Captain, Remora's tether has parted! She was ${data.m || Math.round(data.nm * 1852)} metres from us, past its length, and now has no control and no telemetry. I am closing the outer door. The Tern can go for her: Launch Bay, Fetch Remora. Engineering will fit a new tether once she is back aboard.`, 'error', { notice: 'TETHER PARTED' });   // the launch bay is Lt. Washington's (owner, 2026-11-27)
      // the Tern's radio reports come through Nicole (owner, 2026-12-02): on scene, then the recovery and her ETA
      else if (type === 'shuttle-onscene') say('comms', `Captain, the Tern reports on scene with ${data.what}. They are starting recovery operations.`, 'mission', { key: 'tern-fetch' });
      else if (type === 'shuttle-fetched-aura') say('comms', `Captain, the Tern reports AURA ${data.n} recovered and secure in her cradle${data.bat <= 0 ? ', battery flat' : ''}. They are returning to us, ETA ${etaText(data.eta)}.`, 'mission', { key: 'tern-fetch' });
      else if (type === 'shuttle-noroute') say('comms', `Aqua Nova, ${SHUTTLE_NAME}. There is no way through the shoals from here. Holding position. Give us another destination.`, 'mission');
      else if (type === 'shuttle-fetched') say('comms', `Captain, the Tern reports Remora recovered and secure in her cradle. They are returning to us, ETA ${etaText(data.eta)}.`, 'mission', { key: 'tern-fetch' });
      else if (type === 'tether-repair-start') say('science', 'Engineering have Remora. A new tether takes about two hours, Captain.', '');
      else if (type === 'tether-repaired') say('science', 'Engineering: the new tether is fitted and tested. Remora is ready.', '');
      else if (type === 'rov-home') say('science', crewLine('remora.alongside', {}, 'Remora is alongside, Captain. Request to bring her aboard?'), 'mission', { key: 'rov-home', valid: () => !!(sim.s.rov && sim.s.rov.home), choices: ['Bring her aboard', 'Remora: stand by'] });   // a request, not an order to the Captain (B-023)
      else if (type === 'rov-blocked') say('science', 'Remora has hit shoal water on her way back, Captain. She has stopped. Somebody needs to pilot her round it.', 'error');
      else if (type === 'rov-reading') say('science', `Magnetometer reading from ${data.site} is in the lab, live over the tether.`, '', { action: true });
      else if (type === 'remora-unloaded') { if (data.left) say('science', `Sample unloaded and in the lab. ${data.left} to go.`, '', { action: true }); else say('science', crewLine('lab.samples', {}, 'The samples are in the lab, Captain. Shall I start the analysis?'), 'mission', { key: 'lab-samples', valid: () => labSamples().some((q) => q.status === 'raw'), choices: ['Start analysis', 'Analyse later'] }); }   // an offer, not an order (B-024)
      else if (type === 'hug-off') say('helm', data.why === 'docked' ? 'Following the floor ended, Captain.' : 'The water is too shallow to follow the floor, Captain. Holding this depth.', 'mission', { hold: false });
      else if (type === 'shuttle-standoff') say('comms', `Aqua Nova, ${SHUTTLE_NAME}. You are below 800 metres, past our safe depth. We are holding off your beam at a safe distance and a safe depth. Bring her up above 800 metres and we will come in.`, 'mission');
      else if (type === 'shuttle-lostlink') say('comms', `Captain, we have lost radio contact with ${SHUTTLE_NAME}. She is continuing her mission, and she will surface to try a check-in every hour. Orders for her will wait until we have contact.`, 'mission');
      else if (type === 'shuttle-contact') say('comms', `Captain, contact with ${SHUTTLE_NAME} is back. Any orders that were waiting are on their way.`, 'mission');
      else if (type === 'shuttle-checkin') say('comms', `Captain, ${SHUTTLE_NAME} has checked in from the surface at ${data.lat.toFixed(2)}°N ${Math.abs(data.lon).toFixed(2)}°W. Battery ${Math.round(data.bat)} percent, air ${Math.round(data.o2)} percent. All well, and she is carrying on.`, 'mission');
      else if (type === 'shuttle-missed') say('comms', `Captain, ${SHUTTLE_NAME} has missed a check-in. She came up to the surface and we heard nothing. She is still keeping to her last orders. We will listen again in an hour.`, 'error');
      else if (type === 'yard-done') say('engineering', 'Manny Tavares has signed her off, Captain. Hull, systems and fittings are done, and he has chalked his mark on the last weld. The yard workers are off her. I will have our people back aboard, and she is ready for sea.', 'mission', { notice: 'YARD WORK DONE' });
      else if (type === 'sar-found') say('comms', `Captain, ${SHUTTLE_NAME} reports from where ${data.name} went down. ${data.found ? `They have ${data.found} survivor${data.found === 1 ? '' : 's'} aboard${data.found < data.crew ? `, of about ${data.crew}. The search found no one else` : ''}` : 'They searched and found no one'}. Coming home, about ${Math.max(1, Math.round((data.eta || 0) * 60))} minutes.`, 'mission', { notice: 'SURVIVORS' });
      else if (type === 'survivors-aboard') say('science', `The survivors are in sick bay, Captain: ${data.n} of them. Cold, shaken, a few cuts. They will be fine. We will put them ashore at the next port.`, 'mission');
      else if (type === 'shuttle-onstation' && data.mode === 'station' && !(data.mission && data.mission.dest && data.mission.dest.collision)) say('comms', `Aqua Nova, ${SHUTTLE_NAME}. We are on station${data.mission ? ' at ' + (data.mission.dest ? data.mission.dest.name : 'the position') : ''}. Holding and waiting for orders.`, 'mission');
      else if (type === 'shuttle-blocked') say('comms', `Aqua Nova, ${SHUTTLE_NAME}. We cannot go further on this heading: shoal water or the edge of our Area of Operations. Holding position.`, 'mission');
      else if (type === 'shuttle-orders-sent') say('comms', `${SHUTTLE_NAME} has our orders, Captain. ${data.lines.join(' ')}`, 'mission');
      else if (type === 'shuttle-mission-fail') say('security', data.why === 'enemy' ? `Captain, I will not send ${SHUTTLE_NAME} to an enemy port for supplies. She is staying alongside.` : `Captain, ${SHUTTLE_NAME} could not start her mission. She is staying alongside.`, 'error');
      else if (type === 'upgrade-installed') say(data.where === 'sea' ? 'engineering' : 'aria', data.where === 'sea' ? `${data.name} is in and tested, Captain. My team is free again.` : `The yard has finished: ${data.name} is installed, {captain}.`, 'mission', { notice: 'UPGRADE INSTALLED' });
      else if (type === 'install-stalled') say('engineering', `I have stopped work on ${data.name}, Captain. We are out of the supplies it needs. It picks up again after a resupply.`, 'mission');
      else if (type === 'supplies-low') say('aria', data.mark === 0 ? 'We are out of supplies, {captain}. No repairs or installs at sea until we resupply: a friendly port, or a Tern supply run.' : `Supplies are down to ${Math.round(data.pct)}%, {captain}. Each day at sea uses about 5%. A friendly port or a Tern supply run will top us up, at a price.`, data.mark <= 10 ? 'mission' : '', { notice: `SUPPLIES ${Math.round(data.pct)}%` });
      else if (type === 'undocked' && econInstalls().some((j) => j.where === 'dock')) say('aria', `Yard work stops while we are away, {captain}: ${econInstalls().filter((j) => j.where === 'dock').map((j) => `${j.name} (${Math.ceil(j.left / 3600)} h left)`).join(', ')}. It carries on when we are back alongside at ${sim.dockPoi() ? sim.dockPoi().name : 'the base'}.`, 'mission');
      else if (type === 'supplies-delivered') { const got = takeCargo(); if (got) say('aria', `The Tern's order is aboard, {captain}: ${got.join(', ')}. Supplies are at ${Math.round(econSupplies())}%.`, '', { hold: false }); else if (sim.away) { const rs = econResupply(data.dest ? data.dest.name : 'port'); if (rs.pct) say('aria', `The supply run cost ${econMoney(rs.cost)}. Supplies are at ${Math.round(econSupplies())}%.`, '', { hold: false }); } checkpoint(); say('security', `The away team is back with ${SHUTTLE_NAME}, Captain, with supplies: food, science equipment, mail and fresh CO2 scrubbers. The scrubbers are changed.`, 'mission'); }   // resupply by the Tern: an autosave too (owner, 2026-11-29)
      else if (type === 'shuttle-clear') say('comms', `Aqua Nova, ${SHUTTLE_NAME}. You are above 800 metres. We are closing and ready to dock.`, 'mission');
      else if (type === 'avoid-on') say('helm', `Captain, the sea floor is rising ahead. I am holding ${data.hold} metres, ${data.margin || 10} metres under the keel, and climbing early for the rise. Your order stands: I go back down to ${data.ordered} when it falls away.`, 'mission', { notice: 'TERRAIN: HOLDING 10 M UNDER THE KEEL', hold: false });   // routine terrain following, not an emergency (owner, 2026-12-02: no collision alarm for it)
      else if (type === 'avoid-off') say('helm', `The floor has dropped away, Captain. Continuing to ${data.ordered} metres.`, '', { hold: false });
      else if (type === 'cruise-depth') say('helm', `Holding ${data.depth} metres, Captain. Any shallower and super cruise breaks the surface. Drop out of super cruise first if you want her higher.`, 'mission');
      else if (type === 'cruise-off') say('helm', data.why === 'shallow' ? 'Shallow water ahead, Captain. Dropping out of super cruise.' : data.why === 'docked' ? 'Super cruise disengaged.' : 'Power is gone. Super cruise is off.', 'mission');
      else if (type === 'aura-manual-lost') auraComms({ aura: data.aura, kind: 'manual-lost', loss: data.cruise });
      else if (type === 'aura-comms') auraComms(data);   // the lost-link reports (Comms; owner, 2026-11-30)
      else if (type === 'aura-ping') { const t = toward(sim.s, data), helper = sim.s.auras.find((q) => q.mode === 'reach' && q.reachFor === data.n); if (data.pingHeard) say('sensors', `Single ping, bearing ${String(Math.round(t.brg)).padStart(3, '0')}, ${Math.round(t.nm)} miles, Captain. That will be ${auraName(data)}. It is a position, not a link: still no telemetry. I have moved its mark on the chart${helper ? ` and ${auraName(helper)} is shifting toward it` : ''}. Anyone close to it heard it too.`, 'mission'); }
      else if (type === 'aura-reach-done' && data.why === 'leash') say('comms', `${auraName(data.aura)} cannot keep up with us and still reach for ${auraName(data.lost)}, Captain. I have brought it back into formation rather than lose it too.`);
      else if (type === 'aura-link-back') say('comms', `${auraName(data)} is back on the control link, Captain.`);
      else if (type === 'aura-low') say('sensors', `${auraName(data)} is down to its last charge, Captain. Recalling it.`, 'mission');
      else if (type === 'aura-elt-on') { if (sim.auraLink(data).ok) say('sensors', `${auraName(data)} is under 5 percent, Captain. It has surfaced and stopped, and its beacon is on.`, 'mission'); }   // (owner B-046: the ship only knows if it hears the AURA; otherwise UOA tells it, below)
      else if (type === 'aura-elt') { const w = data.aura, k = toward(sim.s, w), where = `bearing ${pad3b(k.brg)}, ${k.nm.toFixed(1)} miles`, late = data.lateS > 90 ? ` It has been transmitting for ${Math.max(1, Math.round(data.lateS / 60))} minutes.` : '';
        if (data.via === 'ship') say('sensors', `We have ${auraName(w)}'s beacon, Captain: ${where}, at the surface and stopped.${late} It is marked on the chart for recovery.`, 'mission');
        else say('comms', `Captain, UOA picked up the beacon of ${auraName(w)}: ${where} from us, at the surface and stopped.${late} It is marked on the chart for recovery.`, 'mission', { notice: `${auraName(w).toUpperCase()}: BEACON` }); }
      else if (type === 'aura-dead') say('sensors', `${auraName(data)} has lost power and is adrift, Captain. Bring the ship alongside to recover it.`, 'mission');
      else if (type === 'shuttle-search-done') say('comms', `Aqua Nova, ${SHUTTLE_NAME}. Search pattern finished. Holding position and waiting for orders.`, 'mission');
      else if (type === 'aura-search-done') say('sensors', `${auraName(data)} has finished its search pattern and is rejoining the formation.`);
      else if (type === 'bay-launched') say(data.craft === 'shuttle' ? 'security' : data.craft === 'rov' ? 'science' : 'sensors', data.craft === 'shuttle' ? `${SHUTTLE_NAME} is away, Captain.` : data.craft === 'rov' ? 'Remora is away. The bay doors stay open for her tether until she is back aboard, Captain.' : `${auraName(sim.s.auras.find((w) => w.n === data.n) || data)} away, good telemetry!`, '', { action: true, notice: `${auraName(sim.s.auras.find((w) => w.n === data.n) || data).toUpperCase()} AWAY` });   // by its name, as renamed
      else if (type === 'speed-cap') {   // each limit has its own reason (owner, 2026-12-02)
        if (data.why === 'jets') say('helm', `Captain, ${E.jetWhy()}. The best she can make is ${Math.round(data.kt)} knots. Chief Doyle can put it right in Engineering.`, 'mission');
        else if (data.why === 'doordmg') say('helm', `Captain, the outer doors are damaged. I can give you ${Math.round(data.kt)} knots at most, and no super cruise, until the dry dock mends them.`);
        else if (data.why === 'baycycle' && bayDoorsOpen()) say('security', `Captain, ${bayWhy()}, and the outer doors are open. Anything above ${BAY_SAFE_KT} knots could damage them. Please keep her at ${BAY_SAFE_KT} or under: Marcus is holding us there until the doors close, unless you override.`, 'mission');
        else if (data.why === 'baycycle') say('helm', `Captain, a docking port is cycling. I am holding us at ${data.kt} knots until the doors are done, to protect the ship and the doors. Tell me to override the limit if you want more.`, 'mission');
        else if (data.why === 'rovtether') say('security', `Captain, ${bayWhy()}. Anything above ${BAY_SAFE_KT} knots could damage them, and the tether. Please keep her at ${BAY_SAFE_KT} or under: Marcus is holding us there until Remora is home, unless you override.`, 'mission');
        else if (data.why === 'bay') say('helm', `Captain, the outer doors are open. I am holding us at ${data.kt} knots to protect the ship and the doors. Tell me to override the limit, or use Systems, if you want more.`, 'mission');
      }
      else if (type === 'speed-ask') {   // an order for more speed while she eases down to stop at the waypoint: Marcus asks on the communicator (owner, 2026-12-05)
        if (!data.quiet) say('helm', sim.approachQuestion(data), 'mission', { key: 'approach', valid: () => !!sim.s.speedAsk, choices: ['Keep slowing', 'Hold my speed'] });
      }
      else if (type === 'speed-override') say('helm', 'Limit overridden, Captain. Speed is yours until the doors close. Watch the bay.');
      else if (type === 'bay-warn') say('engineering', `Captain, the bay doors are taking a beating at ${Math.round(data.kt)} knots. I don't think they can handle much more of this. Come below ${BAY_SAFE_KT}, if ya please.`, 'mission', { key: 'doorcrew', valid: () => bayDoorsOpen() && !bay().crew, choices: ['Send a repair crew'] });
      else if (type === 'bay-doors-mended') say('engineering', data.broken ? `The crew have done what they can with the doors, Captain: ${Math.round(data.pct)} percent damage left. They are jammed open, so only the dry dock can finish the job.` : 'The doors are as good as new, Captain. The crew are back at their stations.', 'mission');
      else if (type === 'bay-door-damage') say('engineering', `Captain, that did it: the outer doors are wrecked, and they will not close! She is limited to ${Math.min(14, 15)} knots, with no super cruise, until the dry dock fixes them. A crew can patch them some, but not all the way.`, 'mission', { key: 'doorcrew', valid: () => { const b = bay(); return !b.crew && b.doorDmg > 40; }, choices: ['Send a repair crew'] });
      else if (type === 'remora-aboard') say('science', `Remora is aboard. The team are unloading ${data.load} sample${data.load === 1 ? '' : 's'} and re-equipping her: about ${Math.ceil(data.dur / 60)} minutes.`, '', { action: true });
      else if (type === 'remora-ready') say('science', 'Remora is unloaded and re-equipped, Captain. She is ready to launch.', '', { action: true });
      else if (type === 'bay-wait') say('helm', `${auraName(data)} is alongside, Captain, but we are over ${BAY_SAFE_KT} knots. I can ease her down for the recovery and bring the speed back once the bay doors are closed.`, 'mission', { key: 'aura-slow', valid: aurasWaiting, choices: ['Slow for the recovery'] });
      else if (type === 'shuttle-arrived') { if (data.supply && !sim.away) openQuote({ where: (data.dest || {}).name, kind: 'tern' }); say('helm', `${SHUTTLE_NAME} is alongside ${(data.dest || {}).name || 'the pier'}. Cycling the airlock, ten seconds.`); }
      else if (type === 'shuttle-landed') say('helm', `The away team is ashore at ${(data.dest || {}).name || 'the pier'}, ${SHUTTLE_NAME} is moored and charging. Recall her when they are ready.`);
      else if (type === 'shuttle-nolink') say('helm', `${SHUTTLE_NAME} has lost her radio link with one pilot aboard, Captain. She is turning back.`, 'mission');
      else if (type === 'shuttle-exchanged') say('helm', `Crew and supplies are across. ${SHUTTLE_NAME} is coming home.`);
      else if (type === 'shuttle-alongside') { if (data.ask) say('comms', crewLine('tern.alongside', {}, 'Captain, the Tern reports alongside and requests to dock.'), 'mission', { key: 'tern-alongside', valid: () => !!shuttle().awaitClear, choices: ['Cleared to dock', 'Tern: stand by'] }); }   // Washington is on the Tern: he radios Nicole, who asks the Captain (B-019)
      else if (type === 'shuttle-bringing-in') say('comms', crewLine('tern.docking', {}, 'The Tern is coming into the bay, Captain.'), '', { key: 'tern-alongside' });
      else if (type === 'shuttle-aboard') say('security', `${SHUTTLE_NAME} is aboard, Captain. The bay is dry and she is on charge.`);
      else if (type === 'shuttle-low') say('helm', `${SHUTTLE_NAME} is down to her reserve, Captain. Bringing her home.`, 'mission');
      else if (type === 'shuttle-o2-low') say('helm', `${SHUTTLE_NAME}'s air is down to her reserve, Captain. Bringing her home.`, 'mission');
      else if (type === 'shuttle-o2-out') say('helm', `${SHUTTLE_NAME} is out of air, Captain, and drifting. Take the ship to her, fast.`, 'mission');
      else if (type === 'shuttle-dead') say('helm', `${SHUTTLE_NAME} has lost power and is adrift, Captain. Take the ship to her.`, 'mission');
      else if (type === 'aura-relaunch') say('sensors', `${auraName(data)} is fully charged and going back out, Captain.`);
      else if (type === 'aura-trail-lost') say('sensors', `${auraName(data)} has lost the contact, Captain, and is back in formation.`);
      else if (type === 'aura-relaunch-wait') say('sensors', `${auraName(data)} is charged and ready to go back out, Captain. Slow below ${BAY_SAFE_KT} knots and the bay will launch it.`);
      else if (type === 'aura-launchall-stop') say('sensors', data.why === 'charge' ? 'The rest of the AURAs are still charging, Captain. I have stopped the launch.' : 'I have stopped the AURA launch, Captain. The bay cannot send the next one.');
      else if (type === 'undocked' && !gameState.getProperty('progress.sonarIntro')) setTimeout(() => {   // the sonar was off at the pier: Alex explains the modes once we are under way (owner, 2026-11-29)
        if (sim.s.sonar || sim.s.docked) return;
        gameState.updateProperty('progress.sonarIntro', true);
        say('sensors', 'Captain, the sonar is still off from the pier. Three ways to run it. Passive: we only listen, hear ships a good way off and give nothing away. That is how I would run her. Active: we ping, hear much further and sharper, but everyone out there hears us, and poachers run. Off: we are deaf past a mile. Say the word on the communicator, Captain, and I will set it. Or my console is yours, if you prefer.', 'mission', { valid: () => !sim.s.sonar, choices: ['Go passive', 'Go active'] });
      }, 30000);   // after ARIA's 'clear of the berth' and the first orders have settled
      else if (type === 'aura-recovered') say('sensors', `${auraName(data)} is recovered, Captain. Chief Doyle is looking it over.`, '', { action: true, notice: `${auraName(data).toUpperCase()} RECOVERED` });   // owner, 2026-11-29
      else if (type === 'bump') {
        const k = data.kind;
        if (k === 'edge') say('helm', 'That is the limit of our Area of Operations, Captain. We are not cleared to go further. All stop.', 'error');
        else if (k === 'ao-near') say('helm', `Captain, the limit of our Area of Operations is about ${Math.max(1, Math.round(data.nm))} miles ahead. We are not cleared to cross it.`, 'error');
        else if (!data.damage) say('engineering', `${k === 'shoal' ? 'We have run aground' : 'We touched bottom'}, Captain. No damage.`, '');   // a hit with damage is reported by eng-report
      }
    });
    // A new game starts in the Launch Bay (the Captain arrives by the Tern) with the arrival form. Saves from before the form keep their PED and get no name.
    const fresh = !getPlayer() && commsLocked();
    if (!fresh && !hasPed() && !getPlayer()) gameState.updateProperty('progress.got_ped', true);
    const skip = navigator.webdriver && !/[?&]intake=1/.test(location.search);   // automated tests skip the form
    if (fresh && !activeStart()) startLocked();   // a logbook with a start block says itself what is locked   // a new game: stations open as the story commissions them (the developer switch in Settings opens them all)
    const sc = takeStartScene(), startScene = skip ? null : sc;   // automated tests keep their own start screen
    const stb = activeStart() || {};
    const arrivalStart = fresh && (!activeStart() || stb.signIn === 'arrival');   // the tutorial's arrival form (Sea Trials)
    // the sign-in is per logbook (owner, 2026-12-16): any logbook that has no name yet asks for one
    if ((activeStart() || !fresh) && !getPlayer() && skip) setPlayer('Alex', 'Mercer');   // automated tests have no one to sign in
    if (!arrivalStart && (activeStart() || !fresh) && !getPlayer() && !skip) {   // a logbook with its own start: the Captain signs in on the PED for this logbook (neutral wording: no quarters, no logbook errand)
      if (startScene) openScene(startScene); else scene.show('bridge');
      runIntake({ dateText: clockText(undefined, { year: true }), mission: stb.signIn !== 'arrival', onDone: () => { checkpoint(); syncUI(); } });
    } else if (arrivalStart && !skip) {
      const dock = startScene === 'drydock';   // Sea Trials opens at the Dry Dock (owner, 2026-12-17): the sign-in page first, then Manny greets him (2026-12-18); Washington waits in the Launch Bay
      const signIn = () => runIntake({ dateText: clockText(undefined, { year: true }), location: stb.signInLocation, order: stb.signInOrder ? (crewLine(stb.signInOrder, {}, '') || null) : null,
        onDone: () => { checkpoint(); syncUI(); setTimeout(() => (dock ? scene.drydockOpen() : toggleComm('security', true)), dock ? 600 : 1200); } });   // else Washington greets him in the bay and sends him to his quarters
      openScene(startScene || 'launchbay');
      signIn();   // the sign-in page comes first, over the Dry Dock; then Manny greets him (owner, 2026-12-18: he introduced himself twice when he asked for the sign-in first)
    } else {
      if (fresh) { setPlayer('Alex', 'Mercer'); gameState.updateProperty('progress.got_ped', true); }
      const resume = isEjected() || !fresh && gameState.getProperty('progress.read_welcome') === true && !(navigator.webdriver && !/[?&]resume=1/.test(location.search));   // tests start on the bridge unless they ask
      if (startScene) openScene(startScene);
      else if (resume) { scene.show('quarters'); openStation('log'); }   // coming back to a game, or after an update: start at the logbook
      else if (commsLocked()) openScene('quarters'); else scene.show('bridge');
    }
    pendingModals.splice(0).forEach((run) => run());
    syncUI();
    dlog('tablet: boarded');
  });
}
// Offline play: the service worker keeps a copy of the game. Needs https (GitHub Pages) or localhost.
if ('serviceWorker' in navigator) navigator.serviceWorker.register(new URL('../../sw.js', import.meta.url)).catch((e) => dlog('service worker not registered: ' + e.message));
autoRetroScroll(document.body);   // a 90s scroll bar on every list that scrolls (owner, 2026-12-03)
window.__aq = { open: (n) => openStation(n), scene: (n) => openScene(n), toggleQuarters: () => openScene(scene.inQuarters ? 'bridge' : 'quarters'), notify: notifyStats, console: () => scene.console };   // used by the test scripts
boot();
