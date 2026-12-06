/* Sarvathra design prototype. Local only: no network, no device commands. */
(() => {
'use strict';

const ICONS = window.SARVATHRA_ICONS || {};
const KEY = 'sarvathra.design.v1';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = v => String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pad = n => String(n).padStart(2, '0');
const fmt = s => { s = Math.max(0, Math.floor(s)); return pad(Math.floor(s / 60)) + ':' + pad(s % 60); };
const durLabel = s => s < 60 ? s + ' sec' : Math.round(s / 60) + ' min';

function ic(name, cls) {
  const i = ICONS[name];
  if (!i) return '';
  const w = (i.width / i.height).toFixed(3);
  return `<svg class="ic ${cls || ''}" style="width:${w}em" viewBox="0 0 ${i.width} ${i.height}" aria-hidden="true" focusable="false">${i.paths.map(p => `<path d="${p}"/>`).join('')}</svg>`;
}

/* ---------- Sample content (fictional) ---------- */
const CATS = { work: 'Work', personal: 'Personal', health: 'Health', ideas: 'Ideas', new: 'Unfiled' };

const CONVS = [
  {
    id: 'c0', pinned: true, group: 'Pinned', title: 'Kitchen renovation: contractor walkthrough', cat: 'personal',
    date: 'Sat 28 Nov', time: '11:05', dur: 2472, voices: ['You', 'Tomás'], state: 'ready',
    snippet: 'Cabinets arrive the 14th. Electrical rough-in has to pass inspection before tiling starts.',
    summary: {
      lead: 'Work starts once the electrical rough-in passes inspection. Cabinets arrive on the 14th, and the worktop is templated a week after they are fitted.',
      points: ['Two extra sockets on the island add roughly a day of electrical work.', 'Tile choice is needed by Friday to hold the delivery slot.', 'The quote excludes repainting the hallway ceiling.'],
      next: [['You', 'Confirm tile choice by Friday'], ['Tomás', 'Book the electrical inspection'], ['Tomás', 'Send a revised quote with the island sockets']]
    },
    transcript: [
      { t: 38, who: 'Tomás', text: 'So the order is electrical first, then inspection, then we close the walls and tile.' },
      { t: 412, who: 'You', text: 'And the cabinets land on the fourteenth regardless?', },
      { t: 431, who: 'Tomás', text: 'The fourteenth, yes. If inspection slips we store them in the garage for a few days.', hl: true },
      { t: 1190, who: 'You', text: 'I would like two more sockets on the island, one on each end.' },
      { t: 1214, who: 'Tomás', text: 'That is about a day extra. I will put it in a revised quote so there are no surprises.', hl: true },
      { t: 2105, who: 'Tomás', text: 'I need the tile decision by Friday or we lose the delivery slot.' }
    ]
  },
  {
    id: 'c1', group: 'Today', title: 'Q1 roadmap sync', cat: 'work',
    date: 'Thu 3 Dec', time: '09:30', dur: 1928, voices: ['Priya', 'Daniel', 'Ines'], state: 'ready',
    snippet: 'Offline mode moves ahead of sharing. A five-day spike decides whether both fit the quarter.',
    summary: {
      lead: 'Offline mode moves ahead of sharing for Q1. A five-day sync spike decides whether sharing can follow in the same quarter.',
      points: ['Sync conflicts consumed two weeks of the previous cycle.', 'About 40% of last month’s support complaints involved edits lost on a poor connection.', 'The sharing team hears about the change this week, not at quarter end.'],
      next: [['Priya', 'Run the five-day sync spike'], ['Ines', 'One-page ticket summary by Monday'], ['Daniel', 'Draft the Q2 note for the sharing team']]
    },
    transcript: [
      { t: 4, who: 'Priya', text: 'Three things today: offline mode, the sharing work, and what we cut if both do not fit in the quarter.' },
      { t: 139, who: 'Daniel', text: 'My read is they do not both fit. Sync conflicts alone ate two weeks of the last cycle.' },
      { t: 401, who: 'Ines', text: 'Support says the same. Forty percent of last month’s complaints were about losing edits on a bad connection.', hl: true },
      { t: 672, who: 'Priya', text: 'Then offline goes first. Sharing moves to Q2 unless the spike says otherwise.', hl: true },
      { t: 936, who: 'Daniel', text: 'I want a hard stop on the spike. Five days, then we decide with real numbers.' },
      { t: 1263, who: 'Ines', text: 'I can pull the ticket data into one page by Monday so the decision rests on something.' },
      { t: 1587, who: 'Priya', text: 'Good. I own the spike, Ines owns the ticket summary, Daniel drafts the Q2 note for the sharing team.', hl: true },
      { t: 1858, who: 'Daniel', text: 'And we tell them this week, not at the end of the quarter.' }
    ]
  },
  {
    id: 'c2', group: 'Today', title: 'Voice memo: essay idea on slow tools', cat: 'ideas',
    date: 'Thu 3 Dec', time: '07:52', dur: 221, voices: ['You'], state: 'ready',
    snippet: 'Tools that make you wait a beat can make you choose better. Start with the darkroom example.',
    summary: {
      lead: 'An essay idea: tools that impose a short wait can improve the choices made with them. Open with the darkroom and end on note-taking.',
      points: ['The darkroom forces a decision before the print exists.', 'Contrast with instant undo, where nothing is ever really chosen.', 'Possible title: “A beat of resistance”.'],
      next: [['You', 'Write a 300-word opening this weekend']]
    },
    transcript: [
      { t: 3, who: 'You', text: 'Idea for an essay. Tools that make you wait a beat might make you choose better.' },
      { t: 47, who: 'You', text: 'Start with the darkroom. You commit before you can see the print.', hl: true },
      { t: 118, who: 'You', text: 'Then instant undo, where nothing is ever really decided.' },
      { t: 189, who: 'You', text: 'Working title, a beat of resistance. Write three hundred words this weekend.' }
    ]
  },
  {
    id: 'c3', group: 'Yesterday', title: 'Physio follow-up with Dr. Rao', cat: 'health',
    date: 'Wed 2 Dec', time: '17:15', dur: 1106, voices: ['You', 'Dr. Rao'], state: 'ready',
    snippet: 'Range of motion is better. Keep the band work daily, add step-downs, review in six weeks.',
    summary: {
      lead: 'Shoulder range of motion has improved. The daily band routine continues with step-downs added, and a review is due in six weeks.',
      points: ['Pain on overhead reach is down from the last visit.', 'Step-downs: three sets of ten, every other day.', 'Stop and call if there is night pain two nights running.'],
      next: [['You', 'Book a review for mid-January'], ['You', 'Add step-downs to the routine']]
    },
    transcript: [
      { t: 21, who: 'Dr. Rao', text: 'Lift it as far as is comfortable. Good, that is clearly further than last time.' },
      { t: 264, who: 'You', text: 'Overhead reach still catches a little, but much less than before.' },
      { t: 540, who: 'Dr. Rao', text: 'Keep the band work daily and add step-downs, three sets of ten, every other day.', hl: true },
      { t: 910, who: 'Dr. Rao', text: 'Let us review in six weeks. If you get night pain two nights running, call sooner.', hl: true }
    ]
  },
  {
    id: 'c4', group: 'Yesterday', title: 'Call with Meera about the Lisbon trip', cat: 'personal',
    date: 'Wed 2 Dec', time: '12:40', dur: 1443, voices: [], state: 'audio',
    snippet: 'Audio is on this iPhone. Not transcribed yet.',
    summary: null, transcript: []
  }
];

const SCRIPT = [
  ['Speaker A', 'Let us lock the date first. The hall is free on the fourteenth and on the twenty-first.'],
  ['Speaker B', 'The twenty-first gives the printers an extra week, and the posters were late last time.'],
  ['Speaker A', 'The twenty-first, then. Can you confirm the hall by Friday?'],
  ['Speaker B', 'Yes. I will also ask whether they can leave the projector set up overnight.'],
  ['Speaker A', 'Good. For speakers we have two confirmed and one maybe.'],
  ['Speaker B', 'If the maybe falls through, we extend the open session by twenty minutes instead of scrambling.'],
  ['Speaker A', 'Agreed. Budget is the last thing. We are about ten percent over on catering.'],
  ['Speaker B', 'I would trim the afternoon snacks before touching the lunch order.']
];

const SUGS = [
  { id: 'a1', kind: 'Draft message', icon: 'faFileLines', title: 'Note to the sharing team about the Q2 move', conv: 'c1', t: 1587,
    quote: 'Daniel drafts the Q2 note for the sharing team.',
    draft: 'Hi all,\n\nA quick heads-up before planning closes: offline mode is going first in Q1, and sharing moves to Q2 unless a five-day sync spike shows both can fit.\n\nWe wanted you to hear it this week. Happy to walk through the ticket data on Monday.\n\nDaniel' },
  { id: 'a2', kind: 'Task list', icon: 'faCircleCheck', title: 'Three follow-ups from Q1 roadmap sync', conv: 'c1', t: 1587,
    quote: 'I own the spike, Ines owns the ticket summary…',
    draft: '1. Priya: run the five-day sync spike\n2. Ines: one-page ticket summary by Monday\n3. Daniel: draft the Q2 note for the sharing team' },
  { id: 'a3', kind: 'Reminder', icon: 'faBolt', title: 'Book a physio review for mid-January', conv: 'c3', t: 910,
    quote: 'Let us review in six weeks.',
    draft: 'Book physio review with Dr. Rao, week of 11 January.\nMention: step-downs added, any night pain.' }
];

const NOTES = {
  library: { n: '01', title: 'Library', body: 'Browse recordings by date, category or search.',
    points: ['One pinned item, marked by the accent rule only.', 'Category labels use a small color marker.', 'The inset dock keeps recording within reach.', 'Untranscribed recordings are labelled Audio only.'],
    vars: [['lib-default', 'Default'], ['lib-empty', 'No results']] },
  recording: { n: '02', title: 'Recording', body: 'Live transcript, elapsed time and separate device statuses.',
    points: ['Tentative text is dimmed and underlined until it settles.', 'Recorder, transfer and transcript states never merge into one badge.', 'Pause is labelled “proposed”: firmware control is not confirmed.', 'This screen is a timed simulation with a sample script.'],
    vars: [['rec-live', 'All live'], ['rec-nomac', 'Mac unavailable'], ['rec-lost', 'Link lost']] },
  detail: { n: '03', title: 'Conversation', body: 'Play audio, read the transcript and save highlights.',
    points: ['Tap the waveform or any timestamp to seek.', 'Tap the title to rename; it saves locally.', 'Highlights appear as marks under the waveform.', 'Speaker names are sample. Diarization is not shipped.'],
    vars: [['det-ready', 'Transcribed'], ['det-audio', 'Audio only']] },
  agents: { n: '04', title: 'Agents', body: 'Proposed draft review flow, with links to the source transcript.',
    points: ['Nothing is sent, scheduled or executed.', 'Review expands the draft. Edit changes it in place.', 'Dismissed items can be restored.'],
    vars: [['ag-reset', 'Reset suggestions']] },
  devices: { n: '05', title: 'Devices', body: 'Recorder → iPhone → Mac. Connection and processing states are shown separately.',
    points: ['Diagnostics and model choice sit behind disclosures.', 'The Mac address is stored in this browser only.', 'Reconnect and Check are simulated. No hardware is contacted.', 'iPhone to Mac over the local network is still in development.'],
    vars: [['dev-ready', 'All ready'], ['dev-norec', 'Recorder off'], ['dev-nomac', 'Mac unreachable'], ['dev-unset', 'No address']] }
};

/* ---------- State ---------- */
const THEMES = [
  ['india', 'India Sunrise'], ['italy', 'Italy Midday'],
  ['sunlit', 'Sunlit'], ['reef', 'Coral Reef'],
  ['light', 'Original Light'], ['dark', 'Original Dark']
];
function themePicker(selected) {
  return `<div class="theme-picker" role="group" aria-label="Color theme">${THEMES.map(([id, label]) =>
    `<button type="button" class="theme-choice" data-act="set-theme" data-id="${id}" aria-pressed="${selected === id}"><span class="theme-swatch swatch-${id}" aria-hidden="true"></span><span>${label}</span><span class="theme-check" aria-hidden="true">✓</span></button>`
  ).join('')}</div>`;
}

function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
const saved = load();

const freshRec = () => ({ status: 'idle', elapsed: 0, settled: [], li: 0, w: 0, marks: [], follow: true, title: '' });
const freshAgents = () => Object.fromEntries(SUGS.map(a => [a.id, { status: 'open', draft: a.draft }]));

const state = {
  view: 'proto', tab: 'library', theme: THEMES.some(([id]) => id === saved.theme) ? saved.theme : 'india',
  query: '', filter: 'all',
  detailId: 'c1', detailTab: 'summary', pos: 0, playing: false, tq: '', editTitle: false,
  rec: freshRec(),
  agents: Object.assign(freshAgents(), saved.agents || {}), agFilter: 'open', agOpen: null, agEdit: null, agTmp: '',
  dev: { recorder: 'connected', mac: saved.macAddr === '' ? 'unset' : 'ready', macAddr: saved.macAddr != null ? saved.macAddr : 'studio-mac.local:8765', model: saved.model || 'large-v3-turbo', lang: saved.lang || 'auto' },
  macTmp: '', macErr: '',
  titles: saved.titles || {}, userHl: saved.userHl || {}, userConvs: saved.userConvs || [],
  sheet: null, toast: null
};

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify({
      theme: state.theme, agents: state.agents, macAddr: state.dev.macAddr, model: state.dev.model, lang: state.dev.lang,
      titles: state.titles, userHl: state.userHl, userConvs: state.userConvs
    }));
  } catch (e) { /* storage unavailable: prototype still works in memory */ }
}

