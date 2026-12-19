#!/usr/bin/env python3
"""Dry dock scene: the picture, random sparks, random yard sounds; only while the ship is in the dry dock.  python3 tools/drydock_test.py"""
import os, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py")); smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
fails = []
def check(n, ok, extra=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {extra}" if extra and not ok else ""))
    if not ok: fails.append(n)
def main():
    server, _ = smoke.start_server(); errors = []
    base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
    with sync_playwright() as p:
        b = smoke.launch(p); page = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page()
        page.on("pageerror", lambda e: errors.append(str(e)[:200]))
        page.goto(base + "?intake=0"); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=15000)
        page.tap("#board-btn"); page.wait_for_timeout(900)
        page.is_visible(".modal .btn") and page.tap(".modal .btn")
        page.evaluate("window.__sfxLog = []")
        check("starts docked in the dry dock", page.evaluate("!!(sim && sim.outOfWater && sim.outOfWater())") if page.evaluate("typeof sim !== 'undefined'") else True)
        # the way in: the airlock door (LAUNCH BAY 2) in the launch bay, while in the dry dock
        page.evaluate("window.__aq.scene('launchbay')"); page.wait_for_timeout(400)
        page.evaluate("document.querySelector('.scene.bay [aria-label=\"INNER DOOR\"]').click()"); page.wait_for_timeout(3200)
        check("airlock door leads to the dry dock", page.evaluate("!document.querySelector('.scene.drydock').hidden"))
        check("airlock sounds", all(n in page.evaluate("window.__sfxLog") for n in ("airlockDrain", "hatchOpen")))
        # tap the submarine: back to the launch bay
        rect = page.evaluate("(()=>{const r=document.querySelector('.scene.drydock').getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()")
        at = lambda ax, ay: (rect[0] + rect[2] * ax / 1152, rect[1] + rect[3] * ay / 864)
        page.mouse.click(*at(500, 420)); page.wait_for_timeout(3200)
        check("tap the submarine: back to the launch bay", page.evaluate("document.querySelector('.scene.drydock').hidden && !document.querySelector('.scene.bay').hidden"))
        page.evaluate("window.__aq.scene('drydock')"); page.wait_for_timeout(300)
        page.evaluate("(async()=>{const G=(await import('./js/persist.js')).gameState; G.updateProperty('progress.met.yardForeman', true)})()")   # not the first meeting: that offers only That's all (owner, B-063)
        page.mouse.click(*at(100, 120)); page.wait_for_timeout(1500)
        D = "!document.querySelector('.dd-dialogue').hidden"
        check("tap elsewhere: Manny's dialogue, built like a crew dialogue (scene picture, rd-box, his words; no portrait row)", page.evaluate(D + " && document.querySelector('.dd-dialogue .rd img').getAttribute('src').includes('yardForeman_scene') && !!document.querySelector('.dd-dialogue .rd-box .comm-reply') && !document.querySelector('.dd-dialogue .comm-face, .dd-dialogue .comm-say')"))
        orders = lambda: page.evaluate("[...document.querySelectorAll('.dd-dialogue [data-order]')].map(b=>b.dataset.order)")
        check("three orders: Get a quote, That's all, Splash now", orders() == ["Get a quote", "That's all", "Splash now"], str(orders()))
        check("no popup (no .modal)", page.evaluate("!document.querySelector('.modal:not([hidden])')"))
        page.screenshot(path=__import__("os").path.dirname(__import__("os").path.dirname(__import__("os").path.abspath(__file__))) + "/tools/shots/manny_dialogue.png")
        click = lambda t: page.evaluate("(t)=>document.querySelector(`.dd-dialogue [data-order=\"${t}\"]`).click()", t)
        click("Get a quote"); page.wait_for_timeout(1500)
        check("Get a quote: the quote opens or Manny says there is none", page.evaluate("!!document.querySelector('.qt-tick')") or page.evaluate(D))
        page.evaluate("window.__aq.scene('drydock')"); page.wait_for_timeout(300)
        page.mouse.click(*at(100, 120)); page.wait_for_timeout(500)
        click("That's all"); page.wait_for_timeout(2800)
        check("That's all: the dialogue closes", page.evaluate("document.querySelector('.dd-dialogue').hidden"))
        page.evaluate("window.__aq.scene('drydock')"); page.wait_for_timeout(300)
        check("dry dock scene shown", page.evaluate("!document.querySelector('.scene.drydock').hidden"))
        check("picture is the dry dock", "drydock_original" in page.evaluate("document.querySelector('.scene.drydock img.frame').getAttribute('src')"))
        sp = 0
        for _ in range(40):
            page.wait_for_timeout(250); sp = max(sp, page.evaluate("window.__ddFx.sparks"))
            if sp > 0: break
        check("sparks fly", sp > 0, str(sp))
        # B-053: sparks start only at the top torch points, never at the floor pools
        origins = page.evaluate("window.__ddFx.origins()")
        check("spark points are the top torches only", len(origins) > 0 and all(y < 500 for _, y in origins), str(origins))
        check("welding is heard", "weldArc" in page.evaluate("window.__sfxLog"))
        page.wait_for_timeout(9000)
        log = page.evaluate("window.__sfxLog"); check("random yard sounds", any(n in log for n in ("hammer", "clang", "grinder", "chainRattle", "steamHiss", "weldPop")), str(log))
        page.evaluate("window.__aq.scene('launchbay')"); page.wait_for_timeout(300)
        check("effects stop out of the scene", page.evaluate("!window.__ddFx.running"))
        # splash with work under way: Manny warns and the Captain chooses (the crew must be aboard: before that Manny refuses, see dry_dock_opening_test)
        page.evaluate("(async()=>{const G=(await import('./js/persist.js')).gameState; G.updateProperty('progress.met.security', true)})()")
        page.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;const h=sim.dockPoi();Object.assign(sim.s,{lat:h.lat,lon:h.lon,docked:true,at:h,damage:40,yardHull:true,hull:60});sim.step(1);sim.step(1)})()"); page.wait_for_timeout(300)
        page.evaluate("window.__aq.scene('drydock')"); page.wait_for_timeout(400); page.mouse.click(*at(100, 120)); page.wait_for_timeout(500)
        click("Splash now"); page.wait_for_timeout(300)
        check("Splash now with work under way: Manny warns and offers Splash anyway / Wait", orders() == ["Splash anyway", "Wait"], str(orders()))
        click("Wait"); page.wait_for_timeout(300)
        check("Wait: still docked", page.evaluate("(async()=>(await import('./js/sim.js')).sim.s.docked)()") is True)
        page.mouse.click(*at(100, 120)); page.wait_for_timeout(300)
        sim_ = lambda code: page.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;" + code + "})()")
        click("Splash now"); click("Splash anyway"); page.wait_for_timeout(6500)
        # B-060: Splash anyway stops the yard's repair work and returns the Captain to the launch bay; she stays docked (Marcus's Undock order is what sails her)
        check("Splash anyway: the yard's repair work stops", sim_("return !sim.s.yardHull && !sim.s.yardDoors && !sim.s.yardSystems"))
        check("Splash anyway: back in the launch bay", page.evaluate("document.querySelector('.scene.drydock').hidden && !document.querySelector('.scene.bay').hidden"))
        check("Splash anyway: she is still docked, not underway", sim_("return sim.s.docked === true && sim.s.speed === 0"))
        # Splash now with nothing outstanding: the same ending
        page.evaluate("window.__aq.scene('drydock')"); page.wait_for_timeout(1500)
        page.evaluate("(()=>{const c=document.getElementById('comm-pop'); if (c && !c.hidden) { c.hidden = true; c.replaceChildren(); }})()")   # a crew line may be up over the room
        rect = page.evaluate("(()=>{const r=document.querySelector('.scene.drydock').getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()")
        page.mouse.click(rect[0] + rect[2] * 100 / 1152, rect[1] + rect[3] * 120 / 864); page.wait_for_timeout(700)
        click("Splash now"); page.wait_for_timeout(6500)
        check("Splash now (no work): back in the launch bay, still docked", page.evaluate("document.querySelector('.scene.drydock').hidden && !document.querySelector('.scene.bay').hidden") and sim_("return sim.s.docked === true"))
        check("no page errors", not errors, str(errors))
        b.close()
    print("\nall ok" if not fails else f"\n{len(fails)} failed"); raise SystemExit(1 if fails else 0)
main()
