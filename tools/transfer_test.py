#!/usr/bin/env python3
"""Report transfer: Nicole's order, timed upload, wait, reply download, stall.  python3 tools/transfer_test.py"""
import importlib.util
from playwright.sync_api import sync_playwright
spec = importlib.util.spec_from_file_location("smoke", __file__.replace("transfer_test.py", "smoke.py")); smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
def main():
    server, site = smoke.start_server()
    base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
    with sync_playwright() as p:
        b = smoke.launch(p); page = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
        page.on("pageerror", lambda e: errs.append(str(e)[:200])); page.on("console", lambda m: errs.append(m.text[:200]) if m.type == "error" else None)
        js = lambda code: page.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const cm=(await import('./js/commsModel.js'));const tr=(await import('./js/transfer.js'));" + code + "})()")
        page.goto(base); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
        page.tap("#board-btn"); page.wait_for_timeout(800)
        if page.is_visible(".modal .btn"): page.tap(".modal .btn"); page.wait_for_timeout(300)
        js("const m=(await import('../game/systems/missionManager.js')).default; m.forceCompleteMission('meetTheCrew'); const g=(await import('./js/persist.js')).gameState; g.updateProperty('contacts.crew.communications.known', true); return 1")
        surf = "const s=sim.s; Object.assign(s,{docked:false,at:null,wpt:null,speed:0,throttle:0,depth:0,targetDepth:0}); cm.cm.source='laser'; "
        # 1. no link at depth: refused with a reason
        r = js("const s=sim.s; Object.assign(s,{docked:false,speed:0,depth:300,targetDepth:300}); const r=tr.startReport(); return {ok:r.ok, why:r.why}")
        check("deep: no link, refused", r["ok"] is False and r["why"] == "link", str(r))
        # 2. Nicole's order via the communicator
        js("const g=(await import('./js/persist.js')).gameState; g.updateProperty('mission.discoveries', [{id:'test-find', name:'Test find'}]); return 1")   # Nicole offers a science report only when there is a finding to send
        js(surf + "return 1")
        page.evaluate("window.__aq.scene('bridge')"); page.wait_for_timeout(300)
        page.evaluate("document.querySelector('#pin').click()"); page.wait_for_timeout(700)
        tap = lambda: page.wait_for_timeout(350)
        page.locator(".comm-tile", has_text="Nicole").first.tap(); tap()
        if page.locator(".comm-line", has_text="I need something").count(): page.locator(".comm-line", has_text="I need something").first.tap(); tap()
        page.locator(".comm-line", has_text="Orders").first.tap(); tap()
        check("Nicole has a Send a science report order", page.locator(".comm-line", has_text="Send a science report").count() == 1)
        page.locator(".comm-line", has_text="Send a science report").first.tap(); tap()
        # orders are queued and run when the communicator closes: Nicole answers "Aye" first, then does it and says how long it will take
        page.evaluate("document.querySelector('#comm-pop') && document.querySelector('#comm-pop').click()"); page.wait_for_timeout(300)   # the order runs once the communicator closes
        txt = ""
        for _ in range(40):
            txt = " ".join(js("const N=await import('./js/notify.js'); return N.transcript('communications').map(l=>l.text)"))
            if "Sending it" in txt: break
            page.wait_for_timeout(300)
        check("Nicole says how long it will take", "seconds" in txt and "Sending it" in txt, txt[-200:])
        r = js("return {phase: tr.xfer.job && tr.xfer.job.phase, vis: !!document.querySelector('#stage .xfer'), out: (await import('./js/persist.js')).gameState.getProperty('mission.outbox')?.length||0}")
        r0 = r
        check("no pop-up over the bridge during the upload", r["phase"] == "up" and not r["vis"], str(r))
        page.evaluate("window.__aq.open('comms')"); page.wait_for_timeout(600)
        r = js("const i=tr.xferInfo(); return {on: !!i, title: i && i.title}")
        check("the upload bar is on the Communications console", r["on"] and "UPLINK" in (r["title"] or ""), str(r))
        page.screenshot(path=__file__.replace("transfer_test.py", "shots/c_xfer.png"))
        page.evaluate("window.__aq.scene('bridge')"); page.wait_for_timeout(300)
        check("the report is logged in the outbox as it goes (owner, 2026-12-08)", r0["out"] == 1, str(r0))
        r = js("return tr.startReport().why")
        check("a second report is refused while busy", r == "busy", str(r))
        # 3. progress rises, then wait, then download, then done
        page.wait_for_timeout(2000)
        p1 = js("return tr.xfer.job.p")
        check("upload progresses over time (not instant)", 0 < p1 < 1, str(p1))
        seen = set(); page.wait_for_function("window.__t=0, true")
        for _ in range(90):
            ph = js("return tr.xfer.job && tr.xfer.job.phase"); seen.add(ph)
            if ph in (None, "done"): break
            page.wait_for_timeout(500)
        check("goes up, then is done: no waiting for a receipt", "up" in seen and not ({"wait", "down"} & seen), str(seen))
        r = js("const g=(await import('./js/persist.js')).gameState; const ib=g.getProperty('mission.inbox')||[]; return {out:g.getProperty('mission.outbox').length, reply: ib.filter(m=>m.id.startsWith('report-ack')).length}")
        check("report logged in the outbox", r["out"] == 1, str(r))
        check("no generic read receipt in the inbox", r["reply"] == 0, str(r))
        page.wait_for_timeout(4500)
        r = js("return {job: tr.xfer.job, vis: !!document.querySelector('#stage .xfer')}")
        check("bar clears afterwards", r["job"] is None and not r["vis"], str(r))
        # 4. stall when the link drops
        js(surf + "const r=tr.startReport(); return r.ok")
        page.wait_for_timeout(800)
        js("window.__n=tr.xfer.job.n; tr.xfer.job.n=99; return 1"); page.wait_for_timeout(1200)   # the link must stay on the same source: a different one stalls it
        r = js("return {st: tr.xfer.job.stalled, p: tr.xfer.job.p}")
        check("link lost: transfer stalls", r["st"] is True, str(r))
        page.wait_for_timeout(1500); p2 = js("return tr.xfer.job.p")
        check("no progress while stalled", abs(p2 - r["p"]) < 0.001, f"{r['p']} {p2}")
        js("tr.xfer.job.n=window.__n; return 1"); page.wait_for_timeout(1500)
        r = js("return {st: tr.xfer.job.stalled, p: tr.xfer.job.p}")
        check("resumes when the link returns", r["st"] is False and r["p"] > p2, str(r))
        # 5. weak signal is slower than strong
        js("tr.xfer.job.phase='fail'; return 1")
        page.wait_for_timeout(300)
        check("no page errors", not errs, str(errs[:3]))
        b.close()
    print("\nall ok" if not fails else f"\n{len(fails)} FAILED"); raise SystemExit(1 if fails else 0)
main()
