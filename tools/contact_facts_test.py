#!/usr/bin/env python3
"""B-045: the contact card tells one consistent story (contactFacts.js): a natural sound has no machinery, a stranger is UNIDENTIFIED with the crew's guess, an identified ship has its name and class.
python3 tools/contact_facts_test.py"""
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
        pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000)
        F = lambda c: pg.evaluate("async(c)=>{const m=await import('./js/contactFacts.js'); return m.contactFacts(c)}", c)
        base_c = {"desig": "S3", "name": "Unidentified contact", "type": "Unclassified contact (large)", "notes": ["Diesel engine with winch and net noise"], "last": 0, "lost": False, "rec": {}}
        nat = F({**base_c, "rec": {"nature": "whale", "probable": {"text": "Probable: whale (48%)", "p": 0.48}}})
        check("a natural sound is called that", nat["kind"] == "natural" and "NATURAL SOUND" in nat["title"], nat)
        check("a natural sound has no machinery in its notes", not any("WINCH" in n or "NET" in n for n in nat["notes"]), nat)
        check("the crew's guess shows with its percentage", "WHALE (48%)" in nat["line2"], nat)
        pr = F({**base_c, "rec": {"probable": {"text": "Probable: trawler (60%)", "p": 0.6}}})
        check("a stranger is UNIDENTIFIED with the guess under it", pr["kind"] == "probable" and "UNIDENTIFIED" in pr["title"] and "PROBABLE TRAWLER (60%)" in pr["line2"], pr)
        un = F(base_c)
        check("a stranger with no guess says what we know: its size", un["kind"] == "unknown" and "LARGE" in un["line2"], un)
        idc = F({**base_c, "ident": True, "name": "MV Test", "type": "Trawler", "rec": {"ident": True}})
        check("an identified ship has its name and class and its sound", idc["kind"] == "ident" and "MV TEST" in idc["title"] and idc["line2"] == "TRAWLER" and idc["notes"], idc)
        lost = F({**base_c, "lost": True, "why": "OUR OWN NOISE: 20 KT"})
        check("a lost contact is stale, and says why first", "STALE" in lost["line2"] and lost["notes"][0] == "OUR OWN NOISE: 20 KT", lost)
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
main()
