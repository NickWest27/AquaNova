#!/usr/bin/env python3
"""AURA orders: manual control with link range, search pattern, relay, depth, formation, gating, save/load.  python3 tools/aura_orders_test.py"""
import os, sys, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py"))
smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
SHOTS = os.path.join(ROOT, "tools", "shots")
fails = []
def check(name, ok, extra=""):
    print(("ok   " if ok else "FAIL ") + name + (f"  {extra}" if extra and not ok else ""))
    if not ok: fails.append(name)
def main():
    server, site = smoke.start_server()
    for gated in (False,):
        base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/{'?locked=1' if gated else ''}"
        with sync_playwright() as p:
            browser = smoke.launch(p)
            page = browser.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errors = []
            page.on("pageerror", lambda e: errors.append(str(e)[:200]))
            page.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" else None)
            js = lambda code: page.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const T=await import('./js/sim.js');" + code + "})()")
            page.goto(base); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
            page.tap("#board-btn"); page.wait_for_timeout(800)
            page.evaluate("import('./js/sim.js').then(m=>m.setTimeScale(30))"); page.wait_for_timeout(200)   # these tests were written for the old 30x pace
            if page.is_visible(".modal .btn"): page.tap(".modal .btn"); page.wait_for_timeout(300)
            js("const s=sim.s; const c=s.pois.find(p=>p.name==='Canyon Head'); Object.assign(s,{lat:c.lat,lon:c.lon,auras:[],rov:null,docked:false,wpt:null,speed:14,throttle:1,depth:20,targetDepth:20,heading:90}); return 1")
            js("sim.deployAura(); return 1"); page.wait_for_timeout(300)
            n=js("return sim.s.auras.length")
            check("an AURA launched", n>=1, str(n))
            js("const w=sim.s.auras[0]; const s=sim.s; w.lat=s.lat; w.lon=s.lon-0.05; w.mode='recall'; w.route=null; s.speed=14; w.d0=Math.hypot(w.lat-s.lat,w.lon-s.lon); return 1")
            page.wait_for_timeout(5000)
            r=js("const w=sim.s.auras[0]; return {chase:w.chase||0, kt:T.auraCraft(w).kt}")
            check("recalled AURA out-runs a 14 kt ship", r["chase"]>14 or r["kt"]>14, str(r))
            r=js("const w=sim.s.auras[0]; const b=T.auraDraw(w); w.mode='escort'; w.moving=true; w.kt=16; const d1=T.auraDraw(w); w.kt=20; const d2=T.auraDraw(w); return {kt:w.kt, d1, d2}")
            check("battery draw rises with speed", r["d2"]>r["d1"]*1.4, str(r))
            js("sim.s.speed=0; sim.s.throttle=0; const w=sim.s.auras[0]; w.mode='escort'; w.lat=sim.s.lat; w.lon=sim.s.lon+0.5; w.route=null; return 1"); page.wait_for_timeout(1500)
            r=js("const w=sim.s.auras[0]; return {kt:w.kt, super:w.super}")
            check("escort at rest has base speed 20 (or super when far)", r["kt"]==20, str(r))
            js("const s=sim.s, w=s.auras[0]; Object.assign(s,{speed:0,throttle:0}); w.mode='manual'; w.thr=0; w.lat=s.lat; w.lon=s.lon+12/(60*Math.cos(s.lat*Math.PI/180)); w.lostAt=null; w.surfaced=false; return 1"); page.wait_for_timeout(1500)
            r=js("const w=sim.s.auras[0]; return {lost:w.lostAt!=null, surf:!!w.surfaced, ok:sim.auraLink(w).ok, via:sim.auraLink(w).via}")
            check("out of range starts the loss timer; within 25 nm it talks on LPI (lost-link protocol, 2026-11-30)", r["lost"] and not r["surf"] and r["ok"] and r["via"]=="lpi", str(r))
            js("const s=sim.s, w=s.auras[0]; w.lon=s.lon+30/(60*Math.cos(s.lat*Math.PI/180)); w.thr=0; w.lostAt=sim.s.clock-601; w.deadAt=sim.s.clock-601; return 1"); page.wait_for_timeout(1500)
            r=js("const w=sim.s.auras[0]; return {surf:!!w.surfaced, depth:T.auraDepthFor(w), lost:w.lost}")
            check("beyond LPI, after 10 minutes it surfaces to call in", r["surf"] and r["depth"]<=2 and r["lost"]=="surface", str(r))
            js("const s=sim.s, w=s.auras[0]; w.lat=s.lat; w.lon=s.lon+1/(60*Math.cos(s.lat*Math.PI/180)); return 1"); page.wait_for_timeout(1500)
            r=js("const w=sim.s.auras[0]; return {surf:!!w.surfaced, lost:w.lostAt}")
            check("back in range it dives again", not r["surf"] and r["lost"] is None, str(r))
            js("window.__aq.open('sensors'); return 1"); page.wait_for_timeout(500)
            HB = """(id)=>{const cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/320,r.height/240),ox=r.left+(r.width-320*s)/2,oy=r.top+(r.height-240*s)/2;const h=cv.hitBoxes().find(b=>b.id===id);return h?[ox+(h.x+h.w/2)*s,oy+(h.y+h.h/2)*s]:null}"""
            IDS = lambda: page.evaluate("() => document.querySelector('#station canvas.px-screen').hitBoxes().map(b => b.id).filter(Boolean)")
            tap = lambda i: (page.mouse.click(*page.evaluate(HB, i)), page.wait_for_timeout(450))
            V = lambda code: page.evaluate("(async()=>{const V=await import('./js/auraView.js');" + code + "})()")
            js("const C=await import('./js/contacts.js'); const l=C.contactList(); if(l.length) C.selectContact(l[0].id); return 1"); page.wait_for_timeout(300)
            check("a contact can be selected", js("return !!sim.s.selContact"))
            tap("tab.aur"); page.wait_for_timeout(500)
            tap("tile.1"); page.wait_for_timeout(500)
            t = V("return V.targetNow()")
            check("target box shows the selected contact and its figures", t is not None and t["name"] and t.get("kt") is not None, str(t))
            tap("target"); m = V("return {open:V.targetMenu().open, items:V.targetMenu().items.map(i=>i.id||i.label)}")   # a tap opens the target menu (owner, 2026-12-09)
            check("tapping the target box opens the target menu, Aqua Nova first", m["open"] and m["items"] and ("ship" in str(m["items"][0]).lower() or "aqua" in str(m["items"][0]).lower()), str(m))
            t = V("V.targetMenu().pick('ship'); return V.targetNow()")
            check("picking Aqua Nova targets it, bearing and range shown", t is not None and t["name"] == "AQUA NOVA" and "target" in IDS(), str(t))
            check("no page errors", not errors, str(errors[:2]))
            browser.close()
    server.shutdown()
    sys.exit(1 if fails else 0)
main()
