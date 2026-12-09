#!/usr/bin/env python3
"""Crew order tables agree: every order named in a menu, the context list or the emergency list can be done and can be said.  python3 tools/crew_orders_test.py"""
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
    b = sm.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000); pg.tap("#board-btn"); pg.wait_for_timeout(800)
    r = pg.evaluate("""(async()=>{const C=await import('./js/stations/crew.js'); const T=C.orderTables(), can=(t)=>t in T.ORDERS||t in T.PARAM, bad=[];
      const crew=Object.keys(T.TREE);
      for(const id of crew){ let folders=[]; try{folders=T.TREE[id]();}catch(e){bad.push(id+': menu fails '+e.message);continue}
        for(const f of folders) for(const i of f.items) if(!can(i.text)&&!(i.items)) bad.push(id+' menu: '+i.text); }
      for(const [id,fn] of Object.entries(T.CONTEXT)){ let l=[]; try{l=fn();}catch(e){bad.push(id+': context fails '+e.message);continue} for(const t of l) if(!can(t)) bad.push(id+' context: '+t); }
      for(const [id,fn] of Object.entries(T.EMERGENCY)){ let l=[]; try{l=fn();}catch(e){bad.push(id+': emergency fails '+e.message);continue} for(const t of l) if(!can(t)) bad.push(id+' emergency: '+t); }
      for(const t of Object.keys(T.SAY)) if(!can(t)) bad.push('SAY without an order: '+t);
      return {bad,crew,n:Object.keys(T.ORDERS).length};})()""")
    check("the tables were read", r["n"] > 20 and len(r["crew"]) >= 5, str(r))
    check("every order named anywhere can be done", not r["bad"], str(r["bad"]))
    check("no page errors", not errs, str(errs))
    b.close()
print("FAILED: " + ", ".join(fails) if fails else "All checks passed."); raise SystemExit(1 if fails else 0)