const allConvs = s => s.userConvs.concat(CONVS);
const conv = (s, id) => allConvs(s).find(c => c.id === id);
const titleOf = (s, c) => s.titles[c.id] || c.title;
const isHl = (s, c, l) => { const o = (s.userHl[c.id] || {})[l.t]; return o == null ? !!l.hl : o; };
const hlLines = (s, c) => c.transcript.filter(l => isHl(s, c, l));
const recMode = s => s.dev.recorder !== 'connected' ? 'lost' : s.dev.mac !== 'ready' ? 'nomac' : 'live';

function bars(seed, n) {
  let x = seed * 7919 + 13; const out = [];
  for (let i = 0; i < n; i++) {
    x = (x * 9301 + 49297) % 233280;
    out.push(Math.round(14 + (x / 233280) * 78 * (0.45 + 0.55 * Math.abs(Math.sin(i * 0.37 + seed)))));
  }
  return out;
}
const seedOf = id => id.split('').reduce((a, c) => a + c.charCodeAt(0), 0);

/* ---------- Library ---------- */
function matchConv(s, c) {
  if (s.filter !== 'all' && c.cat !== s.filter) return false;
  const q = s.query.trim().toLowerCase();
  if (!q) return true;
  const hay = [titleOf(s, c), c.snippet, c.voices.join(' '), CATS[c.cat], c.transcript.map(l => l.text).join(' ')].join(' ').toLowerCase();
  return q.split(/\s+/).every(w => hay.includes(w));
}

function rowHtml(s, c) {
  const nh = hlLines(s, c).length;
  const meta = c.state === 'audio'
    ? `<span class="warn-t">${ic('faCircleExclamation')} Audio only</span><span class="sep">·</span>${durLabel(c.dur)}`
    : `${durLabel(c.dur)}<span class="sep">·</span>${c.voices.length === 1 ? '1 voice' : c.voices.length + ' voices'}${nh ? `<span class="sep">·</span><span class="hlc">${ic('faBookmark')} ${nh}</span>` : ''}`;
  return `<button type="button" class="row${c.pinned ? ' pin' : ''}" data-act="open" data-id="${c.id}">
    <span class="row-time">${c.pinned ? ic('faBookmark') + `<small>${esc(c.date.split(' ').slice(1).join(' '))}</small>` : esc(c.time)}</span>
    <span class="row-main">
      <span class="row-title">${esc(titleOf(s, c))}</span>
      <span class="row-snip">${esc(c.snippet)}</span>
      <span class="row-meta"><i class="cat cat-${c.cat}"></i>${CATS[c.cat]}<span class="sep">·</span>${meta}</span>
    </span>
    <span class="row-go">${ic('faArrowUpRight')}</span>
  </button>`;
}

