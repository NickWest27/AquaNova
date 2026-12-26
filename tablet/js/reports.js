// The three reports the Captain can send to UOA from Comms (owner, 2026-12-09: the old report said only the site, the depth and the battery).
//   science:  every finding not yet reported, with where it was taken, and what the findings earn. Only this one pays the research grants.
//   position: where the ship is, her course and speed, where she is going, and her power and air.
//   action:   her condition (hull and damaged systems), the hostile contacts we hold, and any engagement (rounds away, ships put out of action).
// Each is plain text for the message; transfer.js sends it, the Comms page files it under Messages.
import { sim, toward, clockText } from './sim.js';
import { gameState } from './persist.js';
import { posText, whereText } from './pxNavLog.js';
import { SYSTEMS, eng } from './engineering.js';
import { contactsFor } from './sonar.js';
import { disabledMarks, roundsAway, firedCount } from './defense.js';
import { pendingGrants, money } from './economy.js';
import { line } from './crewLines.js';

export const KINDS = { science: 'Science report', position: 'Position report', action: 'Action report' };
const REPORTED = 'mission.reportedFindings';
const pos = (lat, lon) => `${posText(lat, 'lat')} ${posText(lon, 'lon')}`;
const pad3 = (n) => String(Math.round(((n % 360) + 360) % 360)).padStart(3, '0');
const head = (kind, link) => `${KINDS[kind].toUpperCase()}\nAqua Nova to UOA Operations, ${clockText(sim.s.clock)}, via ${link}.\nSent from ${pos(sim.s.lat, sim.s.lon)}.\n`;

const findings = () => gameState.getProperty('mission.discoveries') || [];
const reported = () => gameState.getProperty(REPORTED) || [];
/** the findings not yet sent in a science report */
export const unreported = () => findings().filter((f) => !reported().includes(f.id));
/** called when a science report has gone out: those findings are with UOA */
export function markReported(ids) { gameState.updateProperty(REPORTED, [...new Set([...reported(), ...ids])]); }

function scienceReport(link) {
  const list = unreported(), all = findings().length, pois = sim.s.pois || [];
  const out = [head('science', link)];
  if (!list.length) out.push(`No new findings since the last report. ${all} on file in all.`);
  else {
    out.push(`FINDINGS: ${list.length} new, ${all} on file in all.\n`);
    list.forEach((f, i) => {
      const p = pois.find((q) => f.name && f.name.includes(q.name));
      out.push(`${i + 1}. ${f.name}${p ? `\n   Taken at ${p.name}, ${pos(p.lat, p.lon)}.` : ''}\n   ${String(f.description || '').split('\n\nObservations:')[0].trim()}`);
      const obs = String(f.description || '').split('Observations:\n')[1];
      if (obs) out.push(obs.split('\n').map((o) => `   ${o}`).join('\n'));
    });
    if (pendingGrants() > 0) out.push(`\nResearch grants due on receipt: ${money(pendingGrants())}.`);
  }
  return { subject: 'Science report', ids: list.map((f) => f.id), text: out.join('\n') };
}

function positionReport(link) {
  const s = sim.s, fixes = s.fixes || [], dest = fixes.length ? fixes[fixes.length - 1] : s.wpt || null;
  const out = [head('position', link)];
  out.push(`POSITION: ${pos(s.lat, s.lon)}\n${whereText(s).replace(/\n\s*/g, ' ')}.`);
  out.push(`\nCOURSE ${pad3(s.heading)}, speed ${s.speed.toFixed(1)} kt, depth ${Math.round(s.depth)} m${s.docked ? ', docked' : ''}.`);
  if (dest) { const tw = toward(s, dest), hrs = s.speed > 0.3 ? tw.nm / s.speed : null; out.push(`BOUND FOR ${String(dest.name || 'a waypoint').toUpperCase()}: bearing ${pad3(tw.brg)}, ${tw.nm.toFixed(1)} nm${hrs != null ? `, about ${Math.floor(hrs)} h ${Math.round((hrs * 60) % 60)} min at this speed` : ''}.`); }
  else out.push('No destination set.');
  out.push(`\nPOWER AND AIR: battery ${Math.round(s.battery)}%, oxygen ${Math.round(s.oxygen)}%${s.scrubbers != null ? `, scrubbers ${Math.round(s.scrubbers)}%` : ''}.`);
  return { subject: 'Position report', text: out.join('\n') };
}

