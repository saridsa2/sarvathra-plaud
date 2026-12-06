// Sarvathra recording card + search field: component preview.
// Specimen content only. Nothing in SPECIMENS ships; the app renders real recordings.
'use strict';

const ICONS = window.SARVATHRA_ICONS || {};
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rx = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function ic(name, cls) {
  const i = ICONS[name];
  if (!i) { console.error('Sarvathra preview: icon not in ../icons.js:', name); return ''; }
  const w = (i.width / i.height).toFixed(3);
  return `<svg class="ic${cls ? ' ' + cls : ''}" style="width:${w}em" viewBox="0 0 ${i.width} ${i.height}" aria-hidden="true" focusable="false">${i.paths.map(p => `<path d="${p}"/>`).join('')}</svg>`;
}

// ---------- Formatting ----------
const pad = n => String(n).padStart(2, '0');
function duration(sec) {
  const s = Math.max(0, Math.floor(sec)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}
function durationSpoken(sec) {
  const s = Math.max(0, Math.floor(sec)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const part = (n, w) => n ? `${n} ${w}${n === 1 ? '' : 's'}` : '';
  return [part(h, 'hour'), part(m, 'minute'), part(r, 'second')].filter(Boolean).join(' ') || '0 seconds';
}
function mark(text, tokens, cur) {
  if (!tokens.length) return esc(text);
  const re = new RegExp('(' + tokens.map(rx).join('|') + ')', 'gi');
  return text.split(re).map((p, i) => {
    if (!(i % 2)) return esc(p);
    const n = cur ? cur.next() : -1;
    return `<mark${cur && n === cur.at ? ' class="cur"' : ''}>${esc(p)}</mark>`;
  }).join('');
}

// ---------- Specimen content (preview only) ----------
// `transcript` is searched but never rendered on a card.
const SPECIMENS = [
  { id: 'r1', title: 'Project handover', seconds: 1924, tags: ['Work', 'Follow-up'], bookmarked: true,
    lines: [
      [0, 'Thanks for making time. I want to walk through the handover before the end of the week.'],
      [18, 'The checklist covers access, open tasks and the contacts for each workstream.'],
      [41, 'Open tasks are listed in order. The first two need an owner before the handover is complete.'],
      [65, 'Let us review the checklist again on Friday and close anything still open.'],
    ] },
  { id: 'r2', title: 'Untitled recording', seconds: 47, tags: [] },
  { id: 'r3', title: 'Recording with a longer title that wraps onto a second line and then truncates cleanly', seconds: 3765, tags: ['Work', 'Planning', 'Notes', 'Ideas'] },
  { id: 'r4', title: 'Recording in progress', seconds: 495, tags: ['Personal'], status: 'processing' },
  { id: 'r5', title: 'Recording that needs attention', seconds: 730, tags: [], status: 'failed' },
];
SPECIMENS.forEach(r => { r.transcript = (r.lines || []).map(l => l[1]).join(' '); });
const STATUS = {
  processing: { label: 'Transcribing', cls: 'is-processing', glyph: '<i class="rc-pulse" aria-hidden="true"></i>' },
  failed: { label: 'Transcription failed', cls: 'is-failed', glyph: () => ic('faCircleExclamation') },
};

// =====================================================================
// RecordingCard
// =====================================================================
const MAX_TAGS = 2;
function recordingCard(r, o = {}) {
  const tokens = o.tokens || [];
  const shown = r.tags.slice(0, MAX_TAGS), more = r.tags.length - shown.length;
  const st = STATUS[r.status];
  const label = [
    r.title, durationSpoken(r.seconds),
    r.tags.length ? 'Tags: ' + r.tags.join(', ') : '',
    r.bookmarked ? 'Bookmarked' : '', st ? st.label : '',
    o.inTranscript ? 'Found in transcript' : '',
  ].filter(Boolean).join('. ');
  return `<button type="button" class="rc${o.cls ? ' ' + o.cls : ''}" data-id="${esc(r.id)}"${o.selected ? ' aria-current="true"' : ''} aria-label="${esc(label)}">
    <span class="rc-main">
      <span class="rc-title">${mark(r.title, tokens)}</span>
      <span class="rc-meta">
        <span class="rc-dur">${duration(r.seconds)}</span>
        ${shown.length ? `<span class="rc-tags">${shown.map(t => `<span class="rc-tag">${mark(t, tokens)}</span>`).join('')}${more > 0 ? `<span class="rc-more">+${more}</span>` : ''}</span>` : ''}
        ${r.bookmarked ? `<span class="rc-bm">${ic('faBookmark')}</span>` : ''}
      </span>
      ${st ? `<span class="rc-status ${st.cls}">${typeof st.glyph === 'function' ? st.glyph() : st.glyph}${esc(st.label)}</span>` : ''}
      ${o.inTranscript ? '<span class="rc-hit">Found in transcript</span>' : ''}
    </span>
    ${o.chevron ? `<span class="rc-go">${ic('faChevronLeft', 'flip')}</span>` : ''}
  </button>`;
}

// =====================================================================
// SearchField: one component, used for the library and the transcript
// =====================================================================
function searchFieldHTML(o) {
  const has = !!o.value;
  return `<form class="sf${o.cls ? ' ' + o.cls : ''}" role="search" aria-label="${esc(o.label)}" novalidate>
    ${ic('faMagnifyingGlass', 'sf-ic')}
    <input class="sf-in" type="search" inputmode="search" enterkeyhint="search" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false"
      aria-label="${esc(o.label)}" placeholder="${esc(o.placeholder)}" value="${esc(o.value || '')}">
    <span class="sf-acc" aria-hidden="true"${o.accessory ? '' : ' hidden'}>${esc(o.accessory || '')}</span>
    <button type="button" class="sf-clear" aria-label="Clear search"${has ? '' : ' hidden'}><i>${ic('faXmark')}</i></button>
    <span class="sf-pad"${has ? ' hidden' : ''}></span>
  </form>`;
}
function createSearchField(host, o) {
  host.innerHTML = searchFieldHTML(o);
  const form = $('.sf', host), input = $('.sf-in', host), clearBtn = $('.sf-clear', host), padEl = $('.sf-pad', host), acc = $('.sf-acc', host);
  const sync = () => { const has = input.value !== ''; clearBtn.hidden = !has; padEl.hidden = has; };
  const clear = () => { input.value = ''; sync(); o.onChange(''); input.focus(); };
  input.addEventListener('input', () => { sync(); o.onChange(input.value); });
  form.addEventListener('submit', e => { e.preventDefault(); });
  input.addEventListener('keydown', e => {
    if (e.isComposing) return;
    if (e.key === 'Enter') { e.preventDefault(); if (o.onSubmit) o.onSubmit(input.value, e.shiftKey); }
    else if (e.key === 'Escape') {
      e.preventDefault();
      if (input.value !== '') clear(); else { input.blur(); if (o.onDismiss) o.onDismiss(); }
    }
  });
  clearBtn.addEventListener('click', clear);
  return {
    input, clear,
    setAccessory(text) { acc.textContent = text || ''; acc.hidden = !text; },
  };
}

// =====================================================================
// Live frame
// =====================================================================
const params = new URLSearchParams(location.search);
const CTXS = [
  ['pane', 'List pane · 300', 'Narrowest list pane. Selecting a card shows the selected state; the detail pane is outside this frame.'],
  ['phone', 'Phone · 390', 'Stacked navigation: the card shows a chevron and opens the recording. Back returns focus to the card.'],
  ['tablet', 'Tablet · list + detail', 'Split view: a 300px list beside the detail. Selection replaces the chevron.'],
];
const THEMES = [['india', 'India Sunrise'], ['italy', 'Italy Midday'], ['sunlit', 'Sunlit'], ['reef', 'Coral Reef'], ['light', 'Light'], ['dark', 'Dark']];
const state = {
  ctx: CTXS.some(c => c[0] === params.get('ctx')) ? params.get('ctx') : 'phone',
  theme: THEMES.some(t => t[0] === params.get('theme')) ? params.get('theme') : 'india',
  q: '', selected: null, tq: '', tAt: 0,
};
const app = $('#app'), list = $('#rcList'), libEmpty = $('#libEmpty'), libCount = $('#libCount'), detail = $('#detail');
const tokensOf = q => q.toLowerCase().split(/\s+/).filter(Boolean);
const byId = id => SPECIMENS.find(r => r.id === id);

function results() {
  const tokens = tokensOf(state.q);
  return SPECIMENS.map(r => {
    const surface = (r.title + ' ' + r.tags.join(' ')).toLowerCase(), deep = r.transcript.toLowerCase();
    const hit = tokens.every(t => surface.includes(t) || deep.includes(t));
    return hit ? { r, inTranscript: tokens.length > 0 && !tokens.every(t => surface.includes(t)) } : null;
  }).filter(Boolean);
}

function renderList() {
  const tokens = tokensOf(state.q), found = results();
  list.innerHTML = found.map(f => `<li>${recordingCard(f.r, {
    tokens, inTranscript: f.inTranscript, chevron: state.ctx === 'phone',
    selected: state.ctx !== 'phone' && state.selected === f.r.id,
  })}</li>`).join('');
  list.hidden = !found.length;
  libEmpty.hidden = !!found.length;
  if (!found.length) libEmpty.innerHTML = emptyHTML('results', state.q.trim());
  libCount.textContent = tokens.length ? (found.length ? `${found.length} ${found.length === 1 ? 'recording' : 'recordings'}` : 'No recordings found') : '';
}
function emptyHTML(kind, q) {
  if (kind === 'library') return '<p class="empty-t">No recordings yet</p><p class="empty-d">Recordings you make appear here.</p>';
  return `<p class="empty-t">No recordings match “${esc(q)}”</p><p class="empty-d">Search looks at titles, tags and transcripts.</p><button type="button" class="btn js-clear">Clear search</button>`;
}

const libSearch = createSearchField($('#libSearch'), {
  label: 'Search recordings', placeholder: 'Search recordings',
  onChange(v) { state.q = v; renderList(); },
  // Enter: results are already live, so move to the first one. Native: dismiss the keyboard.
  onSubmit() { const first = $('.rc', list); if (first) first.focus(); },
});

libEmpty.addEventListener('click', e => { if (e.target.closest('.js-clear')) libSearch.clear(); });
list.addEventListener('click', e => { const c = e.target.closest('.rc'); if (c) openRecording(c.dataset.id); });
list.addEventListener('keydown', e => {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const cards = $$('.rc', list), i = cards.indexOf(document.activeElement);
  if (i < 0) return;
  e.preventDefault();
  const n = i + (e.key === 'ArrowDown' ? 1 : -1);
  if (n < 0) libSearch.input.focus(); else if (cards[n]) cards[n].focus();
});

function openRecording(id) {
  state.selected = id; state.tq = ''; state.tAt = 0;
  if (state.ctx === 'phone') {
    app.dataset.stack = 'detail';
    renderDetail();
    $('.det-title', detail).focus();
  } else {
    $$('.rc', list).forEach(c => { if (c.dataset.id === id) c.setAttribute('aria-current', 'true'); else c.removeAttribute('aria-current'); });
    renderDetail();
  }
}
function closeRecording() {
  const id = state.selected;
  app.dataset.stack = 'list';
  renderList();
  const card = $$('.rc', list).find(c => c.dataset.id === id);
  (card || libSearch.input).focus();
}

// ---------- Detail (context for the transcript search) ----------
let tSearch = null;
function renderDetail() {
  const r = byId(state.selected);
  if (!r) {
    detail.innerHTML = '<div class="det-none"><p class="empty-t">Select a recording</p><p class="empty-d">Its summary and transcript open here.</p></div>';
    return;
  }
  const st = STATUS[r.status];
  detail.innerHTML = `
    <div class="det-bar"><button type="button" class="iconbtn js-back" aria-label="Back to library">${ic('faChevronLeft')}</button></div>
    <div class="det-scroll">
      <h2 class="det-title" tabindex="-1">${esc(r.title)}</h2>
      <p class="det-meta"><span class="rc-dur">${duration(r.seconds)}</span>${r.tags.map(t => `<span class="rc-tag">${esc(t)}</span>`).join('')}</p>
      ${st ? `<p class="rc-status ${st.cls}" style="margin-top:14px">${typeof st.glyph === 'function' ? st.glyph() : st.glyph}${esc(st.label)}</p>` : ''}
      ${r.lines ? `
      <section class="det-sec"><h3 class="eyebrow">Summary</h3><p class="det-p">The summary is shown here, in the recording, and nowhere on the card.</p></section>
      <section class="det-sec"><h3 class="eyebrow">Transcript</h3>
        <div class="det-sf" id="tSearch"></div>
        <p class="det-n" id="tCount" role="status" aria-live="polite"></p>
        <div id="tLines"></div>
      </section>` : `
      <section class="det-sec"><h3 class="eyebrow">Transcript</h3><p class="det-p">${r.status === 'failed' ? 'The transcript could not be created. Retry belongs here, not on the card.' : r.status === 'processing' ? 'The transcript appears here when it is ready.' : 'No transcript in this specimen.'}</p></section>`}
    </div>`;
  $('.js-back', detail).addEventListener('click', closeRecording);
  if (!r.lines) { tSearch = null; return; }
  tSearch = createSearchField($('#tSearch'), {
    label: 'Search transcript', placeholder: 'Search transcript',
    onChange(v) { state.tq = v; state.tAt = 0; renderTranscript(r, true); },
    // Enter: next match. Shift+Enter: previous match.
    onSubmit(v, back) { const n = renderTranscript.total; if (n) { state.tAt = (state.tAt + (back ? n - 1 : 1)) % n; renderTranscript(r, true); } },
  });
  renderTranscript(r, false);
}
function renderTranscript(r, reveal) {
  const q = state.tq.trim(), tokens = q ? [q] : [];
  let n = 0;
  const cur = { at: state.tAt, next: () => n++ };
  $('#tLines').innerHTML = r.lines.map(l => `<div class="tl"><span class="tl-ts">${pad(Math.floor(l[0] / 60))}:${pad(l[0] % 60)}</span><p>${mark(l[1], tokens, cur)}</p></div>`).join('');
  renderTranscript.total = n;
  tSearch.setAccessory(q ? (n ? `${state.tAt + 1}/${n}` : '0') : '');
  $('#tCount').textContent = q ? (n ? `Match ${state.tAt + 1} of ${n}` : 'No matches in this transcript') : '';
  const m = $('mark.cur', detail);
  if (reveal && m) m.scrollIntoView({ block: 'nearest' });
}

// =====================================================================
// Preview harness
// =====================================================================
function setCtx(ctx) {
  state.ctx = ctx;
  app.dataset.ctx = ctx; $('#pvFrame').dataset.ctx = ctx;
  app.dataset.stack = 'list';
  $('#pvCtxNote').textContent = CTXS.find(c => c[0] === ctx)[2];
  $$('#pvCtx .pv-b').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === ctx)));
  renderList(); renderDetail();
}
function setTheme(t) {
  state.theme = t;
  document.documentElement.dataset.theme = t;
  $$('#pvTheme .pv-b').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === t)));
}
$('#pvCtx').innerHTML = CTXS.map(c => `<button type="button" class="pv-b" data-v="${c[0]}">${c[1]}</button>`).join('');
$('#pvTheme').innerHTML = THEMES.map(t => `<button type="button" class="pv-b" data-v="${t[0]}">${t[1]}</button>`).join('');
$('#pvCtx').addEventListener('click', e => { const b = e.target.closest('.pv-b'); if (b) setCtx(b.dataset.v); });
$('#pvTheme').addEventListener('click', e => { const b = e.target.closest('.pv-b'); if (b) setTheme(b.dataset.v); });

