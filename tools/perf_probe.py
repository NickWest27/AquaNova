#!/usr/bin/env python3
"""Measure the bridge: main thread busy share (Chrome TaskDuration over 6 s) and canvas memory (backing pixels of every canvas, px-screens listed).  python3 tools/perf_probe.py [dpr]   (default dpr 2, the iPad)"""
import os, sys, time, json
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smoke
def probe(dpr=2, scene="bridge", secs=6):
    server, _ = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
    with sync_playwright() as p:
        b = smoke.launch(p); ctx = b.new_context(viewport={"width": 1180, "height": 820}, device_scale_factor=dpr, has_touch=True); pg = ctx.new_page()
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(900)
        if pg.is_visible(".modal .btn"): pg.tap(".modal .btn")
        pg.evaluate("(async()=>{const U=await import('./js/unlocks.js'); if(U.commissionAll) U.commissionAll();})()")
        pg.evaluate(f"window.__aq.scene('{scene}')"); pg.wait_for_timeout(3000)
        cdp = ctx.new_cdp_session(pg); cdp.send("Performance.enable")
        m0 = {m["name"]: m["value"] for m in cdp.send("Performance.getMetrics")["metrics"]}; t0 = time.time(); pg.wait_for_timeout(secs * 1000)
        m1 = {m["name"]: m["value"] for m in cdp.send("Performance.getMetrics")["metrics"]}; dt = time.time() - t0
        busy = (m1["TaskDuration"] - m0["TaskDuration"]) / dt
        parts = {k: round((m1[k + "Duration"] - m0[k + "Duration"]) / dt * 100) for k in ("Script", "Layout", "RecalcStyle")}; print("  share of the 6 s: script %(Script)s%%, layout %(Layout)s%%, style %(RecalcStyle)s%%" % parts)
        info = pg.evaluate("""()=>{const all=[...document.querySelectorAll('canvas')], px=all.filter(c=>c.classList.contains('px-screen'));
          const mp=(c)=>c.width*c.height; return {total:all.reduce((a,c)=>a+mp(c),0), n:all.length, px:px.map(c=>{const r=c.getBoundingClientRect(); return {w:c.width,h:c.height,cssW:Math.round(r.width),cssH:Math.round(r.height),shown:!!c.offsetParent,rel:!!c._released}}), dpr:devicePixelRatio}}""")
        b.close()
    server.shutdown()
    return busy, info
if __name__ == "__main__":
    dpr = float(sys.argv[1]) if len(sys.argv) > 1 else 2
    busy, info = probe(dpr)
    print(f"dpr {dpr}: main thread busy {busy*100:.0f}%; canvas backing {info['total']/1e6:.1f} Mpx = {info['total']*4/1e6:.0f} MB over {info['n']} canvases; px-screens: {len(info['px'])}")
    for c in info["px"]: print("   ", c)
