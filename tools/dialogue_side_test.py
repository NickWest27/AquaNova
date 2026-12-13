#!/usr/bin/env python3
"""Portraits left or right, the text box on the opposite side (owner, 2026-12-13): the full-picture dialogue screen, the portrait row, the station briefing card; both sides, and Manny.
python3 tools/dialogue_side_test.py   (screenshots: tools/shots/dialogue_left.png, dialogue_right.png)"""
import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import smoke
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
fails = []
def check(name, ok, info=""):
    print(("ok   " if ok else "FAIL ") + name + ("" if ok else f"  {info}"))
    if not ok: fails.append(name)
SETUP = """async()=>{
  const A=await import('./js/art.js'), D=await import('./js/dialogueSide.js'), U=await import('./js/util.js');
  const mk=(id)=>({original:'retro/assets/crew/helm_original.jpg', retro:'retro/assets/crew/helm.png', native:'left', mirrorSafe:true});
  const found={};
  for(let i=0;i<60 && Object.keys(found).length<2;i++){ const id='zz'+i; A.PORTRAITS[id]=mk(id); A.SCENES[id]={...mk(id), original:'retro/assets/crew/helm_scene_original.jpg', retro:'retro/assets/crew/helm_scene.png'}; const side=A.pictureSide(id); if(!found[side]) found[side]=id; }
  window.__ids=found; window.__A=A; window.__D=D; window.__U=U; return found}"""
MEASURE = """(id)=>{
  const A=window.__A, D=window.__D, U=window.__U, host=document.createElement('div'); host.style.cssText='position:fixed;left:0;top:0;width:960px;height:720px;z-index:9999;background:#000'; document.body.append(host);
  // the full-picture dialogue screen
  const scr=D.sceneScreen(id, U.el('div',{class:'rd-box comm-page'}, U.el('div',{text:'Text of the box'}))); host.append(scr);
  const box=scr.querySelector('.rd-box').getBoundingClientRect(), pic=scr.querySelector('img'), hr=host.getBoundingClientRect();
  const out={id, subject:A.pictureSide(id), textSide:A.textSide(id), mirrored:pic.classList.contains('flip-x'), boxCx:box.left+box.width/2-hr.left, boxW:box.width, hostW:hr.width, cls:scr.className};
  scr.remove();
  // the portrait row: a face and its text
  const face=A.portrait(id,'comm-face'), txt=U.el('div',{text:'What they say, in a line of text that is long enough to need room.'}), row=D.faceRow(id, face, txt); host.append(row);
  const fr=face.getBoundingClientRect(), tr=txt.getBoundingClientRect();
  out.face={cx:fr.left+fr.width/2, r:fr.right, l:fr.left}; out.text={cx:tr.left+tr.width/2, r:tr.right, l:tr.left}; out.rowCls=row.className;
  host.remove(); return out}"""
def main():
    server, site = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/?intake=0"
    with sync_playwright() as p:
        b = smoke.launch(p); pg = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300])); pg.on("console", lambda m: errs.append(m.text[:300]) if m.type == "error" else None)
        pg.goto(base); pg.wait_for_function("!document.getElementById('board-btn').disabled", timeout=30000)
        found = pg.evaluate(SETUP)
        check("a test contact exists for each side (the side is a hash of the id)", set(found) == {"left", "right"}, found)
        for side in ("left", "right"):
            m = pg.evaluate(MEASURE, found[side]); opp = "right" if side == "left" else "left"
            check(f"[{side}] the subject stands {side} and the text goes {opp}", m["subject"] == side and m["textSide"] == opp, m)
            check(f"[{side}] the text box really is on the {opp} half of the picture", (m["boxCx"] > m["hostW"] / 2) == (opp == "right"), m)
            check(f"[{side}] the picture is mirrored only when its subject is not natively there (native left)", m["mirrored"] == (side == "right"), m)
            check(f"[{side}] the portrait row has the face on the {side} and the text on the {opp}, no overlap", (m["face"]["cx"] < m["text"]["cx"]) == (side == "left") and (m["face"]["r"] <= m["text"]["l"] + 1 or m["text"]["r"] <= m["face"]["l"] + 1), m)
        SHOT = """(id)=>{ const A=window.__A, D=window.__D, U=window.__U, host=document.createElement('div'); host.id='__shot'; host.style.cssText='position:fixed;left:110px;top:50px;width:960px;height:720px;z-index:9999;background:#000;overflow:hidden';
          const kids=[U.el('div',{class:'rd-name',text:'TEST CONTACT'}), U.el('div',{class:'comm-reply'},U.el('p',{text:'Captain, the contact is bearing zero nine zero and closing slowly.'})), U.el('button',{class:'comm-line',text:'Give an order'}), U.el('button',{class:'comm-line',text:'Ask about the contact'}), U.el('button',{class:'comm-line back',text:'That is all.'})];
          host.append(D.sceneScreen(id, U.el('div',{class:'rd-box comm-page'}, ...kids))); document.body.append(host)}"""
        for side in ("left", "right"):
            pg.evaluate(SHOT, found[side]); pg.wait_for_timeout(700)
            pg.screenshot(path=os.path.join(ROOT, "tools", "shots", f"dialogue_{side}.png")); pg.evaluate("()=>document.getElementById('__shot').remove()")
        # Manny: his patch must never be mirrored; the text box is on the right
        pg.evaluate("async()=>{const A=await import('./js/art.js'); window.__m={side:A.pictureSide('yardForeman'), text:A.textSide('yardForeman'), mirror:A.pictureMirror('yardForeman')}}")
        man = pg.evaluate("()=>window.__m")
        check("Manny stays on the left (never mirrored) and his text is on the right", man == {"side": "left", "text": "right", "mirror": False}, man)
        css = pg.evaluate("()=>{const d=document.createElement('div'); d.className='st-brief'; const h=document.createElement('div'); h.className='brief-hd face-right'; d.append(h); document.body.append(d); const v=getComputedStyle(h).flexDirection; d.remove(); return v}")
        check("the station briefing card puts a right-standing face on the right", css == "row-reverse", css)
        check("no page errors", not errs, errs[:3]); b.close()
    server.shutdown(); print("all ok" if not fails else "FAILED: " + ", ".join(fails)); sys.exit(1 if fails else 0)
main()
