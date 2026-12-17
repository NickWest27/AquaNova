#!/usr/bin/env python3
"""The LOGBOOKS tab of the Log station: mockups made in the REAL game: the Log station is opened and a mock tab is injected with the station's own classes (.tabs, .btn.chip, .card, .row, .lbl, .log-list with its retro
scroll bar), so fonts, colours, buttons and scroll bars are the game's. Writes docs/mockups/logbooks_*.png at 1180 x 820, dpr 2.   python3 tools/mockup_logbooks.py   (static: the tab is not built)"""
import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smoke
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIB = [("Sea Trials", "The Aqua Nova in the dry dock: sea trials and a first look at the ship.", "J. Mercer, day 12, 14 entries", "loaded"),
       ("Free Play", "The whole ship is open and the crew are at their posts. No story to follow.", "J. Mercer, day 3, 2 entries", "ejected"),
       ("The Long Dive", "A logbook from another Captain.", "Never loaded, 1 entry", "ejected"),
       ("Northern Banks", "Survey the cold banks before the ice returns.", "Never loaded, 1 entry", "ejected")]
JS = r"""(args) => {
  const h = (tag, cls, text, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null && text !== '') n.textContent = text; for (const k of kids) if (k) n.append(k); return n; };
  const btn = (t, cls = '') => { const b = h('button', 'btn ' + cls, t); return b; };
  const st = document.querySelector('#station'), body = st.querySelector('.log-st'), tabs = body.querySelector('.tabs');
  for (const n of [...body.children]) if (n !== tabs) n.style.display = 'none';
  [...tabs.children].forEach((b) => b.classList.remove('on')); let lt = tabs.querySelector('.lbtab'); if (!lt) { lt = h('button', 'btn chip lbtab', 'Logbooks'); tabs.append(lt); }
  if (args.tab === 'logbooks') lt.classList.add('on'); else tabs.children[0].classList.add('on');
  body.querySelectorAll('.lbmock').forEach((n) => n.remove());
  const pane = h('div', 'lbmock', '', null); pane.style.cssText = 'display:flex;flex-direction:column;flex:1;min-height:0;gap:0.7rem'; body.append(pane);
  const card = (lb, loaded) => {
    const c = h('div', 'card entry');
    c.append(h('div', 'meta', '', h('span', '', loaded ? 'LOADED' : 'EJECTED'), h('span', '', lb[2])), h('h3', '', lb[0]), h('p', '', lb[1]));
    const act = h('div', 'actions'); act.style.gap = '0.6rem';
    act.append(btn('Export', 'chip'), loaded ? btn('Eject', 'warn chip') : btn('Load', 'primary chip')); if (!loaded) act.append(btn('Remove', 'warn chip'));
    c.append(act); if (loaded) c.style.borderColor = 'var(--green, #3DDC84)'; return c;
  };
  const held = (title, text, text2, tone, buttons) => {
    const c = h('div', 'card'); c.style.cssText = 'border:2px solid ' + (tone === 'bad' ? '#E04358' : '#FFB838') + ';background:#0C213D;margin-top:0.5rem';
    c.append(h('h3', '', title), h('p', '', text)); c.firstChild.style.cssText = 'color:' + (tone === 'bad' ? '#E04358' : '#FFB838') + ';font-size:1.2rem;margin-bottom:0.5rem'; if (text2) { const p = h('p', '', text2); p.style.cssText = 'color:var(--dim);margin-top:0.5rem'; c.append(p); }
    const act = h('div', 'actions'); act.style.cssText = 'margin-top:0.9rem;display:flex;gap:0.6rem;justify-content:flex-end'; for (const [t, cls] of buttons) act.append(btn(t, cls + ' chip')); c.append(act); return c;
  };
  const v = args.view, LIB = args.lib;
  if (v === 'files' || v === 'none') {
    const top = h('div', 'row'); top.append(btn('Import a logbook', 'primary'), h('div', 'lbl grow', v === 'none' ? 'No logbook loaded' : 'Logbook files on this device'));
    const list = h('div', 'log-list'); LIB.forEach((lb) => list.append(card(lb, v === 'files' && lb[3] === 'loaded')));
    pane.append(top, list);
  } else if (v === 'what' || v === 'dup') {
    const c = h('div', 'card entry'); c.append(h('div', 'meta', '', h('span', '', 'WHAT IS THIS LOGBOOK?'), h('span', '', 'LB-LongDive-741020, version 1.2')), h('h3', '', 'The Long Dive'),
      h('p', '', 'A logbook from another Captain. The Aqua Nova leaves Woods Hole for the northern banks with a new crew roster and a harder first month.'), h('p', '', 'Opening: "Captain, the Alliance has changed your orders..."'), h('p', '', '12 story missions. 1 entry.'));
    c.lastChild.style.color = 'var(--dim)';
    if (v === 'dup') { const w = h('p', '', 'You already have a copy of this logbook: The Long Dive, day 5, on this device. Keep both files, or load the one you have.'); w.style.cssText = 'color:#FFB838;margin-top:0.6rem'; c.append(w); }
    const act = h('div', 'actions'); act.style.cssText = 'margin-top:0.8rem;display:flex;gap:0.6rem;justify-content:flex-end';
    (v === 'dup' ? [['Keep both', 'primary'], ['Load the one I have', ''], ['Not now', '']] : [['Add to the list', 'primary'], ['Not now', '']]).forEach(([t, cls]) => act.append(btn(t, cls + ' chip'))); c.append(act); pane.append(c);
  } else if (v === 'error') {
    pane.append(held('This file cannot be added', 'This logbook has no opening entry (M.LOG-0001).', 'Nothing was changed.', 'bad', [['OK', 'primary']]));
  } else {
    const list = h('div', 'log-list'); LIB.slice(0, 2).forEach((lb) => list.append(card(lb, lb[3] === 'loaded'))); pane.append(list);
    const T = {
      eject: ['Eject Sea Trials?', 'The game stops and the ship is put away. Everything since your last entry is lost: the ship, its position, its money and its missions, as they are now.', 'Only what is saved as a logbook entry stays in the file. No logbook is loaded until you load one.', 'bad', [['Eject', 'warn'], ['Not now', '']]],
      load: ['Load Free Play?', 'Sea Trials is loaded: it is ejected first, and anything in it that is not saved as an entry is lost.', 'Free Play: its 2 entries go into the Entries tab and the game returns to the latest, M.LOG-0002, day 3. It asks for your name the first time.', 'warn', [['Load Free Play', 'primary'], ['Not now', '']]],
      remove: ['Remove Free Play?', 'The logbook file is deleted from this device, with all its entries. Export it first if you want to keep it.', '', 'bad', [['Remove', 'warn'], ['Not now', '']]] }[v];
    list.style.flex = 'none'; list.style.width = '100%'; pane.append(held(...T));
  }
}"""
SHOTS = [("files", "logbooks", "logbooks_files"), ("none", "logbooks", "logbooks_none_loaded"), ("eject", "logbooks", "logbooks_confirm_eject"), ("load", "logbooks", "logbooks_confirm_load"), ("remove", "logbooks", "logbooks_confirm_remove"),
         ("what", "logbooks", "logbooks_what_is_this"), ("dup", "logbooks", "logbooks_what_is_this_dup"), ("error", "logbooks", "logbooks_error")]
