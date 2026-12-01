// AURA page (the Sensors console's AURAs tab), laid out like the show's AURA STATUS screen:
//  left: a navigation chart with Aqua Nova track up (north turns with her heading); right: a tile for each of the four AURAs.
//  Tap a tile (or a diamond on the chart) to select it: the chart centres on that AURA (Aqua Nova still track up) and the right side
//  becomes one big tile with more detail and the craft's synthetic view. Tap the big tile again to deselect.
//  Along the bottom: commands. With nothing selected they act on every AURA; with one selected they act on it.
import { tell } from '../notify.js';
import { auraBaseKt, sim, auraMinutes, auraName, auraCraft, auraDepthFor, AURA_PERKS, AURA_DEPTHS, AURA_LINK_NM, AURA_LOST_MIN, AURA_LOW_PCT, toward, auraBatteryHours } from '../sim.js';
import { selectedContact, selectContact, targetOf, contactList } from '../contacts.js';
import { launchAura, launchAllAuras, launchText, slowAndLaunch, tooFastToLaunch, bay as bayState, rackBat, tubeBusy, MIN_LAUNCH_PCT, BAY_SAFE_KT } from '../bayops.js';
const noBay = () => [1, 2, 3, 4].every((n) => sim.s.auras.some((w) => w.n === n) || tubeBusy(n));   // every AURA is out or its own launch bay is cycling
import { AURA_CHARGE_H } from '../sim.js';
import { mountCraftView } from '../craftview.js';
import { mapZoom } from '../mapZoom.js';
import { createND } from '../nd.js';
import { GATES_ON } from '../unlocks.js';
import { research } from '../science.js';
import { el } from '../util.js';
import { desigOf } from '../sonar.js';
import { openSearchDialog } from '../searchDialog.js';

export const ordersOk = () => !GATES_ON || research.has('aura-orders');
const CODES = ['Sc', 'La', 'Dr', 'Sp'];
const hhmm = (t) => `${String(Math.floor(t / 3600) % 24).padStart(2, '0')}:${String(Math.floor(t / 60) % 60).padStart(2, '0')}`;
const hm = (m) => { const t = Math.max(0, Math.round(m)); return t >= 60 ? `${Math.floor(t / 60)} h ${t % 60} min` : `${t} min`; };   // rounded once, so never "1 h 60 min"
const lat = (v) => `${Math.abs(v).toFixed(3)}°${v >= 0 ? 'N' : 'S'}`, lon = (v) => `${Math.abs(v).toFixed(3)}°${v >= 0 ? 'E' : 'W'}`;
// what an AURA is chasing, by name once it is identified, else by its track number (owner, 2026-11-30)
const trailName = (w) => { const t = w.trail; if (!t) return 'a contact'; const id = `${t.kind}:${t.id}`, v = t.kind === 'ship' && sim.traffic ? sim.traffic.cand.concat(sim.traffic.scripted || [], sim.traffic.escorts || []).find((x) => String(x.id) === t.id) : null;
  if (v && v.ident) return v.name; if (t.kind === 'inst') { const p = sim.s.pois.find((q) => String(q.id) === t.id); if (p) return p.name; } const d = desigOf(id); return d ? `${d}, unidentified` : 'an unidentified contact'; };
const SAY = { escort: 'Holding formation', manual: 'Manual control', search: 'Search pattern', relay: 'Relay', recall: 'Returning to the bay', task: 'Investigating a contact', trail: 'Investigating a sonar contact' };
const RANGES = [1, 2, 4, 8, 16];