function libList(s) {
  const list = allConvs(s).filter(c => matchConv(s, c));
  if (!list.length) {
    return `<div class="empty"><p class="empty-t">Nothing matches${s.query.trim() ? ` “${esc(s.query.trim())}”` : ' this filter'}.</p>
      <p class="empty-d">Try another name or keyword.</p>
      <button type="button" class="btn" data-act="clear-q">Clear search</button></div>`;
  }
  let html = '';
  ['Pinned', 'Today', 'Yesterday'].forEach(g => {
    const rows = list.filter(c => c.group === g);
    if (!rows.length) return;
    html += `<section class="grp"><h2 class="grp-h"><span>${g}</span><span>${g === 'Today' ? 'Thu 3 Dec' : g === 'Yesterday' ? 'Wed 2 Dec' : ''}</span></h2>${rows.map(c => rowHtml(s, c)).join('')}</section>`;
  });
  return html;
}

function devPill(s) {
  const m = recMode(s);
  const txt = m === 'lost' ? (s.dev.recorder === 'connecting' ? 'Connecting…' : 'Note Pro off') : m === 'nomac' ? 'Record-only' : 'Ready';
  return `<button type="button" class="devpill" data-act="tab" data-id="devices" aria-label="Device status: ${txt}. Open Devices"><i class="dot ${m === 'live' ? 'ok' : m === 'nomac' ? 'warn' : 'off'}"></i>${txt}</button>`;
}

function scrLibrary(s) {
  const h = new Date().getHours();
  const greet = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  const n = allConvs(s).length;
  const chips = [['all', 'All'], ['work', 'Work'], ['personal', 'Personal'], ['health', 'Health'], ['ideas', 'Ideas']];
  return `<header class="lib-head">
      <div class="lib-top"><span class="eyebrow">Thu 3 Dec · ${greet}</span>${devPill(s)}</div>
      <h1 class="display">Your<br>conversations</h1>
      <p class="lib-count"><b>${n}</b> recordings</p>
    </header>
    <label class="search">${ic('faMagnifyingGlass')}<span class="vh">Search conversations</span>
      <input class="js-q" type="search" enterkeyhint="search" placeholder="Search titles, voices, words" value="${esc(s.query)}" autocomplete="off">
    </label>
    <div class="filters" role="group" aria-label="Category">
      ${chips.map(([id, l]) => `<button type="button" class="chip" data-act="filter" data-id="${id}" aria-pressed="${s.filter === id}">${id !== 'all' ? `<i class="cat cat-${id}"></i>` : ''}${l}</button>`).join('')}
    </div>
    <div class="lib-list">${libList(s)}</div>`;
}

/* ---------- Conversation detail ---------- */
const curLine = (c, pos) => { let k = -1; c.transcript.forEach((l, i) => { if (l.t <= pos) k = i; }); return k; };

