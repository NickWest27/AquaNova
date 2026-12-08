#!/usr/bin/env python3
"""Comms console Links page: four links, status by antenna depth, bands, map.  python3 tools/comms_test.py"""
import os, sys, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py"))
smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
fails = []
def check(name, ok, extra=""):
    print(("ok   " if ok else "FAIL ") + name + (f"  {extra}" if extra and not ok else ""))
    if not ok: fails.append(name)
def main():
    server, site = smoke.start_server()
    base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
    with sync_playwright() as p:
        browser = smoke.launch(p)
        page = browser.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errors = []
        page.on("pageerror", lambda e: errors.append(str(e)[:200]))
        page.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" else None)
        page.goto(base); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
        page.tap("#board-btn"); page.wait_for_timeout(800)
        if page.is_visible(".modal .btn"): page.tap(".modal .btn"); page.wait_for_timeout(300)
        page.evaluate("window.__aq.open('comms')"); page.wait_for_timeout(700)
        HB = """(id)=>{const cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/320,r.height/240),ox=r.left+(r.width-320*s)/2,oy=r.top+(r.height-240*s)/2;const h=cv.hitBoxes().find(b=>b.id===id);return h?[ox+(h.x+h.w/2)*s,oy+(h.y+h.h/2)*s]:null}"""
        IDS = lambda: page.evaluate("() => document.querySelector('#station canvas.px-screen').hitBoxes().map(b => b.id).filter(Boolean)")
        tap = lambda i: (page.mouse.click(*page.evaluate(HB, i)), page.wait_for_timeout(350))
        ev = lambda code: page.evaluate("(async()=>{const V=await import('./js/commsView.js');const M=await import('./js/commsModel.js');const sim=(await import('./js/sim.js')).sim;" + code + "})()")
        tap("tab.lnk")
        ids = IDS()
        check("four link cards", all(f"link.{n}" in ids for n in (1, 2, 3, 4)) and all(f"tab.{t}" in ids for t in ("lnk", "ctl", "con", "mal")), str(ids))
        d = ev("const d=V.linkData(1); return {sig:d.sig.map(x=>x[0]), banner:d.banner[0], bands:V.bandRows().map(b=>b.id), l:d.L.label, mc:d.L.mcell, code:d.L.code}")
        for want in ["SIG STRENGTH", "FREQ RANGE"]: check("page shows " + want, want in d["sig"], str(d))
        check("page shows the link, its code and the banner", d["l"] == "SAT-COM" and d["mc"] == 2318 and d["code"] == "46-9976" and d["banner"] == "LINK ESTABLISHED", str(d))
        check("page shows the bands ELF to LASER", d["bands"][0] == "ELF" and "LASER" in d["bands"] and "UHF" in d["bands"], str(d))
        page.screenshot(path=os.path.join(ROOT, "tools", "shots", "comms_links.png"))
        tap("link.4")
        check("tap selects link 4", ev("return V.linkData().L.band") == "VLF" and ev("return V.ui.link") == 4)
        page.evaluate("(async()=>{const m=await import('./js/sim.js'); const c=m.sim.s.pois.find(p=>p.name==='Canyon Head'); Object.assign(m.sim.s,{lat:c.lat,lon:c.lon,docked:false,speed:0,throttle:0,depth:30,targetDepth:30}); m.sim.touch();})()"); [page.wait_for_timeout(500) for _ in range(40) if page.evaluate("(async()=>(await import('./js/sim.js')).sim.s.depth<29)()")]
        st = ev("return M.LINKS.map(L=>M.linkState(L).status)")
        check("link 1 has no carrier at 30 m", st[0] == "NO CARRIER", str(st))
        check("link 4 (VLF) still receives at 30 m", st[3] == "RX ONLY", str(st))
        page.screenshot(path=os.path.join(ROOT, "tools", "shots", "comms_links_deep.png"))
        # controls: at 30 m the buoy must be raised to link up
        tap("tab.ctl"); page.wait_for_timeout(300)
        check("controls page shows antennas", all(f"ant.{k}" in IDS() for k in ("mast", "buoy", "wire")) and ev("return V.antInfo('buoy').label") == "COMM BUOY" and ev("return V.antInfo('wire').label") == "VLF WIRE")
        tap("key.SOURCE")
        check("transmit disabled at 30 m", "key.TRANSMIT" not in IDS(), str(IDS()) + str(ev("return [V.reportState(), V.ui.cview, sim.s.depth]")))
        page.evaluate("(async()=>{const m=await import('./js/commsModel.js'); m.setAnt('buoy',20); m.ant('buoy').ext=20;})()"); page.wait_for_timeout(1200)
        check("transmit enabled with buoy raised", "key.TRANSMIT" in IDS(), str(ev("return V.reportState()")))
        page.evaluate("(async()=>{const m=await import('./js/commsModel.js'); m.cm.auto=false; m.cm.aim[1]=(m.linkState(m.LINKS[0]).brg+90)%360;})()"); page.wait_for_timeout(1200)
        check("misaimed dish blocks transmit", "key.TRANSMIT" not in IDS())
        page.evaluate("(async()=>{const m=await import('./js/commsModel.js'); m.cm.auto=true;})()"); page.wait_for_timeout(1200)
        check("auto track restores link", "key.TRANSMIT" in IDS())
        page.screenshot(path=os.path.join(ROOT, "tools", "shots", "comms_controls.png"))
        # contacts: tune to Woods Hole on HF, needs the mast raised
        page.evaluate("(async()=>{const m=await import('./js/sim.js'); m.sim.s.depth=0; m.sim.s.targetDepth=0;})()"); page.wait_for_timeout(1200)
        tap("tab.con"); page.wait_for_timeout(500)
        check("contacts page: four tuning heads and the transcript box", all(f"head.{b}" in IDS() for b in ("HF", "VHF", "UHF", "LPI")) and all(f"key.{b}" in IDS() for b in ("HF", "VHF", "UHF", "LPI")) and "secure" in IDS(), str(IDS()))
        tap("key.VIEW"); page.wait_for_timeout(300)
        first = [i for i in IDS() if i.startswith("dir.")][0]
        page.wait_for_timeout(1500)
        check("contacts page keeps its tap areas between ticks", first in IDS())
        tap(first)
        check("tapping a contact tunes the dial", abs(ev("return M.cm.mhz") - 8.145) < 0.001, str(ev("return M.cm.mhz")))
        tap("key.HAIL")
        check("hail answered by Woods Hole", "Woods Hole" in str(ev("return M.cm.log[0] && M.cm.log[0].name")), str(ev("return M.cm.log[0]")))
        check("the transcript has the call: the time, band, frequency and the station", any("WOODS HOLE" in l["t"] and "HF" in l["t"] for l in ev("return V.transcriptLines()")), str(ev("return V.transcriptLines()")))
        tap("head.VHF"); check("a head tap picks that band, and each head keeps its own frequency", ev("return M.cm.band") == "VHF" and abs(ev("return M.cm.mem.HF") - 8.145) < 0.001)
        tap("head.HF.up"); check("a head's arrow tunes it", ev("return M.cm.band") == "HF" and ev("return M.cm.mhz") > 8.145)
        tap("key.>"); tap("key.HAIL")
        check("off frequency gives static", "static" in ev("return V.ui.msg").lower(), ev("return V.ui.msg"))
        page.evaluate("(async()=>{const m=await import('./js/commsModel.js'); m.tune('HF',4.125);})()"); page.wait_for_timeout(200)
        tap("key.HAIL")
        check("hidden distress station stays silent until active", "static" in ev("return V.ui.msg").lower() or "faint" in ev("return V.ui.msg").lower(), ev("return V.ui.msg"))
        page.screenshot(path=os.path.join(ROOT, "tools", "shots", "comms_contacts.png"))
        check("no page errors", not errors, errors[:3])
        browser.close()
    print("\n%d failure(s)" % len(fails)); sys.exit(1 if fails else 0)
main()
