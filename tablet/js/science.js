// Science model: samples, lab analysis and research. Saved under mission.science.
// A sample comes from the Science ROV. The lab analyses it over game time and files a finding.
// Findings earn research grants (money, economy.js). Upgrades are bought and installed; other modules ask research.has(id) (installed).
import { buy, tickInstalls, setInstallHook, earn, funds, grantFor, payLetter, pendGrant, money, GRANT_ANALYSIS, GRANT_REPEAT, GRANT_SURVEY } from './economy.js';
import { sim } from './sim.js';
import { gameState } from './persist.js';

export const SAMPLE_KINDS = {
  water: { label: 'Water', lab: 'spectral' },
  sediment: { label: 'Sediment', lab: 'material' },
  rock: { label: 'Rock core', lab: 'material' },
  bio: { label: 'Biological', lab: 'gene' },
  magnetic: { label: 'Magnetic reading', lab: 'spectral' },
};
export const LABS = {
  material: { name: 'Material Analysis', secs: 1200 },
  spectral: { name: 'Spectral Analysis', secs: 900 },
  gene: { name: 'Gene Sequencing', secs: 1800 },
};
/** Which samples each site type can give. The ROV tool decides the pick. */
const BY_SITE = {
  reef: ['bio', 'water', 'sediment'], trench: ['rock', 'sediment', 'water'], wreck: ['sediment', 'rock', 'magnetic'],
  site: ['rock', 'sediment', 'water'], open_water: ['water'],
};
export const TOOLS = {
  // Remora is a sample collector: she collects and drills, and the lab does the analysing. A water sample can be taken anywhere in the water.
  collector: { name: 'Sample collector', secs: 300, needsFloor: true, pick: ['bio', 'water', 'sediment'], remora: true },
  drill: { name: 'Core drill', secs: 900, needsFloor: true, pick: ['rock'], remora: true },
  // The ship's own instruments (the science team use them when the Captain is asleep and Remora is busy). Not on Remora.
  laser: { name: 'Laser sampler', secs: 240, needsFloor: false, pick: ['rock', 'sediment'], remora: false },
  spectrometer: { name: 'Spectrometer', secs: 180, needsFloor: false, pick: ['water'], remora: false },
  magnetometer: { name: 'Magnetometer', secs: 180, needsFloor: false, pick: ['magnetic'], remora: true },
};
// Upgrades (owner, 2026-11-30): funded with money, researched in the lab (rh hours, only while no analysis runs), then installed. install.where: 'dock' = the dry dock at the UOA base (Woods Hole), only
// while alongside; 'sea' = the engineering team, anywhere, using supplies (sup, %). h = hours of work. economy.js runs the installs.
// Upgrades in tiers (owner, 2026-12-02): basic features first, cheap and quick (orders, synthetic view, tether, Tern air), then the
// capability steps, then the big ones. The lab's research team works on them while Dr. Patel runs the analyses (both at once).
export const TOPICS = [
  { id: 'aura-orders', name: 'AURA formations and orders', rh: 3, price: 40000, install: { where: 'sea', h: 2, sup: 1 }, text: 'Unlocks AURA orders on the AURA page: manual control, search pattern, relay, tight or loose formation, and shallow or deep running.' },
  { id: 'synthetic-view', name: 'Synthetic forward view', rh: 6, price: 60000, install: { where: 'sea', h: 4, sup: 2 }, text: 'Builds a forward view on the bridge VIEW screen from charted sea floor, with known and interpolated contour lines.' },
  { id: 'rov-range', name: 'Longer tether', rh: 6, price: 60000, install: { where: 'dock', h: 12 }, text: 'A longer tether: 750 m instead of 500 m, so Remora works further from the ship, or deeper below it.' },
  { id: 'shuttle-o2', name: 'Tern air scrubbers', rh: 4, price: 50000, install: { where: 'sea', h: 6, sup: 5 }, text: 'Tern carries air for 9 hours with all eight seats taken, instead of 7.' },
  { id: 'aura-battery-12', name: 'AURA long-life cells', rh: 8, price: 100000, install: { where: 'dock', h: 8 }, text: 'AURA battery life goes from 6 hours to 12 hours.' },
  { id: 'shuttle-battery-3', name: 'Tern long-life cells', rh: 8, price: 100000, install: { where: 'dock', h: 8 }, text: 'The shuttle Tern runs 3 hours on a charge instead of 1.' },
  { id: 'aura-drive', name: 'AURA drive tuning', rh: 8, price: 120000, install: { where: 'sea', h: 8, sup: 6 }, text: 'AURA base speed doubles: 20 kt to 40 kt (Sprat 24 to 48). Super cruise stays 120 kt.' },
  { id: 'sonar-sweep', name: 'Deep sonar sweep', rh: 12, price: 120000, install: { where: 'dock', h: 24 }, text: 'Lets the full sweep chart further. (Effect comes later.)' },
  { id: 'aura-shapes', name: 'Advanced AURA control', rh: 10, price: 150000, install: { where: 'dock', h: 12 }, text: 'Lets the AURAs hold formation in new shapes: line abreast, trail and arrow, as well as the screen. Sets them on the AURA page.' },
  { id: 'aura-fast-ears', name: 'AURA high-speed hearing', rh: 12, price: 160000, install: { where: 'sea', h: 6, sup: 4 }, text: 'An AURA in super cruise hears at 70% of its range instead of 40%, and its LPI link reaches half as far instead of a quarter.' },
  { id: 'aura-battery-24', name: 'AURA deep-cycle cells', rh: 16, price: 200000, requires: 'aura-battery-12', install: { where: 'dock', h: 12 }, text: 'AURA battery life goes from 12 hours to 24 hours. Needs the long-life cells first.' },
  { id: 'shuttle-battery-6', name: 'Tern deep-cycle cells', rh: 16, price: 200000, requires: 'shuttle-battery-3', install: { where: 'dock', h: 12 }, text: 'Tern runs 6 hours on a charge instead of 3. Needs the long-life cells first.' },
  { id: 'ship-fast-ears', name: 'Aqua Nova high-speed hearing', rh: 24, price: 200000, install: { where: 'dock', h: 36 }, text: 'At speed the Aqua Nova keeps at least 70% of her sonar range instead of 40%, and her LPI reaches half as far in super cruise instead of a quarter.' },
  { id: 'aura-quiet-cruise', name: 'AURA quiet super cruise', rh: 24, price: 240000, requires: 'aura-drive', install: { where: 'dock', h: 24 }, text: 'AURA super cruise no longer gives it away, and a lost AURA may come home in super cruise. Needs drive tuning first.' },
  { id: 'ship-quiet-cruise', name: 'Aqua Nova quiet super cruise', rh: 48, price: 400000, install: { where: 'dock', h: 72 }, text: 'The Aqua Nova in super cruise no longer gives herself away.' },
];