function actionReport(link) {
  const s = sim.s, out = [head('action', link)];
  const h = eng().health || {}, hurt = SYSTEMS.filter((x) => (h[x.id] ?? 100) < 100);
  out.push(`SHIP STATUS: hull ${Math.round(s.hull)}%.`);
  out.push(hurt.length ? `Damaged systems:\n${hurt.map((x) => `  ${x.name}: ${Math.round(h[x.id])}%${h[x.id] <= 0 ? ' (offline)' : h[x.id] < 50 ? ' (degraded)' : ''}`).join('\n')}` : 'All systems at full health.');
  const hostile = contactsFor('ship').filter((c) => c.icon && c.icon.aff === 'hostile' && !c.lost);
  out.push(hostile.length ? `\nHOSTILE CONTACTS: ${hostile.length}.\n${hostile.map((c) => `  ${c.desig || 'track'} ${c.name || ''}`.trimEnd() + `: bearing ${pad3(c.bearing)}${c.range != null ? `, ${c.range.toFixed(1)} nm` : ', range unknown'}`).join('\n')}` : '\nHOSTILE CONTACTS: none held.');
  const away = roundsAway().length, down = disabledMarks();
  const fired = firedCount(), shots = fired.ctr + fired.lrc, parts = [fired.ctr && `${fired.ctr} MAKO`, fired.lrc && `${fired.lrc} MAKO-V`].filter(Boolean);   // every launch, not only the rounds still running (B-037)
  out.push(away || shots || fired.decoy || down.length ? `\nENGAGEMENTS: ${shots} round${shots === 1 ? '' : 's'} launched${parts.length ? ` (${parts.join(', ')})` : ''}${fired.decoy ? `, ${fired.decoy} decoy${fired.decoy === 1 ? '' : 's'}` : ''}; ${away} still away; ${down.length} ship${down.length === 1 ? '' : 's'} put out of action${down.length ? ` (${down.map((m) => m.name || m.id).join(', ')})` : ''}.` : '\nENGAGEMENTS: none.');
  return { subject: 'Action report', text: out.join('\n') };
}

/** Is there anything to say in this report? (owner, 2026-12-09: no offering a report of things that never happened.) Position always; science needs findings not yet sent; action needs damage, a hostile contact or an engagement. */
export function reportReady(kind) {
  if (kind === 'position') return true;
  if (kind === 'science') return unreported().length > 0;
  const s = sim.s, h = eng().health || {};
  return s.hull < 99.5 || SYSTEMS.some((x) => (h[x.id] ?? 100) < 100) || contactsFor('ship').some((c) => c.icon && c.icon.aff === 'hostile' && !c.lost) || roundsAway().length > 0 || disabledMarks().length > 0 || firedCount().ctr + firedCount().lrc + firedCount().decoy > 0;
}

/** B-025: the Captain's debrief of the mission that just ended (generated missions; `mission.lastEnded`, set when it closes). */
/** The sea trials are over and UOA waits for the report: it is called the debrief everywhere (B-131). */
export const storyDebriefDue = () => (gameState.getProperty('mission.objectives') || []).some((o) => o.id === 'seaTrialsAO_report' && o.status === 'active');
export const lastEnded = () => gameState.getProperty('mission.lastEnded') || null;
export const debriefReady = () => { const m = lastEnded(); return !!m && !m.sent && !/^(quit_distress|expired|declined)/.test(m.outcome); };
export function markDebriefSent() { const m = lastEnded(); if (m) gameState.updateProperty('mission.lastEnded', { ...m, sent: true }); }
function debriefReport(link) {
  const m = lastEnded() || { name: 'the last mission', outcome: 'document', to: 'UOA Operations' };
  const v = { mission: m.name, to: m.to, vessel: m.vessel, label: m.label, saved: m.saved, n: m.n, pay: m.pay };
  const body = line(`debrief.${m.outcome}`, v, '') || line(`debrief.${m.base}`, v, '') || line('debrief.document', v, 'The mission is closed.');
  return { subject: `Debrief: ${m.name}`, text: [`MISSION DEBRIEF\nAqua Nova to ${m.to}, ${clockText(sim.s.clock)}, via ${link}.\nSent from ${pos(sim.s.lat, sim.s.lon)}.\n`, line('debrief.open', v, `Debrief for ${m.name}.`), body, line('debrief.close', v, '')].filter(Boolean).join('\n') };
}

/** { subject, text, ids? } for one kind of report, sent over the link named */
export function buildReport(kind, link) { return (kind === 'position' ? positionReport : kind === 'action' ? actionReport : kind === 'debrief' ? debriefReport : scienceReport)(link); }
