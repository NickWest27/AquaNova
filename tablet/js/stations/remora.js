// The ROV station: Remora, the Science ROV, as one 320 x 240 picture (owner, 2026-12-09: the same layout the AURA page has, drawn by pxRemora.js).
// What it says and does: remoraView.js. Launch, recover and auto return are on the SHIP page of keys. Tools work only at a site, some only near the sea floor.
import { mountPxPage } from '../pxPage.js';

export function mount(body) {
  body.classList.add('eng-px', 'helm-st');
  const page = mountPxPage(body, 'rem', { page: true, title: 'REMORA · SCIENCE ROV' });
  return { update() { page.update(); }, destroy() { page.destroy(); } };
}
