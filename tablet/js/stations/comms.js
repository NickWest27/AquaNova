// Communications station (Nicole Brooks): the ship's links, antennas, contacts and mail, as one 320 x 240 picture (owner, 2026-12-08), the tabs drawn on it.
// What each page says and does: commsView.js; the drawing: pxComms.js. (Crew talk goes through the communicator pin, not here.)
// Messages arrive from missions (send_message action). A message can offer a mission to accept. The link needs the antenna near the surface.
import { mountPxPage } from '../pxPage.js';
import * as V from '../commsView.js';

export function mount(body) {
  body.classList.add('eng-px', 'helm-st');
  V.init();
  const tabs = V.COMMS_TABS.map((t) => [...t]);   // the page reads this list each time it draws, so the MAIL tab can show how many are unread
  const label = () => { const n = V.unread(); tabs[3][1] = n ? `COMMS (${n})` : 'COMMS'; };
  label();
  let page = null;
  const go = (t) => { V.ui.tab = t; V.ui.reading = null; page.setTab(t); };
  page = mountPxPage(body, V.ui.tab, { page: true, tabs, go });
  const onMsg = () => { label(); page.update(); };
  document.addEventListener('comms-message', onMsg);
  return { update() { label(); page.update(); }, destroy() { document.removeEventListener('comms-message', onMsg); page.destroy(); } };
}
