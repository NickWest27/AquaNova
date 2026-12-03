// Launch Bay control (owner, 2026-11-25: instruments, not instructions).
// Six launch bays (ports 1-6), each with an inner door and outer doors. Ports 2 (Tern) and 5 (Remora) still cycle one at a time (one b.op).
// Rules and numbers: bayops.js. AURAs are flown from Sensors, Remora from the Science Lab; the Tern is sent from here.
// The port diagram (owner, 2026-12-03): the hull seen from above with six docking ports on ladder tracks (bayDiagram.js). Tap a port
// (on the diagram or its number button) to see it on the left: its status, its doors, the step in progress, and its craft's controls.
import { tell } from '../notify.js';
import { supplies, money, SUPPLY_PRICE } from '../economy.js';
import { launchTern } from '../tern.js';
import { sim, toward, auraName, AURA_CHARGE_H } from '../sim.js';
import { ROV_NAME, rovRange, tetherLen, tetherOut, REMORA_STORE } from '../rov.js';
import { TOOLS } from '../science.js';
import { el, modal } from '../util.js';
import { readout } from '../readout.js';
import { drawBay, portState, PORTS, portOfAura } from '../bayDiagram.js';
import { gauge, field, lamp, airlock, pctLvl, sampleSlots, mins, linkLamp } from '../instruments.js';
import { TERN_SAFE_M, launchRemora, recoverRemora, remoraRearm, rearmStep, o2HoursLeft, O2_CHARGE_H, setManning, SHUTTLE_SEATS, SHUTTLE_COCKPIT, bay, busy, tubeBusy, rackBat, shuttle, launchAura, launchText, tooFastToLaunch, opStep, receiveAuraNow, fetchAura, launchShuttle, recoverShuttle, sendShuttle, recallShuttle, fetchRemora, dockList, shuttleRangeNm, shuttleSpeed, SHUTTLE_NAME, BAY_SAFE_KT, DOOR_DAMAGE_KT, SHUTTLE_CHARGE_H, MIN_LAUNCH_PCT, LOW_PCT } from '../bayops.js';

const toFull = (bat, hours) => ((100 - bat) / 100) * hours * 60;
const TERN_STATE = { fetch: 'FETCHING', recovering: 'RECOVERING A CRAFT', goto: 'UNDER WAY', station: 'HOLDING', steer: 'ON A HEADING', relay: 'RELAY', follow: 'ALONGSIDE', going: 'TO DOCK', exchange: 'AIRLOCK', returning: 'RETURNING', moored: 'MOORED', search: 'SEARCHING' };
const CRAFT = { rov: ROV_NAME.toUpperCase(), shuttle: SHUTTLE_NAME.toUpperCase(), aura: 'AURA' };