// What an AURA is working on, as a contact (owner, 2026-12-01: Lantern was sent to a contact but its view said NO CONTACT, because the view
// showed the page's selection): the contact it trails, or the site it investigates. Otherwise the view falls back to the selection.
function taskContact(w) {
  if (!w) return null;
  const id = w.mode === 'trail' && w.trail ? (w.trail.kind === 'ship' ? 'ship:' : 'poi:') + w.trail.id : w.mode === 'task' && w.target != null ? 'poi:' + w.target : null;
  const c = id ? contactList().find((x) => x.id === id) : null; if (c) return c;
  return w.mode === 'trail' && w.trail && w.trail.last ? { label: 'CONTACT ON TRAIL', lat: w.trail.last.lat, lon: w.trail.last.lon } : null;   // a ship the AURA hears but the chart has no fix for
}
export function mountAuraPanel(body) {
  body.style.flexDirection = 'column';
  let sel = null, sig = '', drawKey = '', drawAt = 0, range = 4;
  const out = (n) => sim.s.auras.find((q) => q.n === n);
  const cur = () => (sel ? out(sel) : null);
  const mapBox = el('div', { class: 'wk-map' }), side = el('div', { class: 'wk-side' }), cmds = el('div', { class: 'wk-cmds' });
  body.append(el('div', { class: 'wk' }, mapBox, side, cmds));
  const nd = createND(mapBox, { trackUp: true, contours: true, rings: false, bigAura: true, focus: () => { const w = cur(); return w && sim.auraSeen(w); }, onAura: (q) => toggle(q.n), onPick: (p) => { if (p && sim.s.selContact !== 'poi:' + p.id) selectContact('poi:' + p.id); drawKey = ''; update(); } });   // tap a site: it becomes the selected contact (Investigate)
  nd.range = range;
  const zoom = (d) => { const i = RANGES.indexOf(range); range = RANGES[Math.max(0, Math.min(RANGES.length - 1, i + d))]; nd.setRange(range); drawKey = ''; update(); };
  const zc = mapZoom(zoom), rangeLbl = zc.label; mapBox.append(zc.box);
  const viewBox = el('div', { class: 'wk-view' });
  const cv = mountCraftView(viewBox, { only: 'synth', title: () => { const w = cur(); return w ? auraName(w) : 'AURA'; }, range: 2, readouts: () => ({ ship: sim.s, target: targetOf(taskContact(cur()) || selectedContact()) }), getCraft: () => { const w = cur(); return w ? auraCraft(w) : null; } });
  const say = (t) => tell('sensors', t);
  const toggle = (n) => { sel = sel === n ? null : n; sig = ''; drawKey = ''; update(); };
  const act = (text, on, fn, disabled) => el('button', { class: 'btn chip' + (on ? ' on' : ''), text, disabled: !!disabled, onclick: () => { fn(); sig = ''; update(); } });
  const hold = (label, fn) => {
    const b = el('button', { class: 'btn chip', text: label, 'aria-label': label });
    const down = (e) => { e.preventDefault(); fn(true); b.classList.add('on'); }, up = () => { fn(false); b.classList.remove('on'); };
    b.addEventListener('pointerdown', down); ['pointerup', 'pointercancel', 'pointerleave'].forEach((n) => b.addEventListener(n, up));
    return b;
  };
  const dia = (n, dead) => el('span', { class: 'wk-dia' + (dead ? ' dead' : '') }, el('i'), el('b', { text: CODES[n - 1] || 'W' + n }));
  // No link: the ship does not know where the AURA is or which step of the protocol it is on, only how long it has been and what the
  // protocol says it should be doing by now (owner, 2026-11-30).
  const darkMin = (w) => Math.max(0, Math.floor((sim.s.clock - (w.loss ? w.loss.at : w.lostAt || sim.s.clock)) / 60));
  const expect = (w) => { const m = w.lostAt != null ? (sim.s.clock - w.lostAt) / 60 : 0; return m >= 2 * AURA_LOST_MIN ? `should be pinging every ${AURA_LOST_MIN} min as it heads for us` : m >= AURA_LOST_MIN ? 'should be surfacing to call us' : 'should be returning quietly to intercept our course'; };
  const lostText = (w, l) => (l.via === 'lpi' ? `LPI link only (${l.nm.toFixed(1)} nm): orders, no manual control` : l.via === 'surface' ? `Surfaced: surface link (${l.nm.toFixed(1)} nm out)` : `NO TELEMETRY for ${darkMin(w)} min. By protocol it ${expect(w)}`);
  const linkText = (w) => { const l = sim.auraLink(w); return l.raw ? `Link up (${l.nm.toFixed(1)} of ${l.max} nm)` : lostText(w, l); };
  const orderText = (w) => { const poi = w.target != null ? sim.s.pois.find((p) => p.id === w.target) : null; return w.dead ? 'ADRIFT: no power' : w.arrived ? 'Alongside, waiting to be taken aboard' : w.mode === 'task' ? `Investigating ${poi ? poi.name : 'a site'}` : w.mode === 'trail' ? `Investigating ${trailName(w)}` : w.mode === 'reach' ? `Relay: reaching toward ${auraName(sim.s.auras.find((q) => q.n === w.reachFor) || { n: w.reachFor })} (stays in our link)` : SAY[w.mode] || w.mode; };
  const bayText = (n) => { const b = rackBat(n); return b >= 99.5 ? 'In the bay, fully charged' : `In the bay, charging ${Math.round(b)}%, full in ${hm(((100 - b) / 100) * AURA_CHARGE_H * 60)}`; };

  // ---- the right side: tiles, or one big tile ----
  const tile = (n) => {
    const q = out(n), t = el('button', { class: 'wk-tile' + (n === sel ? ' sel' : ''), 'data-n': n, onclick: () => toggle(n) });
    t.append(dia(n, q && q.dead), el('div', { class: 'wk-tx' }, el('b', { class: 'wk-h' }), el('span', { class: 'wk-l1' }), el('span', { class: 'wk-l2' }), el('span', { class: 'wk-l3' })));
    return t;
  };
  const fillTile = (t, n) => {
    const q = out(n), set = (c, v, cls = '') => { const e = t.querySelector('.' + c); e.textContent = v; e.className = c + ' ' + cls; };
    set('wk-h', auraName(q || { n }).toUpperCase());
    if (!q) { set('wk-l1', bayText(n)); set('wk-l2', AURA_PERKS[n].text); set('wk-l3', ''); return; }
    const m = auraMinutes(q), bat = Math.round(q.bat == null ? 100 : q.bat);
    const lk = sim.auraLink(q);   // three lines so four tiles fit the column: position; order; battery and link
    const dg = t.querySelector('.wk-dia'); dg.classList.toggle('lost', !!q.dark); dg.querySelector('b').textContent = q.dark ? '?' : CODES[n - 1] || 'W' + n;
    if (q.dark) { const k = sim.auraSeen(q); set('wk-l1', `LAST KNOWN: ${lat(k.lat)}  ${lon(k.lon)} at ${hhmm(k.at)}`); set('wk-l2', `NO TELEMETRY for ${darkMin(q)} min`, 'warn'); set('wk-l3', `By protocol it ${expect(q)}`, 'warn'); return; }
    set('wk-l1', `PSN: ${lat(q.lat)}  ${lon(q.lon)}`); set('wk-l2', orderText(q));
    set('wk-l3', `BAT ${bat}% · ${hm(m.empty)} left · ${lk.raw ? `link ${lk.nm.toFixed(1)}/${lk.max} nm` : lk.via === 'lpi' ? 'LPI link' : lk.via === 'surface' ? 'surface link' : 'NO TELEMETRY'}`, bat <= AURA_LOW_PCT ? 'bad' : lk.raw ? '' : 'warn');
  };
  const big = () => {
    const n = sel, q = out(n), t = el('button', { class: 'wk-big', onclick: () => toggle(n) });
    t.append(el('div', { class: 'wk-bh' }, dia(n, q && q.dead), el('div', {}, el('b', { class: 'wk-h', text: auraName(q || { n }).toUpperCase() }), el('span', { class: 'wk-perk', text: AURA_PERKS[n].text }))),
      q ? viewBox : el('div', { class: 'wk-bay', text: bayText(n) }), el('div', { class: 'wk-grid' }), el('div', { class: 'wk-note' }));
    return t;
  };
  const fillBig = (t) => {
    const q = out(sel); if (!q) return;
    const m = auraMinutes(q), c = auraCraft(q), tw = toward(sim.s, q), bat = Math.round(q.bat == null ? 100 : q.bat), l = sim.auraLink(q);
    viewBox.classList.toggle('nolink', !!q.dark); t.querySelector('.wk-dia b').textContent = q.dark ? '?' : CODES[sel - 1] || 'W' + sel; t.querySelector('.wk-dia').classList.toggle('lost', !!q.dark);
    if (q.dark) {   // what we know: where it was, when, and what the protocol says
      const k = sim.auraSeen(q), kt = toward(sim.s, k), f = q.loss || {};
      const rows = [['LAST KNOWN', `${lat(k.lat)}  ${lon(k.lon)}`], ['AT', hhmm(k.at) + (k.ping ? ' (ping)' : '')], ['FROM SHIP', `BRG ${String(Math.round(kt.brg) % 360).padStart(3, '0')}° · ${kt.nm.toFixed(1)} nm (then)`], ['ORDER', `Was: ${orderText({ ...q, mode: f.mode || q.mode, target: f.target })}`], ['LINK', `NO TELEMETRY for ${darkMin(q)} min`], ['EXPECTED', `By protocol it ${expect(q)}`]];
      const WIDE = ['ORDER', 'LINK', 'EXPECTED'];
      t.querySelector('.wk-grid').replaceChildren(...rows.flatMap(([kk, v]) => [el('span', { class: 'k' + (WIDE.includes(kk) ? ' wide' : ''), text: kk }), el('span', { class: 'v' + (WIDE.includes(kk) ? ' wide' : '') + (kk === 'LINK' ? ' warn' : ''), text: v })]));
      t.querySelector('.wk-note').textContent = `No telemetry: we do not know where ${auraName(q)} is now. The '?' on the map is where it last reported (or its last ping). Comms will tell you when it checks in.${sim.s.auras.some((r) => r.mode === 'reach' && r.reachFor === q.n) ? ` ${auraName(sim.s.auras.find((r) => r.mode === 'reach' && r.reachFor === q.n))} is reaching toward it as a relay.` : ''}`;
      return;
    }
    const rows = [['PSN LAT', lat(q.lat)], ['PSN LNG', lon(q.lon)], ['FROM SHIP', `BRG ${String(Math.round(tw.brg) % 360).padStart(3, '0')}° · ${tw.nm.toFixed(1)} nm`], ['ORDER', orderText(q)],
      ['SPEED', `${c.kt.toFixed(1)} kt${q.super ? ' (super)' : q.kt > auraBaseKt(q) ? ' (boost)' : ''}`], ['DEPTH', `${Math.round(c.depth)} m`], ['HEADING', `${String(Math.round(c.heading)).padStart(3, '0')}°`], ['LINK', linkText(q)],
      ['BATTERY', `${bat}% · ${hm(m.empty)} left`], ['AUTO RECALL', `in about ${hm(m.recall)} (at ${AURA_LOW_PCT}%)`], ['CELL LIFE', `${auraBatteryHours()} h at base speed`]];
    const WIDE = ['ORDER', 'LINK', 'BATTERY', 'AUTO RECALL'];   // two pairs to a row; the long ones take a whole row (the page fits without scrolling)
    rows.sort((a, b) => WIDE.includes(a[0]) - WIDE.includes(b[0]));
    t.querySelector('.wk-grid').replaceChildren(...rows.flatMap(([k, v]) => [el('span', { class: 'k' + (WIDE.includes(k) ? ' wide' : ''), text: k }), el('span', { class: 'v' + (WIDE.includes(k) ? ' wide' : '') + (k === 'BATTERY' && bat <= AURA_LOW_PCT ? ' bad' : k === 'LINK' && !l.raw ? ' warn' : ''), text: v })]));
    const poi = q.target != null ? sim.s.pois.find((p) => p.id === q.target) : null;
    t.querySelector('.wk-note').textContent = !l.raw && q.mode !== 'manual' ? (l.via === 'lpi' ? 'Beyond the control link, on the quiet LPI link: it keeps to its order and takes new ones.' : l.via === 'surface' ? 'It has surfaced and talks over the surface link: it keeps to its order and takes new ones.' : `Lost link: it has left its order and is ${l.via === 'surface' ? 'calling us from the surface' : q.lost === 'ping' ? 'pinging once every ' + AURA_LOST_MIN + ' minutes as it comes back' : 'running quietly toward where the ship should be'}. It picks the order up again when the link is back.`)
      : q.mode === 'manual' ? `Manual: hold the turn buttons below. ${q.limited ? 'At the link limit: bring a relay out or turn back. ' : ''}${q.blockedNow ? 'Shallows ahead. ' : ''}Link reaches ${AURA_LINK_NM} nm from the ship or a relay.`
      : q.mode === 'relay' ? (sim.relayUp() ? 'Relay up: comms and GPS work at any depth.' : 'Moving up to the surface to relay.') : q.mode === 'task' && poi ? `Going to investigate ${poi.name}.` : '';
  };

  // ---- commands along the bottom: all AURAs, or the selected one ----
  const buildCmds = () => {
    const s = sim.s, ok = ordersOk(), w = cur(), c = selectedContact();
    const label = el('span', { class: 'wk-for', text: sel ? auraName(w || { n: sel }).toUpperCase() : 'ALL AURAS' });
    let list;
    if (!sel) {
      const live = s.auras.filter((q) => !q.dead);
      const deployAll = () => { const r = launchAllAuras(); say(r.ok ? `Launching ${r.count === 1 ? 'the last AURA' : `${r.count} AURAs`}, one a minute` : { docked: 'Docked: undock first', fast: `Slow to ${BAY_SAFE_KT} kt to launch`, full: 'Every AURA is out', charge: 'No AURA in the rack has 20% charge' }[r.why] || 'The bay cannot launch now'); };
      // all shown: Deploy all launches every AURA in the rack, one a minute; one picked: Launch sends only that one (owner, 2026-11-30)
      list = [act('Deploy all', false, deployAll, s.docked || s.auras.length >= 4 || noBay()),
        act('Recall all', false, () => { sim.recallAuras(); say('AURAs recalled'); }, !s.auras.length),
        act(live.length && live.every((q) => q.mode === 'escort') ? 'In formation' : 'Rejoin formation', live.length > 0 && live.every((q) => q.mode === 'escort'), () => { live.forEach((q) => sim.orderAura(q.n, 'escort')); say('All AURAs rejoining formation'); }, !ok || !live.length || live.every((q) => q.mode === 'escort')),
        act('Search…', false, () => openSearchDialog({ craft: 'wall' }), !ok || !live.length),
        act('Set up a relay', false, () => { const r = sim.setupRelay(); say(r.ok ? `${auraName(r.aura)} going up as a relay` : r.why === 'already' ? 'A relay is already up' : r.why === 'none' ? 'No AURAs are out' : 'Every AURA is busy'); }, !ok || !s.auras.length),
        act(s.auraAuto === false ? 'Auto-intercept: off' : 'Auto-intercept: on', s.auraAuto !== false, () => { sim.setAuraAuto(s.auraAuto === false); say(sim.s.auraAuto ? 'Screen will intercept unidentified contacts' : 'Auto-intercept off'); }, !ok),
        el('span', { class: 'wk-sep', text: 'Screen' }), act('Wide', s.auraForm !== 'tight', () => { sim.setAuraForm('loose'); say('Formation loose'); }, !ok), act('Narrow', s.auraForm === 'tight', () => { sim.setAuraForm('tight'); say('Formation tight'); }, !ok),
        el('span', { class: 'wk-sep', text: 'Depth' }), ...Object.entries(AURA_DEPTHS).map(([k, t]) => act(t, s.auraDepth === k, () => { sim.setAuraDepth(k); say(`AURA depth: ${t.toLowerCase()}`); }, !ok))];
    } else if (!w) {
      const b = rackBat(sel);
      const fast = tooFastToLaunch(), pend = !!bayState().pendingLaunch;   // too fast: the button says so and one tap slows us, then launches (owner, 2026-12-01)
      list = [act(fast ? (pend ? 'Slowing to launch…' : `Slow to ${BAY_SAFE_KT} kt & launch`) : 'Launch', false, () => say(launchText(fast ? slowAndLaunch(sel) : launchAura(sel))), s.docked || s.auras.length >= 4 || tubeBusy(sel) || b < MIN_LAUNCH_PCT || pend)];
    } else {
      const poi = c && c.poi && c.poi.type !== 'dock' ? c.poi : null, off = !ok || w.dead || w.arrived || w.dark;
      list = [act(w.mode === 'escort' ? 'In formation' : 'Rejoin formation', w.mode === 'escort', () => { sim.orderAura(w.n, 'escort'); say(`${auraName(w)} rejoining formation`); }, off || w.mode === 'escort'),
        act('Manual control', w.mode === 'manual', () => { sim.orderAura(w.n, 'manual'); say(`${auraName(w)} is yours, Captain`); }, off),
        act('Search…', w.mode === 'search', () => openSearchDialog({ craft: 'w' + w.n }), off),
        act('Relay', w.mode === 'relay', () => { sim.orderAura(w.n, 'relay'); say(`${auraName(w)} going up as a relay`); }, off),
        act(w.low && w.mode === 'recall' ? `Low charge (${Math.round(w.bat)}%): coming home` : poi ? `Investigate ${c.label}` : 'Investigate (tap a site)', w.mode === 'task' && poi && w.target === poi.id, () => { const r = sim.taskAura(poi, w.n); say(r ? `${auraName(w)} sent to ${poi.name}` : `${auraName(w)} cannot take that now`); }, off || !poi || (w.low && w.mode === 'recall')),   // a low-charge AURA is on its way home to charge: no new task (owner, 2026-12-01)
        act('Recall', w.mode === 'recall', () => { sim.recallAura(w.n); say(`${auraName(w)} recalled`); }, w.dead || w.arrived || w.dark)];
      if (w.mode === 'manual') list.push(el('span', { class: 'wk-sep', text: 'Helm' }), hold('Turn left', (d) => sim.auraHelm(w.n, { turn: d ? -1 : 0 })), hold('Turn right', (d) => sim.auraHelm(w.n, { turn: d ? 1 : 0 })),
        el('button', { class: 'btn chip', text: 'Slower', onclick: () => sim.auraHelm(w.n, { thr: (cur().thr || 0) - 0.25 }) }), el('button', { class: 'btn chip', text: 'Faster', onclick: () => sim.auraHelm(w.n, { thr: (cur().thr || 0) + 0.25 }) }),
        el('button', { class: 'btn chip', text: 'Stop', onclick: () => sim.auraHelm(w.n, { thr: 0 }) }), act('Super cruise', !!w.cruise, () => { w.cruise = !w.cruise; say(`${auraName(w)} super cruise ${w.cruise ? 'on' : 'off'}`); }));
    }
    if (w && w.dark) {   // a lost AURA hears nothing; the one thing we can do is send another out as a relay (Alex offers it too)
      const helping = s.auras.find((q) => q.mode === 'reach' && q.reachFor === w.n);
      list = [act(helping ? `${auraName(helping)} is reaching for it` : 'Send a relay toward it', !!helping, () => { s.reachOffer = { lost: w.n, at: s.clock }; const o = sim.acceptReach(); say(o ? `${auraName(o.helper)} going out as a relay toward ${auraName(w)}` : 'No AURA is free to send (it needs its own link and 40% charge), or a hostile is near'); }, !!helping || !sim.acceptReach)];
    }
    cmds.replaceChildren(label, ...list);
  };

  function update() {
    const s = sim.s, c = selectedContact();
    const next = JSON.stringify([tooFastToLaunch(), !!bayState().pendingLaunch, sel, ordersOk(), s.auraForm, s.auraDepth, s.docked, noBay(), Object.keys(sim.s.bay && sim.s.bay.tubes || {}).join(), s.auras.map((q) => [q.n, q.mode, q.target, !!q.dead, !!q.arrived, !!q.dark, q.reachFor]), c && c.id, Math.round(rackBat(sel || 1) / 20)]);
    if (next !== sig) {
      sig = next;
      const w = cur(), outCount = s.auras.length;
      const head = el('div', { class: 'wk-title' }, el('b', { text: 'AURA STATUS' }), el('span', { text: `${outCount} of 4 out` }), el('span', { class: sim.hasGps() ? 'ok' : 'bad', text: sim.hasGps() ? 'GPS fix' : 'No GPS fix (dead reckoning)' }));
      if (sel) { side.replaceChildren(head, big()); } else { side.replaceChildren(head, ...[1, 2, 3, 4].map(tile)); }
      buildCmds();
    }
    if (sel) { const t = side.querySelector('.wk-big'); if (t) fillBig(t); } else for (const t of side.querySelectorAll('.wk-tile')) fillTile(t, +t.dataset.n);
    if (sel && cur()) cv.update();
    const w = cur(), key = [sel, w ? w.lat.toFixed(4) + w.lon.toFixed(4) : '', s.lat.toFixed(4), s.lon.toFixed(4), Math.round(s.heading), range, s.auras.map((q) => q.lat.toFixed(3) + q.lon.toFixed(3)).join()].join('|'), now = Date.now();
    nd.selAura = sel; rangeLbl.textContent = `${range} nm`;
    if (key !== drawKey || now - drawAt > 1500) { drawKey = key; drawAt = now; nd.draw(); }
  }
  update();
  return { update, destroy() { cv.destroy(); nd.destroy(); } };
}

// The AURA page is part of the Sensors console; this keeps the old scene name working.
export function mount(body) { return mountAuraPanel(body); }
