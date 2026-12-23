// The engineering computer (docs/ENGINEERING.md), redrawn on 2026-12-06 (owner) as one native 320 x 240 pixel screen:
// top strip (fusion drive, battery, hull, teams), the ship's top and side views with the chosen system drawn through the hull
// (tap a pump, valve, breaker or door on the ship to switch it), a strip with the system's tabs, reading, health and REPAIR, and seven
// shaped, bevelled cards in the layout of a 90s sub's engineering screen: Life support and Ballast, Propulsion / Repairs / Emergency,
// Reactor and Electronics. Everything is a tap on the one canvas (pxcanvas.js).
import { pxFit } from '../pxFit.js';
import { isCritical, level } from '../levels.js';
import { sim, MAX_KT, HULL_YARD_PH, clockText } from '../sim.js';
import { el } from '../util.js';
import { retroConsole } from '../art.js';
import { installs, supplies, reorder, yardWork, researching, atDryDock } from '../economy.js';
import { TOPICS, research } from '../science.js';
import { createScreen, W, H } from '../pxcanvas.js';
import { loadHull, loadHullHD, drawShip, SHIP, C, fillPoly } from '../engShip.js';
import { scrollBar } from '../pxScroll.js';
import { seaCapOf, issues, discharge, repairCap, teamPlan, SYSTEMS, COMPS, TEAMS, teamCount, FIRE_AGENT, eng, status, powered, alarmOn, soundAlarm, secureAlarm, fusionOk, jetFactor, airCharging, busyTeams, repair, standDown, teamsOn } from '../engineering.js';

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

  function header() {   // the same header height as every console page: 16 art px and a line under it (pxMain TAB_H; owner, B-091)
    scr.rect(0, 0, W, 16, C.bg);
    const s = sim.s, e = eng(), blink = (f >> 2) % 2 === 0, pl = teamPlan(), onRep = pl.repair.reduce((a, b) => a + b, 0), free = teamCount() - onRep - pl.fit;
    const fu = fusionOk() ? ['ONLINE', C.ok] : e.on.fusion ? ['FAULT', C.bad] : ['STANDBY', C.amber];
    // the line runs between the corner buttons (art x 30 to 276: back and ? on the left, the PED and pin on the right; owner, 2026-12-08)
    let x = scr.text('FUSION ', 30, 4, C.dim); scr.text(fu[0], x + 1, 4, fu[1]);
    scr.text(`BATT ${Math.round(s.battery)}%`, 114, 4, isCritical('battery', s.battery) ? C.bad : C.text);
    scr.text(`HULL ${Math.round(s.hull)}%`, 174, 4, isCritical('hull', s.hull) ? C.bad : C.text);
    const flood = e.flood.fwd > 0 || e.flood.aft > 0 || e.leak.fwd || e.leak.aft;
    if ((e.fire || flood) && blink) scr.text(e.fire ? 'FIRE' : 'FLOOD', 276, 4, C.bad, 'right');   // a casualty flashes where the teams are
    else scr.text(`TEAMS ${free}`, 276, 4, free ? C.dim : C.amber, 'right');   // free damage-control teams
    scr.rect(0, 16, W, 1, C.deck);
  }

  // a message is shown in full (owner, B-089): it wraps on to the next rows instead of being cut at the edge
  const wrapPx = (t, px) => { const out = []; let line = ''; for (const w of String(t).split(' ')) { const tryL = line ? line + ' ' + w : w; if (line && scr.textW(tryL) > px) { out.push(line); line = w; } else line = tryL; } if (line) out.push(line); return out; };
  function strip() {
    const e = eng(), s = sim.s, y = STRIP_Y;
    scr.rect(0, y - 2, W, 1, C.deck);
    if (sel === 'work') {
      const n = issues().length, m = msg && msg.until > performance.now() ? msg : null;
      scr.text('DAMAGE CONTROL', 3, y + 1, C.text); scr.text(`${n} ISSUE${n === 1 ? '' : 'S'}`, 3, y + 10, n ? C.warn : C.ok);
      if (m) wrapPx(m.s, 312).slice(0, 3).forEach((t, i) => scr.text(t, 3, y + 19 + i * 9, m.c)); else scr.text('', 3, y + 19, C.faint);
      return;
    }
    const sid = sysOf(sel), x = SYSTEMS.find((q) => q.id === sid), h = e.health[sid], st = ST[status(sid)], team = teamsOn(sid), g = GROUPS[grp];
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
        scr.hit(tx, y, w, 10, () => { if (alarmOn()) { const r = secureAlarm(); flash(r.ok ? (r.casualty ? 'Alarm cancelled: the casualty goes on' : 'Secured from general alarm') : 'No alarm sounding', !r.ok); } else { soundAlarm('captain'); flash('General alarm sounding'); } }, false, 'alarm');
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
    const ml = m ? wrapPx(m.s, 254) : null, long = !!ml && ml.length > 1;   // a long message takes the rows of the health bar while it shows
    if (long) ml.slice(0, 3).forEach((t, i) => scr.text(t, 3, y + 10 + i * 9, m.c)); else scr.text(scr.fit(m ? m.s : sum, 254), 3, y + 10, m ? m.c : C.cyan);
    // health bar
    if (!long) { scr.text('HEALTH', 3, y + 19, C.dim); scr.box(42, y + 20, 162, 6, C.faint); scr.rect(43, y + 21, Math.round(160 * h / 100), 4, hcol(h));
    { const cap = seaCapOf(sid); if (cap < 100) scr.rect(43 + Math.round(160 * cap / 100), y + 18, 1, 8, C.warn); }   // the most the crew can mend at sea (damage step 2)
    scr.text(`${Math.floor(h)}%`, 208, y + 19, C.text); if (team) scr.text(team > 1 ? '2 TMS' : 'TEAM', 257, y + 19, (f >> 2) % 2 ? C.amber : C.faint, 'right'); }
    // REPAIR / + TEAM / - TEAM (B-109: one team a tap; a second tap adds the second team; - TEAM takes one off)
    const cap = repairCap(sid), full = h >= 100, dock = !full && h >= cap, busy = busyTeams() >= teamCount(), bx = 262, by = y - 1, bw = 56;
    const btn = (top, ht, lines, c, id, fn) => {
      scr.rect(bx, top, bw, ht, C.dark); scr.box(bx, top, bw, ht, c);
      lines.forEach((t, i) => scr.text(t, bx + bw / 2, top + Math.round((ht - (lines.length * 9 - 2)) / 2) + i * 9, c === C.faint ? C.faint : C.text, 'center'));
      if (fn) scr.hit(bx, top, bw, ht, fn, false, id);
    };
    const add = () => { const r = repair(sid); if (r.ok) flash(r.n > 1 ? `Second team sent to ${NAME[sid]}` : `Team sent to ${NAME[sid]}`); else flash(why[r.why] || 'Cannot repair', true); };
    const off = () => { standDown(sid); flash('One team stood down'); };
    if (team && team < 2 && !busy && !full && !dock) { btn(by, 13, ['+ TEAM'], C.cyan, 'repair', add); btn(by + 14, 13, ['- TEAM'], C.amber, 'standdown', off); }
    else if (team) btn(by, 27, ['- TEAM'], C.amber, 'standdown', off);
    else btn(by, 27, full ? ['NO', 'DAMAGE'] : dock ? ['DOCK', `ONLY ${cap}%`.slice(0, 9)] : busy ? ['TEAMS', 'BUSY'] : ['REPAIR'], full || dock ? C.faint : C.cyan, 'repair', full || dock ? null : add);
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
        const nJobs = new Set(e.repairs.map((q) => q.id)).size + installs().filter((j) => j.where === 'sea').length, yw = yardWork();
        const t = issues().some((q) => q.sev === 'crit') ? 'ALERT' : nJobs ? `${nJobs} JOB${nJobs > 1 ? 'S' : ''}` : yw.here && yw.left > 0 ? 'YARD' : s.hull < 99.5 ? 'HULL' : 'CLEAR';
        scr.text(g.name, r.x + r.w / 2, r.y + 2, C.text, 'center'); scr.text(t, r.x + r.w / 2, r.y + 10, nJobs || s.hull < 99.5 ? C.amber : C.ok, 'center');
      } else {   // the centre column: name, lamp under it (Emergency's lamp is red, like the reference's emergency light)
        const top = r.id === 'emergency' ? r.y + 4 : r.y + 3;
        scr.text(g.name, r.x + r.w / 2, top, C.text, 'center');
        lamp(r.x + r.w / 2 - 3, top + 10, r.id === 'emergency' ? (alarm ? (blink ? C.bad : '#5C1622') : worst === 'ok' ? '#5C1622' : lc) : lc);
      }
      scr.hit(r.x, r.y, r.w, r.h, () => { grp = r.id; sel = viewOf(grp); msg = null; }, false, 'card.' + r.id);
    }
  }

  // The damage-control board (owner, 2026-12-08): status tiles on top, then what is wrong, most urgent first, each with its state, the teams on it and the repair ETA.
  // A tap on a row sends a team to it (or stands it down). Fitting and yard work follow the repairs. A long list has a scroll bar.
  const SEV = { crit: C.bad, high: C.warn, med: '#FFEC27', low: C.cyan };
  const eta = (sec) => (sec == null ? '' : sec < 90 ? `${Math.max(1, Math.round(sec))} S` : sec < 5400 ? `${Math.round(sec / 60)} MIN` : `${Math.floor(sec / 3600)} H ${String(Math.round((sec % 3600) / 60)).padStart(2, '0')} M`);
  let workTop = 0;
  const WROWS = 5, WY = 42, WH = 19;
  function boardRows() {
    const e = eng(), pl = teamPlan(), jobs = installs(), sea = jobs.filter((j) => j.where === 'sea'), yw = yardWork(), rows = [];
    for (const it of issues()) rows.push({ ...it, key: it.kind === 'sys' ? it.id : it.kind + (it.title.includes('AFT') ? '-aft' : it.title.includes('BOW') ? '-bow' : ''),
      pips: it.kind === 'fire' ? 0 : Math.max(it.teams, 0), act: it.kind === 'fire' ? 'fire' : it.kind === 'flood' ? 'bulkheads' : it.id });
    sea.forEach((j, i) => rows.push({ kind: 'job', sev: 'low', key: j.id, title: `FIT ${j.name.toUpperCase()}`, state: i ? 'WAITING' : j.paused ? 'TEAMS ON REPAIRS' : j.stalled ? 'NO SUPPLIES' : 'FITTING', frac: null, teams: i ? 0 : pl.fit, pips: i ? 0 : pl.fit, eta: j.paused || j.stalled || i ? null : Math.ceil(j.left / Math.max(1, pl.fit)), note: j.sup != null ? `${j.sup}% SUPPLIES` : '', job: j, i, n: sea.length }));
    if (yw.here && yw.left > 0) rows.push({ kind: 'yard', sev: 'low', key: 'yard', title: 'DRY DOCK YARD', state: 'WORKING', frac: null, teams: 0, pips: 0, eta: yw.left, note: `${yw.jobs.length} JOB${yw.jobs.length > 1 ? 'S' : ''}` });
    else if (sim.s.hull < 99.5) rows.push({ kind: 'yard', sev: 'low', key: 'hull', title: `HULL ${Math.round(sim.s.hull)}%`, state: 'DRY DOCK ONLY', frac: sim.s.hull / 100, teams: 0, pips: 0, eta: null, note: `YARD NEEDS ${eta((100 - sim.s.hull) / HULL_YARD_PH * 3600)}` });
    return rows;
  }
  // FITTED (owner, B-020): what the Upgrade page has put in the ship, and what is on the way (research, then the fitting), in place of the repair list; the HULL tile is the switch (hull is in the header line)
  let boardMode = 'repairs';
  const fitted = () => TOPICS.filter((t) => research.has(t.id));
  function fittedRows() {
    const rows = fitted().map((t) => ({ kind: 'fitted', sev: 'low', key: t.id, title: t.name.toUpperCase(), state: 'FITTED', frac: null, teams: 0, pips: 0, eta: null, note: String(t.text || '').replace(/\s+/g, ' ').toUpperCase() }));
    for (const r of researching()) rows.push({ kind: 'fitted', sev: 'low', key: 'res.' + r.id, title: String(r.name).toUpperCase(), state: r.waiting ? 'RESEARCH WAITS' : 'RESEARCH', frac: Math.max(0, Math.min(1, 1 - r.left / r.total)), teams: 0, pips: 0, eta: r.waiting ? null : r.left, note: 'LAB' });
    for (const j of installs()) rows.push({ kind: 'fitted', sev: 'low', key: 'inst.' + j.id, title: String(j.name).toUpperCase(), state: j.where === 'dock' && !atDryDock() ? 'WAITS FOR THE DRY DOCK' : j.paused ? 'WAITS FOR TEAMS' : j.stalled ? 'NO SUPPLIES' : 'FITTING', frac: Math.max(0, Math.min(1, 1 - j.left / j.total)), teams: 0, pips: 0, eta: j.where === 'dock' && !atDryDock() ? null : j.left, note: j.where === 'dock' ? 'DRY DOCK' : 'AT SEA' });
    return rows;
  }
  function tile(x, w, label, fill) {
    scr.rect(x, 15, w, 24, C.dark); scr.box(x, 15, w, 24, C.faint); scr.text(label, x + 3, 17, C.dim); fill(x + 3, 26, w - 6);
  }
  function workList() {
    const e = eng(), s = sim.s, pl = teamPlan(), onRep = pl.repair.reduce((a, b) => a + b, 0), free = Math.max(0, teamCount() - onRep - pl.fit), blink = (f >> 2) % 2 === 0;
    scr.rect(0, 17, W, 128, C.bg);
    const issuesAll = boardRows(), all = boardMode === 'fitted' ? fittedRows() : issuesAll, crit = issuesAll.filter((r) => r.sev === 'crit');
    tile(4, 74, 'TEAMS', (x, y) => { for (let i = 0; i < teamCount(); i++) { const busy = i < onRep + pl.fit; scr.rect(x + i * 11, y, 9, 9, busy ? C.amber : C.cyan); scr.box(x + i * 11, y, 9, 9, C.white); } scr.text(`${free} FREE`, x + 26, y + 1, free ? C.cyan : C.amber); });
    tile(82, 74, 'SUPPLIES', (x, y, w) => { const v = Math.round(supplies()); scr.box(x, y + 1, 36, 7, C.faint); scr.rect(x + 1, y + 2, Math.round(34 * v / 100), 5, v < 25 ? C.bad : C.cyan); scr.text(`${v}%`, x + 40, y + 1, C.text); });
    { const n = fitted().length, on = boardMode === 'fitted'; tile(160, 74, 'UPGRADES', (x, y) => { scr.text(on ? 'TAP: BOARD' : `${n} FITTED`, x, y + 1, on ? C.amber : n ? C.cyan : C.dim); });   // tap: the list of what is fitted
      scr.hit(160, 15, 74, 24, () => { boardMode = on ? 'repairs' : 'fitted'; workTop = 0; }, false, 'fitted'); }
    tile(238, 78, 'SHIP', (x, y, w) => { const t = crit.length ? crit[0].title : issuesAll.length ? `${issuesAll.length} ISSUE${issuesAll.length > 1 ? 'S' : ''}` : 'ALL CLEAR'; scr.text(scr.fit(t, w), x, y + 1, crit.length ? (blink ? C.bad : '#8A1F31') : issuesAll.length ? C.warn : C.ok); });
    const top = Math.min(workTop, Math.max(0, all.length - WROWS)), bar = all.length > WROWS, RW = bar ? 300 : 312;
    if (!all.length) { scr.rect(4, WY, 312, 40, C.dark); scr.box(4, WY, 312, 40, C.ok); scr.text(boardMode === 'fitted' ? 'NO UPGRADES FITTED YET' : 'NOTHING TO REPAIR', 160, WY + 15, boardMode === 'fitted' ? C.dim : C.ok, 'center'); }
    all.slice(top, top + WROWS).forEach((r, i) => {
      const y = WY + i * (WH + 1), c = SEV[r.sev], hot = r.sev === 'crit' && blink;
      scr.rect(4, y, RW, WH, hot ? '#5C1622' : C.dark); scr.box(4, y, RW, WH, c);
      scr.rect(6, y + 2, 12, WH - 4, c); scr.text(String(top + i + 1), 12, y + 6, C.bg, 'center');
      scr.text(scr.fit(r.title, 124), 22, y + 2, C.white);
      if (r.kind !== 'fitted') for (let k = 0; k < teamCount(); k++) { const on = k < r.pips; scr.rect(150 + k * 9, y + 2, 7, 7, on ? ((f >> 2) % 2 ? C.amber : '#D66B27') : C.bg); scr.box(150 + k * 9, y + 2, 7, 7, on ? C.amber : C.faint); }
      scr.text(scr.fit(r.state, 80), 172, y + 2, c);
      if (r.eta != null) scr.text(`ETA ${eta(r.eta)}`, 4 + RW - 4, y + 2, '#FFEC27', 'right');
      if (r.frac != null) { scr.box(22, y + 10, 74, 6, C.faint); scr.rect(23, y + 11, Math.max(0, Math.round(72 * r.frac)), 4, r.kind === 'flood' ? C.cyan : hcol(r.frac * 100)); }
      const minus = r.pips && r.act && r.act !== 'fire';
      scr.text(scr.fit(r.note, 4 + RW - (r.frac != null ? 102 : 24) - (minus ? 40 : 0)), r.frac != null ? 102 : 22, y + 10, C.dim);
      if (r.kind === 'job' && r.n > 1) [['▲', r.i > 0 && (() => reorder('installs', r.job.id, -1)), 'up'], ['▼', r.i < r.n - 1 && (() => reorder('installs', r.job.id, 1)), 'down']].forEach(([g, fn, nm], k) => {
        const bx = 4 + RW - 38 + k * 18; scr.box(bx, y + 10, 16, 8, fn ? C.cyan : C.faint); scr.text(g, bx + 8, y + 10, fn ? C.text : C.faint, 'center'); if (fn) scr.hit(bx, y + 10, 16, 8, fn, false, `${nm}.${r.job.id}`);
      });
      if (r.act) scr.hit(4, y, RW, WH, () => {
        if (r.act === 'fire') { const d = discharge(); flash(d.ok ? 'Fire suppression discharged' : d.why === 'agent' ? 'No agent left' : 'Cannot discharge', !d.ok); return; }
        const q = repair(r.act); if (q.ok) flash(q.n > 1 ? `Second team sent to ${NAME[r.act]}` : `Team sent to ${NAME[r.act]}`); else flash(q.why === 'already' ? 'Both teams are on it' : why[q.why] || 'Cannot repair', true);
      }, false, 'issue.' + r.key);
      if (minus) {   // - 1: take one team off (B-109); the small button wins over the row
        const mx = 4 + RW - 38; scr.rect(mx, y + 10, 36, 8, C.dark); scr.box(mx, y + 10, 36, 8, C.amber); scr.text('- TEAM', mx + 18, y + 10, C.text, 'center');
        scr.hit(mx, y + 8, 36, 11, () => { standDown(r.act); flash('One team stood down'); }, false, 'minus.' + r.key);
      }
    });
    scrollBar(scr, { x: 306, y: WY, h: WROWS * (WH + 1) - 1, total: all.length, view: WROWS, pos: top, set: (n) => { workTop = Math.max(0, Math.min(Math.max(0, all.length - WROWS), n)); }, id: 'workbar' });
  }

  function draw() {
    if (dead) return;
    scr.clear(C.bg);
    if (sel === 'work') workList();
    else drawShip(scr, sel, f, null, (n, r) => {   // a part was tapped: say what it is now
      if (r && r.ok === false) { flash({ air: 'Not enough air in the bank', offline: 'System offline', valve: 'A valve is shut', surface: 'Already on the surface', agent: 'No agent left' }[r.why] || 'Cannot do that', true); return; }
      const now = (SHIP[sel]() || []).find((q) => q.id && q.id === n.id);
      const state = !now || now.kind === 'btn' ? '' : now.kind === 'valve' ? (now.on ? ': OPEN' : ': SHUT') : now.kind === 'breaker' ? (now.on ? ': CLOSED' : ': OPEN') : now.kind === 'door' ? (now.on ? ': OPEN' : ': SHUT') : now.kind === 'reactor' ? (eng().on.fusion ? ': ON' : ': STANDBY') : now.kind === 'nozzle' ? '' : (now.on ? ': ON' : ': OFF');
      flash(`${n.name || ''}${state}` || 'Done');
    });
    header(); strip(); cards();
  }
  function loop(t) {
    if (dead) return; raf = requestAnimationFrame(loop);
    if (!scr.canvas.offsetParent || t - last < 110) return;   // about 9 frames a second, and nothing while hidden
    last = t; f++; draw();
  }
  raf = requestAnimationFrame(loop);
  return { update() {}, destroy() { dead = true; cancelAnimationFrame(raf); pf.destroy(); } };
}
