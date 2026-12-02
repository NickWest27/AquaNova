// The engineering computer (docs/ENGINEERING.md): the ship's systems, their power, damage, fire, flooding and repairs.
// Top: fusion drive, battery, power, damage-control teams, alarms. Left: the ten systems (tap one). Right: its instruments and controls.
import { sim, MAX_KT, SUPER_KT, HULL_YARD_PH, clockText } from '../sim.js';
import { el } from '../util.js';
import { installs, supplies, reorder, yardWork } from '../economy.js';
import { tell } from '../notify.js';
import { gauge, field, lamp } from '../instruments.js';
import { drawSchematic } from '../schematic.js';
import { DIAGRAMS } from '../engDiagrams.js';
import { repairCap, teamPlan, SYSTEMS, COMPS, TEAMS, FIRE_AGENT, eng, status, powered, alarmOn, soundAlarm, secureAlarm, fusionOk, jetFactor, airCharging, busyTeams, setCabin, repair, standDown } from '../engineering.js';

const LAMP = { ok: ['OK', 'ok'], degraded: ['DEGRADED', 'warn'], offline: ['OFFLINE', 'bad'], fire: ['FIRE', 'bad'] };
const lvl = (h) => (h < 25 ? 'bad' : h < 50 ? 'warn' : '');

