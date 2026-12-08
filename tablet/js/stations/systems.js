import { mountPxPage } from '../pxPage.js';

// The Systems station: the Main display's SYS page (pxSys.js), the ship's top view with health call-outs, the six gauges and the
// LIGHTS / SONAR / BAY OVR keys, filling the picture with SYSTEMS in place of the tabs (owner, 2026-12-08: one layout everywhere).
// Switching and repairs are on the engineering computer in the hub.
export function mount(body) {
  body.classList.add('eng-px');
  const page = mountPxPage(body, 'sys', { page: true, title: 'SYSTEMS' });
  return { update: page.update, destroy() { page.destroy(); } };
}
