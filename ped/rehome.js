// The phone's local store follows the active logbook (owner, 2026-12-17). When the iPad plays another logbook, the phone's notes and tasks written since the last sync must not be dropped:
// they are sent to their own logbook first (best effort), and kept in `others` under that logbook's id until they are (offline, or the send failed), and handed back when that logbook is active again.
/** store: { id, name, journals, tasks, status, syncedAt, others }; newId: the logbook id now active. Returns { store, pending }: pending is what to send to the old id ({ id, entries, pedTasks }) or null. */
export function rehome(store, newId) {
  const others = { ...(store.others || {}) };
  let pending = null;
  if (store.id && ((store.journals || []).length || (store.tasks || []).length)) {
    others[store.id] = { name: store.name || '', journals: store.journals || [], tasks: store.tasks || [] };
    pending = { id: store.id, entries: store.journals || [], pedTasks: store.tasks || [] };
  }
  const back = others[newId]; delete others[newId];
  return { store: { id: newId, name: back ? back.name : '', journals: back ? back.journals : [], tasks: back ? back.tasks : [], status: null, syncedAt: null, others }, pending };
}
/** after a successful send the old logbook's copy is no longer kept locally */
export const sent = (store, id) => { const others = { ...(store.others || {}) }; delete others[id]; return { ...store, others }; };