export function mount(body) {
  body.style.flexDirection = 'column';
  const view = el('div', { class: 'bay-v' });
  body.append(view);
  let sig = '', pick = null, hits = [];
  // the diagram canvas lives across rebuilds; it is redrawn on every update (about 5 a second) so the craft move smoothly
  const cv = el('canvas', { class: 'bay-cv' }), cvBox = el('div', { class: 'bay-cvb' }, cv);
  const portAt = (ev) => { const r = cv.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top; let best = null, bd = 1e9; for (const h of hits) { const d = Math.hypot(h.x - x, h.y - y); if (d < h.r && d < bd) { bd = d; best = h.p; } } return best; };
  cv.addEventListener('pointerdown', (ev) => { const p = portAt(ev); if (p) { pick = p; sig = ''; update(); } });
  const autoPort = () => { const b = bay(), op = b.op, s = sim.s; if (op) return op.craft === 'rov' ? 5 : 2; const t = Object.values(b.tubes)[0]; if (t) return portOfAura(t.n); if (s.rov && !s.rov.lost) return 5; return 2; };
  const ternRo = readout('ro-tern');
  function update() {
    const s = sim.s, w = s.auras, r = s.rov, b = bay(), sh = shuttle(), op = b.op, rr = remoraRearm();
    const o2 = sh.o2 == null ? 100 : sh.o2, pilots = sh.pilots == null ? 2 : sh.pilots, pax = sh.pax || 0;
    const tw = sh.state === 'out' ? toward(s, sh) : null;
    const port = pick || autoPort();
    hits = drawBay(cv, port);
    const next = JSON.stringify([port, Math.round(supplies()), !!r, r && r.lost, b.tetherBroken, b.tetherFix && Math.round(b.tetherFix.t / 30), !!sh.carry, r && !r.lost && Math.round(tetherOut(r) / 5), r && (r.cargo || []).map((c) => c.kind).join(), r && r.job && Math.ceil((r.job.end - s.clock) / 60), rr && (rr.cargo || []).length, w.map((q) => [q.n, q.mode, !!q.arrived, Math.round(q.bat || 0)]), s.docked, Math.round(s.speed * 2), op && [op.kind, op.craft, Math.round(op.t)],
      Object.values(b.tubes).map((t) => [t.n, t.kind, Math.round(t.t)]), Math.round(b.doorDmg), sh.state, sh.mode, sh.dead, Math.round(sh.bat), Math.round(o2), rr && Math.round(rr.t / 10), pilots, pax, sh.ashore,
      [1, 2, 3, 4].map((n) => Math.round(rackBat(n))), tw && [Math.round(tw.brg), Math.round(tw.nm * 100), Math.round(sh.depth || 0)]]);
    if (next === sig) return; sig = next;
    const act = (label, fn, off, cls = '') => el('button', { class: 'btn chip ' + cls, text: label, disabled: !!off, onclick: () => { fn(); sig = ''; update(); } });

    // ---- the six launch bays (owner, 2026-12-03: no main bay; each port is a launch bay with an inner door and outer doors) ----
    const lost = !!(r && r.lost), fix = b.tetherFix, fast = s.speed > BAY_SAFE_KT && !s.docked;
    // stores (owner, 2026-11-30: the launch bay computer handles the supplies): on the Tern's card, with her supply run
    const stores = (() => { const sp = Math.round(supplies()), need = Math.max(0, 100 - sp);
      return el('div', { class: 'bay-hd' }, el('span', { class: 'gz-k', text: 'STORES' }), lamp(`${sp}%`, sp <= 10 ? 'bad' : sp <= 25 ? 'warn' : 'ok'), el('span', { class: 'gz-k', text: need ? `TOP-UP ${money(need * SUPPLY_PRICE)}` : 'FULL' }),
        s.docked ? null : act('Supply run', () => { const x = launchTern({ kind: 'supply' }); tell('security', x.text || (x.ok ? 'Supply run under way' : 'The Tern cannot go now'), x.ok ? 'mission' : 'error'); }, !need || sh.state !== 'bay')); })();

    // ---- Remora ----
    const launchRov = () => { const x = launchRemora(); tell('science', x.ok ? `${ROV_NAME} is being readied. About ${Math.round(x.secs)} seconds.` : ({ docked: 'Undock first', fast: 'Slow below 8 kt first', out: 'Already out', busy: 'Ports 2 and 5 cycle one at a time: wait for the other to finish', doors: 'The outer doors are too damaged to open', rearm: `The team are still unloading and re-equipping her: about ${x.mins} min`, tetherfix: `Engineering are splicing a new tether: about ${x.mins} min`, lost: 'Remora is lost. Send the Tern to fetch her' })[x.why] || 'Cannot launch now', x.ok ? 'mission' : 'error', { key: 'bay' }); };
    const recoverRov = () => { const x = recoverRemora(); tell('science', x.ok ? `Bringing ${ROV_NAME} aboard. About ${Math.round(x.secs)} seconds.` : x.why === 'busy' ? 'Ports 2 and 5 cycle one at a time: wait for the other to finish' : 'Bring Remora within 0.2 nm of the ship first', x.ok ? 'mission' : 'error', { key: 'bay' }); };
    const rovOp = op && op.craft === 'rov', tnm = r && !r.lost ? tetherOut(r) : 0;   // metres of tether out, slant
    // her sample collectors: one slot per sample she can hold (lit with what is in it), and the tool at work
    const collectors = (cargo, unknown) => sampleSlots(cargo, REMORA_STORE, unknown);
    const working = (job) => { const t = TOOLS[job.tool] || { name: job.tool, secs: 1 }, left = Math.max(0, job.end - s.clock); return gauge('WORKING', 1 - left / t.secs, `${t.name.toUpperCase()} · ${Math.ceil(left / 60)} MIN`, 'warn'); };
    const rem = el('div', { class: 'card craft' },
      el('div', { class: 'craft-hd' }, el('b', { text: CRAFT.rov }), rovOp ? lamp(op.kind === 'launch' ? 'LAUNCHING' : 'RECOVERING', 'warn') : r ? linkLamp(r) : rr ? lamp(rearmStep(rr) === 'Unloading samples' ? 'UNLOADING' : 'RE-EQUIP', 'warn') : lamp('IN BAY', 'ok')),
      b.tetherBroken ? gauge('TETHER', 0, sh.carry || sh.mode === 'fetch' ? 'PARTED · TERN FETCHING' : 'PARTED', 'bad') : fix ? gauge('NEW TETHER', fix.t / fix.dur, mins((fix.dur - fix.t) / 60), 'warn') : null,
      lost ? null : r ? gauge('TETHER', tnm / tetherLen(), `${Math.round(tnm)} / ${tetherLen()} m`, tnm / tetherLen() > 0.9 ? 'warn' : '') : rr ? gauge(rearmStep(rr) === 'Unloading samples' ? 'UNLOAD' : 'RE-EQUIP', rr.t / rr.dur, `${mins((rr.dur - rr.t) / 60)}${rr.load ? ` · ${rr.load} smp` : ''}`, 'warn') : gauge('READY', 1, 'NO CHARGE NEEDED'),
      collectors(r ? (r.cargo || []) : sh.carry ? (sh.carry.cargo || []) : rr ? (rr.cargo || []) : [], lost), r && r.job ? working(r.job) : null,
      rovOp ? airlock(op, 'BAY') : null,
      el('div', { class: 'row craft-btns' }, lost ? null : r ? act('Recover', recoverRov, busy()) : act('Launch', launchRov, s.docked || busy() || !!rr || !!fix)));

    // ---- the Tern ----
    const ternLaunch = () => { const x = launchShuttle(); tell('security', x.ok ? `${SHUTTLE_NAME} is being readied. About ${Math.round(x.secs)} seconds.` : ({ docked: 'Undock first', fast: 'Slow below 8 kt first', busy: 'Ports 2 and 5 cycle one at a time: wait for the other to finish', doors: 'The outer doors are too damaged to open', charge: `${SHUTTLE_NAME} needs ${MIN_LAUNCH_PCT} percent charge`, o2: `${SHUTTLE_NAME} needs ${MIN_LAUNCH_PCT} percent air`, tether: "Remora's tether is holding the doors open", deep: `Engineering: it is not safe to launch ${SHUTTLE_NAME} below ${TERN_SAFE_M} m. Bring us up first`, standoff: `${SHUTTLE_NAME} is holding at a safe distance until we are above ${TERN_SAFE_M} m`, pilot: 'She needs at least one pilot' })[x.why] || 'Cannot launch now', x.ok ? 'mission' : 'error', { key: 'bay' }); };
    const fetchMsg = (n, x) => x.ok ? `${SHUTTLE_NAME} is going for AURA ${n}, ${x.nm.toFixed(1)} nm, about ${mins(x.hours * 60)}. It will hold where it is for her.` : x.why === 'range' ? `AURA ${n} is ${x.trip.toFixed(0)} nm there and back, more than ${SHUTTLE_NAME}'s ${x.range.toFixed(0)} nm range` : x.why === 'full' ? `${SHUTTLE_NAME}'s cradle is full` : 'Not available';
    const fetchAuraPick = () => {   // the owner (2026-12-01): rescue a stranded AURA, before or after its battery runs out
      modal({ title: `Send ${SHUTTLE_NAME} to fetch`, body: el('p', { text: 'She flies to the AURA, takes it into her cradle and brings it home. It goes back on the rack.' }),
        actions: [...s.auras.map((w) => ({ label: `AURA ${w.n}  ${toward(s, w).nm.toFixed(1)} nm  ${w.dead ? 'NO POWER' : Math.round(w.bat) + '%'}`, primary: true, run: () => { const x = fetchAura(w.n); tell('security', fetchMsg(w.n, x), x.ok ? 'mission' : 'error'); sig = ''; update(); } })), { label: 'Cancel' }] });
    };
    const sendTo = () => {   // one button and a list of docks
      const send = (p, drop) => { const x = sendShuttle(p, drop); tell('helm', x.ok ? (drop ? `${SHUTTLE_NAME} is taking the team to ${p.name}.` : `${SHUTTLE_NAME} is off to ${p.name}, ${x.nm.toFixed(1)} nm, about ${mins(x.hours * 60)}.`) : x.why === 'range' ? `${p.name} is ${x.trip.toFixed(0)} nm there and back, more than ${SHUTTLE_NAME}'s ${x.range.toFixed(0)} nm range` : 'Not available', x.ok ? 'mission' : 'error', { key: 'bay' }); sig = ''; update(); };
      const near = dockList().map((p) => ({ p, nm: toward(s, p).nm })).sort((a, c) => a.nm - c.nm).slice(0, 8);
      modal({ title: `Send ${SHUTTLE_NAME} to`, body: el('p', { text: `Range ${shuttleRangeNm().toFixed(0)} nm there and back. Nearest docks first.` }),
        actions: [...near.flatMap(({ p, nm }) => [{ label: `${p.name}  ${nm.toFixed(0)} nm`, primary: true, run: () => send(p, false) }, ...(pax ? [{ label: `Drop team at ${p.name}`, run: () => send(p, true) }] : [])]), { label: 'Cancel' }] });
    };
    const shOp = op && op.craft === 'shuttle', inBay = sh.state === 'bay';
    const ternLamp = shOp ? lamp(op.kind === 'launch' ? 'LAUNCHING' : 'RECOVERING', 'warn') : inBay ? lamp('IN BAY', 'ok') : sh.dead ? lamp('ADRIFT', 'bad') : lamp(`${TERN_STATE[sh.mode] || sh.mode.toUpperCase()}${sh.mode === 'going' && sh.dest ? ': ' + sh.dest.name.toUpperCase() : ''}`, 'warn');
    if (tw) ternRo.set({ brg: tw.brg, rel: tw.brg - s.heading, nm: tw.nm, depth: sh.depth || 0, kt: shuttleSpeed(sh) }, SHUTTLE_NAME.toUpperCase());
    const ternBtns = inBay
      ? [act(`PILOTS ${pilots}/${SHUTTLE_COCKPIT}`, () => setManning((pilots + 1) % (SHUTTLE_COCKPIT + 1), pax)), act(`PAX ${pax}/${SHUTTLE_SEATS}`, () => setManning(pilots, (pax + 1) % (SHUTTLE_SEATS + 1))),
         act('Launch', ternLaunch, s.docked || busy() || sh.bat < MIN_LAUNCH_PCT || o2 < MIN_LAUNCH_PCT || pilots === 0)]
      : [...(lost && !sh.dead && sh.mode !== 'fetch' && sh.mode !== 'recovering' && !sh.carry ? [act('Fetch Remora', () => { const x = fetchRemora(); tell('security', x.ok ? `${SHUTTLE_NAME} is going for Remora, ${x.nm.toFixed(1)} nm, about ${mins(x.hours * 60)}.` : x.why === 'range' ? `Remora is ${x.trip.toFixed(0)} nm there and back, more than ${SHUTTLE_NAME}'s ${x.range.toFixed(0)} nm range` : 'Not available', x.ok ? 'mission' : 'error', { key: 'bay' }); }, false, 'warn')] : []),
         ...(s.auras.length && !sh.dead && sh.mode !== 'fetch' && sh.mode !== 'recovering' && !sh.carry ? [act('Fetch AURA…', fetchAuraPick)] : []),
         ...(sh.mode === 'moored' ? [act('Pick up the team', () => { recallShuttle(); tell('helm', `${SHUTTLE_NAME} is boarding the team`); })] : []),
         ...(sh.mode === 'follow' && !sh.dead ? [act('Send to…', sendTo), act('Take aboard', () => { const x = recoverShuttle(); tell('security', x.ok ? `Bringing ${SHUTTLE_NAME} aboard.` : x.why === 'far' ? `${SHUTTLE_NAME} is too far from the ship` : 'Not available', x.ok ? '' : 'error'); }, busy())]
           : sh.mode === 'moored' ? [] : [act('Recall', () => { recallShuttle(); tell('helm', `${SHUTTLE_NAME} recalled`); }, sh.dead)])];
    const tern = el('div', { class: 'card craft tern' },
      el('div', { class: 'craft-hd' }, el('b', { text: CRAFT.shuttle }), ternLamp),
      el('div', { class: 'tern-body' },
        el('div', { class: 'tern-g' },
          gauge('BATT', sh.bat / 100, inBay && sh.bat < 99.5 ? `${Math.round(sh.bat)}% · full ${mins(toFull(sh.bat, SHUTTLE_CHARGE_H))}` : `${Math.round(sh.bat)}%`, pctLvl(sh.bat)),
          gauge('O2', o2 / 100, inBay ? (o2 < 99.5 ? `${Math.round(o2)}% · full ${mins(toFull(o2, O2_CHARGE_H))}` : `${Math.round(o2)}%`) : `${Math.round(o2)}% · ${mins(o2HoursLeft(sh) * 60)}`, pctLvl(o2)),
          el('div', { class: 'gz' }, el('span', { class: 'gz-k', text: 'RANGE' }), el('span', { class: 'gz-v wide', text: `${shuttleRangeNm().toFixed(0)} nm` })),
          !inBay ? el('div', { class: 'gz' }, el('span', { class: 'gz-k', text: 'ABOARD' }), el('span', { class: 'gz-v wide', text: `${pilots} pilot${pilots === 1 ? '' : 's'} · ${pax} pax${sh.ashore ? ` · ${sh.ashore} ashore` : ''}` })) : null),
        tw ? ternRo.box : null),
      shOp ? airlock(op, 'BAY') : null, stores,
      el('div', { class: 'row craft-btns' }, ...ternBtns));

    // ---- the AURA launch bays ----
    const auraBay = (n) => {
      const q = w.find((x) => x.n === n), t = b.tubes[n], bat = q ? (q.bat == null ? 100 : q.bat) : rackBat(n);
      const st = t ? lamp(t.kind === 'launch' ? 'LAUNCHING' : 'RECOVERING', 'warn') : q ? (q.arrived ? lamp('ALONGSIDE', 'warn') : lamp('OUT', 'warn')) : lamp('RACKED', 'ok');
      const btn = t ? null : q ? (q.arrived ? act('Take aboard', () => { const x = receiveAuraNow(n); tell('sensors', x.ok ? 'Taking it aboard' : 'Its launch bay is cycling', x.ok ? '' : 'error'); }, tubeBusy(n))
        : act('Recall', () => { sim.recallAura(n); tell('sensors', `${auraName(q)} recalled`); }))
        : (() => { const fast = tooFastToLaunch(), lb = act('Launch', () => tell('sensors', launchText(fast ? { ok: false, why: 'fast' } : launchAura(n)), fast ? 'error' : 'mission'), s.docked || bat < MIN_LAUNCH_PCT); lb.classList.toggle('dim', fast); return lb; })()   // too fast: greyed, and a tap says why (owner, 2026-12-01);
      return el('div', { class: 'card craft wbay' },
        el('div', { class: 'craft-hd' }, el('b', { text: auraName({ n }).toUpperCase() }), el('span', { class: 'gz-k', text: '#' + n }), st),
        gauge('BATT', bat / 100, !q && bat < 99.5 ? `${Math.round(bat)}% · ${mins(toFull(bat, AURA_CHARGE_H))}` : `${Math.round(bat)}%`, pctLvl(bat)),
        airlock(t, 'BAY'),
        el('div', { class: 'row craft-btns' }, btn));
    };

    // ---- the picked docking port ----
    const P = PORTS[port], ps = portState(port), card = P.aura ? auraBay(P.aura) : P.craft === 'rov' ? rem : tern;
    const lockLvl = { DRY: 'ok', FLOODING: 'warn', FLOODED: 'warn', PUMPING: 'warn' }[ps.lock] || '';
    const info = el('div', { class: 'card bay-port' },
      el('div', { class: 'bay-pn' }, el('span', { text: 'DOCKING PORT' }), el('b', { text: String(port) })),
      el('div', { class: 'bay-kv' }, el('span', { class: 'gz-k', text: 'CRAFT' }), el('span', { text: P.aura ? `AURA ${P.aura} · ${auraName({ n: P.aura }).toUpperCase()}` : CRAFT[P.craft] }),
        el('span', { class: 'gz-k', text: 'STATUS' }), el('span', { text: ps.label }),
        el('span', { class: 'gz-k', text: 'OUTER DOORS' }), lamp(ps.open ? 'OPEN' : 'SHUT', ps.open ? (fast ? 'bad' : 'warn') : 'ok'),
        el('span', { class: 'gz-k', text: 'INNER DOOR' }), lamp(ps.inner ? 'OPEN' : 'SHUT', ps.inner ? 'warn' : 'ok'),
        el('span', { class: 'gz-k', text: 'LAUNCH BAY' }), lamp(ps.lock, lockLvl),
        el('span', { class: 'gz-k', text: 'SHIP SPEED' }), fast ? lamp(`TOO FAST · MAX ${BAY_SAFE_KT} KT`, 'bad') : lamp('OK', 'ok')),
      ps.step ? el('div', { class: 'bay-step', text: ps.step.toUpperCase() }) : null);

    // ---- one card per launch bay, left to right 1-6 (owner, 2026-12-03): the craft's state, battery and charge time, and a status light:
    // green all good, yellow marginal, red unacceptable (doors damaged, too fast, the craft lost or without power). Tap a card to pick its port.
    const jam = b.doorDmg >= 100, dented = b.doorDmg > 0;   // the doors that take speed damage: ports 2 and 5 (the AURA launch bays have small doors)
    const bar = (k, f, lvl, txt) => el('div', { class: 'pc-g' }, el('span', { class: 'gz-k', text: k }), el('span', { class: 'pc-bar ' + (lvl || '') }, el('i', { style: `width:${Math.round(Math.max(0, Math.min(1, f)) * 100)}%` })), el('span', { class: 'pc-v', text: txt }));
    const line = (k, v) => el('div', { class: 'pc-l' }, el('span', { class: 'gz-k', text: k }), el('span', { text: v }));
    const portCard = (p) => {
      const P = PORTS[p], ps = portState(p); let name, status, why = '', lvl = 'ok'; const rows = [];
      const flag = (l, w) => { if ((l === 'bad' && lvl !== 'bad') || (l === 'warn' && lvl === 'ok')) { lvl = l; why = w; } };
      if (fast) flag('bad', 'TOO FAST');
      if (P.aura) {
        const n = P.aura, q = w.find((x) => x.n === n), t = b.tubes[n], bat = q ? (q.bat == null ? 100 : q.bat) : rackBat(n);
        name = auraName({ n }).toUpperCase();
        status = t ? (t.kind === 'launch' ? 'LAUNCHING' : 'RECOVERING') : q ? `EMPTY · ${q.dead ? 'ADRIFT' : q.arrived ? 'ALONGSIDE' : 'OUT'}` : bat < 99.5 ? 'CHARGING' : 'READY';
        if (q && q.dead) flag('bad', 'NO POWER');
        if (bat < MIN_LAUNCH_PCT) flag('warn', 'LOW BATT');
        rows.push(bar('BATT', bat / 100, pctLvl(bat), `${Math.round(bat)}%`), line('FULL', q ? '—' : bat < 99.5 ? mins(toFull(bat, AURA_CHARGE_H)) : 'NOW'));
      } else if (P.craft === 'shuttle') {
        const inBay = sh.state === 'bay', shOp = op && op.craft === 'shuttle';
        name = CRAFT.shuttle;
        status = shOp ? (op.kind === 'launch' ? 'LAUNCHING' : 'RECOVERING') : inBay ? (sh.bat < 99.5 || o2 < 99.5 ? 'CHARGING' : 'READY') : `EMPTY · ${sh.dead ? 'ADRIFT' : TERN_STATE[sh.mode] || 'OUT'}`;
        if (jam) flag('bad', 'DOORS JAMMED'); if (sh.dead) flag('bad', 'NO POWER');
        if (dented) flag('warn', `DOORS ${Math.round(b.doorDmg)}% DMG`); if (sh.bat < MIN_LAUNCH_PCT) flag('warn', 'LOW BATT'); if (o2 < MIN_LAUNCH_PCT) flag('warn', 'LOW O2');
        rows.push(bar('BATT', sh.bat / 100, pctLvl(sh.bat), `${Math.round(sh.bat)}%`), bar('O2', o2 / 100, pctLvl(o2), `${Math.round(o2)}%`),
          line('FULL', inBay ? (sh.bat < 99.5 || o2 < 99.5 ? mins(Math.max(toFull(sh.bat, SHUTTLE_CHARGE_H), toFull(o2, O2_CHARGE_H))) : 'NOW') : mins(o2HoursLeft(sh) * 60) + ' AIR'));
      } else {
        const rovOp = op && op.craft === 'rov', tnm = r && !lost ? tetherOut(r) : 0;
        name = CRAFT.rov;
        status = rovOp ? (op.kind === 'launch' ? 'LAUNCHING' : 'RECOVERING') : r ? `EMPTY · ${lost ? 'LOST' : 'OUT'}` : rr ? (rearmStep(rr) === 'Unloading samples' ? 'UNLOADING' : 'RE-EQUIPPING') : fix ? 'NEW TETHER' : 'READY';
        if (jam) flag('bad', 'DOORS JAMMED'); if (lost) flag('bad', 'LOST');
        if (dented) flag('warn', `DOORS ${Math.round(b.doorDmg)}% DMG`); if (r && !lost && tnm / tetherLen() > 0.9) flag('warn', 'TETHER LIMIT');
        rows.push(r && !lost ? bar('TETHER', tnm / tetherLen(), tnm / tetherLen() > 0.9 ? 'warn' : '', `${Math.round(tnm)} m`) : rr ? bar('READY', rr.t / rr.dur, 'warn', mins((rr.dur - rr.t) / 60)) : fix ? bar('TETHER', fix.t / fix.dur, 'warn', mins((fix.dur - fix.t) / 60)) : line('CHARGE', 'NONE NEEDED'),
          line('SAMPLES', `${(r ? r.cargo || [] : rr ? rr.cargo || [] : []).length} / ${REMORA_STORE}`));
      }
      return el('div', { class: 'pc' + (p === port ? ' on' : ''), 'data-port': p, onclick: () => { pick = p; sig = ''; update(); } },
        el('div', { class: 'pc-hd' }, el('b', { text: String(p) }), el('span', { text: name })),
        lamp(lvl === 'ok' ? 'OK' : why, lvl),
        el('div', { class: 'pc-st', text: ps.step ? ps.step.toUpperCase() : status }),
        ...rows);
    };
    view.replaceChildren(
      el('div', { class: 'bay-top' }, el('div', { class: 'bay-left' }, info, card), el('div', { class: 'bay-right' }, cvBox)),
      el('div', { class: 'bay-cards' }, ...[1, 2, 3, 4, 5, 6].map(portCard)));
    hits = drawBay(cv, port);
  }
  update();
  return { update, destroy() {} };
}