export function mount(body) {
  body.style.flexDirection = 'column';
  const top = el('div', { class: 'card eng-top' }), list = el('div', { class: 'eng-list' }), detail = el('div', { class: 'card eng-detail' });
  body.append(top, el('div', { class: 'eng-main' }, list, detail));
  let sel = yardWork().here && yardWork().left > 0 ? 'work' : 'relays', sig = '';   // in the dry dock, open on the yard's work order
  const act = (label, fn, opts = {}) => el('button', { class: 'btn chip' + (opts.on ? ' on' : '') + (opts.cls ? ' ' + opts.cls : ''), text: label, disabled: !!opts.off, onclick: () => { const r = fn(); if (r && r.ok === false && opts.why) tell('engineering', opts.why(r.why), 'error'); sig = ''; update(); } });
  const toggle = (label, on, fn, off) => act(`${label}: ${on ? 'ON' : 'OFF'}`, fn, { on, off });

  // the work list (owner, 2026-11-30): damage control first, then the upgrades to fit at sea in the Captain's order, one at a time
  function workList() {
    const e = eng(), jobs = installs(), sea = jobs.filter((j) => j.where === 'sea'), yard = jobs.filter((j) => j.where === 'dock'), hrs = (x) => `${Math.max(1, Math.ceil(x / 3600))} h`;
    const head = el('div', { class: 'craft-hd' }, el('b', { text: 'WORK LIST' }), el('span', { class: 'gz-k', text: `SUPPLIES ${Math.round(supplies())}%` }));
    const rows = [
      ...e.repairs.map((r, i) => el('div', { class: 'eng-job' }, el('b', { text: `REPAIR: ${SYSTEMS.find((x) => x.id === r.id).name.toUpperCase()}` }), el('span', { text: `${Math.round(e.health[r.id])}% → ${repairCap(r.id)}%` }), lamp(`${teamPlan().repair[i]} TEAM${teamPlan().repair[i] > 1 ? 'S' : ''}`, 'warn'))),
      ...sea.map((j, i) => el('div', { class: 'eng-job' }, el('b', { text: `FIT: ${j.name.toUpperCase()}` }),
        el('span', { text: i ? `waiting, ${hrs(j.left)}` : j.paused ? `both teams on repairs, ${hrs(j.left)} left` : j.stalled ? 'stopped: no supplies' : `${teamPlan().fit} team${teamPlan().fit > 1 ? 's' : ''}: ${hrs(j.left / Math.max(1, teamPlan().fit))} left · ${j.sup}% supplies` }),
        act('▲', () => reorder('installs', j.id, -1), { off: i === 0 }), act('▼', () => reorder('installs', j.id, 1), { off: i === sea.length - 1 }))),
      ...yard.map((j) => el('div', { class: 'eng-job dim' }, el('b', { text: `YARD: ${j.name.toUpperCase()}` }), el('span', { text: `${hrs(j.left)} in the dry dock` }))),
      // the hull is not a team job (owner, 2026-12-01: Engineering said 100% while the hull was damaged): only the yard mends it
      ...(sim.s.hull < 99.5 ? [el('div', { class: 'eng-job dim' }, el('b', { text: `YARD: HULL ${Math.round(sim.s.hull)}%` }), el('span', { text: `${hrs((100 - sim.s.hull) / HULL_YARD_PH * 3600)} in the dry dock at ${(sim.dockPoi() || {}).name || 'the UOA base'}${sim.s.docked && sim.s.at && sim.dockPoi() && sim.s.at.id === sim.dockPoi().id ? ': in hand' : ''}` }))] : []),
    ];
    const yw = yardWork();   // in the dry dock: the yard's work order on top, with when it will be done
    if (yw.here && yw.left > 0) rows.unshift(el('div', { class: 'eng-job' }, el('b', { text: 'DRY DOCK: YARD WORKING' }), el('span', { text: `${yw.jobs.length} job${yw.jobs.length > 1 ? 's' : ''} · done in ${hrs(yw.left)} (${clockText(sim.s.clock + yw.left)})` }), lamp('IN HAND', 'warn')));
    return [head, ...(rows.length ? rows : [el('p', { style: 'color:var(--dim)', text: 'Nothing to do. Repairs come first; upgrades unlocked in the lab come here to be fitted at sea, or go to the yard.' })]),
      el('p', { class: 'eng-note', text: `Two teams. Each repair takes a team first; fitting gets what is left; two teams on one job finish it in half the time. At sea a team can patch some systems only so far: propulsion to 70%, relays and bulkheads to 85%, ballast to 80%, air charge to 90%. A dock finishes them. The hull is yard work.` })];
  }
  function detailFor(id) {
    const e = eng(), s = sim.s, x = SYSTEMS.find((q) => q.id === id), h = e.health[id], st = status(id), team = e.repairs.some((r) => r.id === id);
    const head = el('div', { class: 'craft-hd' }, el('b', { text: x.name.toUpperCase() }), el('span', { class: 'gz-k', text: `${COMPS[x.comp].toUpperCase()}${x.relay ? ` · RELAY ${x.relay}` : ''}` }), lamp(...LAMP[st]));
    const pic = el('div', { class: 'eng-sch' }, drawSchematic(DIAGRAMS[id]()));
    pic.addEventListener('click', () => { sig = ''; update(); });   // a tap on a part changed the model: redraw at once
    const sum = {   // one line of the numbers that matter
      relays: `BATTERY ${Math.round(s.battery)}% · DRAW ${Math.round(s.power)} kW`,
      propulsion: `TOP SPEED ${Math.round(MAX_KT * jetFactor())} KT · SUPER CRUISE ${fusionOk() ? 'AVAILABLE' : 'OUT'}`,
      scrubbers: `MODE ${e.scrubMode.toUpperCase()} · CANISTERS ${Math.round(s.scrubbers ?? 100)}% · CO2 ${s.co2.toFixed(2)}%`,
      o2: `OXYGEN ${Math.round(s.oxygen)}% · TANK ${Math.round(e.o2tank)}%`,
      water: `FRESH WATER ${Math.round(e.water)}%`,
      hvac: `CABIN ${e.cabin.toFixed(1)}°C · SET ${e.set}°C · SEA ${s.temp.toFixed(1)}°C`,
      fire: `${e.fire ? 'FIRE ' + COMPS[e.fire.comp].toUpperCase() : 'NO FIRE'} · AGENT ${Math.round(e.agent)}% (${Math.floor(e.agent / FIRE_AGENT)} SHOTS) · ${e.armed ? 'AUTO' : 'MANUAL'}`,
      bulkheads: `FLOOD FWD ${Math.round(e.flood.fwd)}% · AFT ${Math.round(e.flood.aft)}%`,
      ballast: `AIR ${Math.round(e.air)}% · ${e.blowing ? 'EMERGENCY BLOW' : 'TRIMMED'}`,
      air: `AIR BANK ${Math.round(e.air * 2.5)} BAR · ${airCharging() ? 'CHARGING' : 'NOT CHARGING'}`,
    }[id];
    const ctl = id === 'hvac' ? [act('Cooler', () => setCabin(e.set - 1)), act('Warmer', () => setCabin(e.set + 1))] : [];
    if (!powered(id) && x.relay) ctl.push(lamp(`RELAY ${x.relay} OPEN`, 'bad'));
    const cap = repairCap(id), fix = team ? act('Stand down', () => standDown(id)) : act(h < 100 && h >= cap ? `Needs a dock (sea limit ${cap}%)` : 'Repair', () => repair(id), { off: h >= cap || busyTeams() >= TEAMS, why: (w) => (w === 'teams' ? 'Both teams are busy' : w === 'supplies' ? 'No supplies for repairs: resupply first' : w === 'cap' ? `That is as far as it goes at sea (${cap}%). The rest needs a dock.` : '') });
    return [head, gauge('HEALTH', h / 100, `${Math.round(h)}%`, lvl(h)), pic, field('READING', sum), el('div', { class: 'row craft-btns' }, ...ctl, fix, team ? lamp('TEAM WORKING', 'warn') : null)];
  }

  function update() {
    const e = eng(), s = sim.s;
    const next = JSON.stringify([sel, e, installs().map((j) => [j.id, Math.ceil(j.left / 3600), !!j.paused, !!j.stalled]), Math.round(supplies()), Math.round(s.battery), Math.round(s.power), Math.round(s.hull), !!s.docked, Math.round(s.speed * 2), s.cruise, Math.round(s.oxygen), s.co2.toFixed(2), Math.round(s.scrubbers ?? 100), Math.round(s.depth / 5), s.targetDepth, s.temp.toFixed(1), Math.round(s.speed)].map((v) => (typeof v === 'object' ? JSON.stringify(v, (k, x) => (typeof x === 'number' ? Math.round(x) : x)) : v)));
    if (next === sig) return; sig = next;
    const flood = e.flood.fwd > 0 || e.flood.aft > 0 || e.leak.fwd || e.leak.aft;
    top.replaceChildren(
      el('div', { class: 'eng-row' }, el('b', { class: 'eng-title', text: 'QUANTUM FUSION DRIVE' }), fusionOk() ? lamp('ONLINE', 'ok') : e.on.fusion ? lamp('FAULT', 'bad') : lamp('STANDBY', 'warn'),
        e.fire ? lamp('FIRE', 'bad') : null, flood ? lamp('FLOODING', 'bad') : null, (() => { const pl = teamPlan(), onRep = pl.repair.reduce((a, b) => a + b, 0), idle = TEAMS - onRep - pl.fit; return lamp(`TEAMS: ${onRep} REPAIR · ${pl.fit} FIT · ${idle} FREE`, idle ? 'ok' : 'warn'); })(),
        alarmOn() ? act('Secure alarm', secureAlarm, { cls: 'gen-alarm-btn lit', why: (w) => (w === 'casualty' ? 'Not while there is fire or flooding' : '') }) : act('General alarm', () => soundAlarm('captain'), { cls: 'gen-alarm-btn' })),
      el('div', { class: 'eng-2' }, gauge('BATTERY', s.battery / 100, `${Math.round(s.battery)}% · ${s.docked ? 'SHORE POWER' : fusionOk() ? 'CHARGING' : 'ON BATTERY'}`, lvl(s.battery)), gauge('POWER DRAW', s.power / 100, `${Math.round(s.power)} kW`), gauge('HULL', s.hull / 100, `${Math.round(s.hull)}%`, lvl(s.hull))));
    const nJobs = e.repairs.length + installs().filter((j) => j.where === 'sea').length;
    list.replaceChildren(el('button', { class: 'eng-sys' + (sel === 'work' ? ' sel' : ''), onclick: () => { sel = 'work'; sig = ''; update(); } }, el('div', { class: 'craft-hd' }, el('b', { text: 'WORK LIST' }), lamp(nJobs ? `${nJobs} JOB${nJobs > 1 ? 'S' : ''}` : yardWork().here && yardWork().left > 0 ? 'YARD WORKING' : s.hull < 99.5 ? 'HULL: YARD' : 'CLEAR', nJobs || s.hull < 99.5 || (yardWork().here && yardWork().left > 0) ? 'warn' : 'ok'))), ...SYSTEMS.map((x) => {
      const st = status(x.id), h = e.health[x.id];
      return el('button', { class: 'eng-sys' + (x.id === sel ? ' sel' : ''), onclick: () => { sel = x.id; sig = ''; update(); } },
        el('div', { class: 'craft-hd' }, el('b', { text: x.name.toUpperCase() }), lamp(...LAMP[st])), el('span', { class: 'gz-bar' }, el('i', { style: `width:${Math.round(h)}%`, class: lvl(h) })));
    }));
    detail.replaceChildren(...(sel === 'work' ? workList() : detailFor(sel)));
  }
  update();
  return { update, destroy() {} };
}
