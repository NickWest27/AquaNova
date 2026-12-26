#!/usr/bin/env python3
"""An active fire beats both scrubber banks while submerged; on the surface it does not (owner, 2026-12-26)."""
import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smoke
fails = []
def check(name, ok, info=""):
    print(("ok   " if ok else "FAIL ") + name, "" if ok else info)
    if not ok: fails.append(name)
def main():
    server, site = smoke.start_server()
    with sync_playwright() as p:
        b = smoke.launch(p); pg = b.new_page(); pg.goto(f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0")
        pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000); pg.click("#board-btn"); pg.wait_for_timeout(1500)
        def run(depth):
            return pg.evaluate("""async(depth)=>{const M=await import('./js/sim.js'), sim=M.sim, E=await import('./js/engineering.js'); const s=sim.s, e=E.eng();
              Object.assign(s,{docked:false,at:null,depth,targetDepth:depth,speed:0}); e.armed=false; e.co2x=0; e.fire={comp:'mid',t:0,ready:false}; M.setTimeScale(60);
              await new Promise(r=>setTimeout(r,3000)); const out={x:e.co2x, mode:e.scrubMode, fire:!!e.fire}; M.setTimeScale(1); e.fire=null; e.co2x=0; return out}""", depth)
        deep, top = run(100), run(0)
        check("submerged, an active fire raises CO2 with both banks on", deep["x"] > 0.1 and deep["mode"] == "normal" and deep["fire"], deep)
        check("on the surface it does not", top["x"] == 0, top)
        b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
if __name__ == '__main__':
    main()
