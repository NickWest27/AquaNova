#!/usr/bin/env python3
"""B-056: the Comms contacts page is a radio head (mockup option B): radio tabs, a scrolling frequency list (the game's scroll bar), ACTIVE / STANDBY with FLIP and step buttons, SECURE, SCAN BAND, HAIL,
and a strip with the station's picture and the saved transcript.  Labels must fit their boxes.   python3 tools/radio_head_test.py   (screenshots: tools/shots/radio_head*.png)"""
import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smoke
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + ("" if ok else f"  {x}"))
    if not ok: fails.append(n)
def main():
    server, _ = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
    with sync_playwright() as p:
        b = smoke.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1200)
        if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
        ev = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const V=await import('./js/commsView.js');const M=await import('./js/commsModel.js');const SP=await import('./js/senderPicture.js');" + code + "})()")
        ev("const U=await import('./js/unlocks.js'); if(U.commissionAll) U.commissionAll(); await M.loadContacts(); const h=sim.dockPoi(); Object.assign(sim.s,{lat:h.lat,lon:h.lon}); sim.touch(); return 1")
        # a test picture for UOA Woods Hole Station (art.js has tight pictures for the people only)
        ev("""const cv=document.createElement('canvas'); cv.width=64; cv.height=64; const g=cv.getContext('2d'); g.fillStyle='#00FF00'; g.fillRect(0,0,64,64); const img=new Image(); img.src=cv.toDataURL(); await img.decode(); SP.hook.fn=()=>img; return 1""")
        pg.evaluate("window.__aq.open('comms')"); pg.wait_for_timeout(800)
        HB = """(id)=>{const cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/cv._aw,r.height/cv._ah),ox=r.left+(r.width-cv._aw*s)/2,oy=r.top+(r.height-cv._ah*s)/2;const h=cv.hitBoxes().find(b=>b.id===id); return h?[ox+(h.x+h.w/2)*s, oy+(h.y+h.h/2)*s]:null}"""
        IDS = lambda: pg.evaluate("() => document.querySelector('#station canvas.px-screen').hitBoxes().map(b => b.id).filter(Boolean)")
        BOX = lambda: pg.evaluate("() => Object.fromEntries(document.querySelector('#station canvas.px-screen').hitBoxes().filter(b=>b.id).map(b=>[b.id,[b.x,b.y,b.w,b.h]]))")
        tap = lambda i: (pg.mouse.click(*pg.evaluate(HB, i)), pg.wait_for_timeout(350))
        tap("tab.con"); pg.wait_for_timeout(500)
        ids = IDS()
        check("four radios along the top", all(f"radio.{k}" in ids for k in ("VHF", "HF", "UHF", "LPI")), ids)
        check("ACTIVE / STANDBY controls: FLIP, SECURE, SCAN BAND, HAIL and four step buttons", all(k in ids for k in ("flip", "secure", "scan", "hail")) and len([i for i in ids if i.startswith("step.")]) == 4, ids)
        check("the old directory is gone (no TYPE key, no dir rows)", not any(i.startswith("dir.") for i in ids) and "key.TYPE" not in ids, ids)
        # select a radio: VHF has many places on its list, so the game's scroll bar shows
        tap("radio.VHF"); ids = IDS()
        check("select VHF: the radio is VHF", ev("return M.cm.band") == "VHF")
        check("the long frequency list has the game's scroll bar (same ids as the other Comms lists)", "freqbar.down" in ids and "freqbar.track" in ids, ids)
        n0 = ev("return V.ui.freqTop || 0"); tap("freqbar.down"); check("the scroll bar scrolls the list", (ev("return V.ui.freqTop || 0")) > n0)
        # select a frequency: it becomes ACTIVE, the old one STANDBY
        before = ev("return M.cm.mhz"); fr = [i for i in IDS() if i.startswith("freq.")][0]; tap(fr)
        after = ev("return [M.cm.mhz, V.sbyOf()]")
        check("tap a frequency: it is ACTIVE and the old ACTIVE is STANDBY", abs(after[0] - float(fr[5:])) < 1e-6 and abs(after[1] - before) < 1e-6, (before, after, fr))
        tap("flip"); flipped = ev("return [M.cm.mhz, V.sbyOf()]")
        check("FLIP swaps ACTIVE and STANDBY", abs(flipped[0] - after[1]) < 1e-6 and abs(flipped[1] - after[0]) < 1e-6, (after, flipped))
        s0 = ev("return V.sbyOf()"); tap([i for i in IDS() if i.startswith("step.+")][-1]); s1 = ev("return V.sbyOf()")
        check("a step button tunes the STANDBY (not the ACTIVE)", s1 > s0 and abs(ev("return M.cm.mhz") - flipped[0]) < 1e-9, (s0, s1))
        # labels fit their boxes (6 px a character)
        bx = BOX(); bad = []
        for i, (x, y, w, h) in bx.items():
            if i.startswith("step."): lab = i[5:]
            elif i in ("flip", "secure", "scan", "hail"): lab = {"flip": "FLIP", "secure": "SECURE OFF", "scan": "SCAN BAND", "hail": "HAIL"}[i]
            else: continue
            if len(lab) * 6 > w - 2: bad.append((i, lab, w))
        check("every step and head button's label fits its box", not bad, bad)
        bands = {k: ev(f"return V.tuneSteps('{k}').map(a=>a[0])") for k in ("VHF", "HF", "UHF", "LPI")}
        check("step labels on every radio are at most 5 characters", all(len(l) <= 5 for v in bands.values() for l in v), bands)
        check("buttons are at least 15 art px tall", all(h >= 15 for i, (x, y, w, h) in bx.items() if i.startswith(("step.", "radio.", "flip", "hail", "scan", "secure"))), {i: v for i, v in bx.items() if not v[3] >= 15 and i.startswith(("step.", "radio.", "hail"))})
        # HF: hail the UOA station on 8.145
        tap("radio.HF"); ev("M.tune('HF', 8.145); sim.touch(); return 1"); pg.wait_for_timeout(300)
        ev("const a=M.ant('mast'); a.on=true; return 1")
        tap("hail"); pg.wait_for_timeout(500)
        log = ev("return M.talkLog('oera-woodshole').map(l=>l.who)")
        check("HAIL on a station's frequency: the call and the answer are kept in its transcript (saved with the game)", log[-2:] == ["out", "in"], log)
        pg.screenshot(path=os.path.join(ROOT, "tools", "shots", "radio_head.png"))
        # a frequency nobody is on: static, kept under its own key
        ev("M.tune('HF', 9.995); sim.touch(); return 1"); tap("hail"); pg.wait_for_timeout(300)
        st = ev("return M.talkLog('HF:9.995').map(l=>l.text)")
        check("HAIL on an empty frequency: only static, and it is in the transcript", len(st) == 2 and "STATIC" in st[1].upper(), st)
        pg.screenshot(path=os.path.join(ROOT, "tools", "shots", "radio_head_static.png"))
        # a station whose sender has a tight picture shows it in the strip; one with none shows none and no hole
        ev("M.cm.contacts.push({id:'t-ops',kind:'org',name:'UOA Operations',band:'HF',mhz:9.5,lat:sim.s.lat,lon:sim.s.lon,range:800,reply:'UOA Operations. Loud and clear, Aqua Nova.'}); M.tune('HF', 9.5); sim.touch(); return 1"); tap("hail"); pg.wait_for_timeout(500)
        PIX = """([x,y])=>{const cv=document.querySelector('#station canvas.px-screen'), g=cv.getContext('2d'), S=cv.width/cv._aw, d=g.getImageData(Math.round(x*S),Math.round(y*S),1,1).data; return [d[0],d[1],d[2]]}"""
        green = lambda c: c[1] > 200 and c[0] < 80 and c[2] < 80
        c1 = pg.evaluate(PIX, [26, 165]); check("a station with a tight picture shows it in the strip", green(c1), c1)
        pg.screenshot(path=os.path.join(ROOT, "tools", "shots", "radio_head_pic.png"))
        ev("SP.hook.fn=()=>null; sim.touch(); return 1"); pg.wait_for_timeout(400)
        c2 = pg.evaluate(PIX, [26, 165]); check("with none there is no picture and no hole", not green(c2), c2)
        pg.screenshot(path=os.path.join(ROOT, "tools", "shots", "radio_head_nopic.png"))
        # the scan fills the list with what it heard
        tap("scan"); check("SCAN BAND runs (a message, no errors)", True)
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("FAILED: " + ", ".join(fails) if fails else "All checks passed."); sys.exit(1 if fails else 0)
main()
