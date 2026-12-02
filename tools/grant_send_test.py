#!/usr/bin/env python3
"""Grants are paid when the findings reach UOA, not when an analysis finishes (owner, 2026-12-01).   python3 tools/grant_send_test.py"""
import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smoke
fails = []
def check(name, ok, info=""):
    print(("ok   " if ok else "FAIL ") + name + ("" if ok else f"  {info}"))
    if not ok: fails.append(name)
def main():
    server, site = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
    with sync_playwright() as p:
        b = smoke.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(1500)
        if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
        js = lambda code: pg.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim; const sc=await import('./js/science.js'); const E=await import('./js/economy.js'); sim.pause(); " + code + "})()")
        r = js("const f0=E.funds(); const reef=sim.s.pois.find(p=>p.type==='reef'); const smp=sc.addSample('water', reef, 'collector'); const id=(smp&&smp.id)||sc.samples()[sc.samples().length-1].id; sc.startAnalysis(id); sim.s.clock += 3*3600; sc.tickLab(); return {f0, f1:E.funds(), pend:E.pendingGrants()}")
        check("an analysis pays nothing yet: the grant waits", r["f1"] == r["f0"] and r["pend"] > 0, r)
        r = js("const f0=E.funds(), p=E.pendingGrants(); document.dispatchEvent(new CustomEvent('report-sent')); return {f0, p, f1:E.funds(), pend:E.pendingGrants()}")
        check("sending the report pays it", r["f1"] == r["f0"] + r["p"] and r["pend"] == 0, r)
        # many payments at once: one letter (owner, 2026-12-01)
        js("const g=(await import('./js/persist.js')).gameState; window.__in0=(g.getProperty('mission.inbox')||[]).length; E.pendGrant(10000,'Research grant: water sample, A'); E.pendGrant(10000,'Research grant: rock sample, B'); document.dispatchEvent(new CustomEvent('report-sent')); E.payLetter('Contract payment: Test', 'Captain,\\n\\nUOA has paid the contract.\\n\\nUOA Finance'); return 1")
        pg.wait_for_timeout(2500)
        r = js("const g=(await import('./js/persist.js')).gameState; const q=g.getProperty('mission.incoming')||[]; const ib=g.getProperty('mission.inbox')||[]; return {now: ib.length-window.__in0, n: q.length, text: (q[0]||{msg:{}}).msg.text}")
        check("two grants and a contract payment make one letter", r["n"] == 1 and "rock sample" in (r["text"] or "") and "contract" in (r["text"] or "").lower(), r)
        check("UOA's letter is not instant (owner, 2026-12-02)", r["now"] == 0, r)
        # 20 game minutes later, near the surface, it downloads
        js("const S=(await import('./js/sim.js')).sim; Object.assign(S.s,{depth:3,targetDepth:3,docked:false}); S.s.clock += 21*60; return 1")
        for _ in range(40):
            pg.wait_for_timeout(1000)
            n = js("const g=(await import('./js/persist.js')).gameState; return (g.getProperty('mission.inbox')||[]).length - window.__in0")
            if n: break
        r = js("const g=(await import('./js/persist.js')).gameState; const ib=g.getProperty('mission.inbox')||[]; return {n: ib.length-window.__in0, q:(g.getProperty('mission.incoming')||[]).length, text:(ib[ib.length-1]||{}).text}")
        check("then it downloads into the inbox", r["n"] == 1 and r["q"] == 0 and "rock sample" in (r["text"] or ""), r)
        check("no page errors", not errs, errs[:2]); b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
main()
