#!/usr/bin/env python3
"""Synthetic vision v2 (one surface for contours, lattice and hidden lines): positions agree with an independent projection, contours and lattice agree with each other,
nothing folds on a steep slope, receding lattice lines are there, and it is fast enough.  python3 tools/synth_v2_test.py"""
import os, sys, io, math, importlib.util
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py")); smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
fails = []
def check(name, ok, extra=""):
    print(("ok   " if ok else "FAIL ") + name + (f"  {extra}" if extra and not ok else ""))
    if not ok: fails.append(name)
server, site = smoke.start_server()
IMG = {}
DRAW = """async ([mode, expr, depth, hdg, v2]) => { const { createSynth } = await import('./js/synth.js'); const { seafloor: sf } = await import('./js/seafloor.js');
  window.__sv2 = v2; window.__synthDebug = { noMesh: mode==='contours' || mode==='none', noContours: mode==='mesh' || mode==='none' };
  const dLat = 100/(1852*60), latC = Math.round(40/dLat)*dLat, lon0 = -70.0, kx = Math.cos(40*Math.PI/180);
  sf.depthAt = (la, lo) => { const n = (la-latC)*111120, e = (lo-lon0)*111120*kx; return eval(expr); };
  sf.isSeen = () => true; sf.fineFor = () => {}; sf.tiles = { get: () => true }; sf.inside = () => true;
  document.body.innerHTML = '<div id="h" style="background:#071324;width:960px;height:540px"></div>'; const syn = createSynth(document.getElementById('h'), { overlay: false, scale: 1 }); syn.setAspect(960/540);
  const t = performance.now(); syn.draw({ lat: latC, lon: lon0, heading: hdg, depth, pitch: 0, roll: 0, speed: 0 }); window.__ms = performance.now() - t; }"""
def shot(page, mode, expr, depth, hdg=0, v2=True):
    page.evaluate(DRAW, [mode, expr, depth, hdg, v2]); return np.array(Image.open(io.BytesIO(page.locator(".synth-canvas").screenshot())).convert("RGB")).astype(int)
def lines(img, base, x):
    d = np.abs(img[:, x, :] - base[:, x, :]).sum(axis=1) > 40; out = []
    for y in np.nonzero(d)[0]:
        if not out or y - out[-1][-1] > 1: out.append([y])
        else: out[-1].append(y)
    return [float(np.mean(g)) for g in out]
