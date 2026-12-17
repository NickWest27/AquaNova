// The start choice: Campaign or Free Play (owner, 2026-12-13; Free Play is the logbook data/logbooks/FreePlay.json, docs/LOGBOOK_CAMPAIGNS.md). Two buttons, on the title screen and in PED > Settings > General.
// The lit one is the kind of the game now running (`saveManager.getActiveLogbook().kind`; none means Campaign). Tapping the other one starts that kind from the beginning with `restartGame(kind)`
// (it writes the starting logbook and reloads the page). If the running game has progress, the Captain is asked first (a held screen, as "Restart from the beginning" in the logbook is).
import { el, modal, toast } from './util.js';
import { saveManager, restartGame } from './persist.js';

/** Free Play is shelved as a title-screen choice (owner, 2026-12-16): the title screen has one button, Board the Aqua Nova, and every new game is Sea Trials. Free Play is loaded from the logbook shelf. Set false to bring the two buttons back. */
export const MISSION_SHELVED = true;

export const KINDS = {
  campaign: { label: 'Campaign', text: 'The story from the sea trials, one mission after another.' },
  freeplay: { label: 'Free Play', text: 'The whole ship at once: take contract missions.' },
};
export const activeKind = () => { const l = saveManager.getActiveLogbook(); return l && l.kind === 'freeplay' ? 'freeplay' : 'campaign'; };
/** a game with something in it: more than the opening log entry */
export const hasProgress = () => { const l = saveManager.getActiveLogbook(); return !!l && ((l.entries || []).length > 1); };

/** Start `kind` from the beginning (asking first when the running game has progress). Returns true when a start was begun. */
export function chooseKind(kind) {
  if (!KINDS[kind] || kind === activeKind()) return false;
  const go = () => { try { restartGame(kind); } catch (e) { toast(e.message, 'error'); } };
  if (!hasProgress()) { go(); return true; }
  modal({ title: `Start a new ${KINDS[kind].label} game?`, body: el('p', { text: `The game you are playing is replaced. Its logbook, progress and saved position are lost, and a new ${KINDS[kind].label} game starts from the beginning.` }),
    actions: [{ label: 'Cancel' }, { label: `New ${KINDS[kind].label} game`, primary: true, run: go }] });
  return true;
}

/** The two buttons. disabled: until the game has loaded (the title screen). */
export function startChoice({ disabled = false } = {}) {
  const row = el('div', { class: 'kind-pick', role: 'group', 'aria-label': 'Start a new game' });
  const paint = () => {
    row.replaceChildren(...Object.entries(KINDS).map(([k, v]) => el('button', { class: 'kind-btn' + (k === activeKind() ? ' on' : ''), 'data-kind': k, disabled: disabled && !saveManager.getActiveLogbook() ? 'disabled' : null,
      'aria-pressed': k === activeKind() ? 'true' : 'false', onclick: () => chooseKind(k) }, el('b', { text: v.label }), el('small', { text: k === activeKind() ? 'playing now' : v.text }))));
  };
  paint(); row.repaint = paint;
  return row;
}
