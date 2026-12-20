#!/usr/bin/env python3
"""B-079 (owner): the whole game is centred in the screen, and the title keeps a plain dark border, equal at top and bottom, where iPadOS 26 draws its glass blur.
The picture's scale n is not changed (iPad Air 11-inch, 1180 x 820 CSS at DPR 2: n = 6).  python3 tools/glass_pad_test.py"""
import importlib.util, os
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sp = importlib.util.spec_from_file_location("smoke", R + "/tools/smoke.py"); sm = importlib.util.module_from_spec(sp); sp.loader.exec_module(sm)
srv, _ = sm.start_server(); base = f"http://127.0.0.1:{srv.server_address[1]}/AquaNova/tablet/"
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {x}" if x and not ok else ""))
    if not ok: fails.append(n)
with sync_playwright() as p:
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, device_scale_factor=2, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.goto(base + "?open=1"); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
    t = pg.evaluate("""(()=>{const r=e=>{const b=document.querySelector(e).getBoundingClientRect();return {l:b.left,t:b.top,w:b.width,h:b.height}};const bg=getComputedStyle(document.querySelector('.splash-bg'));return {card:r('.splash-card'),bg:r('.splash-bg'),top:parseFloat(bg.top),bottom:parseFloat(bg.bottom),vw:innerWidth,vh:innerHeight}})()""")
    check("title: the card is centred (left/right and top/bottom)", abs(t["card"]["l"] * 2 + t["card"]["w"] - t["vw"]) < 2 and abs(t["card"]["t"] * 2 + t["card"]["h"] - t["vh"]) < 2, t)
    check("title: a plain dark border at the top, the same at the bottom (28 px or the safe area)", t["top"] >= 28 and t["top"] == t["bottom"], t)
    pg.tap("#board-btn"); pg.wait_for_timeout(2500)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    w = pg.evaluate("(()=>{const b=document.querySelector('#scene-wrap').getBoundingClientRect();return {l:b.left,t:b.top,w:b.width,h:b.height,vw:innerWidth,vh:innerHeight}})()")
    check("the picture is n = 6 (960 x 720 CSS): the scale is unchanged", w["w"] == 960 and w["h"] == 720, w)
    check("the picture is centred: equal left and right, equal top and bottom", abs(w["l"] - (w["vw"] - w["l"] - w["w"])) < 1 and abs(w["t"] - (w["vh"] - w["t"] - w["h"])) < 1, w)
    check("no page errors", not errs, errs)
    b.close()
print("FAILED: " + ", ".join(fails) if fails else "All checks passed."); raise SystemExit(1 if fails else 0)