function markText(text, q) {
  const t = esc(text); q = q.trim();
  if (!q) return t;
  const re = new RegExp('(' + esc(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig');
  return t.replace(re, '<mark>$1</mark>');
}

function txLines(s, c, onlyHl) {
  const q = onlyHl ? '' : s.tq.trim().toLowerCase();
  const ci = curLine(c, s.pos);
  const lines = c.transcript.map((l, i) => ({ l, i })).filter(({ l }) => (onlyHl ? isHl(s, c, l) : true) && (!q || l.text.toLowerCase().includes(q) || l.who.toLowerCase().includes(q)));
  if (!lines.length) {
    return `<div class="empty sm"><p class="empty-t">${onlyHl ? 'No highlights yet.' : 'No lines match.'}</p><p class="empty-d">${onlyHl ? 'Bookmark a transcript line to save it here.' : 'Try a shorter word.'}</p></div>`;
  }
  return lines.map(({ l, i }) => {
    const on = isHl(s, c, l);
    return `<div class="tl${i === ci && (s.pos > 0 || s.playing) ? ' cur' : ''}${on ? ' is-hl' : ''}" data-i="${i}">
      <button type="button" class="ts" data-act="seek-t" data-id="${l.t}" aria-label="Play from ${fmt(l.t)}">${fmt(l.t)}</button>
      <div class="tl-b"><span class="who">${esc(l.who)}</span><p>${markText(l.text, onlyHl ? '' : s.tq)}</p></div>
      <button type="button" class="hlb" data-act="toggle-hl" data-id="${l.t}" aria-pressed="${on}" aria-label="${on ? 'Remove highlight' : 'Highlight line'}">${ic('faBookmark')}</button>
    </div>`;
  }).join('');
}

function detBody(s, c) {
  if (c.state === 'audio') {
    return `<div class="empty"><p class="empty-t">No transcript yet.</p>
      <p class="empty-d">Connect to your Mac to transcribe this recording.</p>
      <button type="button" class="btn" data-act="tab" data-id="devices">Open Devices ${ic('faArrowRight')}</button></div>`;
  }
  if (s.detailTab === 'transcript') {
    return `<label class="search tsearch">${ic('faMagnifyingGlass')}<span class="vh">Search in transcript</span>
      <input class="js-tq" type="search" enterkeyhint="search" placeholder="Find in transcript" value="${esc(s.tq)}" autocomplete="off"></label>
      <div class="tx-list">${txLines(s, c, false)}</div>`;
  }
  if (s.detailTab === 'highlights') return `<div class="tx-list">${txLines(s, c, true)}</div>`;
  if (!c.summary) {
    return `<div class="empty"><p class="empty-t">Summary pending.</p><p class="empty-d">Summary generation is unavailable in this preview.</p></div>`;
  }
  return `<p class="lead">${esc(c.summary.lead)}</p>
    <section class="sec"><h2 class="eyebrow">Key points</h2>
      <ol class="points">${c.summary.points.map((p, i) => `<li><span class="num">${pad(i + 1)}</span><span>${esc(p)}</span></li>`).join('')}</ol></section>
    <section class="sec"><h2 class="eyebrow">Next steps</h2>
      <ul class="steps">${c.summary.next.map(([w, t]) => `<li><span class="who">${esc(w)}</span><span>${esc(t)}</span></li>`).join('')}</ul></section>
    `;
}

function scrDetail(s) {
  const c = conv(s, s.detailId) || CONVS[1];
  const b = bars(seedOf(c.id), 56);
  const k = s.pos / c.dur * b.length;
  const nh = hlLines(s, c).length;
  const tabs = [['summary', 'Summary'], ['transcript', 'Transcript'], ['highlights', 'Highlights' + (nh ? ` <em>${nh}</em>` : '')]];
  return `<header class="det-bar">
      <button type="button" class="iconbtn" data-act="back" aria-label="Back to library">${ic('faChevronLeft')}</button>
      <span class="eyebrow">Conversation</span>
      <button type="button" class="iconbtn" data-act="sheet" data-id="export" aria-label="Share and export">${ic('faEllipsis')}</button>
    </header>
    <div class="det-head">
      <p class="det-meta"><i class="cat cat-${c.cat}"></i>${CATS[c.cat]}<span class="sep">·</span>${esc(c.date)}<span class="sep">·</span>${esc(c.time)}</p>
      ${s.editTitle
        ? `<input class="js-title det-title-in" type="text" enterkeyhint="done" value="${esc(titleOf(s, c))}" aria-label="Conversation title" maxlength="80">`
        : `<h1 class="det-title"><button type="button" data-act="edit-title" aria-label="Rename: ${esc(titleOf(s, c))}">${esc(titleOf(s, c))}</button></h1>`}
      <p class="voices">${c.voices.length ? c.voices.map(esc).join(', ') : 'Voices unknown'}<span class="sep">·</span>${durLabel(c.dur)}</p>
    </div>
    <div class="player">
      <button type="button" class="pbtn" data-act="play" aria-label="${s.playing ? 'Pause' : 'Play'}">${ic(s.playing ? 'faPause' : 'faPlay')}</button>
      <div class="pmid">
        <div class="pwave" data-act="seek" role="slider" tabindex="0" aria-label="Playback position" aria-valuemin="0" aria-valuemax="${c.dur}" aria-valuenow="${Math.round(s.pos)}" aria-valuetext="${fmt(s.pos)}">
          ${b.map((h, i) => `<i class="${i < k ? 'on' : ''}" style="height:${h}%"></i>`).join('')}
          ${hlLines(s, c).map(l => `<b style="left:${(l.t / c.dur * 100).toFixed(1)}%"></b>`).join('')}
        </div>
        <div class="ptime"><span class="pcur">${fmt(s.pos)}</span><span>${fmt(c.dur)}</span></div>
      </div>
    </div>
    <div class="tabs" role="tablist">
      ${tabs.map(([id, l]) => `<button type="button" class="dtab" role="tab" data-act="dtab" data-id="${id}" aria-selected="${s.detailTab === id}">${l}</button>`).join('')}
    </div>
    <div class="det-body" role="tabpanel">${detBody(s, c)}</div>`;
}

/* ---------- Recording ---------- */
function recLines(s) {
  const r = s.rec, m = recMode(s);
  if (m === 'nomac' && !r.settled.length) {
    return `<div class="rec-empty"><p class="eyebrow">Record-only</p><p>Mac unavailable. Audio is saved for later transcription.</p></div>`;
  }
  let html = r.settled.map(l => `<div class="rl${l.hl ? ' is-hl' : ''}"><div class="rl-h"><span class="who">${esc(l.who)}</span><span class="rts">${fmt(l.t)}</span>${l.hl ? `<span class="rhl">${ic('faBookmark')}</span>` : ''}</div><p>${esc(l.text)}</p></div>`).join('');
  if (m === 'live' && r.li < SCRIPT.length && r.w > 0) {
    const L = SCRIPT[r.li];
    html += `<div class="rl tent"><div class="rl-h"><span class="who">${L[0]}</span><span class="rts">${fmt(Math.max(0, r.elapsed - Math.floor(r.w / 4)))}</span><span class="tflag">tentative</span></div><p>${esc(L[1].split(' ').slice(0, r.w).join(' '))}<span class="caret"></span></p></div>`;
  }
  if (m === 'lost') html += `<p class="rec-wait">Transcript is waiting for audio from the recorder.</p>`;
  else if (m === 'nomac') html += `<p class="rec-wait">Transcription stopped: Mac not reachable. Recording continues.</p>`;
  else if (!html) html = `<p class="rec-wait">Listening…</p>`;
  return html;
}

function recStatus(s) {
  const r = s.rec, m = recMode(s), p = r.status === 'paused';
  const a = p ? ['off', 'Paused'] : m === 'lost' ? ['acc', 'On recorder'] : ['acc', 'Recording'];
  const b = m === 'lost' ? ['warn', 'Link lost'] : p ? ['off', 'Idle'] : ['ok', 'To iPhone'];
  const c = m === 'lost' ? ['off', 'Waiting'] : m === 'nomac' ? ['warn', 'Off · no Mac'] : p ? ['off', 'Held'] : ['ok', 'Live · via Mac'];
  return [['Recorder', a], ['Transfer', b], ['Transcript', c]].map(([l, [d, v]]) => `<li><span class="eyebrow">${l}</span><span class="st"><i class="dot ${d}"></i>${v}</span></li>`).join('');
}

function scrRecording(s) {
  const r = s.rec, m = recMode(s), p = r.status === 'paused';
  const lv = bars(31, 48);
  return `<header class="rec-bar">
      <span class="rec-flag${p ? ' paused' : ''}"><i class="recdot"></i><span class="js-flag">${p ? 'Paused' : 'Rec'}</span></span>
      <span class="simtag">Simulated preview</span>
    </header>
    <div class="rec-clock">
      <div class="timer" role="timer" aria-label="Elapsed time">${fmt(r.elapsed)}</div>
      <p class="rec-title">New recording<span class="sep">·</span>Thu 3 Dec</p>
    </div>
    <div class="wave${p ? ' flat' : ''}" aria-hidden="true">${lv.map(h => `<i style="height:${p ? 4 : h}%"></i>`).join('')}</div>
    <ul class="rec-status">${recStatus(s)}</ul>
    ${m === 'lost' ? `<div class="rec-banner" role="status">${ic('faCircleExclamation')}<p>Bluetooth link to the recorder dropped. The Note Pro keeps recording; transfer resumes on reconnect.</p></div>` : ''}
    <div class="rec-tx-wrap">
      <div class="rec-tx" tabindex="0" aria-label="Live transcript" aria-live="off">${recLines(s)}</div>
      <button type="button" class="follow" data-act="rec-follow" ${r.follow ? 'hidden' : ''}>${ic('faArrowDownToLine')} Jump to live</button>
    </div>
    <div class="rec-ctl">
      <button type="button" class="ctl" data-act="rec-hl" aria-label="Add highlight">${ic('faBookmark')}<span>Highlight${r.marks.length ? ` <em class="js-marks">${r.marks.length}</em>` : ' <em class="js-marks"></em>'}</span></button>
      <button type="button" class="stopbtn" data-act="rec-stop" aria-label="Stop and save">${ic('faStop')}</button>
      <button type="button" class="ctl" data-act="rec-pause" aria-pressed="${p}" aria-label="${p ? 'Resume' : 'Pause'} (proposed feature)">${ic(p ? 'faPlay' : 'faPause')}<span>${p ? 'Resume' : 'Pause'} <small>proposed</small></span></button>
    </div>`;
}

/* ---------- Agents ---------- */
function scrAgents(s) {
  const count = st => SUGS.filter(a => s.agents[a.id].status === st).length;
  const list = SUGS.filter(a => s.agents[a.id].status === s.agFilter);
  const fl = [['open', 'To review'], ['saved', 'Saved drafts'], ['dismissed', 'Dismissed']];
  const items = list.map(a => {
    const st = s.agents[a.id], c = conv(s, a.conv), open = s.agOpen === a.id, edit = s.agEdit === a.id;
    let acts = '';
    if (edit) acts = `<button type="button" class="btn btn-pri" data-act="ag-done" data-id="${a.id}">Done</button><button type="button" class="btn" data-act="ag-cancel" data-id="${a.id}">Cancel</button>`;
    else if (st.status === 'dismissed') acts = `<button type="button" class="btn" data-act="ag-restore" data-id="${a.id}">Restore</button>`;
    else if (st.status === 'saved') acts = `<button type="button" class="btn" data-act="ag-review" data-id="${a.id}">${open ? 'Hide' : 'Review'}</button>${open ? `<button type="button" class="btn" data-act="ag-edit" data-id="${a.id}">Edit</button>` : ''}<button type="button" class="btn" data-act="ag-restore" data-id="${a.id}">Move back</button>`;
    else acts = open
      ? `<button type="button" class="btn btn-pri" data-act="ag-save" data-id="${a.id}">Save draft</button><button type="button" class="btn" data-act="ag-edit" data-id="${a.id}">Edit</button><button type="button" class="btn btn-quiet" data-act="ag-dismiss" data-id="${a.id}">Dismiss</button>`
      : `<button type="button" class="btn" data-act="ag-review" data-id="${a.id}">Review</button><button type="button" class="btn btn-quiet" data-act="ag-dismiss" data-id="${a.id}">Dismiss</button>`;
    return `<article class="sug${open ? ' open' : ''}">
      <p class="sug-kind">${ic(a.icon)}${a.kind}${st.status === 'saved' ? '<span class="sep">·</span><span class="ok-t">Saved locally</span>' : ''}</p>
      <h2 class="sug-title">${esc(a.title)}</h2>
      <button type="button" class="src" data-act="source" data-id="${a.id}" aria-label="Open source line in ${esc(titleOf(s, c))} at ${fmt(a.t)}">
        <span class="src-q">“${esc(a.quote)}”</span>
        <span class="src-m">${esc(titleOf(s, c))}<span class="sep">·</span>${fmt(a.t)} ${ic('faArrowUpRight')}</span>
      </button>
      ${edit ? `<textarea class="js-agdraft agdraft" rows="7" aria-label="Edit draft">${esc(s.agTmp)}</textarea>` : open ? `<div class="draft">${esc(st.draft)}</div>` : ''}
      <div class="sug-act">${acts}</div>
    </article>`;
  }).join('');
  const emptyMsg = { open: 'No drafts to review.', saved: 'No saved drafts.', dismissed: 'Nothing dismissed.' }[s.agFilter];
  return `<header class="pg-head">
      <span class="eyebrow">Agents · proposed</span>
      <h1 class="display sm">For your<br>review</h1>
      <p class="sub">Review suggested drafts before taking action.</p>
    </header>
    <div class="filters under" role="group" aria-label="Suggestion status">
      ${fl.map(([id, l]) => `<button type="button" class="chip" data-act="ag-filter" data-id="${id}" aria-pressed="${s.agFilter === id}">${l} <em>${count(id)}</em></button>`).join('')}
    </div>
    <div class="sug-list">${items || `<div class="empty sm"><p class="empty-t">${emptyMsg}</p></div>`}</div>`;
}

/* ---------- Devices ---------- */
function scrDevices(s) {
  const d = s.dev, m = recMode(s);
  const head = d.recorder === 'connecting' ? 'Connecting to the recorder…' : m === 'lost' ? 'Recorder not connected.' : m === 'nomac' ? 'Ready to record. Transcription waits for the Mac.' : 'Ready to record and transcribe.';
  const recSt = { connected: ['ok', 'Connected · ownership verified'], connecting: ['warn', 'Connecting…'], disconnected: ['off', 'Not connected'] }[d.recorder];
  const macSt = { ready: ['ok', 'Reachable'], saved: ['warn', 'Address saved · not checked'], checking: ['warn', 'Checking…'], unreachable: ['warn', 'No response at this address'], unset: ['off', 'No address set'] }[d.mac];
  const hop1 = d.recorder === 'connected' ? 'up' : d.recorder === 'connecting' ? 'try' : 'down';
  const hop2 = d.mac === 'ready' ? 'up' : d.mac === 'checking' ? 'try' : 'down';
  return `<header class="pg-head">
      <span class="eyebrow">Devices</span>
      <h1 class="display sm">Signal<br>path</h1>
      <p class="sub"><i class="dot ${m === 'live' ? 'ok' : m === 'nomac' ? 'warn' : 'off'}"></i>${head}</p>
    </header>
    <div class="chain">
      <div class="node">
        <span class="node-ic">${ic('faMicrophone')}</span>
        <div class="node-body">
          <p class="node-name">Note Pro <span>Recorder</span></p>
          <p class="node-st"><i class="dot ${recSt[0]}"></i>${recSt[1]}</p>
          <p class="node-desc">Originals stay on the recorder.</p>
        </div>
        <button type="button" class="btn" data-act="dev-rec" ${d.recorder === 'connecting' ? 'disabled' : ''}>${d.recorder === 'connected' ? 'Disconnect' : d.recorder === 'connecting' ? 'Wait' : 'Reconnect'}</button>
      </div>
      <div class="hop hop-${hop1}"><span class="hop-l">Bluetooth LE · encrypted</span><span class="hop-s">${hop1 === 'up' ? 'Linked' : hop1 === 'try' ? 'Negotiating' : 'No link'}</span></div>
      <div class="node">
        <span class="node-ic"><span class="phone-glyph" aria-hidden="true"></span></span>
        <div class="node-body">
          <p class="node-name">This iPhone <span>Library</span></p>
          <p class="node-st"><i class="dot ok"></i>Active · audio decrypted and stored here</p>
        </div>
      </div>
      <div class="hop hop-${hop2}"><span class="hop-l">Local network · in development</span><span class="hop-s">${hop2 === 'up' ? 'Reachable' : hop2 === 'try' ? 'Checking' : 'No route'}</span></div>
      <div class="node">
        <span class="node-ic">${ic('faLaptop')}</span>
        <div class="node-body">
          <p class="node-name">Mac <span>Transcription</span></p>
          <p class="node-st"><i class="dot ${macSt[0]}"></i>${macSt[1]}</p>
          <p class="node-desc mono">${d.macAddr ? esc(d.macAddr) : 'Add the address of your Mac'}</p>
        </div>
        <div class="node-acts">
          <button type="button" class="btn" data-act="sheet" data-id="mac">${d.macAddr ? 'Edit' : 'Add'}</button>
          ${d.macAddr ? `<button type="button" class="btn btn-quiet" data-act="dev-check" ${d.mac === 'checking' ? 'disabled' : ''}>Check</button>` : ''}
        </div>
      </div>
    </div>
    <section class="proc">
      <h2 class="eyebrow">${ic('faShieldCheck')} Local processing</h2>
      <p>Transcription and AI run on your Mac. Audio stays on your devices.</p>
      <details class="disc">
        <summary>Advanced processing</summary>
        <label class="kv"><span>Model</span>
          <select class="js-model" aria-label="Transcription model">
            <option value="large-v3-turbo"${d.model === 'large-v3-turbo' ? ' selected' : ''}>Whisper large-v3-turbo</option>
            <option value="small"${d.model === 'small' ? ' selected' : ''}>Whisper small</option>
          </select></label>
        <label class="kv"><span>Language</span>
          <select class="js-lang" aria-label="Transcription language">
            <option value="auto"${d.lang === 'auto' ? ' selected' : ''}>Detect</option>
            <option value="en"${d.lang === 'en' ? ' selected' : ''}>English</option>
            <option value="hi"${d.lang === 'hi' ? ' selected' : ''}>Hindi</option>
          </select></label>
      </details>
      <details class="disc">
        <summary>Diagnostics</summary>
        <p class="kv"><span>Recorder link</span><span>${hop1 === 'up' ? 'Bluetooth LE, authenticated' : 'None'}</span></p>
        <p class="kv"><span>Mac route</span><span>${hop2 === 'up' ? 'Simulated in this preview' : 'None'}</span></p>
        <p class="kv"><span>Credentials</span><span>Held in Keychain in the app</span></p>
      </details>
    </section>`;
}

/* ---------- Sheets ---------- */
function sheetHtml(s) {
  const head = (t, close) => `<div class="sheet-h"><h2>${t}</h2>${close === false ? '' : `<button type="button" class="iconbtn" data-act="close-sheet" aria-label="Close">${ic('faXmark')}</button>`}</div>`;
  let body = '', label = '';
  if (s.sheet === 'stop') {
    label = 'Save recording';
    const m = recMode(s);
    body = head('Save this recording?', false) + `
      <p class="sheet-d">${fmt(s.rec.elapsed)} recorded<span class="sep">·</span>${s.rec.settled.length} transcript lines<span class="sep">·</span>${s.rec.marks.length} highlights${m !== 'live' ? '<br>Audio only. Transcript can be added when the Mac is reachable.' : ''}</p>
      <label class="field"><span>Title</span><input class="js-rectitle" type="text" enterkeyhint="done" value="${esc(s.rec.title)}" placeholder="Untitled recording" maxlength="80"></label>
      <div class="sheet-acts">
        <button type="button" class="btn btn-pri wide" data-act="rec-save">Save to library</button>
        <button type="button" class="btn wide" data-act="rec-resume">Keep recording</button>
        <button type="button" class="btn btn-quiet wide danger" data-act="rec-discard">Discard</button>
      </div>`;
  } else if (s.sheet === 'export') {
    label = 'Share and export';
    body = head('Share and export') + `
      <ul class="sheet-list">
        <li><button type="button" data-act="export-x" data-id="Transcript">${ic('faFileLines')}<span>Transcript<small>Markdown, with timestamps</small></span></button></li>
        <li><button type="button" data-act="export-x" data-id="Summary">${ic('faLayerGroup')}<span>Summary<small>Plain text</small></span></button></li>
        <li><button type="button" data-act="export-x" data-id="Audio">${ic('faHeadphones')}<span>Audio<small>Original file from this iPhone</small></span></button></li>
        <li><button type="button" data-act="edit-title">${ic('faSliders')}<span>Rename<small>Change the title</small></span></button></li>
      </ul>
      <p class="fine">Export is unavailable in this preview.</p>`;
  } else if (s.sheet === 'mac') {
    label = 'Mac address';
    body = head('Mac address') + `
      <p class="sheet-d">Enter your Mac’s hostname or IP address and port.</p>
      <label class="field"><span>Address</span><input class="js-mac" type="text" enterkeyhint="done" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false" value="${esc(s.macTmp)}" placeholder="studio-mac.local:8765" aria-invalid="${s.macErr ? 'true' : 'false'}"></label>
      <p class="field-err" role="alert">${esc(s.macErr)}</p>
      <div class="sheet-acts">
        <button type="button" class="btn btn-pri wide" data-act="mac-save">Save address</button>
        ${s.dev.macAddr ? `<button type="button" class="btn btn-quiet wide danger" data-act="mac-clear">Remove address</button>` : ''}
      </div>`;
  } else if (s.sheet === 'settings') {
    label = 'Settings';
    body = head('Settings') + `
      <div class="settings-themes"><p class="side-label">Color theme</p>${themePicker(s.theme)}</div>
      <div class="set-row"><span>Storage<small>Saved on this iPhone; originals stay on the recorder.</small></span></div>
      <div class="set-row"><span>Processing<small>Choose a model and language.</small></span>
        <button type="button" class="btn" data-act="tab" data-id="devices">Open</button></div>
      <div class="set-row"><span>Preview data<small>Clear saved edits and connection settings.</small></span>
        <button type="button" class="btn danger" data-act="reset">Reset</button></div>
      <p class="fine">Interactive demo · fictional recordings</p>`;
  }
  return `<div class="scrim" data-act="close-sheet"></div><div class="sheet" role="dialog" aria-modal="true" aria-label="${label}">${body}</div>`;
}

/* ---------- App shell ---------- */
function tabbar(s) {
  const cur = s.tab === 'detail' ? 'library' : s.tab;
  const nOpen = SUGS.filter(a => s.agents[a.id].status === 'open').length;
  const t = (id, icon, label, extra) => `<button type="button" class="tab" data-act="tab" data-id="${id}" ${cur === id ? 'aria-current="page"' : ''}>${ic(icon)}<span>${label}</span>${extra || ''}</button>`;
  return `<nav class="tabbar" aria-label="Sections">
    ${t('library', 'faLayerGroup', 'Library')}
    ${t('agents', 'faBolt', 'Agents', nOpen ? `<i class="badge" aria-label="${nOpen} to review">${nOpen}</i>` : '')}
    <button type="button" class="tab tab-rec" data-act="tab" data-id="recording" aria-label="Start recording"><span class="recbtn">${ic('faMicrophone')}</span><span>Record</span></button>
    ${t('devices', 'faLink', 'Devices')}
    <button type="button" class="tab" data-act="sheet" data-id="settings">${ic('faGear')}<span>Settings</span></button>
  </nav>`;
}

const SCREENS = { library: scrLibrary, detail: scrDetail, recording: scrRecording, agents: scrAgents, devices: scrDevices };

function compactHeader(s) {
  if (s.tab === 'recording') return '';
  const labels = { library: 'Conversations', agents: 'For your review', devices: 'Signal path' };
  const c = s.tab === 'detail' ? conv(s, s.detailId) : null;
  const title = c ? titleOf(s, c) : labels[s.tab];
  return `<div class="compact-head" aria-hidden="true" inert>
    ${c ? `<button type="button" class="iconbtn" data-act="back" aria-label="Back to library">${ic('faChevronLeft')}</button>` : ''}
    <button type="button" class="compact-title" data-act="scroll-top" aria-label="${esc(title)}. Scroll to top">${esc(title)}</button>
    ${s.tab === 'library' ? devPill(s) : c ? `<button type="button" class="iconbtn" data-act="sheet" data-id="export" aria-label="Share and export">${ic('faEllipsis')}</button>` : ''}
  </div>`;
}

function bindCollapsingHeader(screen) {
  const compact = $('.compact-head', screen);
  const heading = $('.lib-head, .pg-head, .det-head', screen);
  if (!compact || !heading) return;
  const update = () => {
    const bottom = heading.getBoundingClientRect().bottom - screen.getBoundingClientRect().top;
    const collapsed = bottom <= 62;
    compact.classList.toggle('is-visible', collapsed);
    compact.inert = !collapsed;
    compact.setAttribute('aria-hidden', String(!collapsed));
    // Transform only: scrolling never changes the document height or jumps the content.
    const progress = Math.min(1, Math.max(0, screen.scrollTop / 180));
    heading.style.setProperty('--collapse', progress);
  };
  screen.addEventListener('scroll', update, { passive: true });
  update();
}

function renderApp(s) {
  const theme = s.tab === 'recording' && s.theme === 'light' ? 'dark' : s.theme;
  return `<div class="app" data-theme="${theme}" data-tab="${s.tab}">
    <div class="sb" aria-hidden="true"><span>9:41</span><span>Preview</span></div>
    <div class="screen scr-${s.tab}">${compactHeader(s)}${SCREENS[s.tab](s)}</div>
    <div class="keyboard-tools"><button type="button" data-act="dismiss-keyboard">Done</button></div>
    ${s.tab === 'recording' ? '' : tabbar(s)}
    ${s.toast ? `<div class="toast" role="status">${esc(s.toast)}</div>` : ''}
    ${s.sheet ? sheetHtml(s) : ''}
  </div>`;
}

const phone = $('#phone'), gridEl = $('#grid'), notesEl = $('#notes'), review = $('#review');
let lastTab = null;

function render(resetScroll) {
  document.documentElement.dataset.theme = state.theme;
  review.dataset.view = state.view;
  const a = document.activeElement;
  const fk = a && phone.contains(a) && a.dataset.act ? [a.dataset.act, a.dataset.id || ''] : null;
  const scr = $('.screen', phone);
  const top = scr && lastTab === state.tab && !resetScroll ? scr.scrollTop : 0;

  phone.innerHTML = renderApp(state);
  lastTab = state.tab;
  const ns = $('.screen', phone);
  if (ns) { ns.scrollTop = top; bindCollapsingHeader(ns); }

  if (state.tab === 'recording') bindRecScroll();
  if (state.sheet) {
    const selected = fk && $$('[data-act]', phone).find(e => e.dataset.act === fk[0] && (e.dataset.id || '') === fk[1]);
    const f = selected || $('.sheet input, .sheet .btn-pri, .sheet button', phone);
    if (f) f.focus({ preventScroll: true });
  } else if (state.editTitle) {
    const t = $('.js-title', phone);
    if (t) { t.focus(); t.select(); }
  } else if (fk) {
    const el = $$(`[data-act="${fk[0]}"]`, phone).find(e => (e.dataset.id || '') === fk[1]);
    if (el) el.focus({ preventScroll: true });
  }
  syncChrome();
}

function syncChrome() {
  $$('.side-nav button').forEach(b => b.toggleAttribute('aria-current', state.view === 'proto' && b.dataset.id === state.tab));
  $$('.side [data-act="view"]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === state.view)));
  if (!$('#theme-options').children.length) $('#theme-options').innerHTML = themePicker(state.theme);
  $$('.side [data-act="set-theme"]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === state.theme)));
  phone.hidden = state.view !== 'proto';
  gridEl.hidden = state.view !== 'grid';
  if (state.view === 'grid') {
    notesEl.innerHTML = `<p class="eyebrow">Overview</p><h2>Screen grid</h2><p>Nine states rendered from the same components as the prototype. Select a frame to open that section.</p>
      <ul><li>Four reference palettes with navy ink, plus the original light and dark themes.</li><li>Geist for interface text; Geist Mono for technical labels.</li><li>Rows and thin rules instead of cards.</li></ul>`;
    return;
  }
  const n = NOTES[state.tab];
  notesEl.innerHTML = `<p class="eyebrow">${n.n} · Notes</p><h2>${n.title}</h2><p>${n.body}</p>
    <ul>${n.points.map(p => `<li>${p}</li>`).join('')}</ul>
    <p class="eyebrow">States</p>
    <div class="vars">${n.vars.map(([id, l]) => `<button type="button" class="btn" data-act="variant" data-id="${id}">${l}</button>`).join('')}</div>`;
}

/* ---------- Screen grid ---------- */
function gridStates() {
  const base = JSON.parse(JSON.stringify(state));
  Object.assign(base, { sheet: null, toast: null, query: '', filter: 'all', editTitle: false, playing: false, tq: '', agOpen: null, agEdit: null, agFilter: 'open', userConvs: [] });
  base.dev.recorder = 'connected'; base.dev.mac = 'ready';
  const mk = o => { const s = JSON.parse(JSON.stringify(base)); Object.assign(s, o); return s; };
  const recS = (elapsed, n, w) => ({ status: 'live', elapsed, li: n, w, marks: [9], follow: true, title: '',
    settled: SCRIPT.slice(0, n).map((L, i) => ({ t: 2 + i * 7, who: L[0], text: L[1], hl: i === 1 })) });
  const lost = mk({ tab: 'recording', rec: recS(34, 3, 0) }); lost.dev.recorder = 'disconnected';
  const nomac = mk({ tab: 'devices' }); nomac.dev.mac = 'unreachable';
  return [
    ['Library', 'library', mk({ tab: 'library' })],
    ['Library · filtered', 'library', mk({ tab: 'library', filter: 'personal' })],
    ['Recording · live', 'recording', mk({ tab: 'recording', rec: recS(27, 3, 9) })],
    ['Recording · link lost', 'recording', lost],
    ['Conversation · summary', 'detail', mk({ tab: 'detail', detailId: 'c1', detailTab: 'summary', pos: 672 })],
    ['Conversation · transcript', 'detail', mk({ tab: 'detail', detailId: 'c1', detailTab: 'transcript', pos: 672 })],
    ['Agents · reviewing', 'agents', mk({ tab: 'agents', agOpen: 'a1', agents: freshAgents() })],
    ['Devices · Mac unreachable', 'devices', nomac],
    ['Library · dark', 'library', mk({ tab: 'library', theme: 'dark' })]
  ];
}

function renderGrid() {
  gridEl.innerHTML = gridStates().map(([label, tab, s], i) => `<figure class="mini">
      <div class="mini-fr" data-act="grid-open" data-id="${tab}"><div class="mini-in" inert>${renderApp(s)}</div></div>
      <figcaption><button type="button" data-act="grid-open" data-id="${tab}"><span class="num">${pad(i + 1)}</span>${label} ${ic('faArrowUpRight')}</button></figcaption>
    </figure>`).join('');
  $$('.rec-tx', gridEl).forEach(e => { e.scrollTop = e.scrollHeight; });
}

/* ---------- Behaviour ---------- */
let toastTimer = null;
function toast(msg) {
  state.toast = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { state.toast = null; const t = $('.toast', phone); if (t) t.remove(); }, 2600);
}

function go(tab, o) {
  o = o || {};
  if (state.tab === 'recording' && tab !== 'recording') state.rec = freshRec();
  state.sheet = null; state.playing = false; state.editTitle = false;
  if (tab === 'recording' && state.rec.status === 'idle') { state.rec = freshRec(); state.rec.status = 'live'; }
  if (tab === 'detail') {
    state.detailId = o.id || state.detailId || 'c1';
    state.detailTab = o.dtab || 'summary';
    state.pos = o.t || 0; state.tq = '';
  }
  state.tab = tab; state.view = 'proto';
  render(true);
}

function bindRecScroll() {
  const el = $('.rec-tx', phone), btn = $('.follow', phone);
  if (!el) return;
  if (state.rec.follow) el.scrollTop = el.scrollHeight;
  el.onscroll = () => {
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
    if (atBottom !== state.rec.follow) { state.rec.follow = atBottom; if (btn) btn.hidden = atBottom; }
  };
}

function patchRec() {
  const t = $('.timer', phone), tx = $('.rec-tx', phone);
  if (!t || !tx) return;
  t.textContent = fmt(state.rec.elapsed);
  tx.innerHTML = recLines(state);
  if (state.rec.follow) tx.scrollTop = tx.scrollHeight;
}

function patchPlayer() {
  const c = conv(state, state.detailId), el = $('.player', phone);
  if (!c || !el) return;
  $('.pcur', el).textContent = fmt(state.pos);
  const bs = $$('.pwave i', el), k = state.pos / c.dur * bs.length;
  bs.forEach((b, i) => b.classList.toggle('on', i < k));
  const w = $('.pwave', el);
  w.setAttribute('aria-valuenow', Math.round(state.pos)); w.setAttribute('aria-valuetext', fmt(state.pos));
  const ci = curLine(c, state.pos);
  $$('.tl', phone).forEach(tl => tl.classList.toggle('cur', +tl.dataset.i === ci));
}

function seekTo(t) {
  const c = conv(state, state.detailId);
  if (!c) return;
  state.pos = Math.max(0, Math.min(c.dur, t));
  patchPlayer();
}

function saveRecording() {
  const r = state.rec, now = new Date();
  const hasTx = r.settled.length > 0;
  const c = {
    id: 'u' + now.getTime(), group: 'Today', title: r.title.trim() || 'Untitled recording', cat: 'new',
    date: 'Thu 3 Dec', time: pad(now.getHours()) + ':' + pad(now.getMinutes()), dur: Math.max(1, r.elapsed),
    voices: hasTx ? ['Speaker A', 'Speaker B'] : [], state: hasTx ? 'ready' : 'audio',
    snippet: hasTx ? r.settled[0].text : 'Audio is on this iPhone. Not transcribed yet.',
    summary: null, transcript: r.settled.map(l => ({ t: l.t, who: l.who, text: l.text, hl: !!l.hl }))
  };
  state.userConvs.unshift(c);
  state.userConvs = state.userConvs.slice(0, 6);
  persist();
  state.query = ''; state.filter = 'all';
  toast('Saved to library');
  go('library');
}

function applyVariant(id) {
  const d = state.dev;
  const set = (rec, mac) => { d.recorder = rec; d.mac = mac; };
  if (id === 'lib-default') { state.query = ''; state.filter = 'all'; }
  else if (id === 'lib-empty') { state.query = 'quarterly audit'; state.filter = 'all'; }
  else if (id === 'rec-live' || id === 'dev-ready') set('connected', d.macAddr ? 'ready' : 'unset');
  else if (id === 'rec-nomac' || id === 'dev-nomac') set('connected', d.macAddr ? 'unreachable' : 'unset');
  else if (id === 'rec-lost' || id === 'dev-norec') set('disconnected', d.mac);
  else if (id === 'dev-unset') { d.macAddr = ''; d.mac = 'unset'; persist(); }
  else if (id === 'det-ready') return go('detail', { id: 'c1' });
  else if (id === 'det-audio') return go('detail', { id: 'c4' });
  else if (id === 'ag-reset') { state.agents = freshAgents(); state.agFilter = 'open'; state.agOpen = state.agEdit = null; persist(); }
  render();
}

const ACT = {
  'dismiss-keyboard': () => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); },
  'scroll-top': () => { const screen = $('.screen', phone); if (screen) screen.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); },
  nav: id => go(id, id === 'detail' ? { id: 'c1' } : null),
  tab: id => go(id),
  view: id => { state.view = id; if (id === 'grid') { if (state.tab === 'recording') { state.rec = freshRec(); state.tab = 'library'; } state.playing = false; renderGrid(); } render(); },
  'grid-open': id => go(id, id === 'detail' ? { id: 'c1' } : null),
  'set-theme': id => { if (!THEMES.some(([key]) => key === id)) return; state.theme = id; persist(); render(); if (state.view === 'grid') renderGrid(); },
  variant: applyVariant,

  filter: id => { state.filter = id; render(); },
  'clear-q': () => { state.query = ''; state.filter = 'all'; render(); },
  open: id => go('detail', { id }),
  back: () => go('library'),

  dtab: id => { state.detailTab = id; state.tq = ''; render(); },
  play: () => {
    const c = conv(state, state.detailId);
    if (c && state.pos >= c.dur) state.pos = 0;
    state.playing = !state.playing; render();
  },
  seek: (id, el, e) => { const r = el.getBoundingClientRect(), c = conv(state, state.detailId); if (c && r.width) seekTo((e.clientX - r.left) / r.width * c.dur); },
  'seek-t': id => { seekTo(+id); },
  'toggle-hl': id => {
    const c = conv(state, state.detailId), l = c && c.transcript.find(x => x.t === +id);
    if (!l) return;
    (state.userHl[c.id] = state.userHl[c.id] || {})[l.t] = !isHl(state, c, l);
    persist(); render();
  },
  'edit-title': () => { state.sheet = null; state.editTitle = true; render(); },
  sheet: id => { if (id === 'mac') { state.macTmp = state.dev.macAddr; state.macErr = ''; } state.sheet = id; render(); },
  'close-sheet': () => { if (state.sheet === 'stop') return ACT['rec-resume'](); state.sheet = null; render(); },
  'export-x': id => { state.sheet = null; toast(id + ' export is unavailable in this preview'); render(); },

  'rec-pause': () => { const r = state.rec; r.status = r.status === 'paused' ? 'live' : 'paused'; render(); },
  'rec-hl': () => {
    const r = state.rec; r.marks.push(r.elapsed);
    const last = r.settled[r.settled.length - 1];
    if (last) last.hl = true;
    const m = $('.js-marks', phone); if (m) m.textContent = r.marks.length;
    patchRec();
  },
  'rec-stop': () => { state.rec.prev = state.rec.status; state.rec.status = 'stopping'; state.sheet = 'stop'; render(); },
  'rec-resume': () => { state.rec.status = state.rec.prev === 'paused' ? 'paused' : 'live'; state.sheet = null; render(); },
  'rec-save': saveRecording,
  'rec-discard': () => { toast('Recording discarded'); go('library'); },
  'rec-follow': () => { state.rec.follow = true; const el = $('.rec-tx', phone), b = $('.follow', phone); if (el) el.scrollTop = el.scrollHeight; if (b) b.hidden = true; },

  'ag-filter': id => { state.agFilter = id; state.agOpen = state.agEdit = null; render(); },
  'ag-review': id => { state.agOpen = state.agOpen === id ? null : id; state.agEdit = null; render(); },
  'ag-edit': id => { state.agOpen = id; state.agEdit = id; state.agTmp = state.agents[id].draft; render(); const t = $('.js-agdraft', phone); if (t) t.focus(); },
  'ag-done': id => { if (state.agTmp.trim()) state.agents[id].draft = state.agTmp; state.agEdit = null; persist(); toast('Draft updated'); render(); },
  'ag-cancel': () => { state.agEdit = null; render(); },
  'ag-save': id => { state.agents[id].status = 'saved'; state.agOpen = state.agEdit = null; persist(); toast('Draft saved'); render(); },
  'ag-dismiss': id => { state.agents[id].status = 'dismissed'; state.agOpen = state.agEdit = null; persist(); toast('Dismissed. Restore it from Dismissed.'); render(); },
  'ag-restore': id => { state.agents[id].status = 'open'; state.agOpen = null; persist(); render(); },
  source: id => { const a = SUGS.find(x => x.id === id); if (a) go('detail', { id: a.conv, dtab: 'transcript', t: a.t }); },

  'dev-rec': () => {
    const d = state.dev;
    if (d.recorder === 'connected') { d.recorder = 'disconnected'; return render(); }
    d.recorder = 'connecting'; render();
    setTimeout(() => { if (d.recorder === 'connecting') { d.recorder = 'connected'; toast('Recorder connected (simulated)'); render(); } }, 1500);
  },
  'dev-check': () => {
    const d = state.dev; if (!d.macAddr) return;
    d.mac = 'checking'; render();
    setTimeout(() => { if (d.mac === 'checking') { d.mac = 'ready'; toast('Mac reachable (simulated)'); render(); } }, 1300);
  },
  'mac-save': () => {
    const v = state.macTmp.trim();
    if (!v) state.macErr = 'Enter a hostname or IP address.';
    else if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{2,5})?$/i.test(v)) state.macErr = 'Use a form like studio-mac.local:8765 or 192.168.1.20.';
    else { state.dev.macAddr = v; state.dev.mac = 'saved'; state.macErr = ''; state.sheet = null; persist(); toast('Address saved on this device'); }
    render();
  },
  'mac-clear': () => { state.dev.macAddr = ''; state.dev.mac = 'unset'; state.sheet = null; persist(); render(); },
  reset: () => {
    try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
    Object.assign(state, { titles: {}, userHl: {}, userConvs: [], agents: freshAgents(), sheet: null, theme: 'india' });
    Object.assign(state.dev, { recorder: 'connected', mac: 'ready', macAddr: 'studio-mac.local:8765', model: 'large-v3-turbo', lang: 'auto' });
    toast('Preview data reset'); render();
  }
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = ACT[el.dataset.act];
  if (fn) fn(el.dataset.id, el, e);
});

