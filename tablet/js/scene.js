// Bridge and quarters scenes on the fixed 1920x1080 stage. Updates only touch text nodes that changed.
import { activeDef } from './missionGen.js';
import { miniHorizon, miniSteering } from './helmDisplay.js';
import { traffic } from './traffic.js';
import { enemyDock } from './reputation.js';
import { money, installs, researching } from './economy.js';
import { sim, toward, gameDateText } from './sim.js';
import { el } from './util.js';
import { artImg, getQuality, scenePic, portrait, textSide } from './art.js';
import * as E from './engineering.js';
import { say } from './notify.js';
import { createBridgeConsole } from './bridge.js';
import { createSnow } from './snow.js';
import { createQuartersScreen } from './quartersScreen.js';
import { createDryDockFx } from './drydockFx.js';
import { samples, sampleName, jobs, points, research, LABS, SAMPLE_KINDS } from './science.js';
import { tetherLen, tetherOut } from './rov.js';
import { bay as bayState, shuttle, awayCrew } from './bayops.js';
import { LINKS, linkState, activeLink } from './commsModel.js';

const box = (cls, x, y, w, h, kids) => el('div', { class: `disp ${cls}`, style: `left:${x}px;top:${y}px;width:${w}px;height:${h}px` }, kids);

// Map a W x H content box onto a slanted screen. q = corners TL, TR, BR, BL in stage pixels, relative to the box origin.
function warp(node, W, H, q) {
  const src = [[0, 0], [W, 0], [W, H], [0, H]], A = [], b = [];
  src.forEach(([x, y], i) => { const [X, Y] = q[i]; A.push([x, y, 1, 0, 0, 0, -x * X, -y * X], [0, 0, 0, x, y, 1, -x * Y, -y * Y]); b.push(X, Y); });
  for (let i = 0; i < 8; i++) {                                            // Gaussian elimination
    let m = i; for (let r = i + 1; r < 8; r++) if (Math.abs(A[r][i]) > Math.abs(A[m][i])) m = r;
    [A[i], A[m]] = [A[m], A[i]]; [b[i], b[m]] = [b[m], b[i]];
    for (let r = 0; r < 8; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let c = i; c < 8; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i]; }
  }
  const [a, bb, c, d, e, f, g, h] = b.map((v, i) => v / A[i][i]);
  node.style.cssText += `;position:absolute;left:0;top:0;width:${W}px;height:${H}px;inset:auto;transform-origin:0 0;transform:matrix3d(${a},${d},0,${g},${bb},${e},0,${h},0,0,1,0,${c},${f},0,1)`;
}
// A flat (front-facing) screen clipped to the cut-out's outline. Points are relative to the box.
const boxClip = (cls, x, y, w, h, pts, kids) => { const b = box(cls, x, y, w, h, kids); b.style.clipPath = `polygon(${pts.map(([px, py]) => `${px}px ${py}px`).join(',')})`; return b; };
// A screen in the art: its bounding box plus the four corners of the slanted glass (stage pixels).
function slanted(cls, node, W, H, corners) {
  const xs = corners.map((p) => p[0]), ys = corners.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), x1 = Math.max(...xs), y1 = Math.max(...ys);
  warp(node, W, H, corners.map(([x, y]) => [x - x0, y - y0]));
  return box(cls, x0, y0, x1 - x0, y1 - y0, [node]);
}

