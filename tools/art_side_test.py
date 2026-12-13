#!/usr/bin/env python3
"""Picture sides (art.js): the side a picture was drawn on is fixed, pictures never mirror, and the text side is opposite.  python3 tools/art_side_test.py"""
import os, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py")); smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
fails = []
def check(n, ok, extra=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {extra}" if extra and not ok else ""))
    if not ok: fails.append(n)
JS = """async () => {
  const A = await import('./js/art.js');
  A.SCENES.tl = { original: 'x.jpg', retro: 'x.png', native: 'left' }; A.SCENES.tr = { original: 'x.jpg', retro: 'x.png', native: 'right' };
  A.PORTRAITS.nonative = { original: 'x.jpg', retro: 'x.png' };
  const mirror = [...document.images].some((i) => i.classList.contains('flip-x'));
  return { tl: [A.pictureSide('tl'), A.textSide('tl'), A.pictureMirror('tl')], tr: [A.pictureSide('tr'), A.textSide('tr'), A.pictureMirror('tr')],
    manny: [A.pictureSide('yardForeman'), A.pictureMirror('yardForeman'), A.textSide('yardForeman')],
    crew: [A.textSide('helm'), A.textSide('security'), A.textSide('engineering'), A.pictureSide('helm')],
    crewFace: ['communications', 'helm', 'sensors'].map((id) => [A.pictureSide(id, A.PORTRAITS), A.pictureMirror(id, A.PORTRAITS)]),
    contacts: ['operationsDirector', 'uoa_accounts', 'researchCoordinator', 'grey_net'].map((id) => [A.PORTRAITS[id].native, A.pictureSide(id, A.PORTRAITS), A.pictureMirror(id, A.PORTRAITS), A.textSide(id)]),
    tight: [A.tightPicture('operationsDirector'), A.tightPicture('helm'), A.tightPicture('nobody'), !!A.tightImg('yardForeman'), A.tightImg('nobody')], noNative: A.pictureSide('nonative', A.PORTRAITS), defaulted: A.sidesDefaulted().map((d) => d.join(':')), flipClass: mirror,
    noMirrorKeys: Object.values(A.PORTRAITS).concat(Object.values(A.SCENES)).every((e) => !('mirrorSafe' in e)) };
}"""
def main():
    server, _ = smoke.start_server(); errors = []
    base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
    with sync_playwright() as p:
        b = smoke.launch(p); page = b.new_context(viewport={"width": 1180, "height": 820}).new_page(); page.on("pageerror", lambda e: errors.append(str(e)[:200]))
        page.goto(base + "?intake=0"); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=15000)
        r = page.evaluate(JS)
        check("a registered side is kept, the text goes opposite, no mirror", r['tl'] == ['left', 'right', False] and r['tr'] == ['right', 'left', False], str(r['tl']) + str(r['tr']))
        check("Manny: subject left, text right", r['manny'] == ['left', 'right', False] or r['manny'] == ['left', False, 'right'] or (r['manny'][0] == 'left' and r['manny'][2] == 'right'), str(r['manny']))
        check("crew scenes with no side keep their SCENE_BOX place", r['crew'] == ['right', 'left', 'bottom', None], str(r['crew']))
        check("crew faces: Nicole and Marcus left, Alex right", r['crewFace'] == [['left', False], ['left', False], ['right', False]], str(r['crewFace']))
        check("the four contact portraits keep the side drawn (right, left, right, right) and the text is opposite", [c[1] for c in r['contacts']] == ['right', 'left', 'right', 'right'] and all(c[0] == c[1] and not c[2] for c in r['contacts']) and [c[3] for c in r['contacts']] == ['left', 'right', 'left', 'left'], str(r['contacts']))
        check("a face with no side registered defaults to left, and is listed", r['noNative'] == 'left' and 'face:nonative:left' in r['defaulted'], str(r['noNative']))
        check("no picture is ever flipped: no mirrorSafe, no flip-x class", r['noMirrorKeys'] and not r['flipClass'])
        t = r['tight']; check("tightPicture: a url for a contact and for crew, null for none; tightImg likewise", t[0].endswith('okafor_tight_original.jpg') and t[1].endswith('helm_tight_original.jpg') and t[2] is None and t[3] is True and t[4] is None, str(t))
        check("no page errors", not errors, str(errors)); b.close()
    print("\nall ok" if not fails else f"\n{len(fails)} failed"); raise SystemExit(1 if fails else 0)
main()
