// The engineering computer (docs/ENGINEERING.md), redrawn on 2026-12-06 (owner) as one native 320 x 240 pixel screen:
// top strip (fusion drive, battery, hull, teams), the ship's top and side views with the chosen system drawn through the hull
// (tap a pump, valve, breaker or door on the ship to switch it), a strip with the system's tabs, reading, health and REPAIR, and seven
// shaped, bevelled cards in the layout of a 90s sub's engineering screen: Life support and Ballast, Propulsion / Repairs / Emergency,
// Reactor and Electronics. Everything is a tap on the one canvas (pxcanvas.js).
import { pxFit } from '../pxFit.js';
import { sim, MAX_KT, HULL_YARD_PH, clockText } from '../sim.js';
import { el } from '../util.js';
import { retroConsole } from '../art.js';
import { installs, supplies, reorder, yardWork } from '../economy.js';
import { createScreen, W, H } from '../pxcanvas.js';
import { loadHull, loadHullHD, drawShip, SHIP, C, fillPoly } from '../engShip.js';
import { repairCap, teamPlan, SYSTEMS, COMPS, TEAMS, FIRE_AGENT, eng, status, powered, alarmOn, soundAlarm, secureAlarm, fusionOk, jetFactor, airCharging, busyTeams, repair, standDown } from '../engineering.js';

const NAME = { relays: 'POWER RELAYS', propulsion: 'PROPULSION', reactor: 'REACTOR', scrubbers: 'CO2 SCRUBBERS', o2: 'O2', water: 'WATER', hvac: 'HEATING/COOLING', fire: 'FIRE SUPPRESSION', bulkheads: 'BULKHEADS', ballast: 'BALLAST', air: 'AIR CHARGE' };
const TAB = { scrubbers: 'CO2', o2: 'O2', water: 'WATER', hvac: 'HEAT', ballast: 'BALLAST', air: 'AIR', fire: 'FIRE', bulkheads: 'BULKHEADS' };
// the seven groups (owner, 2026-12-06); a group with several systems gets tabs in the strip. Reactor shows the fusion drive (Propulsion's health).
const GROUPS = {
  life: { name: 'LIFE SUPPORT', sys: ['scrubbers', 'o2', 'water', 'hvac'] }, ballast: { name: 'BALLAST', sys: ['ballast', 'air'] },
  propulsion: { name: 'PROPULSION', sys: ['propulsion'] }, repairs: { name: 'REPAIRS', sys: [] }, emergency: { name: 'EMERGENCY', sys: ['fire', 'bulkheads'] },
  reactor: { name: 'REACTOR', sys: ['reactor'] }, electronics: { name: 'ELECTRONICS', sys: ['relays'] },
};
// card shapes: a box with 45-degree corners cut [top left, top right, bottom right, bottom left]; wedges point at the centre column
const CARDS = [
  { id: 'life', x: 0, y: 173, w: 123, h: 32, c: [6, 12, 0, 0] }, { id: 'ballast', x: 0, y: 207, w: 123, h: 32, c: [0, 0, 12, 6] },
  { id: 'propulsion', x: 126, y: 173, w: 68, h: 21, c: [0, 0, 8, 8] }, { id: 'repairs', x: 130, y: 196, w: 60, h: 20, c: [3, 3, 3, 3] }, { id: 'emergency', x: 126, y: 218, w: 68, h: 21, c: [8, 8, 0, 0] },
  { id: 'reactor', x: 197, y: 173, w: 123, h: 32, c: [12, 6, 0, 0] }, { id: 'electronics', x: 197, y: 207, w: 123, h: 32, c: [0, 0, 6, 12] },
];
const BEZEL = { edge: '#3DA8E3', bevel: '#174575', fill: '#1D2B53', selFill: '#263B59', lit: '#87DCFF' };   // after the AURA page's chamfered frame
const sysOf = (v) => (v === 'reactor' ? 'propulsion' : v);
const ST = { ok: ['OK', C.ok], degraded: ['DEGRADED', C.warn], offline: ['OFFLINE', C.bad], fire: ['FIRE', C.bad] };
const RANK = { ok: 0, degraded: 1, offline: 2, fire: 3 };
const hcol = (h) => (h < 25 ? C.bad : h < 50 ? C.warn : C.cyan);
const STRIP_Y = 145;
const shape = (r, d) => { const k = (c) => (c ? Math.max(1, c - (d ? d - 1 : 0)) : 0), [a, b, c, e] = r.c.map(k), x = r.x + d, y = r.y + d, w = r.w - 2 * d, h = r.h - 2 * d;
  return [[x + a, y], [x + w - b, y], [x + w, y + b], [x + w, y + h - c], [x + w - c, y + h], [x + e, y + h], [x, y + h - e], [x, y + a]]; };

