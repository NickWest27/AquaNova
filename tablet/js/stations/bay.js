// Launch Bay control (owner, 2026-11-25: instruments, not instructions).
// Six docking ports (ports 1-6; the room is the launch bay), each with an inner door and outer doors, each cycling on its own (owner, 2026-12-03).
// Rules and numbers: bayops.js. AURAs are flown from Sensors, Remora from the Science Lab; the Tern is sent from here.
// The port diagram (owner, 2026-12-03): the hull seen from above with six docking ports on ladder tracks (bayDiagram.js). Tap a port
// (on the diagram or its card) to see it on the left: craft, status, the cycle's countdown, the step in progress, and its craft's buttons.
import { tell } from '../notify.js';
import { supplies, money, SUPPLY_PRICE } from '../economy.js';
import { launchTern } from '../tern.js';
import { sim, toward, auraName, AURA_CHARGE_H } from '../sim.js';
import { ROV_NAME, rovRange, tetherLen, tetherOut, REMORA_STORE } from '../rov.js';
import { TOOLS } from '../science.js';
import { el, modal } from '../util.js';
import { readout } from '../readout.js';
import { drawBay, drawBayHD, portState, PORTS, portOfAura } from '../bayDiagram.js';
import { retroConsole } from '../art.js';
import { createScreen, W, H } from '../pxcanvas.js';
import { gauge, field, lamp, airlock, pctLvl, sampleSlots, mins, linkLamp } from '../instruments.js';
import { TERN_SAFE_M, launchRemora, recoverRemora, remoraRearm, rearmStep, o2HoursLeft, O2_CHARGE_H, setManning, SHUTTLE_SEATS, SHUTTLE_COCKPIT, bay, busy, tubeBusy, rackBat, shuttle, launchAura, launchText, tooFastToLaunch, opStep, receiveAuraNow, fetchAura, launchShuttle, recoverShuttle, sendShuttle, recallShuttle, fetchRemora, dockList, shuttleRangeNm, shuttleSpeed, SHUTTLE_NAME, BAY_SAFE_KT, DOOR_DAMAGE_KT, SHUTTLE_CHARGE_H, MIN_LAUNCH_PCT, LOW_PCT } from '../bayops.js';

const toFull = (bat, hours) => ((100 - bat) / 100) * hours * 60;
const TERN_STATE = { fetch: 'FETCHING', recovering: 'RECOVERING A CRAFT', goto: 'UNDER WAY', station: 'HOLDING', steer: 'ON A HEADING', relay: 'RELAY', follow: 'ALONGSIDE', going: 'TO DOCK', exchange: 'AIRLOCK', returning: 'RETURNING', moored: 'MOORED', search: 'SEARCHING' };
const CRAFT = { rov: ROV_NAME.toUpperCase(), shuttle: SHUTTLE_NAME.toUpperCase(), aura: 'AURA' };

