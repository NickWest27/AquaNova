import os, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py")); smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
server, site = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
with sync_playwright() as p:
    b = smoke.launch(p); page = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page()
    page.goto(base); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
    page.tap("#board-btn"); page.wait_for_timeout(800)
    if page.is_visible(".modal .btn"): page.tap(".modal .btn"); page.wait_for_timeout(300)
    page.evaluate(r"""(async()=>{const m=(await import('../game/systems/missionManager.js')).default; for(let i=0;i<12;i++) m.sendMessage({id:'x'+i,from:'Harbour Master Mitchell',subject:'Re: Vessel in trouble',text:'Captain,\n\nHelp was given and gratefully received.\n\nContract payment: $100,000. Your funds stand at $696,500.\n\nMitchell, Harbour Master'}); window.__aq.scene('bridge'); await new Promise(r=>setTimeout(r,500)); window.__aq.open('comms');})()""")
    page.wait_for_timeout(900)
    page.evaluate("[...document.querySelectorAll('#station .tabs .btn')].find(b=>b.textContent.startsWith('Mail')).click()"); page.wait_for_timeout(400)
    page.screenshot(path="tools/shots/_inbox.png")
    page.evaluate("document.querySelectorAll('.mail-row')[3].click()"); page.wait_for_timeout(1200)
    page.screenshot(path="tools/shots/_m.png")
    print(page.evaluate("(()=>{const w=document.querySelector('.mail-win');const c=getComputedStyle(w);return [c.borderTopWidth,c.paddingLeft,c.visibility,w.getBoundingClientRect().width]})()"))
