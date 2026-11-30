#!/usr/bin/env python3
"""Saves in IndexedDB (owner, 2026-11-29): the bookshelf is written to IndexedDB, an old localStorage bookshelf is moved over once,
the latest checkpoint is mirrored in localStorage and wins when newer, a restart is written before the reload, and docking
(resupply) makes an autosave.   python3 tools/save_store_test.py"""
import importlib.util, sys, json
from playwright.sync_api import sync_playwright
spec = importlib.util.spec_from_file_location("smoke", __file__.replace("save_store_test.py", "smoke.py")); sm = importlib.util.module_from_spec(spec); spec.loader.exec_module(sm)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
IDB = "const idb=await import('../game/store.js');"
server, site = sm.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
with sync_playwright() as p:
    b = sm.launch(p); ctx = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True); pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda c: pg.evaluate("(async()=>{" + IDB + "const P=await import('./js/persist.js'); const sim=(await import('./js/sim.js')).sim;" + c + "})()")
    def board():
        pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(1200)
        if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    pg.goto(base); board()
    js("P.checkpoint(); await P.saveManager.flush(); return 1")
    r = js("const d=await idb.idbGet('bookshelf'); return {idb: !!(d && d.logbooks && d.logbooks.length), ls: localStorage.getItem('aquaNovaBookshelf') !== null, mirror: !!localStorage.getItem('aquaNovaCheckpoint')}")
    check("the bookshelf is saved in IndexedDB, not localStorage", r["idb"] and not r["ls"], r)
    check("the latest checkpoint is mirrored in localStorage", r["mirror"], r)
    # an old save in localStorage is moved over once
    old = js("const d=await idb.idbGet('bookshelf'); d.logbooks[0].oldMarker='from-localStorage'; return JSON.stringify(d)")
    js(f"await idb.idbDel('bookshelf'); localStorage.setItem('aquaNovaBookshelf', {json.dumps(old)}); localStorage.removeItem('aquaNovaCheckpoint'); return 1")
    pg.reload(); board()
    r = js("const d=await idb.idbGet('bookshelf'); return {marker: d && d.logbooks[0].oldMarker, ls: localStorage.getItem('aquaNovaBookshelf') !== null, live: P.saveManager.bookshelf[0].oldMarker}")
    check("an old localStorage save is moved to IndexedDB and the old copy cleared", r["marker"] == "from-localStorage" and r["live"] == "from-localStorage" and not r["ls"], r)
    # the mirror wins when the app was closed before IndexedDB finished (tested on the loader itself: a reload runs the exit save, which writes both)
    r = js("""const SM=P.saveManager; await SM.flush(); const d=await idb.idbGet('bookshelf'); const lb=d.logbooks.find(l=>l.id===d.activeId);
      const old=JSON.parse(JSON.stringify(lb.checkpoint)); old.timestamp=new Date(Date.now()-60000).toISOString(); old.gameSnapshot.navigation.marker='database'; lb.checkpoint=old; await idb.idbSet('bookshelf', d);
      const m=JSON.parse(JSON.stringify(old)); m.timestamp=new Date().toISOString(); m.gameSnapshot.navigation.marker='mirror';
      localStorage.setItem('aquaNovaCheckpoint', JSON.stringify({id: lb.id, revision: lb.revision||0, checkpoint: m}));
      await SM.loadBookshelf(); const a=SM.getActiveLogbook().checkpoint.gameSnapshot.navigation.marker;
      localStorage.setItem('aquaNovaCheckpoint', JSON.stringify({id: lb.id, revision: (lb.revision||0)+5, checkpoint: m}));   // from before a restart: ignored
      await SM.loadBookshelf(); const b2=SM.getActiveLogbook().checkpoint.gameSnapshot.navigation.marker;
      return {newer: a, otherRevision: b2}""")
    check("a newer mirrored checkpoint wins over the database copy", r["newer"] == "mirror", r)
    check("a mirror from before a restart is ignored", r["otherRevision"] == "database", r)
    # resupply at the pier: an autosave
    r = js("const t0=JSON.parse(localStorage.getItem('aquaNovaCheckpoint')).checkpoint.timestamp; await new Promise(r=>setTimeout(r,20)); const d=await import('./js/dock.js'); const c=sim.dockPoi(); Object.assign(sim.s,{lat:c.lat,lon:c.lon,at:c,depth:0,speed:0,throttle:0,docked:false}); d.toggleDock(); await new Promise(r=>setTimeout(r,6000)); return {docked: sim.s.docked, t0, t1: JSON.parse(localStorage.getItem('aquaNovaCheckpoint')).checkpoint.timestamp}")
    check("docking (resupply) makes an autosave", r["docked"] and r["t1"] > r["t0"], r)
    # revert to a logbook entry, and it holds after the app is closed and reopened
    r = js("""const SM=P.saveManager; Object.assign(sim.s,{docked:false,at:null,lat:40.2,lon:-70.8}); const e=P.addLogEntry('Save point A'); const id=e.logbook.entryId;
      Object.assign(sim.s,{lat:39.1,lon:-71.9}); P.addLogEntry('Save point B'); P.checkpoint(); await SM.flush();
      SM.revertToEntry(id); P.restoreSim(); return {id, lat: Math.round(sim.s.lat*10)/10}""")
    check("reverting to a logbook entry puts the ship back", r["lat"] == 40.2, r)
    pg.wait_for_timeout(300)   # a person cannot close the app faster than this after tapping Revert
    pg.reload(); board()
    r2 = js("const lb=P.saveManager.getActiveLogbook(); return {lat: Math.round(sim.s.lat*10)/10, texts: lb.entries.map(e=>e.logbook && e.logbook.content||'')}")
    check("after closing and reopening, the revert holds (later entry gone, ship where it was)", r2["lat"] == 40.2 and not any("Save point B" in t for t in r2["texts"]) and any("Save point A" in t for t in r2["texts"]), r2)
    # restart: written before the reload
    js("P.addLogEntry('A test entry'); await P.saveManager.flush(); return 1")
    n0 = js("const d=await idb.idbGet('bookshelf'); return d.logbooks.find(l=>l.id===d.activeId).entries.length")
    pg.evaluate("(async()=>{ (await import('./js/persist.js')).restartGame(); })()"); pg.wait_for_timeout(2500)
    board()
    n1 = js("const d=await idb.idbGet('bookshelf'); return d.logbooks.find(l=>l.id===d.activeId).entries.length")
    check("restart from the beginning is written before the reload", n0 > 1 and n1 == 1, (n0, n1))
    check("no page errors", not errs, str(errs))
    b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failed"); sys.exit(1 if fails else 0)
