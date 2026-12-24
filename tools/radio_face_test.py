#!/usr/bin/env python3
"""Ships at sea show a face on the radio head (owner, 2026-12-24): art.js radioFace picks it by the kind of ship, every picture loads, and a ship keeps her face."""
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
        r = pg.evaluate("""async()=>{const A=await import('./js/art.js'); const out={}, bad=[];
          for (const k of ['cargo','tanker','freight','yacht','patrol','harbour','navy','navysub','raider','trawler','research','survey','dsv','ferry','smuggler','poacher','dredger','tender','minesub','rig'])
            for (const id of ['a','b']) { const u=A.radioFace({kind:k,id}); out[k]=u; if(!u||!(await fetch(u)).ok) bad.push(k+' '+u); }
          return {bad, out, same: A.radioFace({kind:'poacher',id:'x7'})===A.radioFace({kind:'poacher',id:'x7'}),
            ridge: A.radioFace({kind:'tender',faction:'ridgeline',id:'a'}), none: A.radioFace({kind:'nosuch',id:'a'})}}""")
        check("every ship kind with a face loads its picture", not r["bad"], r["bad"])
        check("a ship keeps the same face", r["same"])
        check("a Ridgeline ship shows the Ridgeline boss", "ridgeline_boss" in (r["ridge"] or ""), r["ridge"])
        check("an unknown kind shows none", r["none"] is None, r["none"])
        b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
if __name__ == '__main__':
    main()
