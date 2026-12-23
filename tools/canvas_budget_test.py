#!/usr/bin/env python3
"""Canvas memory (owner, 2026-12-14: the game runs slow on the iPad). Every shown px-screen has a backing store of at most 4x the device pixels of its box (unless it is already at 1 backing pixel per art pixel,
which cannot go lower); every hidden px-screen holds at most 1 pixel; the bridge's canvases together stay under 40 MB.  Checked on the bridge, a station and a scene change, at dpr 2 (the iPad).
python3 tools/canvas_budget_test.py"""
import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smoke
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + ("" if ok else f"  {x}"))
    if not ok: fails.append(n)
SCAN = """()=>{const dpr=devicePixelRatio, all=[...document.querySelectorAll('canvas')];
  const px=[...document.querySelectorAll('canvas.px-screen')].map(c=>{const r=c.getBoundingClientRect(), shown=!!c.offsetParent&&r.width>0; return {w:c.width,h:c.height,aw:c._aw,ah:c._ah,box:Math.round(r.width*dpr)*Math.round(r.height*dpr),shown}});
  return {px, total: all.reduce((a,c)=>a+c.width*c.height,0)}}"""
def judge(tag, info):
    hid = [c for c in info["px"] if not c["shown"]]
    big = [c for c in info["px"] if c["shown"] and c["w"] != c["aw"] and c["w"] * c["h"] > 4 * max(1, c["box"])]
    check(f"{tag}: hidden px-screens hold at most 1 pixel", all(c["w"] * c["h"] <= 1 for c in hid), [c for c in hid if c["w"] * c["h"] > 1][:3])
    check(f"{tag}: no shown px-screen has more than 4x the device pixels of its box", not big, big[:3])
    check(f"{tag}: all canvases together are under 10 Mpx (40 MB)", info["total"] < 10e6, round(info["total"] / 1e6, 1))
def main():
    server, _ = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
    with sync_playwright() as p:
        b = smoke.launch(p); ctx = b.new_context(viewport={"width": 1180, "height": 820}, device_scale_factor=2, has_touch=True); pg = ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300])); pg.on("console", lambda m: errs.append(m.text[:300]) if m.type == "error" else None)
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.tap("#board-btn"); pg.wait_for_timeout(900)
        if pg.is_visible(".modal .btn"): pg.tap(".modal .btn")
        pg.evaluate("(async()=>{const U=await import('./js/unlocks.js'); if(U.commissionAll) U.commissionAll();})()")
        pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(2500); judge("bridge", pg.evaluate(SCAN))
        pg.screenshot(path=os.path.join(os.path.dirname(os.path.abspath(__file__)), "shots", "budget_bridge.png"))
        for tab in ("hlm", "tac", "vw"):
            pg.evaluate("(t)=>{const c=window.__aq.console(); c.select(t); if(!c.dsp) c.toggleDsp();}", tab); pg.wait_for_timeout(900); judge(f"bridge {tab}", pg.evaluate(SCAN))
        pg.evaluate("window.__aq.open('main')"); pg.wait_for_timeout(1500)
        check("the Main display station opens (a canvas, no error toast)", pg.locator("#station canvas.px-screen").count() == 1)
        judge("main display station", pg.evaluate(SCAN))
        pg.screenshot(path=os.path.join(os.path.dirname(os.path.abspath(__file__)), "shots", "budget_station.png"))
        pg.evaluate("window.__aq.open('comms')"); pg.wait_for_timeout(1500)
        check("the Comms station opens", pg.locator("#station canvas.px-screen").count() == 1)
        judge("comms station", pg.evaluate(SCAN))
        pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(1500); judge("back on the bridge", pg.evaluate(SCAN))
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("FAILED: " + ", ".join(fails) if fails else "All checks passed."); sys.exit(1 if fails else 0)
main()