const root = () => ({ samples: [], jobs: [], done: [], points: 0, seq: 0, stats: {}, bonus: {}, ...(gameState.getProperty('mission.science') || {}) });
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
/** Counters that missions watch, e.g. mission.science.stats.water_mystic_reef. */
export function bumpStat(key) { const r = root(); save({ ...r, stats: { ...r.stats, [key]: (r.stats[key] || 0) + 1 } }); }
const save = (v) => gameState.updateProperty('mission.science', v);
export const samples = () => root().samples;
export const jobs = () => root().jobs;
export const points = () => funds();   // money now (owner, 2026-11-30); kept for old callers
export const research = { has: (id) => root().done.includes(id), done: () => root().done };
sim.researched = (id) => research.has(id);   // for modules that cannot import this one (sim.js)
sim.batteryHours = () => (research.has('aura-battery-24') ? 24 : research.has('aura-battery-12') ? 12 : 6);   // AURA battery life

/** Add a raw sample. Returns it. */
export function addSample(kind, site, tool) {
  const r = root(), id = r.seq + 1;
  const sm = { id, kind, site: site ? site.name : 'Open water', tool, at: sim.s.clock, status: 'raw' };
  const k = `${kind}_${slug(sm.site)}`;
  save({ ...r, seq: id, samples: [...r.samples, sm], stats: { ...r.stats, samples: (r.stats.samples || 0) + 1, [k]: (r.stats[k] || 0) + 1 } });
  return sm;
}
/** An automatic label: kind, place and a running number for that kind at that place ("Water, Mystic Reef 2"). */
export function sampleName(q, list = samples()) {
  const n = list.filter((x) => x.kind === q.kind && x.site === q.site && x.id <= q.id).length;
  return `${SAMPLE_KINDS[q.kind].label}, ${q.site} ${n}`;
}
/** Pick a sample kind for a tool at a site. */
export function pickKind(toolId, site) {
  const tool = TOOLS[toolId], ok = BY_SITE[site ? site.type : 'open_water'] || BY_SITE.open_water;
  const m = tool.pick.filter((k) => ok.includes(k));
  if (!m.length) return null;
  return m[(site ? site.id : 0) % m.length];
}
export function startAnalysis(sampleId) {
  const r = root(), sm = r.samples.find((q) => q.id === sampleId);
  if (!sm || sm.status !== 'raw') return false;
  const lab = LABS[SAMPLE_KINDS[sm.kind].lab];
  if (r.jobs.some((j) => j.lab === SAMPLE_KINDS[sm.kind].lab)) return false;   // each instrument runs one job
  save({ ...r, samples: r.samples.map((q) => q.id === sampleId ? { ...q, status: 'running' } : q),
    jobs: [...r.jobs, { sample: sampleId, lab: SAMPLE_KINDS[sm.kind].lab, start: sim.s.clock, end: sim.s.clock + lab.secs }] });
  return true;
}
const RESULT = {
  water: ['Dissolved gases and trace minerals are within normal range.', 'Odd mineral traces in the water. Something is venting nearby.'],
  sediment: ['Fine silt with traces of metal.', 'Layered sediment. It records old slides down the slope.'],
  rock: ['Basalt with a thin mineral crust.', 'Rock with unusual crystal growth. Worth a closer look.'],
  bio: ['Microbe colony. Its genes differ from the control strand.', 'Tissue from a deep-water species with no match in the library.'],
  magnetic: ['Weak field, as expected.', 'Strong local field. Something metal lies close by.'],
};
/** Finish jobs that are due. Returns finished samples (the caller announces them). */
export function tickLab() {
  const r = root(); if (!r.jobs.length) return [];
  const due = r.jobs.filter((j) => sim.s.clock >= j.end); if (!due.length) return [];
  const out = [], found = [];
  const smp = r.samples.map((q) => {
    const j = due.find((d) => d.sample === q.id); if (!j) return q;
    const res = RESULT[q.kind][(q.id + (q.at | 0)) % 2];
    const n = { ...q, status: 'done', result: res }; out.push(n);
    found.push({ id: `sample-${q.id}`, name: `${SAMPLE_KINDS[q.kind].label} sample, ${q.site}`, description: res, type: 'sample', scannedAt: new Date().toISOString() });
    return n;
  });
  for (const q of out) {   // a grant per finding: in full for something new, a token for a repeat (economy.grantFor); held until the findings reach UOA, who write then
    const g = grantFor(`${q.kind}_${slug(q.site)}`); pendGrant(g, `Research grant: ${SAMPLE_KINDS[q.kind].label.toLowerCase()} sample, ${q.site}`);   // paid when the findings reach UOA (owner, 2026-12-01)
  }
  save({ ...r, samples: smp, jobs: r.jobs.filter((j) => !due.includes(j)), stats: { ...r.stats, analysed: (r.stats.analysed || 0) + out.length, ...Object.fromEntries(out.map((q) => [`an_${slug(q.site)}`, (r.stats[`an_${slug(q.site)}`] || 0) + out.filter((x) => x.site === q.site).length])) } });   // an_<site>: analyses of samples from each site (a sampling contract counts its own site)
  const d = gameState.getProperty('mission.discoveries') || [];
  gameState.updateProperty('mission.discoveries', [...d, ...found]);
  return out;
}
/** Buy an upgrade (economy.js): pays and queues the install. Returns { ok, why, price }. */
export function startTopic(id) {
  const t = TOPICS.find((q) => q.id === id); if (!t) return { ok: false, why: 'none' };
  return buy(t, (x) => research.has(x));
}
// an upgrade that has been installed joins research.done
setInstallHook((g) => tickInstalls(g, (id) => { const r = root(); if (!r.done.includes(id)) save({ ...r, done: [...r.done, id] }); }, false));   // research and analysis run side by side (owner, 2026-12-02)   // analysis comes first

/** A finished survey pays a research budget, once. Returns the points granted (0 if none due). */
export function awardSurveyBonus() {
  const r = root(); if (r.bonus.firstSurvey || !gameState.getProperty('progress.firstSurveyComplete')) return 0;
  save({ ...r, bonus: { ...r.bonus, firstSurvey: true } }); pendGrant(GRANT_SURVEY, 'Research grant: first survey'); return GRANT_SURVEY;   // paid when the findings reach UOA
}