document.addEventListener('input', e => {
  const t = e.target;
  if (t.classList.contains('js-q')) { state.query = t.value; const l = $('.lib-list', phone); if (l) l.innerHTML = libList(state); updateKeyboardLayout(); }
  else if (t.classList.contains('js-tq')) { state.tq = t.value; const c = conv(state, state.detailId), l = $('.tx-list', phone); if (c && l) l.innerHTML = txLines(state, c, false); updateKeyboardLayout(); }
  else if (t.classList.contains('js-agdraft')) state.agTmp = t.value;
  else if (t.classList.contains('js-rectitle')) state.rec.title = t.value;
  else if (t.classList.contains('js-mac')) state.macTmp = t.value;
});

document.addEventListener('change', e => {
  const t = e.target;
  if (t.classList.contains('js-model')) { state.dev.model = t.value; persist(); }
  else if (t.classList.contains('js-lang')) { state.dev.lang = t.value; persist(); }
});

function commitTitle(t) {
  if (!state.editTitle) return;
  const v = t.value.trim();
  if (v) { state.titles[state.detailId] = v; persist(); }
  state.editTitle = false;
  /* Swap in place instead of re-rendering, so a tap that caused the blur still lands on its target. */
  const c = conv(state, state.detailId);
  if (c && t.isConnected) t.outerHTML = `<h1 class="det-title"><button type="button" data-act="edit-title" aria-label="Rename: ${esc(titleOf(state, c))}">${esc(titleOf(state, c))}</button></h1>`;
  else render();
}
document.addEventListener('focusout', e => { if (e.target.classList && e.target.classList.contains('js-title')) commitTitle(e.target); });

