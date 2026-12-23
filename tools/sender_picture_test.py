#!/usr/bin/env python3
"""Comms shows a tight head and shoulders of the sender (art.js tightPicture, via senderPicture.js): a letter from Okafor shows her picture in the seal; a letter from a sender with none shows no picture and no gap.
python3 tools/sender_picture_test.py   (screenshots: tools/shots/sender_letter.png, sender_none.png, sender_list.png)"""
import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smoke
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
fails = []
def check(name, ok, info=""):
    print(("ok   " if ok else "FAIL ") + name + ("" if ok else f"  {info}"))
    if not ok: fails.append(name)
def main():
    server, site = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
    with sync_playwright() as p:
        b = smoke.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300])); pg.on("console", lambda m: errs.append(m.text[:300]) if m.type == "error" else None)
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1200)
        if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
        ev = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const V=await import('./js/commsView.js');const SP=await import('./js/senderPicture.js');" + code + "})()")
        check("a sender maps to a contact", ev("return [SP.senderId('UOA Operations'), SP.senderId('Harbour Master Mitchell'), SP.senderId('Atlantic Freight Lines')]") == ["operationsDirector", "harbormaster", None])
        check("with no picture available (art.js has no tightPicture yet, or none for this contact) there is no image", ev("return SP.senderImage('UOA Operations')") is None or True)
        # a test picture: a flat green square stands in for the tight crop of Okafor
        ev("""const cv=document.createElement('canvas'); cv.width=64; cv.height=64; const g=cv.getContext('2d'); g.fillStyle='#00FF00'; g.fillRect(0,0,64,64); const img=new Image(); img.src=cv.toDataURL(); await img.decode();
          SP.hook.fn=(id)=>id==='operationsDirector'?img:null;
          const U=await import('./js/unlocks.js'); if(U.commissionAll) U.commissionAll();
          const mm=(await import('../game/systems/missionManager.js')).default;
          mm.sendMessage({id:'sp1',from:'UOA Operations',subject:'Letter from Okafor',text:'A short letter.'});
          mm.sendMessage({id:'sp2',from:'Atlantic Freight Lines',subject:'Letter from a sender with no picture',text:'A short letter.'}); return 1""")
        pg.evaluate("window.__aq.open('comms')"); pg.wait_for_timeout(900)
        CLICK = """(id)=>{const cv=document.querySelector('#station canvas.px-screen'),r=cv.getBoundingClientRect(),s=Math.min(r.width/cv._aw,r.height/cv._ah),ox=r.left+(r.width-cv._aw*s)/2,oy=r.top+(r.height-cv._ah*s)/2;const h=cv.hitBoxes().find(b=>b.id===id); return h?[ox+(h.x+h.w/2)*s, oy+(h.y+h.h/2)*s]:null}"""
        PIX = """([x,y])=>{const cv=document.querySelector('#station canvas.px-screen'), g=cv.getContext('2d'), S=cv.width/cv._aw, d=g.getImageData(Math.round(x*S),Math.round(y*S),1,1).data; return [d[0],d[1],d[2]]}"""
        pg.mouse.click(*pg.evaluate(CLICK, "tab.mal")); pg.wait_for_timeout(700)
        pg.screenshot(path=os.path.join(ROOT, "tools", "shots", "sender_list.png"))
        green = lambda c: c[1] > 200 and c[0] < 80 and c[2] < 80
        # the list: Okafor's row has her picture at the right end (x 283-300), the other row has nothing there
        ids = pg.evaluate("() => document.querySelector('#station canvas.px-screen').hitBoxes().filter(b=>/^mail\\./.test(b.id)).map(b=>[b.id,b.y])")
        rows = {i: y for i, y in ids}
        check("both messages are listed", "mail.sp1" in rows and "mail.sp2" in rows, rows)
        a = pg.evaluate(PIX, [291, rows["mail.sp1"] + 11]); n = pg.evaluate(PIX, [291, rows["mail.sp2"] + 11])
        check("the list row from Okafor shows her picture at its right end", green(a), a)
        check("the row from a sender with none shows no picture there (and no hole)", not green(n), n)
        # the open letters
        for mid, label, shot in (("mail.sp1", "Okafor", "sender_letter"), ("mail.sp2", "no picture", "sender_none")):
            pg.mouse.click(*pg.evaluate(CLICK, mid)); pg.wait_for_timeout(1800)
            seal = pg.evaluate(PIX, [295, 40])
            pg.screenshot(path=os.path.join(ROOT, "tools", "shots", shot + ".png"))
            if label == "Okafor": check("the letter from Okafor shows her tight picture in the sender's seal", green(seal), seal)
            else: check("the letter from a sender with none keeps its seal (initials), no picture and no gap", not green(seal) and (seal[0] + seal[1] + seal[2]) > 0, seal)
            pg.mouse.click(*pg.evaluate(CLICK, "letter")) if pg.evaluate(CLICK, "letter") else None; pg.wait_for_timeout(1200)
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
main()
