#!/usr/bin/env python3
"""Pictures for the Captain's Manual: real screens of the game, with numbered callouts.  python3 tools/manual_shots.py [name ...]
Each picture is the game's own 4:3 canvas (HD look), set down to 640x480 and saved as docs/manual/<name>.png.
A callout is [number, art x, art y] on the 320x240 grid; the legend for the numbers is written in docs/MANUAL.md under the picture."""
import os, sys, io, base64, importlib.util
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw, ImageFont
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("smoke", os.path.join(ROOT, "tools", "smoke.py")); smoke = importlib.util.module_from_spec(spec); spec.loader.exec_module(smoke)
OUT = os.path.join(ROOT, "docs", "manual")
FONT = os.path.join(ROOT, "tablet", "assets", "fonts")
HB = """(id)=>{const cv=[...document.querySelectorAll('canvas.px-screen')].find(c=>c.getBoundingClientRect().width>0),r=cv.getBoundingClientRect(),s=Math.min(r.width/320,r.height/240),ox=r.left+(r.width-320*s)/2,oy=r.top+(r.height-240*s)/2;const h=cv.hitBoxes().find(b=>b.id===id);if(!h)return null;return [ox+(h.x+h.w/2)*s,oy+(h.y+h.h/2)*s]}"""
PICK = "[...document.querySelectorAll('canvas.px-screen')].find(c=>c.getBoundingClientRect().width>0).toDataURL('image/png')"
REEF = "const s=sim.s; const reef=s.pois.find(p=>p.type==='reef'); Object.assign(s,{lat:reef.lat,lon:reef.lon,docked:false,speed:0,throttle:0,depth:20,targetDepth:20,wpt:null,rov:null,autoAvoid:false}); "

# name: (setup js, station to open, ids to tap in order, callouts)
AUR = "const s=sim.s; const c=s.pois.find(p=>p.name==='Canyon Head'); Object.assign(s,{lat:c.lat,lon:c.lon,auras:[],rov:null,docked:false,wpt:null,speed:6,throttle:0.4,depth:20,targetDepth:20,heading:90}); sim.deployAura(); sim.deployAura(); for(let i=0;i<60;i++) sim.step(1);"
SHOTS = {
  "bay": ("", "bay", [], [[1,100,24],[2,122,112],[3,246,40],[4,255,150],[5,6.5,207]]),
  "remora": (REEF + "sim.launchRov(); s.rov.lat=s.lat+0.05/60; s.rov.depth=14; s.rov.heading=40; sim.rovSpeed(0.4); for(let i=0;i<20;i++) sim.step(1);", "remora", [], [[1,150,27],[2,192,36],[3,276,62],[4,170,168],[5,212,170],[6,6.5,229],[7,262.5,229]]),
  "remora_menu": (REEF + "sim.launchRov(); s.rov.lat=s.lat+0.05/60; s.rov.depth=14; for(let i=0;i<20;i++) sim.step(1);", "remora", ["target"], [[1,212,134],[2,212,172]]),
  "aura_all": (AUR, "sensors", ["tab.aur"], [[1,75,100],[2,146,24],[3,146,50],[4,6.5,207],[5,6.5,229],[6,198.5,229]]),
  "aura_sel": (AUR, "sensors", ["tab.aur", "tile.1"], [[1,150,27],[2,200,34],[3,30,95],[4,212,165],[5,262.5,207],[6,6.5,229]]),
  "esm": ("sim.s.depth=0; sim.s.targetDepth=0; sim.s.auras=[]; sim.s.rov=null; for(let i=0;i<5;i++) sim.step(1);", "sensors", ["tab.esm", "key.SWEEP", "js:for(let i=0;i<40;i++) sim.step(1);"], [[1,92,110],[2,250,120],[3,215,24],[4,6.5,207],[5,6.5,229]]),
  "snr": ("", "sensors", ["tab.snr"], [[1,60,60],[2,250,100],[3,6.5,207],[4,70.5,229],[5,198.5,229]]),
  "comms_contacts": ("", "comms", ["tab.con"], [[1,160,60],[2,308,100],[3,6.5,229]]),
  "eng": ("", "eng", [], [[1,155,50],[2,150,150],[3,160,168]]),
  "helm": ("", "helm", [], [[1,105,45],[2,172,44],[3,190,115],[4,300,48],[5,6.5,207],[6,134.5,207],[7,70.5,229]]),
}

def badge(img, n, x, y):
    s = img.width / 320.0; cx, cy = x * s, y * s; r = 12
    d = ImageDraw.Draw(img)
    d.ellipse([cx - r - 2, cy - r - 2, cx + r + 2, cy + r + 2], fill=(255, 253, 245))
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(138, 31, 49))
    try: f = ImageFont.truetype(os.path.join(FONT, [x for x in os.listdir(FONT) if x.lower().endswith(".ttf")][0]), 18)
    except Exception: f = ImageFont.load_default()
    d.text((cx, cy), str(n), fill=(255, 253, 245), font=f, anchor="mm")

def main():
    want = sys.argv[1:] or list(SHOTS)
    os.makedirs(OUT, exist_ok=True)
    server, site = smoke.start_server(); base = f"http://127.0.0.1:{server.server_address[1]}/AquaNova/tablet/"
    with sync_playwright() as p:
        b = smoke.launch(p); page = b.new_context(viewport={"width": 1180, "height": 820}, has_touch=True).new_page()
        page.goto(base); page.wait_for_function("!document.getElementById('board-btn').disabled", timeout=20000)
        page.tap("#board-btn"); page.wait_for_timeout(800)
        if page.is_visible(".modal .btn"): page.tap(".modal .btn"); page.wait_for_timeout(300)
        for name in want:
            setup, station, taps, marks = SHOTS[name]
            page.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;" + (setup or "") + "})()")
            page.evaluate(f"window.__aq.open('{station}')"); page.wait_for_timeout(1200)
            for t in taps:
                if t.startswith("js:"): page.evaluate("(async()=>{const sim=(await import('./js/sim.js')).sim;" + t[3:] + "})()"); page.wait_for_timeout(500); continue
                xy = page.evaluate(HB, t)
                if xy: page.mouse.click(*xy); page.wait_for_timeout(700)
                else: print("  no hit id", t, page.evaluate("[...document.querySelectorAll('canvas.px-screen')].find(c=>c.getBoundingClientRect().width>0).hitBoxes().map(b=>b.id).filter(Boolean)"))
            page.wait_for_timeout(500)
            data = page.evaluate(PICK).split(",", 1)[1]
            img = Image.open(io.BytesIO(base64.b64decode(data))).convert("RGB").resize((640, 480), Image.LANCZOS)
            for n, x, y in marks: badge(img, n, x, y)
            img.save(os.path.join(OUT, name + ".png"), optimize=True); print("wrote", name)
        b.close()
    server.shutdown()
main()