document.addEventListener('keydown', e => {
  const t = e.target;
  if (e.key === 'Escape') {
    if (state.editTitle) { state.editTitle = false; return render(); }
    if (state.sheet) return ACT['close-sheet']();
  }
  if (e.key === 'Enter' && t.classList) {
    if (t.classList.contains('js-title')) { e.preventDefault(); commitTitle(t); }
    else if (t.classList.contains('js-q') || t.classList.contains('js-tq')) { e.preventDefault(); t.blur(); }
    else if (t.classList.contains('js-mac')) { e.preventDefault(); ACT['mac-save'](); }
    else if (t.classList.contains('js-rectitle')) { e.preventDefault(); saveRecording(); }
  }
  if (t.classList && t.classList.contains('pwave') && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
    e.preventDefault();
    const c = conv(state, state.detailId);
    if (c) seekTo(state.pos + (e.key === 'ArrowRight' ? 1 : -1) * Math.max(5, c.dur / 40));
  }
});

/* ---------- Keyboard / visible viewport ---------- */
let keyboardFrame = 0;
function updateKeyboardLayout() {
  cancelAnimationFrame(keyboardFrame);
  keyboardFrame = requestAnimationFrame(() => {
    const active = document.activeElement;
    const typing = matchMedia('(max-width: 720px)').matches && phone.contains(active) &&
      active.matches('input:not([type="checkbox"]):not([type="range"]), textarea');
    const viewport = window.visualViewport;
    document.documentElement.style.setProperty('--visible-height', `${viewport ? viewport.height : window.innerHeight}px`);
    phone.toggleAttribute('data-typing', typing);
    if (!typing) return;
    const scroller = active.closest('.sheet') || $('.screen', phone);
    if (!scroller) return;
    const rect = active.getBoundingClientRect(), bounds = scroller.getBoundingClientRect();
    const top = bounds.top + 64;
    const bottom = bounds.bottom - 16;
    // Scroll the content, never the page or the dock. Keep the first line of long drafts visible.
    if (active.matches('.js-q, .js-tq') || rect.top < top || rect.height > bottom - top) scroller.scrollTop += rect.top - top;
    else if (rect.bottom > bottom) scroller.scrollTop += rect.bottom - bottom;
  });
}
document.addEventListener('focusin', updateKeyboardLayout);
document.addEventListener('focusout', updateKeyboardLayout);
window.addEventListener('resize', updateKeyboardLayout);
if (window.visualViewport) {
  visualViewport.addEventListener('resize', updateKeyboardLayout);
  visualViewport.addEventListener('scroll', updateKeyboardLayout);
}
updateKeyboardLayout();