export function mount(body) {
  body.classList.add('eng-px');
  const sub = { life: 'scrubbers', ballast: 'ballast', emergency: 'fire' };
  const viewOf = (g) => (g === 'repairs' ? 'work' : GROUPS[g].sys.length > 1 ? sub[g] : GROUPS[g].sys[0]);
  let grp = yardWork().here && yardWork().left > 0 ? 'repairs' : 'propulsion', sel = viewOf(grp), f = 0, msg = null, raf = 0, last = 0, dead = false;
  const flash = (s, bad = false) => { msg = { s: s.toUpperCase(), c: bad ? C.bad : C.amber, until: performance.now() + 3500 }; };
  const scr = createScreen(() => draw(), { hd: !retroConsole('eng') });   // HD is the standard (owner, 2026-12-08); the same layout in pixels with the parked retro switch
  const wrap = el('div', { class: 'px-wrap' }); wrap.append(scr.canvas); body.append(wrap);
  const pf = pxFit(wrap, scr.canvas, { page: true }), fit = pf.fit;   // whole device pixels per art pixel, centred; Display > Monitor bezel fills the rest (pxFit.js)
  (scr.hd ? loadHullHD() : loadHull()).then(() => draw());

  const why = { teams: 'Both teams are busy', supplies: 'No supplies for repairs: resupply first', cap: 'That is as far as it goes at sea. The rest needs a dock.' };

  function header() {
    const s = sim.s, e = eng(), blink = (f >> 2) % 2 === 0, pl = teamPlan(), onRep = pl.repair.reduce((a, b) => a + b, 0), free = TEAMS - onRep - pl.fit;
    const fu = fusionOk() ? ['ONLINE', C.ok] : e.on.fusion ? ['FAULT', C.bad] : ['STANDBY', C.amber];
    // the line runs between the corner buttons (art x 30 to 276: back and ? on the left, the PED and pin on the right; owner, 2026-12-08)
    let x = scr.text('FUSION ', 30, 1, C.dim); scr.text(fu[0], x + 1, 1, fu[1]);
    scr.text(`BATT ${Math.round(s.battery)}%`, 114, 1, s.battery < 25 ? C.bad : C.text);
    scr.text(`HULL ${Math.round(s.hull)}%`, 174, 1, s.hull < 50 ? C.bad : C.text);
    const flood = e.flood.fwd > 0 || e.flood.aft > 0 || e.leak.fwd || e.leak.aft;
    if ((e.fire || flood) && blink) scr.text(e.fire ? 'FIRE' : 'FLOOD', 276, 1, C.bad, 'right');   // a casualty flashes where the teams are
    else scr.text(`TEAMS ${free}`, 276, 1, free ? C.dim : C.amber, 'right');   // free damage-control teams
    scr.rect(0, 10, W, 1, C.deck);
  }

  function strip() {
    const e = eng(), s = sim.s, y = STRIP_Y;
    scr.rect(0, y - 2, W, 1, C.deck);
    if (sel === 'work') {
      scr.text('REPAIRS: WORK LIST', 3, y + 1, C.text); scr.text(`SUPPLIES ${Math.round(supplies())}%`, 3, y + 10, C.cyan);
      const m = msg && msg.until > performance.now() ? msg : null; scr.text(m ? m.s : 'REPAIRS FIRST, THEN FITTING, IN YOUR ORDER', 3, y + 19, m ? m.c : C.faint);
      return;
    }
    const sid = sysOf(sel), x = SYSTEMS.find((q) => q.id === sid), h = e.health[sid], st = ST[status(sid)], team = e.repairs.some((r) => r.id === sid), g = GROUPS[grp];
    let tx = 3;
    if (g.sys.length > 1) {   // the group's systems as tabs
      for (const id of g.sys) {
        const t = TAB[id], w = scr.textW(t) + 6, on = id === sel;
        scr.rect(tx, y, w, 10, on ? BEZEL.selFill : C.dark); scr.box(tx, y, w, 10, on ? C.white : BEZEL.edge); scr.text(t, tx + 3, y + 1, on ? C.white : C.dim);
        scr.hit(tx, y, w, 10, () => { sub[grp] = id; sel = id; msg = null; }, false, 'tab.' + id); tx += w + 2;
      }
      if (grp === 'emergency') {   // the general alarm lives with the emergency systems
        const lit = alarmOn(), t = lit ? 'SECURE ALARM' : 'GEN ALARM', w = scr.textW(t) + 6;
        scr.rect(tx, y, w, 10, lit && (f >> 2) % 2 ? '#8A1F31' : '#5C1622'); scr.box(tx, y, w, 10, C.bad); scr.text(t, tx + 3, y + 1, C.white);
        scr.hit(tx, y, w, 10, () => { if (alarmOn()) { const r = secureAlarm(); flash(r.ok ? 'Secured from general alarm' : 'Not while there is fire or flooding', !r.ok); } else { soundAlarm('captain'); flash('General alarm sounding'); } }, false, 'alarm');
        tx += w + 2;
      }
    } else tx = scr.text(NAME[sel], 3, y + 1, C.text) + 6;
    const where = ` ${COMPS[x.comp].toUpperCase()}${x.relay ? ' · RELAY ' + x.relay : ''}${!powered(sid) && x.relay ? ' OPEN' : ''}`;
    const room = 257 - scr.textW(st[0]) - 6 - tx; if (room > 30) scr.text(scr.fit(where.trim(), room), tx, y + 1, !powered(sid) && x.relay ? C.bad : C.dim);
    scr.text(st[0], 257, y + 1, st[1], 'right');
    const sum = {
      relays: `BATTERY ${Math.round(s.battery)}% · DRAW ${Math.round(s.power)} KW`,
      reactor: `FUSION ${fusionOk() ? 'ONLINE' : e.on.fusion ? 'FAULT' : 'STANDBY'} · BATTERY ${Math.round(s.battery)}%`,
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
    const cap = repairCap(sid), full = h >= 100, dock = !full && h >= cap, busy = !team && busyTeams() >= TEAMS;
    const lines = team ? ['STAND', 'DOWN'] : full ? ['NO', 'DAMAGE'] : dock ? ['DOCK', `ONLY ${cap}%`.slice(0, 9)] : busy ? ['TEAMS', 'BUSY'] : ['REPAIR'];
    const off = !team && (full || dock), bx = 262, by = y - 1, bw = 56, bh = 27, c = off ? C.faint : team ? C.amber : C.cyan;
    scr.rect(bx, by, bw, bh, C.dark); scr.box(bx, by, bw, bh, c);
    lines.forEach((t, i) => scr.text(t, bx + bw / 2, by + (lines.length === 1 ? 10 : 5 + i * 9), off ? C.faint : C.text, 'center'));
    if (!off) scr.hit(bx, by, bw, bh, () => {
      if (team) { standDown(sid); flash('Team stood down'); return; }
      const r = repair(sid); if (r.ok) flash(`Team sent to ${NAME[sid]}`); else flash(why[r.why] || 'Cannot repair', true);
    }, false, 'repair');
  }

  function cards() {
    const e = eng(), s = sim.s, blink = (f >> 2) % 2 === 0;
    const put = (x, y, c) => scr.px(x, y, c), lamp = (x, y, c) => { scr.rect(x + 1, y, 5, 1, c); scr.rect(x, y + 1, 7, 2, c); scr.rect(x + 1, y + 3, 5, 1, c); };
    for (const r of CARDS) {
      const g = GROUPS[r.id], on = grp === r.id, sys = g.sys.map(sysOf);
      let worst = sys.reduce((w, id) => (RANK[status(id)] > RANK[w] ? status(id) : w), 'ok');
      if (r.id === 'reactor' && !fusionOk()) worst = e.on.fusion ? 'offline' : 'degraded';
      if (r.id === 'electronics' && worst === 'ok' && Object.values(e.relays).some((v) => !v)) worst = 'degraded';
      const alarm = r.id === 'emergency' && (alarmOn() || e.fire || e.leak.fwd || e.leak.aft);
      // the bezel: bright border, a dark bevel line, then the face
      const poly = (pts, c) => { if (!scr.hd) return fillPoly(put, pts, c); const gg = scr.g; gg.fillStyle = c; gg.beginPath(); pts.forEach(([x, y], i) => gg[i ? 'lineTo' : 'moveTo'](x, y)); gg.closePath(); gg.fill(); };   // HD: clean angled corners
      poly(shape(r, 0), on ? C.white : BEZEL.edge); poly(shape(r, 2), BEZEL.bevel);
      poly(shape(r, 3), alarm && blink ? '#5C1622' : on ? BEZEL.selFill : BEZEL.fill);
      const lc = worst === 'ok' ? C.ok : blink ? ST[worst][1] : C.dark;
      if (r.w > 100) {   // a wide wedge: name, lamp on the outer side, one health bar per system
        const left = r.x < 160, tx = r.x + (left ? 8 : 14);
        scr.text(g.name, tx, r.y + 5, C.text);
        lamp(left ? r.x + r.w - 26 : r.x + r.w - 14, r.y + 6, lc);
        const n = sys.length, bw = Math.floor((r.w - 30 - (n - 1) * 3) / n);
        sys.forEach((id, i) => { const bx = tx + i * (bw + 3), h = e.health[id]; scr.rect(bx, r.y + 20, bw, 4, C.bg); scr.rect(bx, r.y + 20, Math.round(bw * h / 100), 4, hcol(h)); if (e.repairs.some((q) => q.id === id)) scr.rect(bx + bw - 3, r.y + 20, 3, 4, blink ? C.amber : C.bg); });
      } else if (r.id === 'repairs') {
        const nJobs = e.repairs.length + installs().filter((j) => j.where === 'sea').length, yw = yardWork();
        const t = nJobs ? `${nJobs} JOB${nJobs > 1 ? 'S' : ''}` : yw.here && yw.left > 0 ? 'YARD' : s.hull < 99.5 ? 'HULL' : 'CLEAR';
        scr.text(g.name, r.x + r.w / 2, r.y + 2, C.text, 'center'); scr.text(t, r.x + r.w / 2, r.y + 10, nJobs || s.hull < 99.5 ? C.amber : C.ok, 'center');
      } else {   // the centre column: name, lamp under it (Emergency's lamp is red, like the reference's emergency light)
        const top = r.id === 'emergency' ? r.y + 4 : r.y + 3;
        scr.text(g.name, r.x + r.w / 2, top, C.text, 'center');
        lamp(r.x + r.w / 2 - 3, top + 10, r.id === 'emergency' ? (alarm ? (blink ? C.bad : '#5C1622') : worst === 'ok' ? '#5C1622' : lc) : lc);
      }
      scr.hit(r.x, r.y, r.w, r.h, () => { grp = r.id; sel = viewOf(grp); msg = null; }, false, 'card.' + r.id);
    }
  }

  function workList() {
    const e = eng(), jobs = installs(), sea = jobs.filter((j) => j.where === 'sea'), yard = jobs.filter((j) => j.where === 'dock'), hrs = (x) => `${Math.max(1, Math.ceil(x / 3600))} H`, pl = teamPlan();
    const rows = [];   // [title, detail, colour, buttons]
    const yw = yardWork();
    if (yw.here && yw.left > 0) rows.push(['DRY DOCK: YARD WORKING', `${yw.jobs.length} JOB${yw.jobs.length > 1 ? 'S' : ''} · DONE IN ${hrs(yw.left)} (${clockText(sim.s.clock + yw.left)})`, C.amber]);
    e.repairs.forEach((r, i) => rows.push([`REPAIR: ${NAME[r.id]}`, `${Math.round(e.health[r.id])}% → ${repairCap(r.id)}% · ${pl.repair[i]} TEAM${pl.repair[i] > 1 ? 'S' : ''}`, C.text]));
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
  return { update() {}, destroy() { dead = true; cancelAnimationFrame(raf); pf.destroy(); } };
}
