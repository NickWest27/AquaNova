// The engineering computer (docs/ENGINEERING.md), redrawn on 2026-12-06 (owner) as one native 320 x 240 pixel screen:
// top strip (fusion drive, battery, draw, hull, teams), the ship's top and side views with the chosen system drawn through the hull
// (tap a pump, valve, breaker or door on the ship to switch it), a strip with the system's reading, health and REPAIR, and a bank of
// system cards (health bar and lamp on each) with WORK LIST and GENERAL ALARM. Everything is a tap on the one canvas (pxcanvas.js).
import { sim, MAX_KT, HULL_YARD_PH, clockText } from '../sim.js';
import { el } from '../util.js';
import { installs, supplies, reorder, yardWork } from '../economy.js';
import { createScreen, W, H } from '../pxcanvas.js';
import { loadHull, drawShip, SHIP, C, TOP, SIDE } from '../engShip.js';
import { repairCap, teamPlan, SYSTEMS, COMPS, TEAMS, FIRE_AGENT, eng, status, powered, alarmOn, soundAlarm, secureAlarm, fusionOk, jetFactor, airCharging, busyTeams, repair, standDown } from '../engineering.js';

const SHORT = { relays: 'POWER RELAYS', propulsion: 'PROPULSION', scrubbers: 'CO2 SCRUB', o2: 'O2 GEN', water: 'WATER', hvac: 'HEAT/COOL', fire: 'FIRE SUPPR', bulkheads: 'BULKHEADS', ballast: 'BALLAST', air: 'AIR CHARGE' };
const CARDS = ['work', 'relays', 'propulsion', 'scrubbers', 'o2', 'water', 'hvac', 'fire', 'bulkheads', 'ballast', 'air', 'alarm'];
const ST = { ok: ['OK', C.ok], degraded: ['DEGRADED', C.warn], offline: ['OFFLINE', C.bad], fire: ['FIRE', C.bad] };
const hcol = (h) => (h < 25 ? C.bad : h < 50 ? C.warn : C.cyan);
const STRIP_Y = 145, CARD_Y = 174, CARD_H = 21, CARD_W = 79;

