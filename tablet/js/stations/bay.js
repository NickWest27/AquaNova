// Launch Bay control, as one 320 x 240 picture (owner, 2026-12-09: the port diagram, the six ports and the picked port's panel, drawn by pxBay.js).
// What it says and does: bayView.js. Rules and numbers: bayops.js. AURAs are flown from Sensors, Remora from the ROV station; the Tern is sent from here.
import { mountPxPage } from '../pxPage.js';

export function mount(body) {
  body.classList.add('eng-px', 'helm-st');
  const page = mountPxPage(body, 'bay', { page: true, title: 'LAUNCH BAY CONTROL' });
  return { update() { page.update(); }, destroy() { page.destroy(); } };
}