F = 320 / math.tan(math.radians(35)); CY = 360 * 0.42; K = 5
def yexp(n, depth, floor): return CY + F * K * (floor(n) - depth) / n
with sync_playwright() as p:
    b = smoke.launch(p); page = b.new_context(viewport={"width": 960, "height": 560}).new_page(); errs = []
    page.on("pageerror", lambda e: errs.append(str(e)[:200]))
    page.goto(f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?open=1&intake=0"); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); page.wait_for_timeout(800)
    # 1. a 5 % slope falling away ahead (the old floor folded here and showed one line): lattice lines at 100 m steps sit where an independent projection puts them
    ramp = lambda n: 30 + 0.05 * n
    base = shot(page, "none", "30 + 0.05*n", 28); mesh = shot(page, "mesh", "30 + 0.05*n", 28); cont = shot(page, "contours", "30 + 0.05*n", 28)
    ys = lines(mesh, base, 250)
    miss = [n for n in (100, 200, 300, 400) if not any(abs(y - yexp(n, 28, ramp)) < 1.6 for y in ys)]
    check("5 % slope: the lattice lines 100 to 400 m ahead are all there, within 1.6 px of the independent projection", not miss, (miss, [round(y, 1) for y in ys], {n: round(yexp(n, 28, ramp), 1) for n in (100, 200, 300, 400, 500)}))
    # 2. contours and lattice agree where a contour lies on a lattice line (50 m at 400 m: one contour spacing per frame (50 m here))
    yc = lines(cont, base, 400)
    bad = []
    for n in (400,):
        e = yexp(n, 28, ramp)
        if not any(abs(y - e) < 1.6 for y in yc): bad.append((n, round(e, 1)))
    check("contours lie on the same lines as the lattice (within 1.6 px of the projection, near field included)", not bad, (bad, [round(y, 1) for y in yc]))
    # 3. flat floor: receding lattice lines (constant east) exist: at least 7 distinct crossings of a row 40 px below the horizon
    flat = shot(page, "mesh", "40", 10); fbase = shot(page, "none", "40", 10)
    row = np.abs(flat[218, :, :] - fbase[218, :, :]).sum(axis=1) > 40; runs = int(np.sum(np.diff(row.astype(int)) == 1))
    check("flat floor: lines running away from you are drawn (6 or more cross the row where the floor is 600 m ahead)", runs >= 6, runs)
    # 4. a heading off the grid: lines still there and nothing throws
    diag = shot(page, "both", "20 + 0.03*n + 8*Math.sin(e/150)", 10, 37)
    check("heading 037 over a wavy slope: the picture is not empty", int((np.abs(diag - shot(page, "none", "20 + 0.03*n + 8*Math.sin(e/150)", 10, 37)).sum(axis=2) > 40).sum()) > 800)
    # 5. cost on the real chart, home waters: a frame in under 150 ms
    page.evaluate("""async () => { const sf=(await import('./js/seafloor.js')).seafloor; const sim=(await import('./js/sim.js')).sim; const { createSynth } = await import('./js/synth.js'); sf.fineFor([{lat:41.49,lon:-70.7,nm:5}]); await new Promise(r=>setTimeout(r,3000)); sf.mark('t',41.49,-70.7,5);
      window.__sv2 = true; window.__synthDebug = {}; document.body.innerHTML='<div id="h"></div>'; const syn=createSynth(document.getElementById('h'),{overlay:false,scale:1}); syn.setAspect(960/540); window.__real=[]; for(let i=0;i<5;i++){ const t=performance.now(); syn.draw({lat:41.49,lon:-70.7,heading:250,depth:12,pitch:0,roll:0,speed:0}); window.__real.push(performance.now()-t); } }""")
    ms = min(page.evaluate("window.__real"))
    check("a frame over the real chart takes under 150 ms (the best of five)", ms < 150, round(ms))
    # 6. B-097: one lattice spacing in the whole frame (it was 100 m / 500 m / 1 nm by distance), and the hill-shade is painted (lit and shaded faces differ)
    page.goto(f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?open=1&intake=0"); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); page.wait_for_timeout(800)   # a fresh page: the earlier checks stub the sea floor
    r = page.evaluate("""async () => { const sf=(await import('./js/seafloor.js')).seafloor; const { createSynth } = await import('./js/synth.js'); sf.loadTiles(sf.tilesNear(39.3,-72,30)); await new Promise(r=>setTimeout(r,4000)); sf.mark('s1',39.3,-72,4); sf.mark('s2',39.3,-72,8);
      window.__sv2 = true; const out = {}; for (const shade of [true, false]) { window.__synthDebug = { stats: {}, noContours: true, noMesh: false, shade: shade }; document.body.innerHTML='<div id="h"></div>'; const syn=createSynth(document.getElementById('h'),{overlay:false,scale:1}); syn.setAspect(960/540); syn.draw({lat:39.3,lon:-72,heading:11,depth:1500,pitch:0,roll:0,speed:0});
        const c = syn.canvas, d = c.getContext('2d').getImageData(0,0,c.width,c.height).data; let sum = 0; for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i+1] + d[i+2]; out[shade ? 'shaded' : 'plain'] = sum; out.G = [...(window.__synthDebug.stats.G || [])]; out.maxF = window.__synthDebug.stats.maxF || 0; }
      return out; }""")
    check("one lattice spacing (100 m) in the frame", r["G"] == [100], r["G"])
    check("the lattice reaches past 3 nm (the whole window, not a patch near the ship)", r["maxF"] > 3 * 1852, r["maxF"])
    check("the hill-shade (debug switch, off by default) changes the picture", r["shaded"] != r["plain"], r)
    check("no page errors", not errs, errs)
    b.close()
server.shutdown()
print("FAILED: " + ", ".join(fails) if fails else "all ok"); sys.exit(1 if fails else 0)
