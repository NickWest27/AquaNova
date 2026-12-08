// The AURA page on its own (the old 'aura' scene name): the same pixel page as the Sensors console's AURA tab (pxAura.js, auraView.js).
import { mountPxPage } from '../pxPage.js';

export function mount(body) {
  body.classList.add('eng-px', 'helm-st');
  const page = mountPxPage(body, 'aur', { page: true, title: 'AURAS' });
  return { update() { page.update(); }, destroy() { page.destroy(); } };
}
