/*
 * Renders the parts of the page that come from the data files:
 *   data/people.js        -> the Group section
 *   data/publications.js  -> the Publications section (search, filters, BibTeX)
 * and starts the hero banner (assets/js/banner.js).
 *
 * To change content, edit the data files, not this script. See CLAUDE.md.
 */
(function () {
  'use strict';

  const DATA = window.SITE_DATA || {};

  // The site owner's name is set in bold in author lists.
  const OWNER = 'Mario Fritz';

  // Publications shown before "Show all" is pressed (only while no search or filter is active).
  const INITIAL_COUNT = 25;

  // Publication types: label shown on the page, order within a year, and the BibTeX entry type and venue field.
  const TYPES = {
    article:       { label: 'Journal article',      plural: 'Journal articles',      bib: 'article',       venue: 'journal' },
    inproceedings: { label: 'Proceedings article',  plural: 'Proceedings articles',  bib: 'inproceedings', venue: 'booktitle' },
    workshop:      { label: 'Workshop',             plural: 'Workshops',             bib: 'inproceedings', venue: 'booktitle' },
    incollection:  { label: 'Book section',         plural: 'Book sections',         bib: 'incollection',  venue: 'booktitle' },
    proceedings:   { label: 'Proceedings',          plural: 'Proceedings',           bib: 'proceedings',   venue: 'howpublished' },
    techreport:    { label: 'Technical report',     plural: 'Technical reports',     bib: 'techreport',    venue: 'howpublished' },
    phdthesis:     { label: 'PhD thesis',           plural: 'PhD theses',            bib: 'phdthesis',     venue: 'school' },
    mastersthesis: { label: 'Master’s thesis', plural: 'Master’s theses',  bib: 'mastersthesis', venue: 'school' },
    misc:          { label: 'Miscellaneous',        plural: 'Miscellaneous',         bib: 'misc',          venue: 'howpublished' },
  };
  const TYPE_ORDER = Object.keys(TYPES);

  // ---- small helpers ---------------------------------------------------------

  // el('a', { class: 'chip', href: '…', text: 'PDF' }, child, …): builds an element without ever parsing HTML,
  // so text from the data files cannot inject markup.
  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'text') node.textContent = v;
      else node.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children) if (c !== null && c !== undefined && c !== false) node.append(c);
    return node;
  }

  const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

  function initials(name) {
    const parts = String(name || '').trim().split(/\s+/);
    return ((parts[0] || '')[0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '');
  }

  function notice(root, file) {
    root.textContent = '';
    root.append(el('p', { class: 'notice', text: 'This list could not be loaded. ' + file + ' is missing or has a syntax error (run: python3 tools/check.py).' }));
  }

  // ---- Group -------------------------------------------------------------------

  function renderPeople() {
    const root = document.getElementById('people');
    if (!root) return;
    const people = DATA.people;
    if (!people || !Array.isArray(people.groups)) return notice(root, 'data/people.js');
    root.textContent = '';

    for (const group of people.groups) {
      if (!group.members || !group.members.length) continue;
      root.append(el('h3', { class: 'group-title', text: group.title }));
      const grid = el('ul', { class: 'people-grid' });
      for (const m of group.members) {
        const photo = m.photo
          ? el('img', { src: m.photo, alt: '', loading: 'lazy', decoding: 'async', width: 260, height: 260 })
          : el('span', { class: 'person-initials', 'aria-hidden': 'true', text: initials(m.name) });
        grid.append(el('li', { class: 'person' },
          el('div', { class: 'person-photo' }, photo),
          el('p', { class: 'person-name' }, m.url ? el('a', { href: m.url, text: m.name }) : m.name),
          m.role ? el('p', { class: 'person-role', text: m.role }) : null));
      }
      root.append(grid);
    }

    const alumni = (people.alumni || []).filter((g) => g.members && g.members.length);
    if (alumni.length) {
      const wrap = el('div', { class: 'alumni' });
      for (const group of alumni) {
        const list = el('ul');
        for (const m of group.members) {
          list.append(el('li', null,
            m.url ? el('a', { href: m.url, text: m.name }) : m.name,
            m.now ? el('span', { class: 'now', text: m.now }) : null));
        }
        wrap.append(el('div', null, el('h3', { text: group.title }), list));
      }
      root.append(wrap);
    }
  }

  // ---- Publications ------------------------------------------------------------

  function bibtex(p) {
    const t = TYPES[p.type] || TYPES.misc;
    const fields = [['title', p.title]];
    if (p.authors && p.authors.length) fields.push(['author', p.authors.join(' and ')]);
    if (p.editors && p.editors.length) fields.push(['editor', p.editors.join(' and ')]);
    const extra = p.extra || {};
    if (p.venue && !extra[t.venue]) fields.push([t.venue, p.venue]);
    fields.push(['year', String(p.year)]);
    for (const [k, v] of Object.entries(extra)) fields.push([k, v]);
    const link = (p.links || []).find((l) => /^https?:/.test(l.url));
    if (link) fields.push(['url', link.url]);
    if (p.note) fields.push(['note', p.note]);
    return '@' + t.bib + '{' + p.key + ',\n' + fields.map(([k, v]) => '  ' + k + ' = {' + v + '}').join(',\n') + '\n}';
  }

  function panelToggle(label, build) {
    const button = el('button', { type: 'button', class: 'chip', 'aria-expanded': 'false', text: label });
    let panel = null;
    button.addEventListener('click', () => {
      if (!panel) {
        panel = build();
        button.closest('.pub-body').append(panel);
      } else panel.hidden = !panel.hidden;
      button.setAttribute('aria-expanded', String(!panel.hidden));
    });
    return button;
  }

  function bibtexPanel(p) {
    const pre = el('pre', { text: bibtex(p) });
    const copy = el('button', { type: 'button', class: 'chip', text: 'Copy' });
    copy.addEventListener('click', () => {
      const done = () => { copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = 'Copy'; }, 1500); };
      const select = () => { const r = document.createRange(); r.selectNodeContents(pre); const s = getSelection(); s.removeAllRanges(); s.addRange(r); };
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(pre.textContent).then(done, select);
      else select();
    });
    return el('div', { class: 'pub-panel' }, pre, copy);
  }

  function renderPublication(p) {
    const t = TYPES[p.type] || TYPES.misc;
    const firstLink = (p.links || [])[0];
    const img = p.image ? el('img', { src: p.image, alt: '', loading: 'lazy', decoding: 'async' }) : null;
    const thumb = el(firstLink && img ? 'a' : 'div', { class: 'pub-thumb' + (img ? '' : ' is-empty'), href: firstLink && img ? firstLink.url : null, tabindex: firstLink && img ? '-1' : null, 'aria-hidden': 'true' }, img);

    const names = el('p', { class: 'pub-authors' });
    const people = (p.authors && p.authors.length) ? p.authors : (p.editors || []);
    people.forEach((name, i) => {
      if (i) names.append(', ');
      names.append(name === OWNER ? el('strong', { text: name }) : name);
    });
    if ((!p.authors || !p.authors.length) && people.length) names.append(people.length > 1 ? ' (eds.)' : ' (ed.)');

    const venue = el('p', { class: 'pub-venue' });
    venue.append([p.venue, String(p.year)].filter(Boolean).join(', ') + ' · ' + t.label);
    if (p.note) venue.append(' · ', el('span', { class: 'pub-note', text: p.note }));

    const links = el('p', { class: 'pub-links' });
    for (const l of p.links || []) links.append(el('a', { class: 'chip', href: l.url, text: l.label || 'Link' }));
    links.append(panelToggle('BibTeX', () => bibtexPanel(p)));
    if (p.abstract) links.append(panelToggle('Abstract', () => el('div', { class: 'pub-panel' }, el('p', { text: p.abstract }))));

    return el('li', { class: 'pub', id: 'pub-' + String(p.key).replace(/[^A-Za-z0-9_-]+/g, '-') },
      thumb,
      el('div', { class: 'pub-body' }, el('p', { class: 'pub-title', text: p.title }), names, venue, links));
  }

  function initPublications() {
    const root = document.getElementById('publication-list');
    if (!root) return;
    if (!Array.isArray(DATA.publications)) return notice(root, 'data/publications.js');

    const rank = (p) => { const i = TYPE_ORDER.indexOf(p.type); return i < 0 ? TYPE_ORDER.length : i; };
    const pubs = DATA.publications.slice().sort((a, b) =>
      (b.year - a.year) || (rank(a) - rank(b)) || String(b.date || '').localeCompare(String(a.date || '')) || String(a.title).localeCompare(String(b.title)));
    for (const p of pubs) {
      const t = TYPES[p.type] || TYPES.misc;
      p._text = fold([p.title, (p.authors || []).join(' '), (p.editors || []).join(' '), p.venue, p.year, t.label, p.note, p.key].join(' '));
    }

    const search = document.getElementById('pub-search');
    const yearSel = document.getElementById('pub-year');
    const typeSel = document.getElementById('pub-type');
    const status = document.getElementById('pub-status');
    const state = { q: '', year: '', type: '', all: false };

    for (const y of [...new Set(pubs.map((p) => p.year))]) yearSel.append(el('option', { value: y, text: y }));
    for (const key of TYPE_ORDER) {
      const n = pubs.filter((p) => p.type === key).length;
      if (n) typeSel.append(el('option', { value: key, text: TYPES[key].plural + ' (' + n + ')' }));
    }

    function render() {
      const terms = fold(state.q).split(/\s+/).filter(Boolean);
      const filtering = terms.length > 0 || state.year !== '' || state.type !== '';
      const matches = pubs.filter((p) =>
        (state.year === '' || String(p.year) === state.year) &&
        (state.type === '' || p.type === state.type) &&
        terms.every((t) => p._text.includes(t)));
      const shown = (filtering || state.all) ? matches : matches.slice(0, INITIAL_COUNT);

      root.textContent = '';
      let year = null, list = null;
      for (const p of shown) {
        if (p.year !== year) {
          year = p.year;
          root.append(el('h3', { class: 'pub-year', text: year }));
          list = el('ol', { class: 'pub-list' });
          root.append(list);
        }
        list.append(renderPublication(p));
      }

      status.textContent = '';
      if (filtering) {
        status.append(matches.length + ' of ' + pubs.length + ' publications match.');
        const clear = el('button', { type: 'button', class: 'chip', text: 'Clear filters' });
        clear.addEventListener('click', () => { state.q = state.year = state.type = ''; search.value = ''; yearSel.value = ''; typeSel.value = ''; render(); });
        status.append(clear);
      } else if (shown.length < matches.length) {
        status.append('Showing the ' + shown.length + ' most recent of ' + pubs.length + ' publications.');
        const all = el('button', { type: 'button', class: 'chip', text: 'Show all ' + pubs.length });
        all.addEventListener('click', () => { state.all = true; render(); });
        status.append(all);
      } else {
        status.append(pubs.length + ' publications.');
      }
      if (!matches.length) root.append(el('p', { class: 'notice', text: 'No publication matches these filters.' }));
    }

    let timer = null;
    search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { state.q = search.value; render(); }, 120); });
    yearSel.addEventListener('change', () => { state.year = yearSel.value; render(); });
    typeSel.addEventListener('change', () => { state.type = typeSel.value; render(); });
    render();
  }

  // ---- Banner --------------------------------------------------------------------

  function initBanner() {
    const canvas = document.getElementById('game-banner');
    if (!canvas || !window.GameBanner) return;
    // Add ?motion=full to the address to preview the self-playing version on a machine set to reduced motion.
    const motion = new URLSearchParams(location.search).get('motion') || 'system';
    const legend = document.getElementById('banner-legend');
    const banner = new window.GameBanner(canvas, {
      motion: motion,
      onMode: (mode) => { if (legend) legend.setAttribute('data-mode', mode); },
    });
    // The legend quotes the two payoffs the game is actually played with.
    const times = (n) => String(Number(n.toFixed(2))) + '×';
    document.querySelectorAll('[data-banner="temptation"]').forEach((node) => { node.textContent = times(banner.cfg.b); });
    document.querySelectorAll('[data-banner="defence"]').forEach((node) => { node.textContent = times(banner.cfg.d); });
    banner.start();
    window.gameBanner = banner;
  }

  // ---- Theme ---------------------------------------------------------------------

  // Light is the default; the button switches to the dark theme and back. The choice is kept in the
  // visitor's browser (localStorage) and applied by the small script at the top of index.html.
  function initTheme() {
    const button = document.getElementById('theme-toggle');
    const root = document.documentElement;
    const meta = document.querySelector('meta[name="theme-color"]');
    const sync = () => {
      const dark = root.getAttribute('data-theme') === 'dark';
      if (meta) meta.setAttribute('content', dark ? '#0f1c27' : '#ffffff');
      if (button) {
        const label = dark ? 'Switch to light theme' : 'Switch to dark theme';
        button.setAttribute('aria-label', label);
        button.setAttribute('title', label);
      }
    };
    sync();
    if (!button) return;
    button.addEventListener('click', () => {
      const dark = root.getAttribute('data-theme') !== 'dark';
      if (dark) root.setAttribute('data-theme', 'dark'); else root.removeAttribute('data-theme');
      try { localStorage.setItem('theme', dark ? 'dark' : 'light'); } catch (e) { /* private mode: the choice lasts for this page only */ }
      sync();
    });
  }

  function init() { initTheme(); initBanner(); renderPeople(); initPublications(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