export function mount(body) {
  body.style.flexDirection = 'column'; body.classList.add('bay-pal');   // the launch bay computer: data/palette.json colours only (owner, 2026-12-03)
  const view = el('div', { class: 'bay-v' });
  body.append(view);
  let sig = '', pick = null, port = 2;
  // the diagram (Display > Consoles, owner 2026-12-06): retro, a native 320 x 240 pixel screen; HD, a smooth canvas at the screen's resolution.
  // Both live across rebuilds and are redrawn on every update so the craft move smoothly; the setting can change while the page is open.
  const scr = createScreen(), cvBox = el('div', { class: 'bay-cvb px-wrap' });
  const hd = el('canvas', { class: 'bay-cv' }); let hits = [], mode = '';
  const portAt = (ev) => { const r = hd.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top; let best = null, bd = 1e9; for (const h of hits) { const d = Math.hypot(h.x - x, h.y - y); if (d < h.r && d < bd) { bd = d; best = h.p; } } return best; };
  hd.addEventListener('pointerdown', (ev) => { const p = portAt(ev); if (p) onPick(p); });
  const fit = () => {   // whole device pixels per art pixel (as the engineering computer)
    const cw = cvBox.clientWidth, ch = cvBox.clientHeight; if (!cw || !ch) return;
    const zoom = (cvBox.getBoundingClientRect().width / cw) * (window.devicePixelRatio || 1);
    const k = Math.max(1, Math.floor(Math.min(cw / W, ch / H) * zoom)) / zoom;
    scr.canvas.style.width = `${W * k}px`; scr.canvas.style.height = `${H * k}px`;
  };
  const ro = new ResizeObserver(fit); ro.observe(cvBox);
  function onPick(p) { pick = p; sig = ''; update(); }
  const draw = () => {
    const m = retroConsole('bay') ? 'retro' : 'hd';
    if (m !== mode) { mode = m; cvBox.replaceChildren(m === 'retro' ? scr.canvas : hd); if (m === 'retro') fit(); }
    if (!cvBox.isConnected) return;
    if (mode === 'retro') drawBay(scr, port, onPick, draw); else hits = drawBayHD(hd, port);
  };
  const autoPort = () => { const b = bay(), s = sim.s; if (b.ops.shuttle) return 2; if (b.ops.rov) return 5; const t = Object.values(b.tubes)[0]; if (t) return portOfAura(t.n); if (s.rov && !s.rov.lost) return 5; return 2; };
  function update() {
    const s = sim.s, w = s.auras, r = s.rov, b = bay(), sh = shuttle(), rr = remoraRearm();
    const o2 = sh.o2 == null ? 100 : sh.o2, pilots = sh.pilots == null ? 2 : sh.pilots, pax = sh.pax || 0;
    port = pick || autoPort();
    draw();
    const next = JSON.stringify([port, Math.round(supplies()), !!r, r && r.lost, b.tetherBroken, b.tetherFix && Math.round(b.tetherFix.t / 30), !!sh.carry, r && !r.lost && Math.round(tetherOut(r) / 5), r && (r.cargo || []).map((c) => c.kind).join(), r && r.job && Math.ceil((r.job.end - s.clock) / 60), rr && (rr.cargo || []).length, w.map((q) => [q.n, q.mode, !!q.arrived, Math.round(q.bat || 0)]), s.docked, Math.round(s.speed * 2), Object.values(b.ops).map((o) => [o.kind, o.craft, Math.round(o.t)]),
      Object.values(b.tubes).map((t) => [t.n, t.kind, Math.round(t.t)]), Math.round(b.doorDmg), sh.state, sh.mode, sh.dead, Math.round(sh.bat), Math.round(o2), rr && Math.round(rr.t / 10), pilots, pax, sh.ashore,
      [1, 2, 3, 4].map((n) => Math.round(rackBat(n)))]);
    if (next === sig) return; sig = next;
    const act = (label, fn, off, cls = '') => el('button', { class: 'btn chip ' + cls, text: label, disabled: !!off, onclick: () => { fn(); sig = ''; update(); } });

    // ---- the six docking ports (owner, 2026-12-03: no main bay; each port has an inner door and outer doors) ----
    const lost = !!(r && r.lost), fix = b.tetherFix, fast = s.speed > BAY_SAFE_KT && !s.docked;

    // ---- the actions (the craft's controls; the numbers are on the cards below) ----
    const BUSY = 'Her docking port is still cycling';
    const launchRov = () => { const x = launchRemora(); tell('science', x.ok ? `${ROV_NAME} is being readied. About ${Math.round(x.secs)} seconds.` : ({ docked: 'Undock first', fast: 'Slow below 8 kt first', out: 'Already out', busy: BUSY, doors: 'The outer doors are too damaged to open', rearm: `The team are still unloading and re-equipping her: about ${x.mins} min`, tetherfix: `Engineering are splicing a new tether: about ${x.mins} min`, lost: 'Remora is lost. Send the Tern to fetch her' })[x.why] || 'Cannot launch now', x.ok ? 'mission' : 'error', { key: 'bay' }); };
    const recoverRov = () => { const x = recoverRemora(); tell('science', x.ok ? `Bringing ${ROV_NAME} aboard. About ${Math.round(x.secs)} seconds.` : x.why === 'busy' ? BUSY : 'Bring Remora within 0.2 nm of the ship first', x.ok ? 'mission' : 'error', { key: 'bay' }); };
    const ternLaunch = () => { const x = launchShuttle(); tell('security', x.ok ? `${SHUTTLE_NAME} is being readied. About ${Math.round(x.secs)} seconds.` : ({ docked: 'Undock first', fast: 'Slow below 8 kt first', busy: BUSY, doors: 'The outer doors are too damaged to open', charge: `${SHUTTLE_NAME} needs ${MIN_LAUNCH_PCT} percent charge`, o2: `${SHUTTLE_NAME} needs ${MIN_LAUNCH_PCT} percent air`, deep: `Engineering: it is not safe to launch ${SHUTTLE_NAME} below ${TERN_SAFE_M} m. Bring us up first`, standoff: `${SHUTTLE_NAME} is holding at a safe distance until we are above ${TERN_SAFE_M} m`, pilot: 'She needs at least one pilot' })[x.why] || 'Cannot launch now', x.ok ? 'mission' : 'error', { key: 'bay-tern' }); };
    const fetchMsg = (n, x) => x.ok ? `${SHUTTLE_NAME} is going for AURA ${n}, ${x.nm.toFixed(1)} nm, about ${mins(x.hours * 60)}. It will hold where it is for her.` : x.why === 'range' ? `AURA ${n} is ${x.trip.toFixed(0)} nm there and back, more than ${SHUTTLE_NAME}'s ${x.range.toFixed(0)} nm range` : x.why === 'full' ? `${SHUTTLE_NAME}'s cradle is full` : 'Not available';
    const fetchAuraPick = () => {   // the owner (2026-12-01): rescue a stranded AURA, before or after its battery runs out
      modal({ title: `Send ${SHUTTLE_NAME} to fetch`, body: el('p', { text: 'She flies to the AURA, takes it into her cradle and brings it home. It goes back on the rack.' }),
        actions: [...s.auras.map((w) => ({ label: `AURA ${w.n}  ${toward(s, w).nm.toFixed(1)} nm  ${w.dead ? 'NO POWER' : Math.round(w.bat) + '%'}`, primary: true, run: () => { const x = fetchAura(w.n); tell('security', fetchMsg(w.n, x), x.ok ? 'mission' : 'error'); sig = ''; update(); } })), { label: 'Cancel' }] });
    };
    const sendTo = () => {   // one button and a list of docks
      const send = (p, drop) => { const x = sendShuttle(p, drop); tell('helm', x.ok ? (drop ? `${SHUTTLE_NAME} is taking the team to ${p.name}.` : `${SHUTTLE_NAME} is off to ${p.name}, ${x.nm.toFixed(1)} nm, about ${mins(x.hours * 60)}.`) : x.why === 'range' ? `${p.name} is ${x.trip.toFixed(0)} nm there and back, more than ${SHUTTLE_NAME}'s ${x.range.toFixed(0)} nm range` : 'Not available', x.ok ? 'mission' : 'error', { key: 'bay-tern' }); sig = ''; update(); };
      const near = dockList().map((p) => ({ p, nm: toward(s, p).nm })).sort((a, c) => a.nm - c.nm).slice(0, 8);
      modal({ title: `Send ${SHUTTLE_NAME} to`, body: el('p', { text: `Range ${shuttleRangeNm().toFixed(0)} nm there and back. Nearest docks first.` }),
        actions: [...near.flatMap(({ p, nm }) => [{ label: `${p.name}  ${nm.toFixed(0)} nm`, primary: true, run: () => send(p, false) }, ...(pax ? [{ label: `Drop team at ${p.name}`, run: () => send(p, true) }] : [])]), { label: 'Cancel' }] });
    };
    const rovBtns = () => [lost ? null : r ? act('Recover', recoverRov, busy('rov')) : act('Launch', launchRov, s.docked || busy('rov') || !!rr || !!fix)];
    const ternBtns = () => {
      const inBay = sh.state === 'bay', free = !sh.dead && sh.mode !== 'fetch' && sh.mode !== 'recovering' && !sh.carry, need = Math.max(0, 100 - Math.round(supplies()));
      if (inBay) return [act(`PILOTS ${pilots}/${SHUTTLE_COCKPIT}`, () => setManning((pilots + 1) % (SHUTTLE_COCKPIT + 1), pax)), act(`PAX ${pax}/${SHUTTLE_SEATS}`, () => setManning(pilots, (pax + 1) % (SHUTTLE_SEATS + 1))),
        act('Launch', ternLaunch, s.docked || busy('shuttle') || sh.bat < MIN_LAUNCH_PCT || o2 < MIN_LAUNCH_PCT || pilots === 0),
        s.docked ? null : act('Supply run', () => { const x = launchTern({ kind: 'supply' }); tell('security', x.text || (x.ok ? 'Supply run under way' : 'The Tern cannot go now'), x.ok ? 'mission' : 'error'); }, !need || busy('shuttle'))];   // stores: the launch bay computer handles the supplies (owner, 2026-11-30)
      return [...(lost && free ? [act('Fetch Remora', () => { const x = fetchRemora(); tell('security', x.ok ? `${SHUTTLE_NAME} is going for Remora, ${x.nm.toFixed(1)} nm, about ${mins(x.hours * 60)}.` : x.why === 'range' ? `Remora is ${x.trip.toFixed(0)} nm there and back, more than ${SHUTTLE_NAME}'s ${x.range.toFixed(0)} nm range` : 'Not available', x.ok ? 'mission' : 'error', { key: 'bay-tern' }); }, false, 'warn')] : []),
        ...(s.auras.length && free ? [act('Fetch AURA…', fetchAuraPick)] : []),
        ...(sh.mode === 'moored' ? [act('Pick up the team', () => { recallShuttle(); tell('helm', `${SHUTTLE_NAME} is boarding the team`); })] : []),
        ...(sh.mode === 'follow' && !sh.dead ? [act('Send to…', sendTo), act('Take aboard', () => { const x = recoverShuttle(); tell('security', x.ok ? `Bringing ${SHUTTLE_NAME} aboard.` : x.why === 'far' ? `${SHUTTLE_NAME} is too far from the ship` : 'Not available', x.ok ? '' : 'error'); }, busy('shuttle'))]
          : sh.mode === 'moored' ? [] : [act('Recall', () => { recallShuttle(); tell('helm', `${SHUTTLE_NAME} recalled`); }, sh.dead)])];
    };
    const auraBtns = (n) => {
      const q = w.find((x) => x.n === n), t = b.tubes[n], bat = q ? (q.bat == null ? 100 : q.bat) : rackBat(n);
      if (t) return [];
      if (q) return [q.arrived ? act('Take aboard', () => { const x = receiveAuraNow(n); tell('sensors', x.ok ? 'Taking it aboard' : 'Its docking port is cycling', x.ok ? '' : 'error'); }, tubeBusy(n)) : act('Recall', () => { sim.recallAura(n); tell('sensors', `${auraName(q)} recalled`); })];
      const tooFast = tooFastToLaunch(), lb = act('Launch', () => tell('sensors', launchText(tooFast ? { ok: false, why: 'fast' } : launchAura(n)), tooFast ? 'error' : 'mission'), s.docked || bat < MIN_LAUNCH_PCT); lb.classList.toggle('dim', tooFast); return [lb];   // too fast: greyed, and a tap says why (owner, 2026-12-01)
    };

    // ---- each launch bay in a few words (owner, 2026-12-03): the craft's state, battery and charge time, and a status light:
    // green all good, yellow marginal, red unacceptable (doors damaged, too fast, the craft lost or without power) ----
    const jam = b.doorDmg >= 100, dented = b.doorDmg > 0;   // the doors that take speed damage: ports 2 and 5 (the AURA ports have small doors)
    const bar = (k, f, lvl, txt) => el('div', { class: 'bpc-g' }, el('span', { class: 'gz-k', text: k }), el('span', { class: 'bpc-bar ' + (lvl || '') }, el('i', { style: `width:${Math.round(Math.max(0, Math.min(1, f)) * 100)}%` })), el('span', { class: 'bpc-v', text: txt }));
    const line = (k, v) => el('div', { class: 'bpc-l' }, el('span', { class: 'gz-k', text: k }), el('span', { text: v }));
    const info = (p) => {
      const P = PORTS[p]; let name, craft, status, cyc = null, ready = true, why = '', lvl = 'ok', hold = ''; const rows = [];
      const flag = (l, w2) => { if ((l === 'bad' && lvl !== 'bad') || (l === 'warn' && lvl === 'ok')) { lvl = l; why = w2; } };
      if (fast) flag('bad', 'TOO FAST');
      if (P.aura) {
        const n = P.aura, q = w.find((x) => x.n === n), bat = q ? (q.bat == null ? 100 : q.bat) : rackBat(n); cyc = b.tubes[n] || null;
        name = auraName({ n }).toUpperCase(); craft = `AURA ${n} · ${name}`;
        status = cyc ? (cyc.kind === 'launch' ? 'LAUNCHING' : 'RECOVERING') : q ? `EMPTY · ${q.dead ? 'ADRIFT' : q.arrived ? 'ALONGSIDE' : 'OUT'}` : bat < 99.5 ? 'CHARGING' : 'READY';
        if (q && q.dead) flag('bad', 'NO POWER');
        if (bat < MIN_LAUNCH_PCT) { flag('warn', 'LOW BATT'); if (!q) hold = `CHARGING · ${MIN_LAUNCH_PCT}% NEEDED`; }
        rows.push(bar('BATT', bat / 100, pctLvl(bat), `${Math.round(bat)}%`), line('FULL', q ? '—' : bat < 99.5 ? mins(toFull(bat, AURA_CHARGE_H)) : 'NOW'));
      } else if (P.craft === 'shuttle') {
        const inBay = sh.state === 'bay'; cyc = b.ops.shuttle || null;
        name = craft = CRAFT.shuttle;
        status = cyc ? (cyc.kind === 'launch' ? 'LAUNCHING' : 'RECOVERING') : inBay ? (sh.bat < 99.5 || o2 < 99.5 ? 'CHARGING' : 'READY') : `EMPTY · ${sh.dead ? 'ADRIFT' : TERN_STATE[sh.mode] || 'OUT'}`;
        if (jam) flag('bad', 'DOORS JAMMED'); if (sh.dead) flag('bad', 'NO POWER');
        if (dented) flag('warn', `DOORS ${Math.round(b.doorDmg)}% DMG`); if (sh.bat < MIN_LAUNCH_PCT) flag('warn', 'LOW BATT'); if (o2 < MIN_LAUNCH_PCT) flag('warn', 'LOW O2');
        if (inBay && (sh.bat < MIN_LAUNCH_PCT || o2 < MIN_LAUNCH_PCT)) hold = `CHARGING · ${MIN_LAUNCH_PCT}% NEEDED`;
        const sp = Math.round(supplies());
        rows.push(bar('BATT', sh.bat / 100, pctLvl(sh.bat), `${Math.round(sh.bat)}%`), bar('O2', o2 / 100, pctLvl(o2), `${Math.round(o2)}%`),
          line('FULL', inBay ? (sh.bat < 99.5 || o2 < 99.5 ? mins(Math.max(toFull(sh.bat, SHUTTLE_CHARGE_H), toFull(o2, O2_CHARGE_H))) : 'NOW') : mins(o2HoursLeft(sh) * 60) + ' AIR'),
          line('STORES', `${sp}%${sp < 100 ? ' · ' + money((100 - sp) * SUPPLY_PRICE) : ''}`));
      } else {
        const tnm = r && !lost ? tetherOut(r) : 0; cyc = b.ops.rov || null;
        name = craft = CRAFT.rov;
        status = cyc ? (cyc.kind === 'launch' ? 'LAUNCHING' : 'RECOVERING') : r ? `EMPTY · ${lost ? 'LOST' : 'OUT'}` : rr ? (rearmStep(rr) === 'Unloading samples' ? 'UNLOADING' : 'RE-EQUIPPING') : fix ? 'NEW TETHER' : 'READY';
        if (jam) flag('bad', 'DOORS JAMMED'); if (lost) flag('bad', 'LOST');
        if (dented) flag('warn', `DOORS ${Math.round(b.doorDmg)}% DMG`); if (r && !lost && tnm / tetherLen() > 0.9) flag('warn', 'TETHER LIMIT');
        if (r && !lost && !cyc) hold = 'OUTER DOORS OPEN · TETHER OUT'; else if (rr) hold = `${rearmStep(rr).toUpperCase()} · ${mins((rr.dur - rr.t) / 60)}`; else if (fix) hold = `NEW TETHER · ${mins((fix.dur - fix.t) / 60)}`;
        rows.push(r && !lost ? bar('TETHER', tnm / tetherLen(), tnm / tetherLen() > 0.9 ? 'warn' : '', `${Math.round(tnm)}/${tetherLen()} m`) : rr ? bar('READY', rr.t / rr.dur, 'warn', mins((rr.dur - rr.t) / 60)) : fix ? bar('TETHER', fix.t / fix.dur, 'warn', mins((fix.dur - fix.t) / 60)) : line('CHARGE', 'NONE NEEDED'),
          line('SAMPLES', `${(r ? r.cargo || [] : rr ? rr.cargo || [] : []).length} / ${REMORA_STORE}`));
      }
      // the status box on the docking port panel: red with the step while a cycle runs, red with the reason while something stops it, else green READY
      const ps = portState(p), step = ps.step;
      if (cyc) { ready = false; hold = (step || status).toUpperCase(); } else if (lvl === 'bad') { ready = false; hold = why; } else if (hold) ready = false;
      const empty = !cyc && (P.aura ? !!w.find((x) => x.n === P.aura) : P.craft === 'shuttle' ? sh.state !== 'bay' : !!r);   // the craft is away: the card shows only EMPTY
      return { P, ps, name, craft, status, cyc, lvl, why, rows, ready, empty, box: ready ? 'READY' : hold };
    };
    const I = Object.fromEntries([1, 2, 3, 4, 5, 6].map((p) => [p, info(p)]));
    const portCard = (p) => { const x = I[p];
      const hd = el('div', { class: 'bpc-hd' }, el('b', { text: String(p) }), el('span', { text: x.name }));
      const pickIt = () => { pick = p; sig = ''; update(); };
      // owner, 2026-12-03: an empty port shows only its number, the craft's name, a grey X and EMPTY
      if (x.empty) return el('div', { class: 'bpc empty' + (p === port ? ' on' : ''), 'data-port': p, onclick: pickIt }, el('div', { html: '<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M0 0L100 100M100 0L0 100"/></svg>' }).firstChild, hd,
        el('div', { class: 'bpc-x' }, el('b', { text: 'EMPTY' })));
      return el('div', { class: 'bpc' + (p === port ? ' on' : ''), 'data-port': p, onclick: pickIt },
        hd,
        lamp(x.lvl === 'ok' ? 'OK' : x.why, x.lvl),
        el('div', { class: 'bpc-st', text: x.ps.step ? x.ps.step.toUpperCase() : x.status }),
        ...x.rows); };

    // ---- the picked docking port (owner, 2026-12-03: only what matters): heading, craft and status with the cycle's bar and countdown,
    // a red box with the step in progress (green READY once all is done), and the craft's buttons ----
    const X = I[port], tot = X.cyc ? X.cyc.dur + (X.cyc.air || 0) : 0, left = X.cyc ? Math.max(0, Math.ceil(tot - X.cyc.t)) : 0;
    const panel = el('div', { class: 'bay-port' },
      el('div', { class: 'bay-pn' }, el('span', { text: 'DOCKING' }), el('span', { text: 'PORT' }, el('b', { text: String(port) }))),
      el('div', { class: 'bay-info' },
        el('div', { class: 'bay-kv' }, el('span', { class: 'gz-k', text: 'CRAFT' }), el('span', { text: X.craft }),
          el('span', { class: 'gz-k', text: 'STATUS' }), el('span', { class: 'bay-sv ' + (X.cyc ? 'warn' : X.lvl === 'bad' ? 'bad' : X.ready ? 'ok' : 'warn'), text: X.status })),
        X.cyc ? el('div', { class: 'bay-cyc' }, el('span', { class: 'bpc-bar warn' }, el('i', { style: `width:${Math.round(Math.min(1, X.cyc.t / (tot || 1)) * 100)}%` })), el('span', { class: 'bay-cd', text: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` })) : null),
      el('div', { class: 'bay-step ' + (X.ready ? 'ok' : 'bad'), text: X.box }),
      el('div', { class: 'row craft-btns' + (X.P.aura ? ' wbay' : '') }, ...(X.P.aura ? auraBtns(X.P.aura) : X.P.craft === 'rov' ? rovBtns() : ternBtns())));
    view.replaceChildren(
      el('div', { class: 'bay-top' }, el('div', { class: 'bay-left' }, panel), el('div', { class: 'bay-right' }, cvBox)),
      el('div', { class: 'bay-cards' }, ...[1, 2, 3, 4, 5, 6].map(portCard)));
    draw();
  }
  update();
  return { update, destroy() { ro.disconnect(); body.classList.remove('bay-pal'); } };
}
