// Communications station: the ship's satellite and laser link. Missions, orders and reports.
// (Crew talk goes through the communicator pin, not here.)
// Messages arrive from missions (send_message action). A message can offer a mission to accept.
// The link needs the antenna near the surface, so reports go out only at 15 m or shallower.
import { tell } from '../notify.js';
import { fill } from '../player.js';
import { sim, gameDateText } from '../sim.js';
import { mailZoom } from '../audio.js';
import { el, toast, retroScroll } from '../util.js';
import { gameState } from '../persist.js';
import * as links from './commsLinks.js';
import { mountControls, mountContacts } from './commsPanels.js';
import { canTransmit } from '../commsModel.js';
import { startReport, transferring, xferBar } from '../transfer.js';
import missions from '../../../game/systems/missionManager.js';
import { logAccepted } from '../missionLog.js';
import { isGenerated, acceptOffer, declineOffer, pendingOffer, activeDef, quitMission, requestOrders } from '../missionGen.js';

const MISSION_OF = { 'oera-sea-trials': 'seaTrials' }; // older saves stored this message without a mission id
const stateOf = (id) => missions.completedMissions.has(id) ? 'done' : missions.activeMissions.has(id) ? 'active' : isGenerated(id) && !(pendingOffer() && pendingOffer().id === id) ? 'closed' : 'new';
const when = (iso) => iso ? new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';