export function createScene(stage, { onOpen }) {
  const bridge = el('div', { class: 'scene' });
  const quarters = el('div', { class: 'scene', hidden: true });
  const cache = new Map();
  const txt = (key, node) => (v) => { if (cache.get(key) !== v) { cache.set(key, v); node.textContent = v; } };

  // bridge console: top display, main screen, left selector, center controls, right data
  const topD = el('div', { class: 'bt' }), mainD = el('div', { class: 'bmain' });
  const ctrD = el('div', { class: 'bctl' }), leftD = el('div', { class: 'bleft' }), rightD = el('div', { class: 'bright' });
  const dispD = el('div', { class: 'bdisp' });
  const consoleApi = createBridgeConsole({ top: topD, main: mainD, display: dispD, center: ctrD, left: leftD, right: rightD, onExpand: (id) => onOpen(id) });

  // Retro skin: the bridge frame (Display > Pictures: the owner's smooth original or the 320x240 pixel frame), transparent holes for the screens, stretched to the 1920x1440 stage.
  // The bridge stage is 1920x1440 (4:3). Everything below is in stage pixels = art pixels x 6.
  const frame = artImg('bridge'), alarmBars = artImg('bridgeAlarm'); alarmBars.classList.add('alarm-bars');
  const hs = (label, x, y, w, h, onclick, tagPos = 'top', extra = '') =>
    el('button', { class: `hs ${extra}`, style: `left:${x}px;top:${y}px;width:${w}px;height:${h}px`, 'aria-label': label, onclick },
      el('span', { class: `tag ${tagPos}`, text: label }));

  // The art (bridge.png, 1920x1080) has eight cut-outs; each screen sits behind its cut-out. Corners are TL, TR, BR, BL on the stage.
  // W x H is the screen's own size, with the perspective undone (flat desk panels are deeper than they look), so the picture is tilted and squeezed the way the glass is.
  // Station screens: a mini Links page (comms) and a mini sensor page. Four short lines each; 200 x 74 px.
  const stnL = el('div', { class: 'bstn' }), stnR = el('div', { class: 'bstn' });
  const mini = (node, key, html) => { if (cache.get(key) !== html) { cache.set(key, html); node.innerHTML = html; } };
  function updateStations() {
    const s = sim.s, act = activeLink();
    // Marcus's two small monitors (owner, 2026-11-30): a mini horizon, and the four aft control surfaces (1 L plane, 2 upper rudder, 3 R plane, 4 lower rudder)
    hmL.innerHTML = miniHorizon(); hmR.innerHTML = miniSteering();
    mini(stnL, 'stnL', `<h5>COMMS · LINKS</h5>${LINKS.map((L) => { const st = linkState(L); return `<div class="${st.up ? 'ok' : st.fading ? 'warn' : 'bad'}"><span>${L === act ? '▸' : ' '}${L.n} ${L.label}</span><b>${st.status}</b></div>`; }).join('')}`);
    const near = s.sonar ? s.pois.map((p) => ({ p, ...toward(s, p) })).sort((a, b) => a.nm - b.nm)[0] : null;
    const inRange = s.sonar ? s.pois.filter((p) => toward(s, p).nm <= 4).length : 0, sweeping = s.clock < (s.sweepUntil || 0);
    mini(stnR, 'stnR', `<h5>SENSORS</h5><div class="${s.sonar ? 'ok' : 'bad'}"><span>SONAR</span><b>${!s.sonar ? 'OFF' : s.sonarActive ? 'ACTIVE' : 'PASSIVE'}${sweeping ? ' · MAP' : ''}</b></div><div><span>CONTACTS</span><b>${s.sonar ? inRange + ' in 4 nm' : '—'}</b></div><div><span>AURAS</span><b>${s.auras.length} of 4 out</b></div><div><span>NEAREST</span><b>${near ? near.p.name.slice(0, 11) + ' ' + near.nm.toFixed(1) : '—'}</b></div>`);
  }
  topD.classList.add('compact');
  const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  // The bridge frame of 2026-11-27 (the owner's picture, 1024x765, holes cut from its painted checkerboard; art px x 1.875 across, x 1.882 down).
  // Every screen sits behind its hole; the frame is on top. Measured from the holes: main window, top strip, centre display, the three desk
  // pads (one row of buttons each), Nicole's and Alex's monitors, and Marcus's two small helm monitors.
  const hmL = el('div', { class: 'bstn helmmini' }), hmR = el('div', { class: 'bstn helmmini' });
  const keyCap = (t, corners) => slanted('keycap', el('div', { class: 'keycap-t', text: t }), 40, 28, corners);   // a + or − printed on a yellow key
  // The alarm key (owner, 2026-11-29): the grey block of three keys beside the coffee mug. It flashes red while a warning or the general
  // alarm is up; pressing it then cancels them (the general alarm secures only once fire and flooding are dealt with). Otherwise it sounds general quarters.
  const alarmLamp = el('div', { class: 'alarm-lamp', style: 'left:378px;top:1165px;width:96px;height:48px' });
  const pressAlarm = () => {
    // Owner, 2026-11-30: a press while something is sounding silences it (the warning stays up, red, until the danger is over);
    // a press on a silenced warning clears it; with nothing up, it sounds general quarters.
    if (consoleApi.sounding || E.alarmOn()) {
      consoleApi.silence();
      if (E.alarmOn()) E.secureAlarm();   // always allowed; the red light stays while fire or flooding lasts (app.js: general-alarm event)
    } else if (consoleApi.warning) consoleApi.ackWarnings();
    else E.soundAlarm('captain');
  };
  const tpLamp = el('div', { class: 'tp-lamp' + (consoleApi.dsp ? ' on' : ''), style: 'left:1339px;top:1169px;width:34px;height:9px' });   // the little lamp above the trackpad: lit while DSP is on
  // The two side windows are camera views too (owner, B-040): the left and the right half of the forward view (snow.js), on the painted glass: marine snow drifts out to the left on the left window and to the
  // right on the right one as the ship goes ahead, in the same light, and with the view lights on it shows in the dark. Drawn about ten times a second while the bridge is up.
  function sideWindows() {
    const GL = [[0, 296], [32, 296], [59, 324], [59, 520], [38, 546], [0, 546]], BW = 61, BH = 250;   // the left window's glass (stage pixels); the right one is its mirror
    const mk = (pts, x0) => { const cv = el('canvas', { width: BW, height: BH, class: 'bwin-cv' }), d = el('div', { class: 'bwin', style: `left:${x0}px;top:296px;width:${BW}px;height:${BH}px;clip-path:polygon(${pts.map(([x, y]) => `${x - (x0 ? x0 : 0)}px ${y - 296}px`).join(',')})` }, cv); return { d, g: cv.getContext('2d') }; };
    const L = mk(GL, 0), R = mk(GL.map(([x, y]) => [1920 - x, y]), 1920 - BW);
    const snowCv = document.createElement('canvas'), snow = createSnow(snowCv, undefined, { aspect: (BW * 2) / BH });
    let last = 0;
    const tick = (t) => {
      requestAnimationFrame(tick);
      if (!L.d.offsetParent || t - last < 100) return;
      const dt = last ? Math.min(0.2, (t - last) / 1000) : 0; last = t;
      snow.draw(dt);
      const sw = snowCv.width, sh = snowCv.height;
      for (const [w, sx] of [[L, 0], [R, sw >> 1]]) { w.g.imageSmoothingEnabled = false; w.g.drawImage(snowCv, sx, 0, sw >> 1, sh, 0, 0, BW, BH); }
    };
    requestAnimationFrame(tick);
    return [L.d, R.d];
  }
  bridge.append(
    el('div', { class: 'bridge-base' }),
    box('bmainbox', 244, 196, 1430, 524, [mainD]),                                                       // the big window
    box('btbox', 604, 73, 710, 96, [topD]),                                                              // Top Strip, the panel above the window
    slanted('bdispbox', dispD, 592, 183, rect(664, 1065, 1256, 1248)),                                   // centre display
    hs('MAIN DISPLAY', 664, 1065, 592, 183, () => onOpen('main-' + (consoleApi.current || 'nav')), 'top'),   // a tap opens the Main display page on the same page (owner, 2026-12-01)
    slanted('', stnL, 200, 92, rect(255, 700, 411, 772)),                                                // Nicole's monitor: comms links
    slanted('', stnR, 200, 92, rect(1508, 700, 1663, 772)),                                              // Alex's monitor: sensors
    slanted('', hmL, 150, 96, rect(728, 781, 827, 845)),                                                 // Marcus's left monitor: a mini horizon
    slanted('', hmR, 150, 96, rect(1095, 781, 1194, 845)),                                               // Marcus's right monitor: the aft steering
    slanted('', leftD, 592, 125, [[297, 1310], [690, 1310], [658, 1406], [240, 1406]]),                                // left pad: the page selector
    slanted('', ctrD, 690, 125, [[723, 1310], [1193, 1310], [1220, 1406], [698, 1406]]),                                 // centre pad: the page's own controls
    slanted('', rightD, 590, 125, [[1230, 1310], [1620, 1310], [1679, 1406], [1260, 1406]]),                                // right pad: range, display and more
    ...sideWindows(),   // behind the frame: the glass is a real opening in bridge.png (2026-12-13)
    frame, alarmBars,
    hs('COMMS', 250, 690, 270, 300, () => onOpen('comms'), 'top'),        // the comms console, left
    hs('SENSORS', 1400, 690, 270, 300, () => onOpen('sensors'), 'top'),   // the sensors console, right
    hs('NICOLE', 0, 590, 250, 520, () => onOpen('talk-communications'), 'top'),   // Nicole at comms: tap her to talk
    hs('ALEX', 1670, 590, 250, 520, () => onOpen('talk-sensors'), 'top'),          // Alex at sensors
    hs('MARCUS', 860, 700, 200, 330, () => onOpen('talk-helm'), 'top'),           // Marcus at the helm, centre
    hs('HELM', 700, 760, 150, 110, () => onOpen('helm'), 'top'),                  // his left monitor opens the Helm station
    hs('HELM ', 1070, 760, 150, 110, () => onOpen('helm'), 'top'),                // and his right one (owner, 2026-11-30: the big view of the HLM panel)
    hs('◂ WALKWAY', 0, 1130, 230, 310, () => onOpen('walkway'), 'mid'),          // the bottom-left corner leaves the bridge
    // desk controls drawn in the art (owner, 2026-11-27): the two yellow keys left of the centre display step the range; the round trackpad right of it is DSP
    keyCap('+', [[532, 1176], [565, 1176], [558, 1202], [525, 1202]]), keyCap('−', [[516, 1226], [551, 1226], [544, 1254], [509, 1254]]),
    tpLamp, alarmLamp,
    hs('ALARM', 360, 1150, 130, 80, pressAlarm, 'top', 'desk-key'),
    hs('RANGE +', 478, 1161, 125, 55, () => consoleApi.zoom(-1), 'top', 'desk-key'),
    hs('RANGE −', 464, 1216, 125, 64, () => consoleApi.zoom(1), 'bottom', 'desk-key'),
    hs('MANUAL', 1650, 1130, 260, 180, () => onOpen('manual'), 'top'),             // the book right of the desk: the Captain's Manual (owner, 2026-11-29)
    hs('DSP', 1322, 1161, 150, 118, () => { consoleApi.toggleDsp(); tpLamp.classList.toggle('on', consoleApi.dsp); }, 'top', 'desk-key'),
  );


  // quarters
  const qimg = artImg('quarters');
  // Two things to collect, lying flat: the communicator pin on the desk and the PED on the bed.
  // flat(): a w x h item turned by `rot` degrees on a surface seen from the front, so it is squashed vertically.
  const flat = (cx, cy, w, h, rot, squash) => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => {
    const a = rot * Math.PI / 180; return [cx + x * Math.cos(a) - y * Math.sin(a), cy + (x * Math.sin(a) + y * Math.cos(a)) * squash];
  });
  const pinArt = el('div', { class: 'item-pin' }, el('img', { src: 'assets/comm-pin-v2.webp', alt: '', draggable: 'false' }));
  const pedArt = el('div', { class: 'item-ped' }, el('i'), el('img', { src: 'assets/pda-frame.webp', alt: '', draggable: 'false' }));
  const pinVis = slanted('item', pinArt, 66, 100, flat(1466, 926, 66, 100, -10, 0.34));   // in the wedge of desk top left of the laptop (checked in a stage-size screenshot)
  const pedVis = slanted('item', pedArt, 120, 213, flat(470, 1068, 120, 213, 62, 0.37));   // on the blanket, clear of the mattress edge
  const grab = (label, tag, x, y, w, h, target) => el('button', { class: 'pickup', hidden: true, style: `left:${x}px;top:${y}px;width:${w}px;height:${h}px`, 'aria-label': label, onclick: () => onOpen(target) }, el('span', { class: 'tag', text: tag }));
  const pinGrab = grab('Pick up communicator', 'COMMUNICATOR', 1390, 870, 150, 110, 'pickup'), pedGrab = grab('Pick up PED', 'PED', 370, 1005, 200, 125, 'pickup-ped');
  pinVis.hidden = pedVis.hidden = true;
  const qscreen = createQuartersScreen(651, 245);   // the wall screen (art 465-812 x 274-404, x 1.875 / 1.88): cycles NAV, view, sonar, AURAs, ship status
  quarters.append(qimg, box('qscreen under', 872, 515, 651, 245, [qscreen.root]),
    hs('LOGBOOK', 1480, 740, 340, 300, () => onOpen('log'), 'top'),
    hs('SLEEP', 0, 930, 750, 430, () => onOpen('sleep'), 'mid'),
    hs('TO WALKWAY', 800, 1150, 570, 290, () => onOpen('walkway'), 'mid'),
    pinVis, pedVis, pinGrab, pedGrab);
  // walkway hub (concept art A1): a tap area on each door, a lit sign on each black panel above a door.
  // Corners are the four corners of the glass in stage pixels (art is cropped to 1920x1080).
  const door = (label, x, y, w, h, target, tagged = false) => el('button', { class: `door${tagged ? ' tagged' : ''}`, style: `left:${x}px;top:${y}px;width:${w}px;height:${h}px`, 'aria-label': label, onclick: () => onOpen(target) }, tagged ? el('span', { text: label }) : null);
  const sign = (text, corners, h = 120, size = 56) => slanted('wsign-box under', el('div', { class: 'wsign', style: `height:${h}px;font-size:${size}px`, text }), 412, h, corners);
  // Walkway A1 (the owner's picture of 2026-11-27, 1024x765; art px x 1.875 across, x 1.88 down): a straight corridor, the bridge at the end.
  // Near left door Science, far left Medical, near right Quarters (the far right door is not used yet). Signs on the black panels above.
  const walkway = el('div', { class: 'scene walkway', hidden: true });
  walkway.append(
    artImg('walkway'),
    el('div', { class: 'an-sign one under', style: 'left:853px;top:414px;width:216px;height:56px' }, el('div', { text: 'BRIDGE' })),
    sign('SCIENCE', [[251, 70], [448, 201], [448, 314], [251, 182]], 150, 50),
    sign('MEDICAL', [[463, 226], [566, 288], [566, 389], [463, 329]], 150, 50),
    sign('QUARTERS', [[1472, 201], [1669, 70], [1669, 182], [1472, 314]], 150, 50),
    door('SCIENCE', 190, 270, 210, 950, 'enter-science'),
    door('MEDICAL', 455, 370, 115, 690, 'enter-medbay'),
    door('QUARTERS', 1520, 270, 210, 950, 'quarters'),
    door('BRIDGE', 820, 495, 320, 390, 'bridge'),
    hs('TO THE HUB ▼', 500, 1230, 920, 210, () => onOpen('walkway2'), 'mid'));      // walk on to the next section
  // Walkway AN-1 (the owner's picture of 2026-11-27): the left end door is the Launch Bay, the near right door Engineering, the wall screen
  // aft of it the ship map (the right end door and the near left door are not used yet). The floor at the bottom goes back to A1.
  // The dry dock (owner, 2026-12-10; a placeholder picture): a room, reached through the airlock door (LAUNCH BAY 2) of the launch bay while the ship is in the dry dock at Woods Hole.
  // Tap the submarine: back to the launch bay (airlock sounds). Tap anywhere else: talk to Manny, the yard foreman (the quote). Sprites to tap come later (owner).
  const ddFx = createDryDockFx(); window.__ddFx = ddFx;   // tests
  const drydock = el('div', { class: 'scene drydock', hidden: true });
  const talk = hs('MANNY', 0, 0, 1920, 1440, () => onOpen('drydock-talk'), 'top'); talk.classList.add('dd-talk');
  const subBtn = hs('THE AQUA NOVA', 0, 0, 1920, 1440, () => onOpen('drydock-sub'), 'mid'); subBtn.classList.add('dd-sub');   // clipped to the hull below
  subBtn.style.clipPath = 'polygon(' + [[78, 545], [130, 440], [300, 350], [520, 315], [780, 305], [1040, 300], [1110, 320], [1060, 420], [900, 470], [700, 560], [500, 625], [250, 610], [110, 590]].map(([x, y]) => `${(x / 11.52).toFixed(1)}% ${(y / 8.64).toFixed(1)}%`).join(',') + ')';
  // Manny's dialogue (owner, 2026-12-13): his picture fills the room, a text box lower right carries his words and two answers. In the room, no pop-up.
  const ddText = el('div', { class: 'dd-dlg-text' }), ddNote = el('div', { class: 'dd-dlg-btns' });
  const ddDlg = el('div', { class: 'dd-dialogue', hidden: true }, scenePic('yardForeman', 'dd-dlg-pic'),
    el('div', { class: 'dd-dlg-box side-' + textSide('yardForeman') }, el('div', { class: 'dd-dlg-who' }, portrait('yardForeman', 'dd-dlg-face'), el('b', { text: 'MANNY TAVARES · YARD FOREMAN' })), ddText, ddNote));
  const ddBtn = (t, fn) => el('button', { class: 'btn', text: t, onclick: fn });
  ddNote.append(ddBtn('Yard quote', () => { ddDlg.hidden = true; onOpen('drydock-quote'); }), ddBtn('Done', () => { ddDlg.hidden = true; }));
  drydock.append(artImg('drydock'), ddFx.el, talk, subBtn, ddDlg);
  const walkway2 = el('div', { class: 'scene walkway2', hidden: true });
  // the wall screen aft of the Engineering door (owner, 2026-12-06): a ship map at the room's own pixel size (art 245-261 x 90-109; its glass is
  // 16 x 18 art pixels), the ship bow to the right with a blinking dot at the hub. A tap opens the full ship map (stations/shipmap.js).
  const mapCv = el('canvas', { class: 'map-cv', width: 16, height: 18 }), mapG = mapCv.getContext('2d');
  const MAP_UP = ['...#...', '..###..', '..###..', '.#####.', '#######', '#######', '.#####.', '..###..', '...#...', '...#...', '...#...', '...#...', '..###..', '.#.#.#.'];
  const MAP_SHIP = Array.from({ length: 7 }, (_, y) => Array.from({ length: 14 }, (_, x) => MAP_UP[13 - x][y]).join(''));   // a quarter turn: the bow to the right, as the full ship map and every ship picture (owner, 2026-12-09)
  const drawMap = (dot) => {
    mapG.fillStyle = '#0B0F1A'; mapG.fillRect(0, 0, 16, 18);
    mapG.fillStyle = '#263B59'; mapG.fillRect(0, 0, 16, 1); mapG.fillRect(0, 17, 16, 1); mapG.fillRect(0, 0, 1, 18); mapG.fillRect(15, 0, 1, 18);
    MAP_SHIP.forEach((row, y) => [...row].forEach((c, x) => { if (c !== '#') return; const edge = x === 0 || x === 13 || row[x - 1] !== '#' || row[x + 1] !== '#' || !MAP_SHIP[y - 1] || MAP_SHIP[y - 1][x] !== '#' || !MAP_SHIP[y + 1] || MAP_SHIP[y + 1][x] !== '#'; mapG.fillStyle = edge ? '#FFFDF5' : '#1D2B53'; mapG.fillRect(1 + x, 5 + y, 1, 1); }));
    if (dot) { mapG.fillStyle = '#FFE066'; mapG.fillRect(7, 8, 1, 1); }   // the hub: about 40 % of the way back from the bow
  };
  drawMap(true);
  let mapDot = true; setInterval(() => { if (walkway2.hidden) return; mapDot = !mapDot; drawMap(mapDot); }, 600);
  walkway2.append(
    artImg('walkway2'),
    el('div', { class: 'an-sign one under', style: 'left:600px;top:432px;width:163px;height:44px;font-size:21px;letter-spacing:.06em' }, el('div', { text: 'LAUNCH BAY' })),
    door('LAUNCH BAY', 562, 479, 244, 320, 'launchbay'),
    sign('ENGINEERING', [[1721, 329], [1866, 267], [1869, 344], [1723, 385]], 150, 40),   // the black panel above the near right door
    door('ENGINEERING', 1697, 376, 206, 620, 'enter-engineering'),
    slanted('lock-box under', mapCv, 16, 18, [[1473, 558], [1566, 540], [1566, 654], [1473, 654]]),
    hs('SHIP MAP', 1455, 525, 130, 150, () => onOpen('shipmap'), 'bottom'),
    hs('TO THE MAIN CORRIDOR ▼', 500, 1230, 920, 210, () => onOpen('walkway'), 'mid'));
  // science lab (science.png, 1920x1080): five cut-outs hold live screens that open the stations they show. The door leads out to the walkway.
  const sci = { banner: el('div', { class: 'sciscr' }), samples: el('div', { class: 'sciscr' }), analysis: el('div', { class: 'sciscr' }), research: el('div', { class: 'sciscr' }), remora: el('div', { class: 'sciscr' }) };
  const sciFrame = artImg('science');
  const science = el('div', { class: 'scene science', hidden: true });
  const rect2 = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  science.append(
    sciFrame,
    // the picture is opaque, so the live screens sit on top of its dark screens (art px x 6 for the stage)
    slanted('under', sci.banner, 350, 72, [[756, 326], [1073, 326], [1073, 384], [756, 384]]),     // the bar on the back wall (corners measured on the art, owner 2026-12-01: the screens did not fit)
    slanted('under', sci.samples, 250, 206, [[1200, 514], [1335, 514], [1335, 627], [1202, 627]]),  // the black screen on the right wall
    slanted('under', sci.analysis, 230, 290, [[1697, 715], [1778, 719], [1778, 830], [1697, 811]]),  // Main Computer (the CRT): its glass only
    slanted('under', sci.research, 160, 300, [[0, 371], [165, 358], [165, 691], [0, 700]]),         // the left wall monitor
    slanted('under', sci.remora, 190, 130, [[585, 672], [698, 672], [699, 749], [598, 758]]),       // the ROV console
    hs('SAMPLES', 955, 810, 450, 450, () => onOpen('lab-samples'), 'top'),        // the island bench
    hs('SAMPLES', 0, 700, 300, 400, () => onOpen('lab-samples'), 'top'),          // the left bench, test tubes and microscope
    hs('ANALYSIS', 1550, 380, 370, 290, () => onOpen('lab-analysis'), 'top'),     // the reagent shelves on the right
    hs('RESEARCH', 300, 520, 260, 240, () => onOpen('lab-research'), 'bottom'),   // the aquarium
    hs('WALKWAY ▸', 835, 480, 215, 330, () => onOpen('walkway'), 'mid'),          // the door
    hs('SAMPLES', 1170, 500, 190, 120, () => onOpen('lab-samples'), 'bottom'),    // the screen on the right wall
    hs('MAIN COMPUTER', 1660, 690, 220, 160, () => onOpen('lab'), 'bottom'),
    hs('RESEARCH COMPUTER', 0, 360, 180, 270, () => onOpen('lab-research'), 'bottom'),
    hs('ROV STATION', 540, 650, 190, 140, () => onOpen('remora'), 'bottom'));
  // medbay (the owner's picture, 512x382, cropped from 512x512; art px x 3.75 across, x 3.77 down). Treatment and crew health are not built yet; the exam table is a locked tap area for now.
  const medbay = el('div', { class: 'scene medbay', hidden: true });
  const mbRead = el('div', { class: 'mb-read' });
  const mbView = el('div', { class: 'mb-view under' }, [el('div', { class: 'mb-snow' }), el('div', { class: 'mb-snow s2' }), mbRead]);   // on top of the painted window: drifting snow, the depth readout, darker with depth
  medbay.append(artImg('medbay'), mbView,
    hs('EXAM TABLE', 1070, 770, 600, 490, () => onOpen('medbay-station'), 'mid', 'locked'),
    hs('WALKWAY ▸', 1669, 377, 225, 509, () => onOpen('walkway'), 'mid'));   // the round hatch on the right
  // launch bay (TempLaunchbay art, 1920x1080, a temporary frame): the control console is on the left, the door to the walkway beyond it,
  // the inner airlock straight ahead, Remora and a second craft on their racks to the right. The ceiling map will show door and tether status.
  const bay = el('div', { class: 'scene bay', hidden: true });
  const bayLock = hs('INNER DOOR', 730, 490, 470, 350, () => onOpen('bay-airlock'), 'mid', 'locked');
  // the owner's picture (1024x765; art px x 1.875 across, x 1.88 down, 2026-11-27): a live screen on the console, the bay's sign (now LAUNCH BAY 2) on the black
  // panel above the inner airlock, and the light tube right of the airlock door shows the pressure difference (fills while the lock floods).
  const lbScr = el('div', { class: 'escr main lbscr' });
  // the airlock gauge (owner, 2026-12-01): on the black display right of the inner door, fitted to its corners (it leans with the wall) and
  // drawn at a few pixels (a 10 x 20 canvas, blown up in blocks) like the art round it. Eight segments fill amber from the bottom as the
  // lock floods to sea pressure and empty as it drains; at rest a dim cyan frame and one lit segment: dry.
  const lockCv = el('canvas', { class: 'lock-cv', width: 10, height: 20 }), lockG = lockCv.getContext('2d');
  const drawLock = (level, cyc) => {
    lockG.fillStyle = '#0B0F1A'; lockG.fillRect(0, 0, 10, 20);
    lockG.fillStyle = cyc ? '#6E4730' : '#263B59'; lockG.fillRect(1, 1, 8, 1); lockG.fillRect(1, 18, 8, 1); lockG.fillRect(1, 1, 1, 18); lockG.fillRect(8, 1, 1, 18);   // frame
    const n = cyc ? Math.max(1, Math.round(level * 8)) : 1;
    for (let i = 0; i < 8; i++) { lockG.fillStyle = i < n ? (cyc ? (i === n - 1 ? '#FFE066' : '#FFB838') : '#5CD1D4') : '#12161F'; lockG.fillRect(3, 16 - i * 2, 4, 1); }
  };
  drawLock(0, false);
  const lockBar = slanted('lock-box under', lockCv, 10, 20, [[1125, 625], [1161, 629], [1161, 700], [1125, 702]]);
  bay.append(artImg('launchbay'),
    slanted('under', lbScr, 300, 150, [[105, 696], [338, 686], [390, 808], [150, 846]]),        // the console's main screen
    el('div', { class: 'an-sign one under', style: 'left:784px;top:408px;width:347px;height:71px;font-size:30px;letter-spacing:.06em' }, el('div', { text: 'LAUNCH BAY 2' })),   // owner, 2026-12-03: the sign over the inner door
    lockBar,
    hs('BAY CONTROL', 0, 690, 525, 630, () => onOpen('bay'), 'mid'),                       // the console: doors, craft, charging
    hs('◂ WALKWAY', 425, 460, 145, 320, () => onOpen('walkway2'), 'mid'),                  // the door right of the fire extinguisher
    bayLock,   // the inner airlock door (LAUNCH BAY 2): the way out to the dock; locked unless the ship is in the dry dock
    hs('REMORA', 1275, 640, 645, 375, () => onOpen('remora'), 'mid'));                     // the craft on the racks
  // Crew in their rooms (owner, 2026-11-29: so Engineering and the launch bay are not deserted). Sprites from tools/sprite_art.py: [w, h, feet x]
  // per pose (the whole 5 x 2 sheet), all at one scale. A crew member is placed only when nobody can see it happen: on entering the room, and while
  // the communicator covers the screen. Each time: a random spot on the floor (sized for its distance), a random pose, sometimes mirrored.
  // Only the figure's middle takes taps, and the spots keep clear of the room's working tap areas (consoles, Remora).
  // sizes at the rooms' pixel grid (tools/sprite_art.py density() and blocky(), owner 2026-12-01: the sprites had three times the rooms' detail; 2 px blocks)
  const SPRITES = { engineering: [[108, 250, 63], [92, 252, 48], [142, 254, 64], [94, 252, 53], [88, 252, 47], [124, 238, 65], [130, 220, 66], [156, 180, 78], [94, 240, 54], [142, 238, 65]],
    security: [[104, 266, 51], [112, 266, 60], [150, 266, 62], [108, 266, 61], [94, 266, 48], [152, 250, 74], [156, 246, 78], [144, 248, 76], [108, 256, 58], [136, 256, 69]],
    security_vest: [[122, 266, 63], [106, 266, 54], [170, 266, 76], [120, 266, 65], [112, 266, 60], [162, 260, 82], [156, 248, 77], [152, 250, 77], [126, 254, 60], [150, 252, 74]],
    science: [[86, 224, 44], [84, 222, 42], [110, 224, 44], [84, 224, 44], [100, 224, 47], [130, 220, 65], [128, 148, 66], [86, 220, 41], [86, 222, 44], [128, 220, 58]] };
  const WALK_STRIDE = 0.58, WALK_SPEED = 0.55;   // a stride (two steps) as a share of her height, measured on the sheet; walking speed in heights a second
  // Walk cycles are OFF (owner, 2026-12-09: the generated sheets do not have the right order of movements). With no entry a crew member just moves to the next spot.
  // To bring Dr. Patel's walk back, put this line back in: WALK = { science: [...frames below...] }.
  const WALK_SAVED = { science: [[76, 220, 50], [70, 222, 51], [78, 220, 50], [98, 222, 61], [72, 222, 45], [70, 220, 43], [74, 220, 50]] };   // tools/patel_walk.py: [w, h, body x]
  const WALK = {};
  const POSES = [0, 1, 3, 4, 6, 7, 8];   // the open-hand (2) and pointing (9) poses are for talking to someone; the walking pose (5) looked odd standing still (owner, 2026-11-30)
  // floor spots: feet x, feet y on the stage; heights follow the room's perspective (horizon y, and a height at a reference y)
  const ROOMS_FLOOR = {
    engineering: { horizon: 527, refY: 1082, refH: 470, spots: [[1150, 1082], [1700, 1095], [1360, 1240], [1560, 1170], [1250, 1120]] },
    security: { horizon: 580, refY: 1078, refH: 500, spots: [[1150, 1078], [980, 1180], [1080, 1300], [860, 1250], [1180, 1150]] },
    // Dr. Patel in the science lab (owner, 2026-12-01). Her "at a console" pose (7) has its own place: at the ROV console, facing it
    // (mirrored), her hand on its panel. The other poses stand in the aisles, clear of the island bench.
    // Scale measured on the room (owner, 2026-12-01: she looked small beside a waist-high counter): the island bench (about 0.95 m) and the
    // ROV console's desk; the lens is long, so size changes slowly with distance (horizon far above), and no cap (maxK) near the front.
    // Pose 7 (at a console) has two places: in front of the ROV console, and at the left end of the sample table, her hands on its top.
    // owner, 2026-12-01 (second look): bigger in the foreground (horizon 250); at the ROV console facing left, her left hand on its left
    // joystick; at the sample table her shoe almost at its side; by the main computer close to its desk, not out in the aisle.
    science: { horizon: 250, refY: 1026, refH: 504, maxK: 3, spots: [[825, 1204], [694, 1364], [947, 1364], [1655, 1300]], poses: [0, 1, 3, 4, 6, 7, 8], at: { 7: [{ spot: [737, 1092], flip: true }, { spot: [872, 1150], flip: false }] } },
  };
  // Washington wears his vest (AQUA NOVA on the tape) when there is security work about (owner, 2026-11-30): general quarters, a poaching
  // or patrol mission, a rescue (his team stands ready to board), an identified hostile within 12 nm, or alongside an unfriendly port.
  const VEST_REASONS = new Set(['poaching', 'sinking', 'survivors', 'disabled_ship', 'disabled_sub']);
  function vestOn() {
    const s = sim.s; if (E.alarmOn()) return true;
    const d = activeDef(); if (d && d.gen && (d.gen.type === 'patrol' || VEST_REASONS.has(d.gen.reason) || d.gen.distress)) return true;
    if ((traffic.active || []).some((a) => a.v.stance === 'hostile' && a.v.ident && a.nm <= 12)) return true;
    return !!(s.docked && s.at && enemyDock(s.at));
  }
  function crewSprite(id, label) {
    const sheetId = () => (id === 'security' && vestOn() ? 'security_vest' : id);
    let frames = SPRITES[id]; const floor = ROOMS_FLOOR[id], img = el('img', { class: 'crew-sprite-img', alt: '', draggable: 'false' });
    // The whole figure takes taps, pixel by pixel (owner, 2026-11-29: a tap on Washington's arm missed the old middle strip). A tap on the
    // transparent space around the figure goes through to whatever is behind it (a console, Remora), so the sprite never blocks a tap area.
    const box = el('button', { class: 'crew-sprite', 'aria-label': label, onclick: (e) => tapped(e) }, img, el('span', { class: 'tag top', text: label }));
    const alphaCv = document.createElement('canvas'), actx = alphaCv.getContext('2d', { willReadFrequently: true }); let alphaFor = '';
    const onFigure = (e) => {
      if (!img.complete || !img.naturalWidth) return true;
      if (alphaFor !== img.src) { alphaCv.width = img.naturalWidth; alphaCv.height = img.naturalHeight; actx.clearRect(0, 0, alphaCv.width, alphaCv.height); actx.drawImage(img, 0, 0); alphaFor = img.src; }
      const r = img.getBoundingClientRect(); let u = (e.clientX - r.left) / r.width; const v = (e.clientY - r.top) / r.height;
      if (drawnFlip) u = 1 - u;
      const x = u * alphaCv.width, y = v * alphaCv.height, m = alphaCv.width * 0.06;   // a finger's width of margin around the figure
      try { for (const [dx, dy] of [[0, 0], [m, 0], [-m, 0], [0, m], [0, -m], [m, m], [-m, -m], [m, -m], [-m, m]]) { const px = Math.round(x + dx), py = Math.round(y + dy); if (px >= 0 && py >= 0 && px < alphaCv.width && py < alphaCv.height && actx.getImageData(px, py, 1, 1).data[3] > 40) return true; } } catch (err) { return true; }
      return false;
    };
    const tapped = (e) => {
      if (!e.clientX && !e.clientY) { onOpen(`talk-${id}`); return; }   // a keyboard or scripted press
      if (onFigure(e)) { onOpen(`talk-${id}`); return; }
      box.style.pointerEvents = 'none'; const under = document.elementFromPoint(e.clientX, e.clientY); box.style.pointerEvents = '';
      const target = under && under.closest('button'); if (target && target !== box) target.click();
    };
    let cur = { pose: 0, spot: floor.spots[0], flip: false }, drawnFlip = false;
    const draw = () => {
      const sid = sheetId(); frames = SPRITES[sid];
      const { pose, spot: [fx0, fy] } = cur, flip = cur.flip && sid !== 'security_vest', [w, h, fx] = frames[pose], q = getQuality(); drawnFlip = flip;   // the vest is never mirrored: its lettering would read backwards
      const k = Math.min(floor.maxK || 1.3, (fy - floor.horizon) / (floor.refY - floor.horizon)) * floor.refH / frames[0][1];
      const left = flip ? fx0 - (w - fx) * k : fx0 - fx * k;   // the feet stay on the spot whichever way they face
      img.src = `retro/assets/crew/sprites/${sid}_${pose}.${q === 'retro' ? 'png' : 'webp'}`; alphaFor = ''; img.classList.toggle('px', q === 'retro'); img.classList.toggle('flip', flip);
      Object.assign(box.style, { left: `${Math.round(left)}px`, top: `${Math.round(fy - h * k)}px`, width: `${Math.round(w * k)}px`, height: `${Math.round(h * k)}px`, zIndex: String(2 + Math.round(fy / 100)) });
    };
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    // Walking (owner, 2026-12-01: Dr. Patel's walk cycle). A crew member with a walk (WALK[id]) sometimes walks to the next place while the
    // Captain is in the room: 8 frames facing right (mirrored to go left), sized for the floor's perspective as she goes, about 0.8 of her
    // height a second. A tap still talks to her; the communicator opening puts her somewhere new at once, unseen, as before.
    const walkF = WALK[id]; let walking = null;
    const walkSrc = (n) => `retro/assets/crew/sprites/${id}_walk_${n}.${getQuality() === 'retro' ? 'png' : 'webp'}`;
    const kAt = (fy) => Math.min(floor.maxK || 1.3, (fy - floor.horizon) / (floor.refY - floor.horizon)) * floor.refH / frames[0][1];
    const stopWalk = () => { if (walking) { cancelAnimationFrame(walking.raf); walking = null; } };
    // next: { pose, spot, flip }; via: points to pass on the way (round a table); done: called on arrival
    box.walkTo = (next, via = [], done = null) => {
      stopWalk(); if (!walkF) { box.pending = next; if (done) done(); return; }   // no walk drawn (2026-12-09): she must not jump while the Captain watches. The move waits until the room is covered (patel.tick), as place() does
      const q = getQuality(); if (walkF.preQ !== q) { walkF.preQ = q; walkF.pre = walkF.map((_, n) => { const i = new Image(); i.src = walkSrc(n); if (i.decode) i.decode().catch(() => {}); return i; }); }   // decoded before the first step
      const pts = [cur.spot, ...via, next.spot], t0 = performance.now(); let leg = 0, dist = 0, last = t0, phase = 0, px0 = null;
      const step = (now) => {
        const g = Math.min(0.1, (now - last) / 1000); last = now;
        const [x0, y0] = pts[leg], [x1, y1] = pts[leg + 1], flip = x1 < x0 - 2 || (Math.abs(x1 - x0) <= 2 && drawnFlip);
        const len = Math.hypot(x1 - x0, (y1 - y0) * 1.6) || 1;   // the floor is foreshortened: a step toward us covers less screen
        dist += WALK_SPEED * frames[0][1] * kAt(y0 + (y1 - y0) * Math.min(1, dist / len)) * g;   // her drawn height x WALK_SPEED a second
        if (dist >= len) { leg++; dist = 0; if (leg >= pts.length - 1) { walking = null; cur = next; draw(); if (done) done(); return; } }
        const [ax0, ay0] = pts[leg], [ax1, ay1] = pts[leg + 1], fl = ax1 < ax0 - 2 || (Math.abs(ax1 - ax0) <= 2 && flip);
        const f = Math.min(1, dist / (Math.hypot(ax1 - ax0, (ay1 - ay0) * 1.6) || 1)), x = ax0 + (ax1 - ax0) * f, y = ay0 + (ay1 - ay0) * f;
        // the legs follow the ground covered, not the clock (owner, 2026-12-01: "stilted"): one stride (two steps) per WALK_STRIDE of her
        // height, so a planted boot stays put. The sheet's steps are 3 frames and 4 frames long; each step gets half the stride.
        if (px0) phase = (phase + Math.hypot(x - px0[0], y - px0[1]) / (WALK_STRIDE * frames[0][1] * kAt(y))) % 1; px0 = [x, y];
        const n = phase < 0.5 ? Math.min(2, Math.floor(phase * 6)) : 3 + Math.min(3, Math.floor((phase - 0.5) * 8));
        const [w, h, ax] = walkF[n], kk = Math.round(kAt(y) * 40) / 40; drawnFlip = fl;   // her size changes in small steps, not every frame: walking toward us the pixels shimmered (owner, 2026-12-02: "flutters")
        // the picture changes only when the frame does (owner, 2026-12-01, iPad: setting src every screen refresh restarted the load in
        // Safari, so the old standing picture stayed up and she slid along with no steps)
        const src = walkSrc(n); if (img.getAttribute('src') !== src) { img.src = src; alphaFor = ''; }
        img.classList.toggle('px', getQuality() === 'retro'); img.classList.toggle('flip', fl);
        Object.assign(box.style, { left: `${Math.round(fl ? x - (w - ax) * kk : x - ax * kk)}px`, top: `${Math.round(y - h * kk)}px`, width: `${Math.round(w * kk)}px`, height: `${Math.round(h * kk)}px`, zIndex: String(2 + Math.round(y / 100)) });
        walking.raf = requestAnimationFrame(step);
      };
      walking = { raf: requestAnimationFrame(step) };
    };
    box.cur = () => cur;
    box.walking = () => !!walking;
    box.applyPending = () => { if (box.pending) { cur = box.pending; box.pending = null; draw(); return true; } return false; };   // a move that waited until the Captain could not see it
    box.place = () => {
      stopWalk(); box.pending = null;
      const ruled = box.placeRule && box.placeRule(pick); if (ruled) { cur = ruled; draw(); return; }   // the room's own rule (the lab: at the ROV station while Remora is out)
      const spots = floor.spots.filter((p) => p !== cur.spot), pose = pick(floor.poses || POSES), atp = floor.at && floor.at[pose], at = Array.isArray(atp) ? pick(atp) : atp;
      cur = at ? { pose, spot: at.spot, flip: at.flip } : { pose, spot: pick(spots), flip: Math.random() < 0.5 }; draw();   // a pose tied to a place (at a console) goes there
    };
    draw(); window.addEventListener('art-change', draw);
    if (id === 'security') { let was = vestOn(); sim.on((type) => { if (type === 'general-alarm') { was = vestOn(); draw(); } }); setInterval(() => { const v = vestOn(); if (v !== was) { was = v; draw(); } }, 2000); }   // into the vest, or out of it
    box.setFor = (c) => { cur = c; draw(); };   // tests: a chosen spot and pose
    box.spots = floor.spots;
    return box;
  }
  const doyle = crewSprite('engineering', 'CHIEF DOYLE'), washington = crewSprite('security', 'LT. WASHINGTON'), patel = crewSprite('science', 'DR. PATEL');
  window.__crewSprites = { engineering: doyle, security: washington, science: patel };   // tests
  const syncAway = () => { const gone = awayCrew(); doyle.hidden = gone.has('engineering'); washington.hidden = gone.has('security'); patel.hidden = gone.has('science'); };   // on an away mission: in no room (B-021)
  science.append(patel);
  { // Dr. Patel in the lab (owner, 2026-12-01). Her walk is drawn facing the front, to the left or the right, so she never walks away from us:
    // only sideways or toward the front. The island table (TABLE) is walked round by the front aisle (AISLE_Y).
    //  - Remora out: she is at the ROV station, put there unseen (entering the lab, or while a station or the communicator covers it).
    //  - An analysis or research running: she waits for it, pacing the front aisle: a few seconds left, a pause in a standing pose, then right.
    //  - Otherwise: now and then she walks to another place she can reach going sideways or forward, and takes a pose there.
    const F = ROOMS_FLOOR.science, ROV_AT = { pose: 7, spot: F.at[7][0].spot, flip: F.at[7][0].flip }, STAND = [0, 1, 3, 4, 8];
    const AISLE_Y = 1335, AISLE = [660, 1700], TABLE = [940, 970, 1420, 1290];   // the island table's footprint on the stage, with room for her feet
    const rovOut = () => !!(sim.s.rov && !sim.s.rov.lost);
    const labBusy = () => { if (jobs().length) return true; const r = researching(); return Array.isArray(r) ? r.length > 0 : !!r; };
    const hits = (a, b) => { for (let t = 0; t <= 1; t += 0.05) { const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t; if (x > TABLE[0] && x < TABLE[2] && y > TABLE[1] && y < TABLE[3]) return true; } return false; };
    /** The way from a to b without walking away from us: [] (straight), [a point on the aisle] (round the table), or null (she cannot walk it). */
    // forward always on a slant (owner, 2026-12-02: her walk faces front-left or front-right; straight toward us it looked wrong)
    const slant = (a, toward, y) => { const dy = y - a[1], dir = toward >= a[0] ? 1 : -1; return [Math.max(AISLE[0], Math.min(AISLE[1], a[0] + dir * Math.max(60, dy))), y]; };
    const route = (a, b) => { if (b[1] < a[1] - 40) return null;   // a little back is still sideways
      const steep = Math.abs(b[0] - a[0]) < 0.6 * (b[1] - a[1]);   // more toward us than across: put a slanted leg in first
      if (!hits(a, b) && !steep) return [];
      if (!hits(a, b) && steep) { const v = slant(a, b[0] + (b[0] >= a[0] ? 1 : -1) * 200, a[1] + (b[1] - a[1]) * 0.6); return hits(a, v) || hits(v, b) ? [] : [v]; }
      if (b[1] < AISLE_Y - 40) return null; const v = slant(a, b[0], AISLE_Y); return hits(a, v) || hits(v, b) ? null : [v]; };
    const one = (a) => a[Math.floor(Math.random() * a.length)];
    patel.placeRule = (pick) => rovOut() ? { ...ROV_AT } : labBusy() ? { pose: pick(STAND), spot: [AISLE[0] + Math.random() * (AISLE[1] - AISLE[0]), AISLE_Y], flip: Math.random() < 0.5 } : null;
    const covered = () => !!document.querySelector('#comm-pop:not([hidden]), #station:not([hidden]), #ped-pop:not([hidden])');
    let due = 0, dir = 1;
    const rest = (lo, hi) => { due = Date.now() + lo + Math.random() * (hi - lo); };
    patel.tick = () => {
      const now = Date.now(), c = patel.cur();
      if (science.hidden || patel.paused) { due = 0; return; }   // paused: tests drive her by hand
      if (rovOut() && c.spot !== ROV_AT.spot && !patel.walking() && (covered() || document.hidden)) { patel.setFor({ ...ROV_AT }); return; }   // to her console, unseen
      if ((document.hidden || covered()) && patel.applyPending()) return;   // the move she was going to make, now unseen
      if (document.hidden || covered() || patel.walking()) return;
      if (!due) { rest(4000, 9000); return; }
      if (now < due || rovOut()) return;
      const [x, y] = c.spot;
      if (labBusy()) {   // waiting on the lab: pace the front aisle
        if (y < AISLE_Y - 25) { const to = slant(c.spot, x < (AISLE[0] + AISLE[1]) / 2 ? AISLE[1] : AISLE[0], AISLE_Y), via = route(c.spot, to); if (via) { patel.walkTo({ pose: one(STAND), spot: to, flip: to[0] < x }, via, () => rest(3000, 7000)); return; } }
        // pacing (owner, 2026-12-02): each leg goes to a random point in the whole room on the far side of her, at least 150 px away
        if ((dir > 0 && x > AISLE[1] - 150) || (dir < 0 && x < AISLE[0] + 150)) dir = -dir;
        const lo = dir > 0 ? x + 150 : AISLE[0], hi = dir > 0 ? AISLE[1] : x - 150, nx = lo + Math.random() * Math.max(0, hi - lo); dir = -dir;
        patel.walkTo({ pose: one(STAND), spot: [nx, AISLE_Y], flip: nx < x }, [], () => rest(3000, 7000));
        return;
      }
      // idle: another place she can reach walking sideways or forward
      const all = [...F.spots.map((p) => ({ pose: one(STAND), spot: p, flip: Math.random() < 0.5 })), ...F.at[7].map((q) => ({ pose: 7, spot: q.spot, flip: q.flip }))];
      const ok = all.filter((n) => n.spot !== c.spot && route(c.spot, n.spot) !== null);
      if (ok.length) { const n = one(ok); patel.walkTo(n, route(c.spot, n.spot), () => rest(25000, 55000)); }
      else { const nx = x > (AISLE[0] + AISLE[1]) / 2 ? x - 400 : x + 400; patel.walkTo({ pose: one(STAND), spot: [nx, Math.max(y, AISLE_Y)], flip: nx < x }, [], () => rest(25000, 55000)); }
    };
    patel.route = route;   // tests
    setInterval(patel.tick, 1000);
    sim.on((type) => { if (type === 'bay-launched' || type === 'remora-aboard') due = Date.now() + 1500; });
  }

  // engineering (the owner's picture, 1024x765; art px x 1.875 across, x 1.88 down): the console and the power cores open Systems,
  // the octagonal hatch goes back to walkway AN-1, the workbench is locked for now
  const eng = el('div', { class: 'scene engineering', hidden: true });
  // living room (2026-11-26): the power cores glow by the fusion drive's state, the console's three screens show live status, and fire or
  // flooding pulses the room red. Corners measured from the picture (art px x 1.875 across, x 1.88 down).
  const coreL = el('div', { class: 'core', style: 'left:1100px;top:521px;width:125px;height:188px' }), coreR = el('div', { class: 'core', style: 'left:1363px;top:521px;width:125px;height:188px' });
  const scrMain = el('div', { class: 'escr main' }), scrL = el('div', { class: 'escr side' }), scrR = el('div', { class: 'escr side' });
  const alarmV = el('div', { class: 'eng-alarm', hidden: true }), doorLamp = el('div', { class: 'door-lamp', hidden: true, style: 'left:597px;top:458px;width:116px;height:20px' });
  eng.append(artImg('engineering'), coreL, coreR,
    slanted('under', scrMain, 340, 170, [[473, 877], [803, 858], [829, 997], [478, 1045]]),
    slanted('under', scrL, 90, 170, [[362, 890], [444, 885], [465, 1050], [398, 1067]]),
    slanted('under', scrR, 70, 150, [[829, 843], [887, 841], [919, 988], [849, 994]]),
    doorLamp, alarmV,
    hs('ENGINEERING CONSOLE', 262, 828, 760, 600, () => onOpen('eng'), 'top'),
    hs('POWER CORES', 1022, 301, 553, 420, () => onOpen('eng'), 'mid'),
    hs('WORKBENCH', 1031, 725, 581, 273, () => onOpen('eng-bench'), 'mid', 'locked'),
    hs('◂ WALKWAY', 553, 480, 253, 320, () => onOpen('walkway2'), 'mid'));
  eng.append(doyle); bay.append(washington);
  document.addEventListener('crew-talk', (e) => { if (e.detail.id) { doyle.place(); washington.place(); patel.place(); } });   // the communicator covers the room: move them now, unseen   // in front of the room's tap areas: a tap on them talks to them
  // Screens and windows cut out of a room's picture (tools/cut_windows.py) are marked `under`: they go behind the picture, so the frame's edge lies over them.
  for (const room of [quarters, walkway, walkway2, science, medbay, bay, eng]) { const art = room.querySelector(':scope > img.frame'); if (art) room.querySelectorAll(':scope > .under').forEach((n) => room.insertBefore(n, art)); }
  stage.append(bridge, quarters, walkway, walkway2, science, medbay, bay, eng, drydock);
  // Labels are hidden for immersion. Press and hold anywhere on the scene to show them (they stay a moment after release).
  { let t = null, off = null, shown = 0;
    const hide = () => { document.body.classList.remove('show-labels'); };
    stage.addEventListener('pointerdown', (e) => { if (e.button) return; clearTimeout(t); t = setTimeout(() => { shown = Date.now(); clearTimeout(off); document.body.classList.add('show-labels'); }, 500); });
    const up = () => { clearTimeout(t); if (document.body.classList.contains('show-labels')) { clearTimeout(off); off = setTimeout(hide, 2500); } };
    stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
    stage.addEventListener('click', (e) => { if (Date.now() - shown < 600) { e.stopPropagation(); e.preventDefault(); } }, true);   // the press that revealed the labels is not a tap
  }

  const row = (k, v) => `<div><span>${k}</span><b>${v}</b></div>`;
  function updateScience() {
    const sm = samples(), jb = jobs(), s = sim.s, r = s.rov, done = research.done();
    const put = (key, html) => { if (cache.get('sci' + key) !== html) { cache.set('sci' + key, html); sci[key].innerHTML = html; } };
    const mins = (j) => Math.max(1, Math.round((j.end - s.clock) / 60)), pct = (j) => Math.round(Math.max(0, Math.min(1, (s.clock - j.start) / (j.end - j.start))) * 100);
    const tether = r && !r.lost ? Math.round(Math.min(1, tetherOut(r) / tetherLen()) * 100) : 0, held = r ? (r.cargo || []).length : 0;
    const rovTxt = !r ? 'in bay' : r.auto ? 'coming home' : r.go ? 'under way' : r.job ? 'sampling' : 'out';
    const j0 = jb[0], q0 = j0 && sm.find((q) => q.id === j0.sample);
    // Banner: the state of the lab at a glance
    const left = (j) => { const m = Math.max(1, Math.round((j.end - s.clock) / 60)); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min` : `${m} min`; };
    put('banner', `<p>ROV ${rovTxt} | ${tether}% Tether | ${held}/3 Samples</p><p>${j0 && q0 ? `Analysing ${sampleName(q0, sm)} ${pct(j0)}% | ${left(j0)} left${jb.length > 1 ? ` | +${jb.length - 1} queued` : ''}` : 'Labs idle'}</p>`);
    // Upper right: the latest sample and its labels
    const q = sm[sm.length - 1];
    put('samples', `<h4>LATEST SAMPLE</h4>${q ? `<p class="big">${sampleName(q, sm)}</p>${row('Type', SAMPLE_KINDS[q.kind].label)}${row('Place', q.site)}${row('Taken', q.at ? gameDateText(q.at).replace('  ', ', ').slice(0, -3) : '')}${row('Status', q.status === 'done' ? 'analysed' : jb.some((x) => x.sample === q.id) ? 'analysing' : 'raw')}` : '<p class="dim">No samples yet</p>'}`);
    // Main Computer: whatever is being worked on now
    put('analysis', `<h4>MAIN COMPUTER</h4>${j0 && q0 ? `<p class="big">${LABS[j0.lab] ? LABS[j0.lab].name : j0.lab}</p><p>${sampleName(q0, sm)}</p><span class="pbar"><i style="width:${pct(j0)}%"></i></span>${row('Done', pct(j0) + '%')}${row('Time left', left(j0))}${jb.length > 1 ? row('Queued', jb.length - 1) : ''}` : `<p class="big">No analysis running</p><p class="dim">Tap to start one</p>`}`);
    // Research Computer
    put('research', `<h4>UPGRADES</h4>${row('Funds', money(points()))}${row('Installed', done.length)}${installs().length ? row('Installing', installs().length) : ''}`);
    // ROV Station
    put('remora', `<h4>ROV STATION</h4>${row('Remora', rovTxt)}${r ? row('Tether', tether + '%') : ''}${row('Storage', `${held} of 3`)}`);
  }
  function updateBay() {
    const b = bayState(), op = (b.ops && b.ops.shuttle) || null, rop = (b.ops && b.ops.rov) || null, s = sim.s, sh = shuttle();
    const f = op ? Math.min(1, op.t / (op.dur + (op.air || 0))) : 0, level = op ? (op.kind === 'launch' ? f : 1 - f) : 0;   // 0 = at ship pressure, 1 = flooded to sea pressure
    const key = [Math.round(level * 20), op && op.kind, rop && rop.kind, !!s.rov, sh.state, (s.auras || []).length, s.speed > 8].join();
    if (cache.get('bay') === key) return; cache.set('bay', key);
    drawLock(level, !!op);
    const bayW = (o) => (o ? (o.kind === 'launch' ? 'FLOODING' : 'DRAINING') : 'DRY');
    const row = (k, v, cls = '') => `<div class="${cls}"><span>${k}</span><b>${v}</b></div>`;
    lbScr.innerHTML = `<h5>LAUNCH BAY</h5>${row('PORT 2', bayW(op), op ? 'bad' : 'ok')}${row('PORT 5', bayW(rop), rop ? 'bad' : 'ok')}${row('REMORA', s.rov ? 'OUT' : 'ABOARD')}${row('TERN', sh.state === 'bay' ? 'ABOARD' : 'OUT')}${row('AURAS', `${4 - (s.auras || []).length}/4 ABOARD`)}${row('SHIP SPD', s.speed > 8 ? 'TOO FAST' : 'OK', s.speed > 8 ? 'bad' : 'ok')}`;
  }
  function updateEng() {
    const e = E.eng(), s = sim.s, st = E.fusionOk() ? 'on' : e.on.fusion ? 'fault' : 'standby', flood = e.leak.fwd || e.leak.aft || e.flood.fwd > 0 || e.flood.aft > 0, alarm = !!e.fire || flood;
    const key = [st, Math.round(s.battery), !!e.fire, flood, e.repairs.length, ...Object.values(e.relays)].join();
    if (cache.get('eng') === key) return; cache.set('eng', key);
    coreL.className = coreR.className = 'core ' + st;
    const row = (k, v, cls = '') => `<div class="${cls}"><span>${k}</span><b>${v}</b></div>`;
    scrMain.innerHTML = `<h5>ENGINEERING</h5>${row('FUSION', st === 'on' ? 'ONLINE' : st === 'fault' ? 'FAULT' : 'STANDBY', st === 'on' ? 'ok' : 'bad')}${row('BATTERY', Math.round(s.battery) + '%', s.battery < 20 ? 'bad' : '')}${row('FIRE', e.fire ? 'FIRE ' + ({ fwd: 'FWD', mid: 'MID', aft: 'AFT' })[e.fire.comp] : 'CLEAR', e.fire ? 'bad' : 'ok')}${row('FLOOD', flood ? 'FLOODING' : 'DRY', flood ? 'bad' : 'ok')}${row('TEAMS', `${E.TEAMS - e.repairs.length}/${E.TEAMS} FREE`)}`;
    scrL.innerHTML = `<h5>RELAYS</h5>${Object.entries(e.relays).map(([r, on]) => `<i class="${on ? 'ok' : 'bad'}">${r}</i>`).join('')}`;
    scrR.innerHTML = alarm ? '<b class="blink">ALARM</b>' : '<b class="ok">NORMAL</b>';
    alarmV.hidden = doorLamp.hidden = !alarm;
  }
  const api = {
    inQuarters: false, where: 'bridge',
    show(which) {
      api.where = which; api.inQuarters = which === 'quarters';
      if (which === 'engineering') doyle.place(); if (which === 'launchbay') washington.place(); if (which === 'science') patel.place();   // a fresh spot and pose each time the Captain walks in
      document.body.classList.toggle('on-bridge', which === 'bridge');   // the bridge desk reaches the bottom edge: the status strip moves to the top there
      document.body.classList.toggle('stage-4x3', ['bridge', 'walkway', 'walkway2', 'quarters', 'science', 'launchbay', 'medbay', 'engineering', 'drydock'].includes(which));   // the retro scenes are 4:3, the others are still 16:9
      window.dispatchEvent(new Event('resize'));   // full screen: the stage height changed, the scale must follow
      window.dispatchEvent(new Event('resize'));
      bridge.hidden = which !== 'bridge'; quarters.hidden = which !== 'quarters'; walkway.hidden = which !== 'walkway'; walkway2.hidden = which !== 'walkway2'; science.hidden = which !== 'science'; medbay.hidden = which !== 'medbay'; bay.hidden = which !== 'launchbay'; eng.hidden = which !== 'engineering'; drydock.hidden = which !== 'drydock';
      if (which !== 'drydock') ddDlg.hidden = true;
      if (which === 'drydock') ddFx.start(); else ddFx.stop();   // sparks and yard noises only while we look at the dock
      cache.clear(); api.update();
    },
    update() {
      syncAway();
      if (api.where === 'medbay') {
        const t = `EXTERNAL VIEW · ${Math.round(sim.s.depth)} m`;
        if (cache.get('mb') !== t) { cache.set('mb', t); mbRead.textContent = t; mbView.style.setProperty('--dark', Math.min(0.92, 0.25 + sim.s.depth / 700).toFixed(2)); }
        return;
      }
      if (api.where === 'science') { updateScience(); return; }
      if (api.where === 'engineering') { updateEng(); return; }
      if (api.where === 'quarters') { qscreen.update(); return; }
      if (api.where === 'launchbay') { bayLock.classList.toggle('locked', !(sim.outOfWater && sim.outOfWater())); updateBay(); return; }
      if (api.where === 'drydock' && !(sim.outOfWater && sim.outOfWater())) { onOpen('launchbay'); return; }   // the ship has left the dock
      if (api.where !== 'bridge') return;
      const s = sim.s;
      consoleApi.update(); updateStations(); { const on = consoleApi.warning || E.alarmOn() || !!(E.eng().casualty), st = on && !consoleApi.sounding && !E.alarmOn(); if (alarmLamp.classList.contains('on') !== on) alarmLamp.classList.toggle('on', on); if (alarmLamp.classList.contains('steady') !== st) alarmLamp.classList.toggle('steady', st); }
    },
    console: consoleApi,
    drydockSay(text) { ddText.textContent = text; ddDlg.hidden = false; },   // Manny speaks (the dialogue over the room)
    quartersScreen: qscreen,
    showItems({ pin, ped }) { pinVis.hidden = pinGrab.hidden = !pin; pedVis.hidden = pedGrab.hidden = !ped; },
    lock(label, on) { stage.querySelectorAll('.hs').forEach((b) => { if (b.textContent === label) b.classList.toggle('locked', on); }); },
    glow(label, on) { stage.querySelectorAll('.hs, .door, .pickup').forEach((b) => { if (b.textContent === label || b.getAttribute('aria-label') === label) b.classList.toggle('glow', on); }); },
  };
  return api;
}
