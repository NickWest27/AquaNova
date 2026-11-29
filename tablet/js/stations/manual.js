// The Captain's Manual (owner, 2026-11-29): the book on the bridge desk opens docs/MANUAL.md, chapter by chapter.
// One source: the same file is our reference for how the systems work. Chapters on the left, the text on the right.
import { el } from '../util.js';

let cache = null;
const load = () => (cache ||= fetch(new URL('../../../docs/MANUAL.md', import.meta.url)).then((r) => (r.ok ? r.text() : Promise.reject(new Error(`HTTP ${r.status}`)))));
const slug = (t) => t.toLowerCase().replace(/[^a-z0-9 -]/g, '').trim().replace(/ +/g, '-');
const HIDE = new Set(['Contents', 'Keeping this manual current']);   // the contents is the chapter list; the upkeep note is for us, not the Captain

/** Inline markdown: **bold**, *italic*, `code`, [links](#chapter). Text is escaped first. */
function inline(t, go) {
  const out = document.createDocumentFragment();
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let i = 0, m;
  while ((m = re.exec(t))) {
    if (m.index > i) out.append(t.slice(i, m.index));
    const k = m[0];
    if (k.startsWith('**')) out.append(el('b', { text: k.slice(2, -2) }));
    else if (k.startsWith('`')) out.append(el('code', { text: k.slice(1, -1) }));
    else if (k.startsWith('[')) { const [, label, href] = k.match(/\[([^\]]+)\]\(([^)]+)\)/); out.append(href.startsWith('#') ? el('button', { class: 'mn-link', text: label, onclick: () => go(href.slice(1)) }) : label); }
    else out.append(el('i', { text: k.slice(1, -1) }));
    i = m.index + k.length;
  }
  if (i < t.length) out.append(t.slice(i));
  return out;
}

/** Block markdown for one chapter: ### headings, paragraphs, - and 1. lists, | tables |, --- rules. */
function render(lines, go) {
  const out = [], para = [];
  const flush = () => { if (para.length) { const p = el('p'); p.append(inline(para.join(' '), go)); out.push(p); para.length = 0; } };
  for (let n = 0; n < lines.length; n++) {
    const ln = lines[n];
    if (!ln.trim() || /^---+$/.test(ln.trim())) { flush(); continue; }
    if (ln.startsWith('### ')) { flush(); out.push(el('h3', { text: ln.slice(4) })); continue; }
    if (/^\s*([-*]|\d+\.) /.test(ln)) {
      flush(); const ordered = /^\s*\d+\. /.test(ln), list = el(ordered ? 'ol' : 'ul');
      while (n < lines.length && /^\s*([-*]|\d+\.) /.test(lines[n])) { const li = el('li'); li.append(inline(lines[n].replace(/^\s*([-*]|\d+\.) /, ''), go)); list.append(li); n++; }
      n--; out.push(list); continue;
    }
    if (ln.trim().startsWith('|')) {
      flush(); const rows = [];
      while (n < lines.length && lines[n].trim().startsWith('|')) { rows.push(lines[n].trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())); n++; }
      n--; const body = rows.filter((r) => !r.every((c) => /^:?-+:?$/.test(c)));
      const tbl = el('table', { class: 'mn-table' });
      body.forEach((r, i) => { const tr = el('tr'); r.forEach((c) => { const cell = el(i === 0 ? 'th' : 'td'); cell.append(inline(c, go)); tr.append(cell); }); tbl.append(tr); });
      out.push(tbl); continue;
    }
    para.push(ln.trim());
  }
  flush();
  return out;
}

export function mount(body) {
  body.classList.add('manual-st');
  const list = el('div', { class: 'mn-list' }), page = el('div', { class: 'mn-page' });
  body.append(list, page);
  let chapters = [], cur = 0;
  const go = (id) => { const i = chapters.findIndex((c) => c.id === id || id.startsWith(c.id)); if (i >= 0) show(i); };
  function show(i) {
    cur = i; const c = chapters[i];
    [...list.children].forEach((b, k) => b.classList.toggle('on', k === i));
    page.replaceChildren(el('h2', { text: c.title }), ...render(c.lines, go),
      el('div', { class: 'mn-nav' },
        i > 0 ? el('button', { class: 'btn chip', text: `‹ ${chapters[i - 1].title}`, onclick: () => show(i - 1) }) : el('span'),
        i < chapters.length - 1 ? el('button', { class: 'btn chip', text: `${chapters[i + 1].title} ›`, onclick: () => show(i + 1) }) : el('span')));
    page.scrollTop = 0;
  }
  page.append(el('p', { class: 'cl-k', text: 'Opening the manual…' }));
  load().then((md) => {
    const lines = md.split('\n'), intro = [];
    let c = null;
    for (const ln of lines) {
      if (ln.startsWith('## ')) { const title = ln.slice(3).trim(); c = { title, id: slug(title), lines: [] }; chapters.push(c); continue; }
      if (c) c.lines.push(ln); else if (!ln.startsWith('# ')) intro.push(ln);
    }
    const kept = chapters.filter((x) => !HIDE.has(x.title));
    const blurb = intro.filter((l) => /^\*[^*]/.test(l.trim()));   // the italic line only: the upkeep notes are for us
    chapters = [{ title: "Captain's Manual", id: 'title', lines: [...blurb, '', ...kept.map((x) => `- [${x.title}](#${x.id})`)] }, ...kept];
    list.replaceChildren(...chapters.map((x, i) => el('button', { class: 'mn-ch', text: x.title, onclick: () => show(i) })));
    show(0);
  }).catch((e) => { console.error('Manual failed to load', e); page.replaceChildren(el('p', { text: 'The manual could not be opened.' })); });
  return { update() {}, destroy() {} };
}
