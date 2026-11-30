#!/usr/bin/env python3
"""The AURA lost-link protocol (owner, 2026-11-30): quiet ways first (LPI, then a silent run toward the ship's predicted position),
noisy ones as the fallback (surface and call, then a single ping).   python3 tools/aura_lost_test.py"""
import importlib.util, sys
from playwright.sync_api import sync_playwright
spec = importlib.util.spec_from_file_location("smoke", __file__.replace("aura_lost_test.py", "smoke.py")); sm = importlib.util.module_from_spec(spec); spec.loader.exec_module(sm)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
server, site = sm.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    js = lambda code: pg.evaluate("(async()=>{const M=await import('./js/sim.js'); const sim=M.sim; const s=sim.s; const k=Math.cos(s.lat*Math.PI/180)*60;" + code + "})()")
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    js("window.__ev=[]; sim.on((t,d)=>{ if(/^aura-(lost-step|ping|link)/.test(t)) window.__ev.push(t+':'+(d.lost||'')); if(t==='aura-comms') window.__ev.push('comms:'+d.kind+(d.via?':'+d.via:'')); }); Object.assign(s,{lat:40.0,lon:-71.0,docked:false,at:null,wpt:null,fixes:[],speed:0,throttle:0,depth:100,targetDepth:100,heading:90,targetHeading:90}); s.auras=[{n:1,lat:s.lat,lon:s.lon+12/k,mode:'escort',thr:0,target:null,busy:0,bat:100,heading:0}]; sim.step(0.1); return 1")
    r = js("const w=s.auras[0], l=sim.auraLink(w); return {lost:w.lost, via:l.via, ok:l.ok}")
    check("12 nm out (beyond the 10 nm link): it talks on LPI and keeps its order", r["lost"] == "lpi" and r["via"] == "lpi" and r["ok"], r)
    r = js("const w=s.auras[0]; w.lon=s.lon+30/k; w.route=null; sim.step(0.1); const d0=M.toward(s,w).nm; for(let i=0;i<20;i++) sim.step(1); return {lost:w.lost, ok:sim.auraLink(w).ok, d0, d1:M.toward(s,w).nm, surf:!!w.surfaced}")
    check("30 nm out, no LPI: it runs quietly toward the ship, still dived", r["lost"] == "return" and not r["ok"] and r["d1"] < r["d0"] and not r["surf"], r)
    r = js("const w=s.auras[0], kk=sim.auraSeen(w); return {known:kk.known, kn:M.toward(kk,{lat:s.lat,lon:s.lon+12/k0()}).nm, real:M.toward(s,w).nm, ev:window.__ev.slice(), order:sim.orderAura(1,'search'), recall:sim.recallAuras(), mode:w.mode}".replace("k0()","(Math.cos(s.lat*Math.PI/180)*60)"))
    check("no link: Comms reports it lost; the ship only knows its last position (12 nm out)", "comms:lost" in r["ev"] and r["known"] is False and r["kn"] < 0.5 and r["real"] > 12, r)
    check("and it cannot hear orders or a recall", r["order"] is False and r["recall"] == 0 and r["mode"] == "escort", r)
    page_txt = pg.evaluate("window.__aq.open('aura'); 1"); pg.wait_for_timeout(800)
    t = pg.inner_text("#station")
    check("the AURA page shows NO COMMS and the last known position", "NO COMMS" in t and "LAST KNOWN" in t, t[:200])
    pg.evaluate("window.__aq.close && window.__aq.close()")
    r = js("const w=s.auras[0]; w.lon=s.lon+30/k; w.lostAt=s.clock-11*60; sim.step(0.1); return {lost:w.lost, surf:!!w.surfaced, ok:sim.auraLink(w).ok}")
    check("after 10 minutes it surfaces; the ship at 100 m cannot hear the surface link", r["lost"] == "surface" and r["surf"] and not r["ok"], r)
    check("Comms: still no comms, it will be falling back to the surface", "comms:overdue-surface" in js("return window.__ev"), "")
    r = js("s.depth=5; const w=s.auras[0]; sim.step(0.1); const l=sim.auraLink(w); s.depth=100; return {via:l.via, ok:l.ok}")
    check("at periscope depth the ship hears it on the surface link", r["via"] == "surface" and r["ok"], r)
    r = js("const w=s.auras[0]; w.lostAt=s.clock-21*60; sim.step(0.1); return {lost:w.lost, surf:!!w.surfaced, ev:window.__ev.slice()}")
    check("after 20 minutes it dives and sends one ping", r["lost"] == "ping" and not r["surf"] and any(e.startswith("aura-ping") for e in r["ev"]), r)
    ev = js("sim.step(0.1); return window.__ev.slice()")   # (the periscope check above brought the link back, so Comms first reports a new loss)
    check("Comms: twenty minutes, falling back to a single ping", "comms:overdue-ping" in ev, ev)
    r = js("const n0=window.__ev.filter(e=>e.startsWith('aura-ping')).length; sim.step(0.1); sim.step(0.1); return {n0, n1:window.__ev.filter(e=>e.startsWith('aura-ping')).length}")
    check("only one ping, not a ping every step", r["n1"] == r["n0"], r)
    r = js("const w=s.auras[0]; w.lon=s.lon+3/k; sim.step(0.1); return {lost:w.lost||null, surf:!!w.surfaced, mode:w.mode, ev:window.__ev.slice(-2)}")
    r2 = js("return window.__ev.slice()")
    check("back inside the link: the protocol ends and it picks up its order", r["lost"] is None and not r["surf"] and r["mode"] == "escort", r)
    check("Comms: re-established on the control link, with the AURA's report", "comms:relinked:link" in r2, r2[-4:])
    r = js("return {known: sim.auraSeen(s.auras[0]).known}")
    check("and the map shows it where it is again", r["known"] is True, r)
    check("no page errors", not errs, errs)
    b.close()
server.shutdown()
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
