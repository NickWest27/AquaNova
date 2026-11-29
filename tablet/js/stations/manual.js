// The Captain's Manual (owner, 2026-11-29): the book on the bridge desk. A paper book, not a web page: a title page, a contents page,
// chapters set into fixed pages two at a time, page numbers, and page turns (tap the arrows or the page edges, or swipe). No scrolling.
// One source: the pages are set from docs/MANUAL.md every time the book opens, so the book never falls behind the game.
import { el } from '../util.js';

let cache = null;
const load = () => (cache ||= fetch(new URL('../../../docs/MANUAL.md', import.meta.url)).then((r) => (r.ok ? r.text() : Promise.reject(new Error(`HTTP ${r.status}`)))));
const HIDE = new Set(['Contents', 'Keeping this manual current']);   // the contents page is set by the book itself; the upkeep note is for us, not the Captain
const plain = (t) => t.replace(/^\d+\.\s*/, '');

/** Inline markdown: **bold**, *italic*, `code`, [links](#chapter). */
function inline(t, go) {
  const out = document.createDocumentFragment(), re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let i = 0, m;
  while ((m = re.exec(t))) {
    if (m.index > i) out.append(t.slice(i, m.index));
    const k = m[0];
    if (k.startsWith('**')) out.append(el('b', { text: k.slice(2, -2) }));
    else if (k.startsWith('`')) out.append(el('code', { text: k.slice(1, -1) }));
    else if (k.startsWith('[')) { const [, label, href] = k.match(/\[([^\]]+)\]\(([^)]+)\)/); out.append(href.startsWith('#') ? el('button', { class: 'bk-link', text: label, 'data-to': href.slice(1) }) : label); }   // its tap is bound when the page is drawn
    else out.append(el('i', { text: k.slice(1, -1) }));
    i = m.index + k.length;
  }
  if (i < t.length) out.append(t.slice(i));
  return out;
}
const withText = (tag, t, go, cls) => { const n = el(tag, cls ? { class: cls } : {}); n.append(inline(t, go)); return n; };

/** One chapter's markdown as blocks the pager can place: { node, split? } where split() breaks a block that is too tall for a page. */
function blocks(lines, go) {
  const out = [], para = [];
  const flush = () => { if (para.length) { const t = para.join(' '); out.push({ kind: 'p', text: t, node: withText('p', t, go) }); para.length = 0; } };
  for (let n = 0; n < lines.length; n++) {
    const ln = lines[n];
    if (!ln.trim() || /^---+$/.test(ln.trim())) { flush(); continue; }
    if (ln.startsWith('### ')) { flush(); out.push({ kind: 'h3', node: el('h3', { text: ln.slice(4) }), keep: true }); continue; }
    if (/^\s*([-*]|\d+\.) /.test(ln)) {
      flush(); const ordered = /^\s*\d+\. /.test(ln), items = [];
      while (n < lines.length && /^\s*([-*]|\d+\.) /.test(lines[n])) { items.push(lines[n].replace(/^\s*([-*]|\d+\.) /, '')); n++; }
      n--; out.push({ kind: 'list', ordered, items }); continue;
    }
    if (ln.trim().startsWith('|')) {
      flush(); const rows = [];
      while (n < lines.length && lines[n].trim().startsWith('|')) { rows.push(lines[n].trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())); n++; }
      n--; out.push({ kind: 'table', rows: rows.filter((r) => !r.every((c) => /^:?-+:?$/.test(c))) }); continue;
    }
    para.push(ln.trim());
  }
  flush();
  return out;
}
const listNode = (b, items, start) => { const l = el(b.ordered ? 'ol' : 'ul'); if (b.ordered && start > 1) l.setAttribute('start', start); for (const t of items) l.append(withText('li', t, null)); return l; };
const tableNode = (head, rows) => { const t = el('table', { class: 'bk-table' }); [head, ...rows].forEach((r, i) => { const tr = el('tr'); r.forEach((c) => tr.append(withText(i === 0 ? 'th' : 'td', c, null))); t.append(tr); }); return t; };

