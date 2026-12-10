#!/usr/bin/env python3
"""Ocean environment for sound (tablet/js/ocean.js, data/world/ocean.json): layer depth, weather, shipping, noise.  python3 tools/ocean_test.py"""
import os, sys, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py")); smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
fails = []
def check(name, ok, extra=""):
    print(("ok   " if ok else "FAIL ") + name + (f"  {extra}" if extra and not ok else ""))
    if not ok: fails.append(name)
server, site = smoke.start_server()
with sync_playwright() as p:
    b = smoke.launch(p); page = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    page.on("pageerror", lambda e: errs.append(str(e)[:200]))
    page.goto(f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?open=1&intake=0"); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
    js = lambda code, arg=None: page.evaluate("(async()=>{const { loadOcean, makeOcean } = await import('./js/ocean.js'); const o = await loadOcean(7);" + code + "})()")
    WIN = "Date.UTC(2075,2,1)"; SUM = "Date.UTC(2075,7,25)"
    r = js(f"const w=o.layer(40,-70,{WIN}), s=o.layer(40,-70,{SUM}); return {{w, s}}")
    check("winter layer is deep (100 to 250 m), summer layer shallow (under 40 m)", 100 <= r["w"]["depth"] <= 250 and r["s"]["depth"] < 40, r)
    check("the summer layer is stronger than the winter one", r["s"]["strength"] > r["w"]["strength"] + 0.4 and r["s"]["lossDb"] > r["w"]["lossDb"], r)
    r = js(f"return {{w:o.layer(41,-70.5,{WIN},50), s:o.layer(41,-70.5,{SUM},50)}}")
    check("on a 50 m shelf: mixed to the bottom in winter, a thin layer in summer", r["w"]["depth"] <= 50 and r["s"]["depth"] <= 15.1, r)
    check("a point above the layer and one below it: the path crosses it", js(f"return o.crossesLayer(40,-70,{SUM},10,200) && !o.crossesLayer(40,-70,{SUM},5,10) && !o.crossesLayer(40,-70,{SUM},100,300)"))
    a = js("return [30,36,42,48].map(l=>o.channelAxis(l))"); check("the sound channel axis rises towards the north", a == sorted(a, reverse=True) and 1000 < a[0] < 1400, a)
    # weather over a year at one place
    r = js("""const w=[], bf=[], dg=[], rain=[]; for(let d=0;d<365;d+=1){ const s=o.seaState(40,-60,Date.UTC(2075,0,1)+d*86400000+43200000); w.push(s.windKt); bf.push(s.beaufort); dg.push(s.douglas); rain.push(s.rainMmH); }
      const mean=w.reduce((a,b)=>a+b)/w.length; const win=w.slice(0,60).concat(w.slice(335)), sum=w.slice(150,240); const m=a=>a.reduce((x,y)=>x+y)/a.length;
      return {mean, min:Math.min(...w), max:Math.max(...w), win:m(win), sum:m(sum), bf:[Math.min(...bf),Math.max(...bf)], dg:[Math.min(...dg),Math.max(...dg)], rainDays:rain.filter(x=>x>0).length, rainMax:Math.max(...rain)}""")
    check("mean wind about 11 to 19 kt, windier in winter than in summer", 11 < r["mean"] < 19 and r["win"] > r["sum"] + 3, r)
    check("calm and gales both happen (under 8 kt and over 30 kt in a year)", r["min"] < 8 and r["max"] > 30, r)
    check("rain falls on some days, not all", 15 < r["rainDays"] < 200 and r["rainMax"] <= 12, r)
    r = js("""const t=Date.UTC(2075,0,10), a=o.seaState(40,-60,t), b=o.seaState(40,-60,t), c=o.seaState(40,-59.98,t), d=o.seaState(40,-60,t+600000), e=o.seaState(40,-20,t+7*86400000), o2=await (async()=>{ const m=makeOcean(o.data, null, null, 99); return m.seaState(40,-60,t); })();
      const ms=a.windKt*0.5144; return {same:a.windKt===b.windKt, near:Math.abs(a.windKt-c.windKt), soon:Math.abs(a.windKt-d.windKt), seedDiffers:o2.windKt!==a.windKt, hs:a.waveM, a, e:e.windKt}""")
    check("the weather is deterministic and differs by seed", r["same"] and r["seedDiffers"], r)
    check("the weather is smooth: 1 nm and 10 minutes change the wind under 1 kt", r["near"] < 1 and r["soon"] < 1, r)
    # waves follow wind
    r = js("""const out=[]; for(let i=0;i<200;i++){ const s=o.seaState(36,-50,Date.UTC(2075,0,1)+i*3*86400000/7); out.push([s.windKt, s.waveM, s.douglas, s.beaufort]); } return out""")
    hi = [x for x in r if x[0] > 25]; lo = [x for x in r if x[0] < 10]
    check("waves grow with the wind (rough in gales, small in light air)", hi and lo and min(x[1] for x in hi) > max(x[1] for x in lo), [hi[:2], lo[:2]])
    # shipping and noise
    r = js("return {ny:o.shipping(40.5,-73.9), lane:o.shipping(40.0,-62.0), open:o.shipping(33,-40), azores:o.shipping(37.7,-25.6), shelf:o.shipping(41,-70,40)}")
    check("shipping: heavy at New York, a lane in between, quiet in the open ocean, all 0 to 1", r["ny"] > 0.7 and r["lane"] > r["open"] + 0.2 and r["open"] < 0.15 and all(0 <= v <= 1 for v in r.values()), r)
    r = js(f"const t=Date.UTC(2075,0,10); return {{ny:o.noiseDb(40.5,-73.9,t,100), sea:o.noiseDb(33,-40,t,100), f1:o.noiseDb(33,-40,t,1000), f10:o.noiseDb(33,-40,t,10000)}}")
    check("100 Hz noise is louder near New York than in the open ocean; noise falls with frequency; values are sane", r["ny"] > r["sea"] + 8 and r["f1"] > r["f10"] and 30 < r["f10"] < 110 and 40 < r["ny"] < 110, r)
    r = js("let calm=null, gale=null; for(let i=0;i<400 && !(calm&&gale);i++){ const t=Date.UTC(2075,0,1)+i*86400000/3, s=o.seaState(36,-50,t); if(!calm&&s.windKt<6&&s.rainMmH===0) calm=o.noiseDb(36,-50,t,1000); if(!gale&&s.windKt>30) gale=o.noiseDb(36,-50,t,1000); } return {calm,gale}")
    check("1 kHz noise is louder in a gale than in a calm", r["calm"] is not None and r["gale"] is not None and r["gale"] > r["calm"] + 6, r)
    check("no page errors", not errs, errs)
    b.close()
print("FAILED: " + ", ".join(fails) if fails else "all ok"); sys.exit(1 if fails else 0)