export function mount(body) {
  body.classList.add('eng-px');
  let sel = yardWork().here && yardWork().left > 0 ? 'work' : 'propulsion', f = 0, msg = null, raf = 0, last = 0, dead = false;
  const flash = (s, bad = false) => { msg = { s: s.toUpperCase(), c: bad ? C.bad : C.amber, until: performance.now() + 3500 }; };
  const scr = createScreen(() => draw());
  const wrap = el('div', { class: 'px-wrap' }); wrap.append(scr.canvas); body.append(wrap);
  // whole device pixels per art pixel, so every art pixel is the same size (docs/RETRO_SKIN_PLAN.md)
  const fit = () => {
    const cw = wrap.clientWidth, ch = wrap.clientHeight; if (!cw || !ch) return;
    const zoom = (wrap.getBoundingClientRect().width / cw) * (window.devicePixelRatio || 1);   // the station may sit in a scaled stage
    const k = Math.max(1, Math.floor(Math.min(cw / W, ch / H) * zoom)) / zoom;
    scr.canvas.style.width = `${W * k}px`; scr.canvas.style.height = `${H * k}px`;
  };
  const ro = new ResizeObserver(fit); ro.observe(wrap);
  loadHull().then(() => draw());

  const why = { teams: 'Both teams are busy', supplies: 'No supplies for repairs: resupply first', cap: 'That is as far as it goes at sea. The rest needs a dock.' };

  function header() {
    const s = sim.s, e = eng(), blink = (f >> 2) % 2 === 0, pl = teamPlan(), onRep = pl.repair.reduce((a, b) => a + b, 0), free = TEAMS - onRep - pl.fit;
    const fu = fusionOk() ? ['ONLINE', C.ok] : e.on.fusion ? ['FAULT', C.bad] : ['STANDBY', C.amber];
    let x = scr.text('FUSION ', 3, 1, C.dim); scr.text(fu[0], x + 1, 1, fu[1]);
    scr.text(`BATT ${Math.round(s.battery)}%`, 90, 1, s.battery < 25 ? C.bad : C.text);
    scr.text(`HULL ${Math.round(s.hull)}%`, 150, 1, s.hull < 50 ? C.bad : C.text);
    const flood = e.flood.fwd > 0 || e.flood.aft > 0 || e.leak.fwd || e.leak.aft;
    if ((e.fire || flood) && blink) scr.text(e.fire ? 'FIRE' : 'FLOOD', 213, 1, C.bad);
    scr.text(`TEAMS ${free} FREE`, 317, 1, free ? C.dim : C.amber, 'right');
    scr.rect(0, 10, W, 1, C.deck);
  }

  function strip() {
    const e = eng(), s = sim.s, y = STRIP_Y;
    scr.rect(0, y - 2, W, 1, C.deck);
    if (sel === 'work') {
      scr.text('WORK LIST', 3, y + 1, C.text); scr.text(`SUPPLIES ${Math.round(supplies())}%`, 3, y + 10, C.cyan);
      const m = msg && msg.until > performance.now() ? msg : null; scr.text(m ? m.s : 'REPAIRS FIRST, THEN FITTING, IN YOUR ORDER', 3, y + 19, m ? m.c : C.faint);
      return;
    }
    const x = SYSTEMS.find((q) => q.id === sel), h = e.health[sel], st = ST[status(sel)], team = e.repairs.some((r) => r.id === sel);
    let tx = scr.text(SHORT[sel], 3, y + 1, C.text);
    scr.text(scr.fit(` ${COMPS[x.comp].toUpperCase()}${x.relay ? ' · RELAY ' + x.relay : ''}${!powered(sel) && x.relay ? ' OPEN' : ''}`, 252 - tx), tx + 1, y + 1, !powered(sel) && x.relay ? C.bad : C.dim);
    scr.text(st[0], 257, y + 1, st[1], 'right');
    const sum = {
      relays: `BATTERY ${Math.round(s.battery)}% · DRAW ${Math.round(s.power)} KW`,
      propulsion: `TOP ${Math.round(MAX_KT * jetFactor())} KT · SUPER CRUISE ${fusionOk() ? 'OK' : 'OUT'}`,
      scrubbers: `${e.scrubMode.toUpperCase()} · CO2 ${s.co2.toFixed(2)}%`,
      o2: `OXYGEN ${Math.round(s.oxygen)}% · TANK ${Math.round(e.o2tank)}%`,
      water: `FRESH WATER ${Math.round(e.water)}%`,
      hvac: `CABIN ${e.cabin.toFixed(1)}°C · SET ${e.set}°C`,
      fire: `${e.fire ? 'FIRE ' + COMPS[e.fire.comp].toUpperCase() : 'NO FIRE'} · ${Math.floor(e.agent / FIRE_AGENT)} SHOTS · ${e.armed ? 'AUTO' : 'MANUAL'}`,
      bulkheads: `FLOOD FWD ${Math.round(e.flood.fwd)}% · AFT ${Math.round(e.flood.aft)}%`,
      ballast: `AIR ${Math.round(e.air)}% · ${e.blowing ? 'EMERGENCY BLOW' : 'TRIMMED'}`,
      air: `${Math.round(e.air * 2.5)} BAR · ${airCharging() ? 'CHARGING' : 'NOT CHARGING'}`,
    }[sel];
    const m = msg && msg.until > performance.now() ? msg : null;
    scr.text(scr.fit(m ? m.s : sum, 254), 3, y + 10, m ? m.c : C.cyan);
    // health bar
    scr.text('HEALTH', 3, y + 19, C.dim); scr.box(42, y + 20, 162, 6, C.faint); scr.rect(43, y + 21, Math.round(160 * h / 100), 4, hcol(h));
    scr.text(`${Math.floor(h)}%`, 208, y + 19, C.text); if (team) scr.text('TEAM', 257, y + 19, (f >> 2) % 2 ? C.amber : C.faint, 'right');
    // REPAIR / STAND DOWN
    const cap = repairCap(sel), full = h >= 100, dock = !full && h >= cap, busy = !team && busyTeams() >= TEAMS;
    const lines = team ? ['STAND', 'DOWN'] : full ? ['NO', 'DAMAGE'] : dock ? ['DOCK', `ONLY ${cap}%`.slice(0, 9)] : busy ? ['TEAMS', 'BUSY'] : ['REPAIR'];
    const off = !team && (full || dock), bx = 262, by = y - 1, bw = 56, bh = 27, c = off ? C.faint : team ? C.amber : C.cyan;
    scr.rect(bx, by, bw, bh, C.dark); scr.box(bx, by, bw, bh, c);
    lines.forEach((t, i) => scr.text(t, bx + bw / 2, by + (lines.length === 1 ? 10 : 5 + i * 9), off ? C.faint : C.text, 'center'));
    if (!off) scr.hit(bx, by, bw, bh, () => {
      if (team) { standDown(sel); flash('Team stood down'); return; }
      const r = repair(sel); if (r.ok) flash(`Team sent to ${SHORT[sel]}`); else flash(why[r.why] || 'Cannot repair', true);
    }, false, 'repair');
  }

  function cards() {
    const e = eng(), s = sim.s, blink = (f >> 2) % 2 === 0;
    CARDS.forEach((id, i) => {
      const x = (i % 4) * (CARD_W + 1), y = CARD_Y + Math.floor(i / 4) * (CARD_H + 1), on = sel === id;
      if (id === 'alarm') {
        const lit = alarmOn();
        scr.rect(x, y, CARD_W, CARD_H, lit && blink ? '#8A1F31' : '#5C1622'); scr.box(x, y, CARD_W, CARD_H, C.bad);
        scr.text(lit ? 'SECURE' : 'GENERAL', x + CARD_W / 2, y + 2, C.white, 'center'); scr.text('ALARM', x + CARD_W / 2, y + 11, C.white, 'center');
        scr.hit(x, y, CARD_W, CARD_H, () => {
          if (alarmOn()) { const r = secureAlarm(); flash(r.ok ? 'Secured from general alarm' : 'Not while there is fire or flooding', !r.ok); } else { soundAlarm('captain'); flash('General alarm sounding'); }
        }, false, 'card.alarm');
        return;
      }
      scr.rect(x, y, CARD_W, CARD_H, on ? C.deck : C.dark); scr.box(x, y, CARD_W, CARD_H, on ? C.white : '#354F6B');
      if (id === 'work') {
        const nJobs = e.repairs.length + installs().filter((j) => j.where === 'sea').length, yw = yardWork();
        const t = nJobs ? `${nJobs} JOB${nJobs > 1 ? 'S' : ''}` : yw.here && yw.left > 0 ? 'YARD WORKING' : s.hull < 99.5 ? 'HULL: YARD' : 'CLEAR';
        scr.text('WORK LIST', x + 4, y + 2, C.text); scr.text(t, x + 4, y + 11, nJobs || s.hull < 99.5 ? C.amber : C.ok);
      } else {
        const st = status(id), h = e.health[id], lampC = ST[st][1];
        scr.text(SHORT[id], x + 4, y + 2, st === 'ok' ? C.text : lampC);
        scr.rect(x + CARD_W - 8, y + 3, 4, 4, st === 'ok' ? C.ok : blink ? lampC : C.dark);
        scr.rect(x + 4, y + 13, CARD_W - 8, 4, C.bg); scr.rect(x + 4, y + 13, Math.round((CARD_W - 8) * h / 100), 4, hcol(h));
        if (e.repairs.some((r) => r.id === id)) scr.rect(x + CARD_W - 8, y + 13, 4, 4, blink ? C.amber : C.bg);   // a team on it
      }
      scr.hit(x, y, CARD_W, CARD_H, () => { sel = id; msg = null; }, false, 'card.' + id);
    });
  }

  function workList() {
    const e = eng(), jobs = installs(), sea = jobs.filter((j) => j.where === 'sea'), yard = jobs.filter((j) => j.where === 'dock'), hrs = (x) => `${Math.max(1, Math.ceil(x / 3600))} H`, pl = teamPlan();
    const rows = [];   // [title, detail, colour, buttons]
    const yw = yardWork();
    if (yw.here && yw.left > 0) rows.push(['DRY DOCK: YARD WORKING', `${yw.jobs.length} JOB${yw.jobs.length > 1 ? 'S' : ''} · DONE IN ${hrs(yw.left)} (${clockText(sim.s.clock + yw.left)})`, C.amber]);
    e.repairs.forEach((r, i) => rows.push([`REPAIR: ${SHORT[r.id]}`, `${Math.round(e.health[r.id])}% → ${repairCap(r.id)}% · ${pl.repair[i]} TEAM${pl.repair[i] > 1 ? 'S' : ''}`, C.text]));
    sea.forEach((j, i) => rows.push([`FIT: ${j.name.toUpperCase()}`, i ? `WAITING, ${hrs(j.left)}` : j.paused ? `BOTH TEAMS ON REPAIRS, ${hrs(j.left)} LEFT` : j.stalled ? 'STOPPED: NO SUPPLIES' : `${pl.fit} TEAM${pl.fit > 1 ? 'S' : ''}: ${hrs(j.left / Math.max(1, pl.fit))} LEFT · ${j.sup}% SUPPLIES`, C.text, [i > 0 && (() => reorder('installs', j.id, -1)), i < sea.length - 1 && (() => reorder('installs', j.id, 1))], j.id]));
    yard.forEach((j) => rows.push([`YARD: ${j.name.toUpperCase()}`, `${hrs(j.left)} IN THE DRY DOCK`, C.dim]));
    if (sim.s.hull < 99.5) rows.push([`YARD: HULL ${Math.round(sim.s.hull)}%`, `${hrs((100 - sim.s.hull) / HULL_YARD_PH * 3600)} IN THE DRY DOCK AT ${((sim.dockPoi() || {}).name || 'the UOA base').toUpperCase()}`, C.dim]);
    let y = 14;
    scr.rect(0, 11, W, 133, C.bg);
    if (!rows.length) { scr.text('NOTHING TO DO.', 6, 20, C.ok); scr.text('REPAIRS COME FIRST. UPGRADES UNLOCKED IN THE LAB', 6, 34, C.dim); scr.text('COME HERE TO BE FITTED AT SEA, OR GO TO THE YARD.', 6, 43, C.dim); }
    for (const [t, d, c, btns, jid] of rows.slice(0, 6)) {
      scr.text(scr.fit(t, 266), 6, y, c); scr.text(scr.fit(d, 266), 6, y + 9, C.dim);
      if (btns) [['▲', 280, btns[0]], ['▼', 300, btns[1]]].forEach(([s, bx, fn]) => {
        scr.rect(bx, y, 18, 17, C.dark); scr.box(bx, y, 18, 17, fn ? C.cyan : C.faint); scr.text(s, bx + 9, y + 5, fn ? C.text : C.faint, 'center');
        if (fn) scr.hit(bx, y, 18, 17, fn, false, `${s === '▲' ? 'up' : 'down'}.${jid}`);
      });
      y += 21; scr.rect(4, y - 3, 312, 1, C.deck);
    }
    scr.text('AT SEA: PROPULSION TO 70%, RELAYS AND BULKHEADS', 6, 126, C.faint); scr.text('85%, BALLAST 80%, AIR 90%. A DOCK DOES THE REST.', 6, 135, C.faint);
  }

  function draw() {
    if (dead) return;
    scr.clear(C.bg);
    header();
    if (sel === 'work') workList();
    else drawShip(scr, sel, f, null, (n, r) => {   // a part was tapped: say what it is now
      if (r && r.ok === false) { flash({ air: 'Not enough air in the bank', offline: 'System offline', valve: 'A valve is shut', surface: 'Already on the surface', agent: 'No agent left' }[r.why] || 'Cannot do that', true); return; }
      const now = (SHIP[sel]() || []).find((q) => q.id && q.id === n.id);
      const state = !now || now.kind === 'btn' ? '' : now.kind === 'valve' ? (now.on ? ': OPEN' : ': SHUT') : now.kind === 'breaker' ? (now.on ? ': CLOSED' : ': OPEN') : now.kind === 'door' ? (now.on ? ': OPEN' : ': SHUT') : now.kind === 'reactor' ? (eng().on.fusion ? ': ON' : ': STANDBY') : now.kind === 'nozzle' ? '' : (now.on ? ': ON' : ': OFF');
      flash(`${n.name || ''}${state}` || 'Done');
    });
    strip(); cards();
  }
  function loop(t) {
    if (dead) return; raf = requestAnimationFrame(loop);
    if (!scr.canvas.offsetParent || t - last < 110) return;   // about 9 frames a second, and nothing while hidden
    last = t; f++; draw();
  }
  raf = requestAnimationFrame(loop);
  return { update() {}, destroy() { dead = true; cancelAnimationFrame(raf); ro.disconnect(); } };
}