export function mount(body) {
  const inbox = () => gameState.getProperty('mission.inbox') || [];
  const setInbox = (list) => gameState.updateProperty('mission.inbox', list);
  body.style.flexDirection = 'column';
  const linkNum = el('div', { class: 'num' }), linkNote = el('p', { style: 'color:var(--dim);margin-top:0.4rem' });
  const transmit = () => {
    const r = startReport();
    if (!r.ok) tell('comms', r.why === 'busy' ? 'A transmission is already under way' : `Cannot transmit: ${r.L.label} is ${r.st.status.toLowerCase()}`, 'warn');
    render(); update();
  };
  const send = el('button', { class: 'btn primary', text: 'Transmit report', onclick: transmit });
  const list = el('div', { class: 'tab-body', style: 'flex:1' });
  const side = el('div', { class: 'nav-side' },
    el('div', { class: 'card' }, el('div', { class: 'lbl', text: 'Satellite / laser link' }), linkNum, linkNote),
    el('div', { class: 'card' }, el('div', { class: 'lbl', text: 'Outbox' }), el('p', { style: 'margin:0.4rem 0 0.8rem;color:var(--dim)', text: 'Send a status report and your findings to UOA.' }), send));   // no log of sent reports here (owner, 2026-12-03)
  // ---- orders: ask for work, see what is running, quit; and where we stand with each group ----
  const ordersCard = el('div', { class: 'card' });
  let quitArmed = 0, ordersSig = '';
  const paintOrders = () => {
    const act = activeDef(), off = pendingOffer(), t = canTransmit(), sig = [act && act.id, off && off.id, off && off.delivered, t.ok, quitArmed].join('|');
    if (sig === ordersSig) return; ordersSig = sig;
    const rows = [el('div', { class: 'lbl', text: 'Orders' })];
    if (act) {
      rows.push(el('p', { style: 'margin:0.4rem 0', text: `Active: ${act.name}${act.gen.compulsory ? ' (ordered)' : ''}` }));
      rows.push(el('button', { class: 'btn' + (quitArmed ? ' warn' : ''), text: quitArmed ? (act.gen.compulsory ? 'Tap again: quit and take the reprimand' : 'Tap again to quit') : 'Quit mission', onclick: () => {
        if (!quitArmed) { quitArmed = Date.now(); ordersSig = ''; setTimeout(() => { quitArmed = 0; ordersSig = ''; paintOrders(); }, 4000); paintOrders(); return; }
        quitMission(); quitArmed = 0; ordersSig = ''; tell('comms', 'Mission abandoned. The requester has been told.', 'warn'); render(); paintOrders(); } }));
    } else if (off) rows.push(el('p', { style: 'margin:0.4rem 0;color:var(--dim)', text: off.delivered ? 'An offer is waiting in the inbox.' : 'Traffic from UOA is waiting for a link.' }));
    else rows.push(el('p', { style: 'margin:0.4rem 0 0.8rem;color:var(--dim)', text: 'No orders. Ask UOA for work.' }), el('button', { class: 'btn', text: 'Request new orders', disabled: !t.ok, onclick: () => {
      const r = requestOrders(); tell('comms', r.ok ? 'Request sent. UOA will answer when they have something.' : r.why === 'link' ? 'No link. Bring an antenna up first.' : 'Not now.', r.ok ? '' : 'warn'); ordersSig = ''; paintOrders(); } }));
    ordersCard.replaceChildren(...rows);
  };
  side.append(ordersCard); side.style.overflowY = 'auto';
  const sideWrap = retroScroll(side); sideWrap.style.flex = '0 0 auto';   // every box that scrolls gets the 90s bar (owner, 2026-12-03)
  const listWrap = retroScroll(list); listWrap.style.flex = '1';   // the inbox scrolls with a 90s bar when it is long (owner, 2026-12-02)
  const mailPane = el('div', { style: 'flex:1;min-height:0;display:flex;gap:0.9rem' }, sideWrap, listWrap);
  const pane = () => el('div', { style: 'flex:1;min-height:0;overflow-y:auto' });
  const linkPane = pane(), ctlPane = pane(), conPane = pane();
  const lv = links.mount(linkPane), cv = mountControls(ctlPane, { transmit }), nv = mountContacts(conPane);
  const wrapPane = (p) => { const w = retroScroll(p); w.style.flex = '1'; w.style.minHeight = '0'; return w; };
  const views = { links: [wrapPane(linkPane), lv], controls: [wrapPane(ctlPane), cv], contacts: [wrapPane(conPane), nv] };
  let tab = inbox().some((m) => !m.read) ? 'mail' : 'links';   // new mail: open on the inbox
  const tabs = el('div', { class: 'tabs' });
  const paintTabs = () => {
    const unread = inbox().filter((m) => !m.read).length;
    tabs.replaceChildren(...[['links', 'Links'], ['controls', 'Controls'], ['contacts', 'Contacts'], ['mail', unread ? `Mail (${unread})` : 'Mail']].map(([id, label]) =>
      el('button', { class: 'btn chip' + (tab === id ? ' on' : ''), text: label, onclick: () => { tab = id; paintTabs(); update(); } })));
    mailPane.style.display = tab === 'mail' ? 'flex' : 'none';
    for (const [id, [node]] of Object.entries(views)) node.style.display = tab === id ? '' : 'none';
  };
  const xferSlot = el('div', { class: 'xfer-slot' });   // the uplink and downlink bar sits on the console, above the tabs
  const mountBar = () => { const b = xferBar(); if (b && b.parentNode !== xferSlot) xferSlot.append(b); };
  body.append(xferSlot, tabs, mailPane, views.links[0], views.controls[0], views.contacts[0]);

  // ---- reading a message: a 90s style zoom (4 outline frames) into a large window, and back out ----
  const FROM_FULL = { 'UOA Operations': 'U.O.A. - United Oceans Alliance (Operations)' };
  const stamp = (m) => (m.gameClock != null ? gameDateText(m.gameClock).replace('  ', ', ').slice(0, -3) : when(m.receivedAt));
  let reading = null;   // { m, win, back, rowEl }
  const container = () => body.closest('#station') || body;
  const rectIn = (box, host) => { const r = box.getBoundingClientRect(), h = host.getBoundingClientRect(), k = (host.offsetWidth || h.width) / (h.width || 1); return { x: (r.left - h.left) * k, y: (r.top - h.top) * k, w: r.width * k, h: r.height * k }; };   // in the host's own px (the page is scaled)
  function zoom(host, from, to, done) {
    const frame = el('div', { class: 'mail-zoom' }); host.append(frame);
    let k = 0; const N = 4; const place = (t) => { frame.style.cssText = `left:${from.x + (to.x - from.x) * t}px;top:${from.y + (to.y - from.y) * t}px;width:${from.w + (to.w - from.w) * t}px;height:${from.h + (to.h - from.h) * t}px`; };
    const tick = () => { k++; place(k / N); if (k < N) setTimeout(tick, 60); else { frame.remove(); done(); } };
    place(0); setTimeout(tick, 60);
  }
  function openMessage(m, rowEl) {
    if (reading) return;
    if (!m.read) { setInbox(inbox().map((x) => x.id === m.id ? { ...x, read: true } : x)); m = { ...m, read: true }; }
    const host = container(), mid = m.missionId || MISSION_OF[m.id];
    const back = el('div', { class: 'mail-back', onclick: (e) => { if (!e.target.closest('button')) closeMessage(); } });   // a tap on the letter or around it puts it away (owner, 2026-11-29); its buttons still work
    const field = (k, v) => el('div', { class: 'mail-field' }, el('span', { text: k }), el('b', { text: v }));
    const tail = el('div', { class: 'mail-tail' });
    const fillTail = () => { const st = mid ? stateOf(mid) : null; tail.replaceChildren(...(!mid ? [] : st === 'new'
      ? [el('button', { class: 'btn primary', text: 'Accept mission', onclick: () => { if (isGenerated(mid) ? acceptOffer(mid) : missions.startMission(mid)) logAccepted(mid); fillTail(); render(); } }),
         ...(isGenerated(mid) ? [el('button', { class: 'btn', text: m.compulsory ? 'Decline (costs standing)' : 'Decline', onclick: () => { declineOffer(mid); fillTail(); render(); } })] : [])]
      : [el('p', { class: st === 'done' ? 'ok' : 'warn', text: st === 'done' ? 'Mission complete' : st === 'closed' ? 'This offer is closed.' : 'Mission accepted. See PED → Missions.' })])); };
    fillTail();
    const page = el('div', { class: 'mail-page' },
      field('From:', FROM_FULL[m.from] || m.from), field('To:', 'Captain of the Aqua Nova'), field('Date:', stamp(m)), field('Subject:', fill(m.subject)),
      el('div', { class: 'mail-text', text: fill(m.text) }), tail);
    const win = el('div', { class: 'mail-win', style: 'visibility:hidden' }, page);
    back.append(win); host.append(back);
    // fit the letter in the window (owner, 2026-12-02): smaller type first; only a letter too long for that scrolls, with a 90s scroll bar
    for (const f of [1.05, 0.98, 0.92, 0.86, 0.8]) { page.style.fontSize = `${f}rem`; if (page.scrollHeight <= page.clientHeight + 1) break; }
    retroScroll(page);
    const to = rectIn(win, host);
    reading = { m, win, back, rowEl };
    // the letter always ends up shown (owner, 2026-12-03, iPad: the frame stayed hidden and only the scrolling text showed): a failed sound
    // or zoom must not leave it hidden, so a timer shows it too
    const show = () => { win.style.visibility = ''; }; setTimeout(show, 600);
    try { mailZoom(true); } catch (e) { console.warn('mail sound', e); }
    try { zoom(host, rectIn(rowEl, host), to, () => { show(); render(); }); } catch (e) { console.warn('mail zoom', e); show(); }
  }
  function closeMessage() {
    if (!reading) return;
    const { win, back, rowEl } = reading, host = container(), from = rectIn(win, host);
    win.style.visibility = 'hidden'; back.classList.add('clear');
    const target = rowEl.isConnected ? rectIn(rowEl, host) : { x: from.x + from.w / 2, y: from.y + from.h / 2, w: 10, h: 10 };
    const gone = () => { if (!reading) return; back.remove(); reading = null; render(); }; setTimeout(gone, 600);
    try { mailZoom(false); } catch (e) { console.warn('mail sound', e); }
    try { zoom(host, from, target, gone); } catch (e) { console.warn('mail zoom', e); gone(); }
  }
  function messageCard(m) {
    const row = el('button', { class: 'card msg mail-row' + (m.read ? '' : ' unread'), onclick: () => openMessage(m, row) },
      el('span', { class: 'dot', text: m.read ? '' : '●' }), el('b', { class: 'from', text: m.from }), el('span', { class: 'subj', text: m.subject }), el('span', { class: 'when', text: stamp(m).replace(', ', '\n') }));
    return row;
  }
  function render() {
    const msgs = [...inbox()].reverse();
    list.replaceChildren(el('div', { class: 'lbl', text: 'Inbox' }), ...(msgs.length ? msgs.map(messageCard) : [el('div', { class: 'empty', text: 'No messages yet.' })]));
    paintTabs();
  }
  function update() {
    const t = canTransmit(), up = t.ok;
    linkNum.className = 'num ' + (up ? 'ok' : 'bad');
    linkNum.textContent = up ? 'LINK UP' : 'NO LINK';
    linkNote.textContent = up ? `${t.L.label} link, ${t.st.dB} dB.` : `${t.L.label}: ${t.st.status.toLowerCase()}. See the Controls page.`;
    send.disabled = !up || transferring(); paintOrders();
    send.textContent = transferring() ? 'Transmitting…' : 'Transmit report';
    if (views[tab]) views[tab][1].update();
  }
  // a message can arrive while the station is open
  const onMsg = () => render();
  const onX = () => { mountBar(); render(); update(); };
  document.addEventListener('comms-message', onMsg); document.addEventListener('xfer-change', onX);
  mountBar(); render(); update();
  return { update, destroy() { lv.destroy(); cv.destroy(); nv.destroy(); document.removeEventListener('comms-message', onMsg); document.removeEventListener('xfer-change', onX); if (reading) { reading.back.remove(); reading = null; } } };
}
