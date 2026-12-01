#!/usr/bin/env python3
"""Chief Doyle stands in Engineering and Lt. Washington in the launch bay; placed afresh (spot, pose, facing) only on entering the room or while the communicator covers it.
python3 tools/crew_sprite_test.py"""
import importlib.util, sys, os
from playwright.sync_api import sync_playwright
spec = importlib.util.spec_from_file_location("smoke", __file__.replace("crew_sprite_test.py", "smoke.py")); smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
def main():
    server, site = smoke.start_server()
    base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
    with sync_playwright() as p:
        b = smoke.launch(p); page = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
        page.on("pageerror", lambda e: errs.append(str(e)[:200] + " @ " + (e.stack or "")[:400])); page.on("response", lambda r: r.status >= 400 and errs.append(f"{r.status} {r.url}"))
        page.goto(base + "?intake=0"); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
        page.tap("#board-btn"); page.wait_for_timeout(800)
        if page.is_visible(".modal .btn"): page.tap(".modal .btn"); page.wait_for_timeout(300)
        page.evaluate("(async()=>{const m=(await import('../game/systems/missionManager.js')).default; m.forceCompleteMission('meetTheCrew');})()"); page.wait_for_timeout(300)
        for room, label, cid in (("engineering", "CHIEF DOYLE", "engineering"), ("launchbay", "LT. WASHINGTON", "security")):
            page.evaluate(f"window.__aq.scene('{room}')"); page.wait_for_timeout(700)
            spr = page.locator(f"[aria-label='{label}']")
            check(f"{label} stands in the {room}", spr.is_visible() and page.evaluate(f"document.querySelector(\"[aria-label='{label}']\").querySelector('img').naturalWidth") > 0)
            look = lambda: page.evaluate(f"(()=>{{const b=document.querySelector(\"[aria-label='{label}']\"); return b.style.cssText + b.querySelector('img').src + b.querySelector('img').className}})()")
            seen = {look()}
            for _ in range(3):   # walking in again puts them somewhere new (or in a new pose)
                page.evaluate("window.__aq.scene('walkway2')"); page.wait_for_timeout(200); page.evaluate(f"window.__aq.scene('{room}')"); page.wait_for_timeout(300); seen.add(look())
            check(f"{label} is placed afresh on entering the room", len(seen) >= 2, len(seen))
            before = look(); spr.tap(); page.wait_for_timeout(900)
            check(f"a tap on {label} opens the line to them", page.is_visible("#comm-pop"))
            check(f"{label} moves while the communicator covers the room", look() != before)
            during = look(); page.evaluate("document.querySelector('#comm-pop').click()"); page.wait_for_timeout(500)
            check(f"nothing changes as the line closes (no visible jump)", look() == during)
        # the whole figure takes taps, and the space around it does not block what is behind
        page.evaluate("window.__aq.scene('launchbay')"); page.wait_for_timeout(500)
        for pose, flip in ((1, "false"), (1, "true"), (6, "false")):   # arms crossed (wide), mirrored, kneeling at a crate
            pts = page.evaluate(f"""(async()=>{{const s=window.__crewSprites.security; s.setFor({{pose:{pose}, spot:s.spots[0], flip:{flip}}}); const img=s.querySelector('img');
              await new Promise(r=>img.complete?r():img.onload=r);
              const c=document.createElement('canvas'); c.width=img.naturalWidth; c.height=img.naturalHeight; const x=c.getContext('2d'); x.drawImage(img,0,0);
              const r=img.getBoundingClientRect(), y=Math.round(c.height*0.4); let L=-1,R=-1; for(let i=0;i<c.width;i++){{ if(x.getImageData(i,y,1,1).data[3]>40){{ if(L<0)L=i; R=i; }} }}
              const toScr=(u)=>r.left+({flip}? 1-u/c.width : u/c.width)*r.width; return {{edge:[toScr(L+4), r.top+r.height*0.4], corner:[r.left+4, r.top+4]}}; }})()""")
            page.mouse.click(*pts["edge"]); page.wait_for_timeout(700)
            check(f"a tap at the edge of the figure (pose {pose}, mirrored {flip}) opens the line", page.is_visible("#comm-pop"))
            if page.is_visible("#comm-pop"): page.evaluate("document.querySelector('#comm-pop').click()"); page.wait_for_timeout(400)
            page.evaluate("document.querySelectorAll('.hs').forEach(h=>h.style.pointerEvents='none')")   # only the sprite is tested here: a door behind it may answer in Washington's voice
            page.mouse.click(*pts["corner"]); page.wait_for_timeout(500)
            check(f"a tap on the empty corner of the picture does not open his line (it goes to what is behind; pose {pose})", not page.is_visible("#comm-pop"))
            page.evaluate("document.querySelectorAll('.hs').forEach(h=>h.style.pointerEvents='')")
            if page.is_visible("#comm-pop"): page.evaluate("document.querySelector('#comm-pop').click()"); page.wait_for_timeout(400)
            if page.is_visible("#comm-pop"): page.evaluate("document.querySelector('#comm-pop').click()"); page.wait_for_timeout(400)
            page.evaluate("document.querySelector('#station .st-head .btn') && document.querySelector('#station .st-head .btn').click()"); page.wait_for_timeout(300)
            page.evaluate("window.__aq.scene('launchbay')"); page.wait_for_timeout(300)
        # the vest (owner, 2026-11-30): on when there is security work about, off again after
        page.evaluate("window.__aq.scene('launchbay')"); page.wait_for_timeout(600)
        src = lambda: page.evaluate("window.__crewSprites.security.querySelector('img').getAttribute('src')")
        a0 = src()
        page.evaluate("(async()=>{const T=(await import('./js/traffic.js')).traffic; window.__fake=setInterval(()=>{ if(!T.active.some(a=>a.nm===8)) T.active=[...T.active, {v:{stance:'hostile',ident:true}, nm:8}]; }, 100);})()"); page.wait_for_timeout(2600)
        a1 = src()
        page.evaluate("(async()=>{clearInterval(window.__fake); const T=(await import('./js/traffic.js')).traffic; T.active=T.active.filter(a=>a.nm!==8);})()"); page.wait_for_timeout(2600)
        a2 = src()
        check("an identified hostile within 12 nm puts Washington in his vest, and out of it when it is gone", "security_vest" not in a0 and "security_vest" in a1 and "security_vest" not in a2, (a0, a1, a2))
        # Dr. Patel's walk (owner, 2026-12-01): walk frames on the way, her new pose on arrival
        page.evaluate("window.__aq.scene('science')"); page.wait_for_timeout(500)
        page.evaluate("(()=>{const s=window.__crewSprites.science; s.setFor({pose:0, spot:s.spots[0], flip:false}); s.walkTo({pose:4, spot:s.spots[3], flip:false});})()"); page.wait_for_timeout(400)
        mid = page.evaluate("({w: window.__crewSprites.science.walking(), src: window.__crewSprites.science.querySelector('img').src})")
        check("Dr. Patel walks to her next place, with the walk frames", mid["w"] and "science_walk_" in mid["src"], mid)
        page.wait_for_timeout(6000)
        end = page.evaluate("({w: window.__crewSprites.science.walking(), src: window.__crewSprites.science.querySelector('img').src})")
        check("she arrives and takes her new pose", not end["w"] and end["src"].split("/")[-1].startswith("science_4."), end)
        check("no errors", not errs, str(errs))
    server.shutdown()
    print("\nAll checks passed." if not fails else f"\n{len(fails)} failed"); sys.exit(1 if fails else 0)
main()