function board() {
  const [r1, r2, r3, r4, r5] = SPECIMENS;
  const plain = { ...r1, bookmarked: false };
  const fig = (cap, html) => `<figure class="pv-fig"><figcaption>${cap}</figcaption><div class="pv-tile">${html}</div></figure>`;
  const card = (cap, r, o) => fig(cap, recordingCard(r, o));
  const sf = (cap, o) => fig(cap, searchFieldHTML(o));
  $('#pvBoard').innerHTML = [
    card('Card · default (stacked, chevron)', plain, { chevron: true }),
    card('Card · default (split view, no chevron)', plain),
    card('Card · hover', plain, { chevron: true, cls: 'is-hover' }),
    card('Card · pressed', plain, { chevron: true, cls: 'is-pressed' }),
    card('Card · focus-visible', plain, { chevron: true, cls: 'is-focus' }),
    card('Card · selected (split view)', plain, { selected: true }),
    card('Card · bookmarked', r1, { chevron: true }),
    card('Card · no tags', r2, { chevron: true }),
    card('Card · two-line title, +N tags', r3, { chevron: true }),
    card('Card · in progress', r4, { chevron: true }),
    card('Card · failed', r5, { chevron: true }),
    card('Card · search match in title', plain, { chevron: true, tokens: ['hand'] }),
    card('Card · search match in transcript', plain, { chevron: true, inTranscript: true }),
    sf('Search · rest', { label: 'Search recordings', placeholder: 'Search recordings' }),
    sf('Search · focused', { label: 'Search recordings', placeholder: 'Search recordings', cls: 'is-focus' }),
    sf('Search · with text (clear shown)', { label: 'Search recordings', placeholder: 'Search recordings', value: 'handover', cls: 'is-focus' }),
    sf('Search · transcript variant, match count', { label: 'Search transcript', placeholder: 'Search transcript', value: 'checklist', accessory: '1/2' }),
    fig('List · no results', `<div class="empty">${emptyHTML('results', 'budget')}</div>`),
    fig('List · empty library', `<div class="empty">${emptyHTML('library')}</div>`),
  ].join('');
}

setTheme(state.theme);
setCtx(state.ctx);
board();
