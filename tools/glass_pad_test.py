#!/usr/bin/env python3
"""B-079 (owner): the whole game is centred in the screen (B-099: also with the bezel on and a window.innerHeight shorter than the painted area), and the title keeps a plain dark border, equal at top and bottom, where iPadOS 26 draws its glass blur.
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
    b = sm.launch(p)
    # the title and the picture on the iPad Air 11-inch (B-079)
    pg = b.new_context(viewport={"width": 1180, "height": 820}, device_scale_factor=2, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.goto(base + "?open=1"); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
    t = pg.evaluate("""(()=>{const r=e=>{const b=document.querySelector(e).getBoundingClientRect();return {l:b.left,t:b.top,w:b.width,h:b.height}};const bg=getComputedStyle(document.querySelector('.splash-bg'));return {card:r('.splash-card'),bg:r('.splash-bg'),top:parseFloat(bg.top),bottom:parseFloat(bg.bottom),vw:innerWidth,vh:innerHeight}})()""")
    check("title: the card is centred (left/right and top/bottom)", abs(t["card"]["l"] * 2 + t["card"]["w"] - t["vw"]) < 2 and abs(t["card"]["t"] * 2 + t["card"]["h"] - t["vh"]) < 2, t)
    check("title: a plain dark border at the top, the same at the bottom (28 px or the safe area)", t["top"] >= 28 and t["top"] == t["bottom"], t)
    pg.context.close()

    # B-099 (owner): the picture is centred in the whole screen with the bezel on, whatever innerHeight says, and the bezel reaches every edge (no strip at the bottom).
    # Devices: iPad Air 11-inch, and a standalone iPad whose window.innerHeight is 32 px shorter than the painted area (the owner's iPad), iPad mini, 13-inch iPad, iPhone landscape.
    SHORT = "Object.defineProperty(window, 'innerHeight', { get: () => document.documentElement.clientHeight - %d }); Object.defineProperty(window, 'outerHeight', { get: () => 0 });"
    # "screen full": the browser's window AND the fixed body are 32 px short (viewport 1180 x 788) but screen.height is the full 820 and the app is in Home Screen mode (the owner's iPad, B-099)
    cases = [("iPad Air 11 (1180 x 820, DPR 2)", 1180, 820, 2, 0), ("iPad Air 11, innerHeight 32 px short", 1180, 820, 2, 32), ("iPad Air 11, innerHeight 62 px short", 1180, 820, 2, 62),
             ("iPad Air 11, window AND body 32 px short, screen full (Home Screen app)", 1180, 788, 2, "screen820"),
             ("iPad Air 11, the owner's iPad: window 788, body 820, status bar inset 32, home bar inset 25", 1180, 788, 2, "owner"),
             ("iPad mini (1133 x 744, DPR 2)", 1133, 744, 2, 0), ("iPad 13-inch (1376 x 1032, DPR 2)", 1376, 1032, 2, 0), ("iPhone landscape (844 x 390, DPR 3)", 844, 390, 3, 0)]
    for name, w, h, dpr, short in cases:
        ctx = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=dpr, has_touch=True)
        mock = ""
        inset = 0
        if short == "owner":
            inset = 32   # the owner's Screen numbers (B-099 round 3): status bar 32 at the top, home bar 25 at the bottom (it overlays: not taken off), screen 820, window 788
            mock = "Object.defineProperty(navigator, 'standalone', { get: () => true }); Object.defineProperty(window.screen, 'width', { get: () => 1180 }); Object.defineProperty(window.screen, 'height', { get: () => 820 }); window.__safeOverride = { T: 32, R: 0, B: 25, L: 0 };"
        elif short == "screen820": mock = "Object.defineProperty(navigator, 'standalone', { get: () => true }); Object.defineProperty(window.screen, 'width', { get: () => 1180 }); Object.defineProperty(window.screen, 'height', { get: () => 820 });"
        elif short: mock = SHORT % short
        ctx.add_init_script("try { localStorage.setItem('aquaNova_bezel', 'on'); } catch (e) {}" + mock)
        pg = ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
        pg.goto(base + "?open=1"); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
        pg.tap("#board-btn"); pg.wait_for_timeout(2500)
        if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
        pg.evaluate("window.__aq.scene('bridge')"); pg.wait_for_timeout(1500)
        r = pg.evaluate("""(()=>{const b=document.querySelector('#scene-wrap').getBoundingClientRect(), z=document.getElementById('bezel'), zb=z&&z.getBoundingClientRect(), body=document.body;return {l:b.left,t:b.top,w:b.width,h:b.height,bw:body.clientWidth,bh:body.clientHeight,bez:!!z&&!z.hidden,zl:zb&&zb.left,zt:zb&&zb.top,zr:zb&&zb.right,zb:zb&&zb.bottom}})()""")
        if short in ("screen820", "owner"): h = 820
        n = max(1, int(min(w * dpr / 320, h * dpr / 240)))   # the scale rule: the biggest whole number that fits (no insets here)
        check(f"{name}: the picture is n = {n} (whole-number scale, unchanged)", abs(r["w"] - 320 * n / dpr) < 0.6 and abs(r["h"] - 240 * n / dpr) < 0.6, r)
        check(f"{name}: centred in what is visible: equal margins left/right, and top (below the status bar inset {inset}) = bottom", abs(r["l"] - (r["bw"] - r["l"] - r["w"])) < 1 and abs((r["t"] - inset) - (r["bh"] - r["t"] - r["h"])) < 1, r)
        if short == "owner": check(f"{name}: the picture starts at 66 (32 + 34), 34 below it", abs(r["t"] - 66) < 1 and abs(r["bh"] - r["t"] - r["h"] - 34) < 1, r)
        check(f"{name}: the bezel is on and reaches every edge of the screen (no strip)", r["bez"] and r["zl"] <= 0.5 and r["zt"] <= 0.5 and r["zr"] >= r["bw"] - 0.5 and r["zb"] >= r["bh"] - 0.5, r)
        if short in ("screen820", "owner"): check(f"{name}: the painted area is the whole screen (820 high), not the short window", r["bh"] == 820 and r["zb"] >= 819.5, r)
        if short in ("screen820", "owner"): check(f"{name}: the page background is the bezel colour (no strip can show)", pg.evaluate("getComputedStyle(document.body).backgroundColor") == "rgb(52, 62, 82)", pg.evaluate("getComputedStyle(document.body).backgroundColor"))
        check(f"{name}: no page errors", not errs, errs)
        ctx.close()

    # B-099: PED > Settings > Developer > Screen shows the live numbers (read-only, with Copy)
    pg = b.new_context(viewport={"width": 1180, "height": 820}, device_scale_factor=2, has_touch=True).new_page()
    pg.goto(base + "?open=1&intake=0"); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(2500)
    if pg.is_visible(".modal .btn"): pg.tap(".modal .btn"); pg.wait_for_timeout(300)
    pg.evaluate("document.querySelector('#pin').click()"); pg.wait_for_timeout(300)
    pg.evaluate("document.querySelector('#ped-btn, .ped-btn')?.click()"); pg.wait_for_timeout(900)
    pg.evaluate("[...document.querySelectorAll('#ped-pop .tabs button, #ped-pop .tab, #ped-pop button')].find(b=>/^Settings$/i.test(b.textContent.trim()))?.click()"); pg.wait_for_timeout(500)
    pg.evaluate("[...document.querySelectorAll('#ped-pop .set-tabs .btn')].find(b=>b.textContent==='Developer')?.click()"); pg.wait_for_timeout(500)
    txt = pg.evaluate("(document.querySelector('#ped-pop .dev-screen')||{}).textContent || ''")
    check("Developer > Screen: lists the window, body, visual viewport, screen, safe area and the four viewport units", all(k in txt for k in ("window inner", "body client", "visualViewport", "screen ", "safe area", "100vh", "100svh", "100lvh", "100dvh", "bezel")), txt[:300])
    pg.context.close()
    b.close()
print("FAILED: " + ", ".join(fails) if fails else "All checks passed."); raise SystemExit(1 if fails else 0)