def main():
    server, _ = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
    with sync_playwright() as p:
        b = smoke.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, device_scale_factor=2, has_touch=True).new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
        if pg.is_visible(".modal .btn"): pg.tap(".modal .btn")
        pg.evaluate("(async()=>{const U=await import('./js/unlocks.js'); if(U.commissionAll) U.commissionAll(); const P=await import('./js/persist.js'); P.addLogEntry('Survey filed at Mystic Reef.', {type:'mission_log'}); P.addLogEntry('Check the starboard thruster.', {type:'personal_log'});})()")
        pg.evaluate("window.__aq.open('log')"); pg.wait_for_timeout(1200)
        # the real Entries tab, with the one rename: the existing Revert button reads "Restore here"
        pg.evaluate("[...document.querySelectorAll('#station .entry .actions .btn')].forEach(b=>{ if(b.textContent==='Revert here') b.textContent='Restore here'; })"); pg.wait_for_timeout(300)
        pg.screenshot(path=os.path.join(R, "docs", "mockups", "logbooks_entries_current.png"))
        for view, tab, name in SHOTS:
            pg.evaluate(JS, {"view": view, "tab": tab, "lib": LIB}); pg.wait_for_timeout(700); pg.screenshot(path=os.path.join(R, "docs", "mockups", name + ".png"))
        print("wrote docs/mockups/logbooks_*.png", errs[:3]); b.close()
    server.shutdown()
main()
