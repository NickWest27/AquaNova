#!/usr/bin/env python3
"""Picture sides (art.js): a stable random side per contact, mirroring only for mirror-safe art, and the text side opposite.  python3 tools/art_side_test.py"""
import os, importlib.util
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py")); smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
fails = []
def check(n, ok, extra=""):
    print(("ok   " if ok else "FAIL ") + n + (f"  {extra}" if extra and not ok else ""))
    if not ok: fails.append(n)
JS = """async () => {
  const A = await import('./js/art.js'); const ids = Array.from({ length: 40 }, (_, i) => 'c' + i);
  for (const id of ids) { A.SCENES[id] = { original: 'x.jpg', retro: 'x.png', native: 'left', mirrorSafe: true }; A.SCENES['t' + id] = { original: 'x.jpg', retro: 'x.png', native: 'right', mirrorSafe: false }; }
  const side = ids.map((id) => A.pictureSide(id)), again = ids.map((id) => A.pictureSide(id));
  return { stable: JSON.stringify(side) === JSON.stringify(again), both: side.includes('left') && side.includes('right'),
    mirrorRule: ids.every((id) => A.pictureMirror(id) === (A.pictureSide(id) !== 'left')),
    textOpposite: ids.every((id) => A.textSide(id) === (A.pictureSide(id) === 'left' ? 'right' : 'left')),
    fixed: ids.every((id) => A.pictureSide('t' + id) === 'right' && !A.pictureMirror('t' + id) && A.textSide('t' + id) === 'left'),
    manny: [A.pictureSide('yardForeman'), A.pictureMirror('yardForeman'), A.textSide('yardForeman')], contacts: ['operationsDirector', 'uoa_accounts', 'researchCoordinator', 'grey_net'].map((id) => [A.PORTRAITS[id].native, A.PORTRAITS[id].mirrorSafe, A.pictureSide(id, A.PORTRAITS), A.pictureMirror(id, A.PORTRAITS)]), crewFace: ['communications', 'helm', 'sensors'].map((id) => [A.pictureSide(id, A.PORTRAITS), A.pictureMirror(id, A.PORTRAITS)]), crew: [A.textSide('helm'), A.textSide('security'), A.textSide('engineering'), A.pictureSide('helm')] };
}"""
def main():
    server, _ = smoke.start_server(); errors = []
    base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
    with sync_playwright() as p:
        b = smoke.launch(p); page = b.new_context(viewport={"width": 1180, "height": 820}).new_page(); page.on("pageerror", lambda e: errors.append(str(e)[:200]))
        page.goto(base + "?intake=0"); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=15000)
        r = page.evaluate(JS)
        check("the side is stable for an id", r['stable']); check("both sides occur in a set of 40", r['both'])
        check("mirror only when the chosen side is not the native one", r['mirrorRule']); check("text goes opposite the subject", r['textOpposite'])
        check("art that is not mirror-safe keeps its side", r['fixed'])
        check("Manny: subject left, never mirrored, text right", r['manny'] == ['left', False, 'right'], str(r['manny']))
        check("crew keep their SCENE_BOX side", r['crew'] == ['right', 'left', 'bottom', None], str(r['crew']))
        check("crew faces: Nicole and Marcus left, Alex right, never mirrored", r['crewFace'] == [['left', False], ['left', False], ['right', False]], str(r['crewFace']))
        check("the owner's four contact portraits are registered, mirror-safe, mirrored only off their native side", all(c[1] and c[3] == (c[2] != c[0]) for c in r['contacts']) and [c[0] for c in r['contacts']] == ['right', 'left', 'right', 'right'], str(r['contacts']))
        check("no page errors", not errors, str(errors)); b.close()
    print("\nall ok" if not fails else f"\n{len(fails)} failed"); raise SystemExit(1 if fails else 0)
main()