export function mount(body, ctx = {}) {
  body.classList.add('book-st');
  const spreadBox = el('div', { class: 'bk-spread' }), measure = el('div', { class: 'bk-page bk-measure' }, el('div', { class: 'bk-text' }));
  const prevB = el('button', { class: 'bk-turn', text: '◂ Previous page', onclick: () => turn(-1) });
  const nextB = el('button', { class: 'bk-turn', text: 'Next page ▸', onclick: () => turn(1) });
  const contB = el('button', { class: 'bk-turn', text: 'Contents', onclick: () => open(0, 0) });
  body.append(el('div', { class: 'bk-book' }, spreadBox, measure), el('div', { class: 'bk-bar' }, prevB, contB, nextB));
  let pages = [], chapters = [], at = 0, busy = false;   // pages: [{ head, nodes }]; at: index of the left page of the spread shown

  const go = (id) => { const c = chapters.find((x) => x.id === id || x.slug === id); if (c) open(c.page); };
  /** Set the chapters into pages of the size the screen gives. */
  function paginate(md) {
    const lines = md.split('\n'), parsed = []; let c = null, blurb = '';
    for (const ln of lines) {
      if (ln.startsWith('## ')) { const title = ln.slice(3).trim(); c = { title, slug: title.toLowerCase().replace(/[^a-z0-9 -]/g, '').trim().replace(/ +/g, '-'), lines: [] }; parsed.push(c); continue; }
      if (c) c.lines.push(ln); else if (/^\*[^*]/.test(ln.trim())) blurb = ln.trim().replace(/^\*|\*$/g, '');
    }
    chapters = parsed.filter((x) => !HIDE.has(x.title)).map((x) => ({ ...x, id: x.slug }));
    const text = measure.firstChild, H = text.clientHeight, fits = () => text.scrollHeight <= H + 1;
    pages = [{ kind: 'title', blurb }, { kind: 'contents' }];
    for (const ch of chapters) {
      ch.page = pages.length;
      let cur = { head: plain(ch.title), nodes: [] };
      const start = () => { text.replaceChildren(...cur.nodes); };
      const newPage = () => { pages.push(cur); cur = { head: plain(ch.title), nodes: [] }; text.replaceChildren(); };
      cur.nodes.push(el('h2', { text: ch.title })); start();
      const place = (node) => { text.append(node); if (fits()) { cur.nodes.push(node); return true; } text.removeChild(node); return false; };
      const bl = blocks(ch.lines, go);
      for (let i = 0; i < bl.length; i++) {
        const b = bl[i];
        if (b.kind === 'h3') {   // a heading never sits alone at the foot of a page: it needs at least its next block's first line under it
          const probe = el('div', {}, b.node.cloneNode(true), el('p', { text: 'x' }));
          if (!place(probe)) { newPage(); } else { text.removeChild(probe); cur.nodes.pop(); }
          if (!place(b.node)) { newPage(); place(b.node); }
          continue;
        }
        if (b.kind === 'p') {
          if (place(b.node)) continue;
          const words = b.text.split(' '); let lo = 0;   // split a paragraph over the page turn, at a word
          while (lo < words.length) {
            let hi = words.length, best = 0;
            while (best < hi) { const mid = Math.ceil((best + hi) / 2), n = withText('p', words.slice(lo, lo + mid).join(' '), go); text.append(n); const ok = fits(); text.removeChild(n); if (ok) best = mid; else hi = mid - 1; }
            if (best === 0) { if (cur.nodes.length) { newPage(); continue; } best = 1; }
            place(withText('p', words.slice(lo, lo + best).join(' '), go)) || cur.nodes.push(withText('p', words.slice(lo, lo + best).join(' '), go));
            lo += best; if (lo < words.length) newPage();
          }
          continue;
        }
        if (b.kind === 'list') {   // items one by one; a list carries on over the page with its numbering
          let k = 0;
          while (k < b.items.length) {
            let n = 0; const l = listNode(b, [], k + 1); text.append(l);
            while (k + n < b.items.length) { l.append(withText('li', b.items[k + n], go)); if (!fits()) { l.removeChild(l.lastChild); break; } n++; }
            text.removeChild(l);
            if (!n) { if (cur.nodes.length) { newPage(); continue; } n = 1; }
            const done = listNode(b, [], k + 1); b.items.slice(k, k + n).forEach((t) => done.append(withText('li', t, go)));
            text.append(done); cur.nodes.push(done); k += n; if (k < b.items.length) newPage();
          }
          continue;
        }
        if (b.kind === 'table') {   // rows one by one; the header row repeats on the next page
          const [head, ...rows] = b.rows; let k = 0;
          while (k < rows.length || (!rows.length && k === 0)) {
            let n = 0; const t = tableNode(head, []); text.append(t);
            while (k + n < rows.length) { const probe = tableNode(head, rows.slice(k, k + n + 1)); text.replaceChild(probe, text.lastChild); if (!fits()) break; n++; }
            text.removeChild(text.lastChild);
            if (!n && rows.length) { if (cur.nodes.length) { newPage(); continue; } n = 1; }
            const done = tableNode(head, rows.slice(k, k + n)); text.append(done); cur.nodes.push(done); k += n || 1; if (k < rows.length) newPage();
          }
        }
      }
      pages.push(cur);
    }
    if (pages.length % 2) pages.push({ kind: 'blank' });
  }
  function pageNode(i) {
    const p = pages[i], side = i % 2 ? 'right' : 'left', box = el('div', { class: `bk-page ${side}` });
    if (!p) return box;
    if (p.kind === 'title') {
      box.classList.add('bk-titlepage');
      box.append(el('div', { class: 'bk-crest', text: 'O.E.R.A.' }), el('div', { class: 'bk-big', text: 'AQUA NOVA' }), el('div', { class: 'bk-sub', text: "Captain's Manual" }),
        el('div', { class: 'bk-rule' }), el('p', { class: 'bk-blurb', text: p.blurb }), el('div', { class: 'bk-issue', text: 'Ocean Exploration and Research Agency · Technical Publications · Ship\'s copy' }));
      return box;
    }
    if (p.kind === 'contents') {
      const rows = chapters.map((c) => el('button', { class: 'bk-toc', onclick: (e) => { e.stopPropagation(); open(c.page); } }, el('span', { text: c.title }), el('i'), el('span', { text: String(c.page + 1) })));
      box.append(el('div', { class: 'bk-head', text: 'Contents' }), el('div', { class: 'bk-text bk-contents' }, ...rows), el('div', { class: 'bk-foot', text: String(i + 1) }));
      return box;
    }
    if (p.kind === 'blank') { box.append(el('div', { class: 'bk-text' }), el('div', { class: 'bk-foot', text: String(i + 1) })); return box; }
    box.append(el('div', { class: 'bk-head', text: p.head }), el('div', { class: 'bk-text' }, ...p.nodes.map((n) => n.cloneNode(true))), el('div', { class: 'bk-foot', text: String(i + 1) }));
    box.querySelectorAll('.bk-link').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); go(b.dataset.to); }; });
    return box;
  }
  function draw() {
    const L = pageNode(at), R = pageNode(at + 1);
    L.onclick = () => turn(-1); R.onclick = () => turn(1);   // a tap on a page turns it: left page back, right page on
    spreadBox.replaceChildren(L, el('div', { class: 'bk-spine' }), R);
    prevB.disabled = at <= 0; nextB.disabled = at + 2 >= pages.length;
  }
  /** Turn to the spread holding page i. The turning page folds over the spine. */
  function open(i, dir = null) {
    const to = Math.max(0, Math.min(pages.length - 2, i - (i % 2)));
    if (to === at || busy) return;
    const d = dir ?? Math.sign(to - at) ?? 1, leaf = spreadBox.querySelector(d > 0 ? '.bk-page.right' : '.bk-page.left');
    at = to;
    if (!leaf || !leaf.animate) { draw(); return; }
    busy = true;
    const ghost = leaf.cloneNode(true); ghost.classList.add('bk-leaf'); ghost.style.transformOrigin = d > 0 ? 'left center' : 'right center';
    draw();
    spreadBox.querySelector(d > 0 ? '.bk-page.right' : '.bk-page.left').appendChild(ghost);
    ghost.animate([{ transform: 'perspective(1600px) rotateY(0deg)', filter: 'brightness(1)' }, { transform: `perspective(1600px) rotateY(${d > 0 ? -90 : 90}deg)`, filter: 'brightness(0.7)' }], { duration: 320, easing: 'ease-in' })
      .finished.then(() => { ghost.remove(); busy = false; }, () => { ghost.remove(); busy = false; });
  }
  const turn = (d) => { if (pages.length) open(at + 2 * d, d); };
  // a swipe turns the page too
  let sx = null;
  spreadBox.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
  spreadBox.addEventListener('touchend', (e) => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; sx = null; if (Math.abs(dx) > 50) { e.preventDefault(); turn(dx < 0 ? 1 : -1); } });

  spreadBox.append(el('div', { class: 'bk-page left' }, el('div', { class: 'bk-text' }, el('p', { text: 'Opening the manual…' }))));
  const fonts = () => (document.fonts && document.fonts.load ? Promise.all([document.fonts.load("22px 'VT323'"), document.fonts.load("20px 'AQ Pixel'")]).catch(() => {}) : Promise.resolve());   // measure pages with the book's own type
  Promise.all([load(), fonts()]).then(([md]) => requestAnimationFrame(() => {
    // the pager measures with a hidden page exactly the size of a real one
    const blank = () => el('div', { class: 'bk-page' }, el('div', { class: 'bk-head', text: 'x' }), el('div', { class: 'bk-text' }), el('div', { class: 'bk-foot', text: '1' }));
    const a = blank(); spreadBox.replaceChildren(a, el('div', { class: 'bk-spine' }), blank());
    const t = a.querySelector('.bk-text'); Object.assign(measure.firstChild.style, { width: `${t.clientWidth}px`, height: `${t.clientHeight}px`, flex: 'none' });
    paginate(md);
    const want = ctx.manualAt && chapters.find((c) => plain(c.title) === ctx.manualAt || c.title === ctx.manualAt); ctx.manualAt = null;
    at = want ? want.page - (want.page % 2) : 0; draw();
  })).catch((e) => { console.error('Manual failed to load', e); spreadBox.replaceChildren(el('div', { class: 'bk-page left' }, el('p', { text: 'The manual could not be opened.' }))); });
  return { update() {}, destroy() {} };
}