/* ---------- Timers ---------- */
setInterval(() => {
  const r = state.rec;
  if (state.view !== 'proto' || state.tab !== 'recording' || r.status !== 'live') return;
  r.elapsed++;
  if (recMode(state) === 'live' && r.li < SCRIPT.length) {
    r.w += 4;
    const L = SCRIPT[r.li], n = L[1].split(' ').length;
    if (r.w >= n) { r.settled.push({ t: Math.max(0, r.elapsed - Math.ceil(n / 4)), who: L[0], text: L[1], hl: false }); r.li++; r.w = 0; }
  }
  patchRec();
}, 1000);

setInterval(() => {
  if (state.view !== 'proto' || state.tab !== 'detail' || !state.playing) return;
  const c = conv(state, state.detailId);
  if (!c) return;
  state.pos += 0.5;
  if (state.pos >= c.dur) { state.pos = c.dur; state.playing = false; render(); } else patchPlayer();
}, 500);

const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const levels = bars(31, 48);
setInterval(() => {
  if (state.view !== 'proto' || state.tab !== 'recording' || state.rec.status !== 'live') return;
  const bs = $$('.wave i', phone);
  if (!bs.length) return;
  levels.shift();
  const talk = Math.sin(Date.now() / 900) > -0.4;
  levels.push(Math.round(talk ? 18 + Math.random() * 78 : 6 + Math.random() * 14));
  bs.forEach((b, i) => { b.style.height = levels[i] + '%'; });
}, calm ? 600 : 110);

/* ---------- Boot ---------- */
render(true);
})();
