/* Sarvathra adaptive layout exploration. Local only: no network, no device commands.
   Layout responds to the width of the app window (#win), not the browser viewport.
   One state object survives every resize, so fold/unfold keeps selection, tab, search,
   playback position and in-progress edits. */
(() => {
'use strict';

const ICONS = window.SARVATHRA_ICONS || {};
const KEY = 'sarvathra.responsive.v1';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const fmt = s => { s = Math.max(0, Math.floor(s)); return pad(Math.floor(s / 60)) + ':' + pad(s % 60); };
const durLabel = s => s < 60 ? s + ' sec' : Math.round(s / 60) + ' min';
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : (many || one + 's'));

function ic(name) {
  const i = ICONS[name];
  if (!i) { console.error('Sarvathra preview: icon not in ../icons.js:', name); return ''; }
  const w = (i.width / i.height).toFixed(3);
  return `<svg class="ic" style="width:${w}em" viewBox="0 0 ${i.width} ${i.height}" aria-hidden="true" focusable="false">${i.paths.map(p => `<path d="${p}"/>`).join('')}</svg>`;
}

/* ---------- Sample content (fictional) ---------- */
const DAYS = ['Thu 3 Dec', 'Wed 2 Dec', 'Sat 28 Nov'];
const CONVS = [
  {
    id: 'c5', day: 'Thu 3 Dec', time: '14:10', dur: 754, src: 'Plaud Note Pro',
    init: { proc: 'uploading', pct: 62, err: true },
    titles: ['Paper supplier call: delivery moved to the 9th', 'Supplier call about the cover stock'],
    tags: ['supplier', 'print run'],
    summary: {
      lead: 'The cover stock arrives on the 9th, two days later than planned. The print slot holds if proofs are approved by the 11th.',
      points: ['The delay comes from the mill, not the supplier.', 'A heavier stock is available sooner at a higher price.', 'The printer needs approved proofs by the 11th to keep the slot.']
    },
    transcript: [
      { t: 6, text: 'I am calling about the cover stock. The confirmation says the seventh and I wanted to check that still holds.' },
      { t: 58, text: 'It has moved to the ninth. The mill pushed the whole batch, so it is not only your order.', hl: true },
      { t: 214, text: 'If two days is a problem, we have the heavier stock on the shelf now, but it costs more per sheet.' },
      { t: 402, text: 'The ninth works as long as the printer still gets proofs approved by the eleventh.' },
      { t: 655, text: 'I will send the revised delivery note today so you have it in writing.' }
    ],
    links: [{ note: 'Spring print run', kind: 'Project', t: 58 }]
  },
  {
    id: 'c1', day: 'Thu 3 Dec', time: '09:30', dur: 1928, src: 'Plaud Note Pro',
    init: { proc: 'ready', sync: 'synced' },
    titles: ['Q1 roadmap sync', 'Offline mode moves ahead of sharing', 'Roadmap: a five-day sync spike'],
    tags: ['roadmap', 'offline mode', 'planning'],
    summary: {
      lead: 'Offline mode moves ahead of sharing for Q1. A five-day sync spike decides whether sharing can follow in the same quarter.',
      points: ['Sync conflicts consumed two weeks of the previous cycle.', 'About 40% of last month’s support complaints involved edits lost on a poor connection.', 'The spike has a hard stop at five days, with no extension unless all three agree.', 'The sharing team hears about the change this week, not at quarter end.']
    },
    transcript: [
      { t: 4, text: 'Three things today: offline mode, the sharing work, and what we cut if both do not fit in the quarter.' },
      { t: 62, text: 'Before we argue priorities, a quick recap of where the last cycle went, because it changes how I read the estimates.' },
      { t: 139, text: 'My read is they do not both fit. Sync conflicts alone ate two weeks of the last cycle, and that was with a single device per account. Once two people edit the same note offline and reconnect in a different order, the merge cases multiply, and we have not written tests for most of them.' },
      { t: 288, text: 'Is that a staffing problem or a design problem?' },
      { t: 301, text: 'Design. More people would not have found the ordering bug any sooner.' },
      { t: 401, text: 'Support says the same. Forty percent of last month’s complaints were about losing edits on a bad connection.', hl: true },
      { t: 478, text: 'And those are the people who wrote in. Most just retype the note and trust us a little less.' },
      { t: 672, text: 'Then offline goes first. Sharing moves to Q2 unless the spike says otherwise.', hl: true },
      { t: 745, text: 'What does the spike need to answer?' },
      { t: 760, text: 'Whether the merge rules hold up with three devices and a week of queued edits. If they do, sharing can reuse them. If they do not, sharing waits, and we say so plainly instead of promising a date we cannot keep.' },
      { t: 936, text: 'I want a hard stop on the spike. Five days, then we decide with real numbers.' },
      { t: 1104, text: 'Agreed. No extensions unless all three of us sign off.' },
      { t: 1263, text: 'I can pull the ticket data into one page by Monday so the decision rests on something.' },
      { t: 1410, text: 'Include the ones tagged as duplicates. They are the same complaint written differently.' },
      { t: 1587, text: 'Good. I own the spike, Ines owns the ticket summary, Daniel drafts the Q2 note for the sharing team.', hl: true },
      { t: 1858, text: 'And we tell them this week, not at the end of the quarter.' }
    ],
    links: [{ note: 'Offline mode', kind: 'Topic', t: 672 }, { note: 'Sync spike', kind: 'Project', t: 936 }]
  },
  {
    id: 'c2', day: 'Thu 3 Dec', time: '07:52', dur: 221, src: 'Plaud Note Pro',
    init: { proc: 'ready', sync: 'synced' },
    titles: ['Essay idea: slow tools', 'A beat of resistance'],
    tags: ['essay', 'ideas'],
    summary: {
      lead: 'An essay idea: tools that impose a short wait can improve the choices made with them. Open with the darkroom and end on note-taking.',
      points: ['The darkroom forces a decision before the print exists.', 'Contrast with instant undo, where nothing is ever really chosen.', 'Working title: “A beat of resistance”.']
    },
    transcript: [
      { t: 3, text: 'Idea for an essay. Tools that make you wait a beat might make you choose better.' },
      { t: 47, text: 'Start with the darkroom. You commit before you can see the print.', hl: true },
      { t: 118, text: 'Then instant undo, where nothing is ever really decided.' },
      { t: 189, text: 'Working title, a beat of resistance. Write three hundred words this weekend.' }
    ],
    links: [{ note: 'Essay drafts', kind: 'Topic', t: 47 }]
  },
  {
    id: 'c3', day: 'Wed 2 Dec', time: '17:15', dur: 1106, src: 'Plaud Note Pro',
    init: { proc: 'transcribing' },
    titles: ['Physio follow-up', 'Shoulder review: band work and step-downs', 'Physio: six-week review plan'],
    tags: ['health', 'physio'],
    summary: {
      lead: 'Shoulder range of motion has improved. The daily band routine continues with step-downs added, and a review is due in six weeks.',
      points: ['Pain on overhead reach is down from the last visit.', 'Step-downs: three sets of ten, every other day.', 'Call sooner if there is night pain two nights running.']
    },
    transcript: [
      { t: 21, text: 'Lift it as far as is comfortable. Good, that is clearly further than last time.' },
      { t: 264, text: 'Overhead reach still catches a little, but much less than before.' },
      { t: 540, text: 'Keep the band work daily and add step-downs, three sets of ten, every other day.', hl: true },
      { t: 910, text: 'Let us review in six weeks. If you get night pain two nights running, call sooner.' }
    ],
    links: [{ note: 'Shoulder rehab', kind: 'Topic', t: 540 }]
  },
  {
    id: 'c4', day: 'Wed 2 Dec', time: '12:40', dur: 1443, src: 'Imported file',
    init: { proc: 'saved' },
    titles: ['Lisbon trip planning with Meera', 'Call with Meera: flights and the Alfama flat'],
    tags: ['travel', 'Lisbon'],
    summary: {
      lead: 'The Lisbon trip is set for the second week of March. Meera books the flat in Alfama once flights are confirmed.',
      points: ['Morning flights are cheaper but leave a long gap before check-in.', 'The Alfama flat has stairs only, with no lift.', 'A day trip to Sintra goes on the Wednesday.']
    },
    transcript: [
      { t: 12, text: 'Second week of March works for both of us, so let us stop looking at other dates.' },
      { t: 240, text: 'The morning flight is cheaper, but we would land five hours before we can check in.' },
      { t: 610, text: 'The flat in Alfama is the one I like. Stairs only, no lift, so pack light.', hl: true },
      { t: 1180, text: 'I will book it as soon as the flights are confirmed. Sintra on the Wednesday.' }
    ],
    links: [{ note: 'Lisbon, March', kind: 'Trip', t: 610 }]
  },
  {
    id: 'c0', day: 'Sat 28 Nov', time: '11:05', dur: 2472, src: 'Plaud Note Pro',
    init: { proc: 'ready', sync: 'pending', picked: false },
    titles: ['Kitchen renovation walkthrough with the contractor: cabinets, electrical inspection, tiling order and the revised quote for the island sockets', 'Kitchen renovation: contractor walkthrough', 'Cabinets arrive on the 14th'],
    tags: ['home', 'renovation', 'contractor'],
    summary: {
      lead: 'Work starts once the electrical rough-in passes inspection. Cabinets arrive on the 14th, and the worktop is templated a week after they are fitted.',
      points: ['Two extra sockets on the island add roughly a day of electrical work.', 'Tile choice is needed by Friday to hold the delivery slot.', 'The quote excludes repainting the hallway ceiling.']
    },
    transcript: [
      { t: 38, text: 'So the order is electrical first, then inspection, then we close the walls and tile.' },
      { t: 412, text: 'And the cabinets land on the fourteenth regardless?' },
      { t: 431, text: 'The fourteenth, yes. If inspection slips we store them in the garage for a few days.', hl: true },
      { t: 1190, text: 'I would like two more sockets on the island, one on each end.' },
      { t: 1214, text: 'That is about a day extra. I will put it in a revised quote so there are no surprises.', hl: true },
      { t: 2105, text: 'I need the tile decision by Friday or we lose the delivery slot.' }
    ],
    links: []
  }
];

const THEMES = [['india', 'India Sunrise'], ['italy', 'Italy Midday'], ['sunlit', 'Sunlit'], ['reef', 'Coral Reef'], ['light', 'Original Light'], ['dark', 'Original Dark']];
const PRESETS = [
  ['fit', 'Fit browser', 0, 0],
  ['cover', 'Fold 8 cover', 416, 657],
  ['narrow', 'Narrow window', 600, 900],
  ['unfold', 'Fold 8 unfolded', 816, 616],
  ['unfold-p', 'Fold 8 rotated', 616, 816],
  ['split', 'iPad split', 683, 1024],
  ['ipad-p', 'iPad 13 portrait', 1024, 1366],
  ['ipad-l', 'iPad 13 landscape', 1366, 1024]
];
const STAGES = ['uploading', 'transcribing', 'titling'];
const DEFAULT_MAC = 'studio-mac.local:8765';
const DESTS = ['library', 'agents', 'record', 'devices', 'settings'];

/* Agent proposals, adapted from ../app.js. Nothing here is sent or carried out. */
const SUGS = [
  { id: 'a1', kind: 'Draft message', icon: 'faFileLines', title: 'Note to the sharing team about the Q2 move', conv: 'c1', t: 1587,
    quote: 'Daniel drafts the Q2 note for the sharing team.',
    draft: 'Hi all,\n\nA quick heads-up before planning closes: offline mode is going first in Q1, and sharing moves to Q2 unless a five-day sync spike shows both can fit.\n\nWe wanted you to hear it this week. Happy to walk through the ticket data on Monday.\n\nDaniel' },
  { id: 'a2', kind: 'Task list', icon: 'faCircleCheck', title: 'Three follow-ups from Q1 roadmap sync', conv: 'c1', t: 1587,
    quote: 'I own the spike, Ines owns the ticket summary…',
    draft: '1. Priya: run the five-day sync spike\n2. Ines: one-page ticket summary by Monday\n3. Daniel: draft the Q2 note for the sharing team' },
  { id: 'a3', kind: 'Reminder', icon: 'faBolt', title: 'Write the essay opening this weekend', conv: 'c2', t: 189,
    quote: 'Write three hundred words this weekend.',
    draft: 'Write a 300-word opening for “A beat of resistance”.\nStart with the darkroom example.' }
];

/* Fictional content attached to recordings saved from the Record tab, revealed only after Transcribe audio. */
const USER_PAYLOAD = {
  titles: ['Event planning: date, speakers and catering', 'Hall booked for the 21st'],
  tags: ['event', 'planning'],
  summary: {
    lead: 'The event moves to the 21st to give the printers an extra week. Catering is about ten percent over budget.',
    points: ['The hall needs confirming by Friday.', 'Two speakers are confirmed and one is uncertain.', 'Afternoon snacks are trimmed before the lunch order.']
  },
  lines: [
    'Let us lock the date first. The hall is free on the fourteenth and on the twenty-first.',
    'The twenty-first gives the printers an extra week, and the posters were late last time.',
    'The twenty-first, then. Can you confirm the hall by Friday?',
    'For speakers we have two confirmed and one maybe.',
    'Budget is the last thing. We are about ten percent over on catering.',
    'I would trim the afternoon snacks before touching the lunch order.'
  ]
};

/* ---------- State ---------- */
const newRt = (c, init) => Object.assign({ proc: 'ready', pct: 0, err: false, ticks: 0, title: null, pick: 0, picked: true, tags: c.tags.slice(), sync: 'pending', ever: false, hl: {} }, init);
function freshRt() {
  const o = {};
  CONVS.forEach(c => {
    const r = newRt(c, c.init);
    r.ever = r.proc === 'ready' && r.sync === 'synced';
    o[c.id] = r;
  });
  return o;
}
const freshRec = () => ({ status: 'idle', prev: 'live', elapsed: 0, marks: [], title: '' });
const freshAgents = () => Object.fromEntries(SUGS.map(a => [a.id, { status: 'open', draft: a.draft }]));
function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
const params = new URLSearchParams(location.search);
const bare = params.get('bare') === '1';
const saved = bare ? {} : load();
const validTheme = t => THEMES.some(([id]) => id === t);

const state = {
  wc: 'compact', hc: 'regular', w: 0, h: 0,
  theme: validTheme(saved.theme) ? saved.theme : 'india',
  dest: 'library', sel: 'c1', stackDetail: false, dtab: 'summary',
  q: '', filter: 'all', tq: '', pos: {}, playing: false,
  editTitle: false, titleDraft: '', editTags: false, tagDraft: '',
  inspector: saved.inspector !== false, sheet: null, macTmp: '', macErr: '',
  mac: { status: 'asleep', addr: DEFAULT_MAC },
  rt: freshRt(), lib: 'sample', hold: true, failNext: false, toast: null,
  user: [], rec: freshRec(), dev: { recorder: 'connected', proc: 'ok' },
  agents: freshAgents(), agFilter: 'open', agOpen: null, agEdit: null, agTmp: '',
  preset: PRESETS.some(p => p[0] === saved.preset) || saved.preset === 'custom' ? saved.preset : 'fit',
  cw: saved.cw || 816, ch: saved.ch || 616, hinge: !!saved.hinge, kb: false, bare
};

// Named presets follow their current geometry, including after a saved preview reload.
const restoredPreset = PRESETS.find(p => p[0] === state.preset);
if (restoredPreset && restoredPreset[2]) {
  state.cw = restoredPreset[2]; state.ch = restoredPreset[3];
}

(function applyParams() {
  const p = k => params.get(k);
  if (validTheme(p('theme'))) state.theme = p('theme');
  if (p('sel')) state.sel = p('sel') === 'none' ? null : p('sel');
  if (['summary', 'transcript', 'highlights'].includes(p('tab'))) state.dtab = p('tab');
  if (DESTS.includes(p('dest'))) state.dest = p('dest');
  else if (p('dest') === 'sync') state.dest = 'devices';
  if (SUGS.some(a => a.id === p('ag'))) state.agOpen = p('ag');
  if (state.dest === 'record') { state.rec.status = 'live'; state.rec.elapsed = Math.max(0, +p('rec') || 0); }
  if (p('recorder') === 'off') state.dev.recorder = 'disconnected';
  if (p('stack') === 'detail') state.stackDetail = true;
  if (['awake', 'asleep', 'unset'].includes(p('mac'))) { state.mac.status = p('mac'); if (p('mac') === 'unset') state.mac.addr = ''; }
  if (['sample', 'one', 'empty'].includes(p('lib'))) state.lib = p('lib');
  if (p('insp')) state.inspector = p('insp') === '1';
  if (p('q')) state.q = p('q');
  if (p('tq')) state.tq = p('tq');
  if (p('hinge')) state.hinge = p('hinge') === '1';
  if (p('kb') === '1') state.kb = true;
  if (p('hold') === '0') state.hold = false;
  if (p('pos') && state.sel) state.pos[state.sel] = Math.max(0, +p('pos') || 0);
  if (['all', 'done', 'busy', 'saved'].includes(p('filter'))) state.filter = p('filter');
  if (p('edit') === 'tags') state.editTags = true;
  if (p('sheet') === 'mac' || p('sheet') === 'details') { state.sheet = p('sheet'); state.macTmp = state.mac.addr; }
})();

function persist() {
  if (bare) return;
  try { localStorage.setItem(KEY, JSON.stringify({ theme: state.theme, preset: state.preset, cw: state.cw, ch: state.ch, hinge: state.hinge, inspector: state.inspector })); } catch (e) { /* storage unavailable */ }
}

const convs = s => s.lib === 'empty' ? [] : s.lib === 'one' ? CONVS.filter(c => c.id === 'c1') : s.user.concat(CONVS);
const everyConv = () => state.user.concat(CONVS);
const rt = c => state.rt[c.id];
const cur = s => s.sel ? convs(s).find(c => c.id === s.sel) || null : null;
const isTwo = s => s.wc === 'expanded' || s.wc === 'wide';
const hasTx = r => r.proc === 'titling' || r.proc === 'ready';
const hasMeta = r => r.proc === 'ready';
const running = r => !r.err && STAGES.includes(r.proc);
const defTitle = c => `Recording, ${c.day}, ${c.time}`;
const titleOf = c => { const r = rt(c); return r.title || (hasMeta(r) ? c.titles[r.pick] : defTitle(c)); };
const isHl = (c, l) => { const o = rt(c).hl[l.t]; return o == null ? !!l.hl : o; };
const hlLines = c => hasTx(rt(c)) ? c.transcript.filter(l => isHl(c, l)) : [];
const classify = w => w < 600 ? 'compact' : w < 760 ? 'medium' : w < 1200 ? 'expanded' : 'wide';
const waitingCount = s => s.mac.status === 'unset' ? 0 : convs(s).filter(c => hasMeta(rt(c)) && rt(c).sync !== 'synced').length;

function bars(seed, n) {
  let x = seed * 7919 + 13; const out = [];
  for (let i = 0; i < n; i++) {
    x = (x * 9301 + 49297) % 233280;
    out.push(Math.round(14 + (x / 233280) * 78 * (0.45 + 0.55 * Math.abs(Math.sin(i * 0.37 + seed)))));
  }
  return out;
}
const seedOf = id => id.split('').reduce((a, ch) => a + ch.charCodeAt(0), 0);

function procLabel(r) {
  if (r.err) return ['warn', 'Stopped'];
  return { saved: ['off', 'Not started'], uploading: ['acc', `Uploading ${r.pct}%`], transcribing: ['acc', 'Transcribing'], titling: ['acc', 'Writing title and summary'], ready: ['ok', 'Done'] }[r.proc];
}
function syncLabel(s, c) {
  const r = rt(c);
  if (!hasMeta(r)) return ['off', 'After processing'];
  if (s.mac.status === 'unset') return ['off', 'No Mac set up'];
  if (r.sync === 'synced') return ['ok', 'Synced'];
  if (r.sync === 'syncing' || s.mac.status === 'awake') return ['acc', 'Syncing'];
  return ['warn', 'Waiting for Mac'];
}

/* ---------- Library ---------- */
function match(s, c) {
  const r = rt(c);
  if (s.filter === 'done' && r.proc !== 'ready') return false;
  if (s.filter === 'busy' && !STAGES.includes(r.proc)) return false;
  if (s.filter === 'saved' && r.proc !== 'saved') return false;
  const q = s.q.trim().toLowerCase();
  if (!q) return true;
  const hay = [titleOf(c), c.day, hasMeta(r) ? r.tags.join(' ') : '', hasTx(r) ? c.transcript.map(l => l.text).join(' ') : ''].join(' ').toLowerCase();
  return q.split(/\s+/).every(w => hay.includes(w));
}

function rowStatus(s, c) {
  const r = rt(c);
  if (r.err) return `<span class="st warn">${ic('faCircleExclamation')}${r.proc === 'uploading' ? 'Upload stopped' : r.proc === 'transcribing' ? 'Transcription stopped' : 'Summary stopped'}</span>`;
  if (r.proc === 'saved') return `<span class="st"><i class="dot off"></i>Not transcribed</span>`;
  if (r.proc !== 'ready') return `<span class="st"><i class="dot acc run"></i>${esc(procLabel(r)[1])}</span>`;
  const m = syncLabel(s, c);
  return m[1] === 'Synced' || m[1] === 'No Mac set up' ? '' : `<span class="st"><i class="dot ${m[0]}"></i>${m[1] === 'Syncing' ? 'Syncing to Mac' : m[1]}</span>`;
}

function rowHtml(s, c) {
  const r = rt(c);
  const snip = hasMeta(r) ? c.summary.lead : hasTx(r) ? c.transcript[0].text : '';
  const meta = [rowStatus(s, c), durLabel(c.dur), hasMeta(r) && r.tags.length ? esc(r.tags.slice(0, 2).join(', ')) : ''].filter(Boolean).join('<span class="sep">·</span>');
  return `<button type="button" class="row" data-act="open" data-id="${c.id}"${isTwo(s) && s.sel === c.id ? ' aria-current="true"' : ''}>
    <span class="row-time">${esc(c.time)}</span>
    <span class="row-main">
      <span class="row-title" data-tt="${c.id}">${esc(titleOf(c))}</span>
      ${snip ? `<span class="row-snip">${esc(snip)}</span>` : ''}
      ${r.proc === 'uploading' ? `<span class="meter${r.err ? ' halt' : ''}"><i style="width:${r.pct}%"></i></span>` : ''}
      <span class="row-meta">${meta}</span>
    </span>
  </button>`;
}

function listInner(s) {
  const all = convs(s), shown = all.filter(c => match(s, c)), q = s.q.trim();
  if (!all.length) {
    return `<div class="empty"><p class="empty-t">No recordings yet</p>
      <p class="empty-d">Recordings from your Plaud and audio you import appear here.</p>
      <button type="button" class="btn" data-act="import">${ic('faPlus')}Import audio</button></div>`;
  }
  if (!shown.length) {
    return `<div class="empty"><p class="empty-t">Nothing matches${q ? ` “${esc(q)}”` : ' this filter'}</p>
      <p class="empty-d">Search covers titles, tags and transcripts.</p>
      <button type="button" class="btn" data-act="clear-q">Clear search</button></div>`;
  }
  return DAYS.map(d => {
    const rows = shown.filter(c => c.day === d);
    return rows.length ? `<section><h2 class="grp-h">${d}</h2><ul>${rows.map(c => `<li>${rowHtml(s, c)}</li>`).join('')}</ul></section>` : '';
  }).join('');
}

function countText(s) {
  const all = convs(s).length;
  if (!all) return '';
  if (s.q.trim() || s.filter !== 'all') return `${convs(s).filter(c => match(s, c)).length} of ${plural(all, 'recording')}`;
  return plural(all, 'recording');
}

function macPill(s) {
  const m = { awake: ['ok', 'Mac awake'], asleep: ['warn', 'Mac asleep'], unset: ['off', 'No Mac'] }[s.mac.status];
  return `<button type="button" class="macpill" data-act="dest" data-id="devices" aria-label="${m[1]}. Open Devices"><i class="dot ${m[0]}"></i>${m[1]}</button>`;
}

function listPane(s) {
  const chips = [['all', 'All'], ['done', 'Transcribed'], ['busy', 'In progress'], ['saved', 'Not transcribed']];
  const any = convs(s).length > 0;
  return `<section class="pane pane-list" aria-label="Library">
    <div class="scroll" data-scroll="list">
      <header class="lib-head" data-collapse>
        <div class="lib-top"><span class="eyebrow">Sarvathra</span>${macPill(s)}</div>
        <h1 class="display">Library</h1>
        <p class="lib-count">${esc(countText(s))}</p>
      </header>
      ${any ? `<div class="lib-tools">
        <div class="lib-tools-row">
          <label class="search">${ic('faMagnifyingGlass')}<span class="vh">Search recordings</span>
            <input data-in="q" data-fk="q" type="search" enterkeyhint="search" placeholder="Search titles, tags, words" value="${esc(s.q)}" autocomplete="off"></label>
          <button type="button" class="iconbtn" data-act="import" aria-label="Import audio">${ic('faPlus')}</button>
        </div>
        <div class="filters" role="group" aria-label="Filter by status">
          ${chips.map(([id, l]) => `<button type="button" class="chip" data-act="filter" data-id="${id}" aria-pressed="${s.filter === id}">${l}</button>`).join('')}
        </div>
      </div>` : ''}
      <div class="lib-list">${listInner(s)}</div>
    </div>
  </section>`;
}

/* ---------- Detail ---------- */
const curLine = (c, pos) => { let k = -1; c.transcript.forEach((l, i) => { if (l.t <= pos) k = i; }); return k; };

function markText(text, q) {
  const t = esc(text); q = q.trim();
  if (!q) return t;
  const re = new RegExp('(' + esc(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig');
  return t.replace(re, '<mark>$1</mark>');
}
const txMatches = (s, c) => { const q = s.tq.trim().toLowerCase(); return c.transcript.filter(l => !q || l.text.toLowerCase().includes(q)); };
const tqCount = (s, c) => s.tq.trim() ? plural(txMatches(s, c).length, 'line') : '';

function txLines(s, c, onlyHl) {
  const pos = s.pos[c.id] || 0, ci = curLine(c, pos);
  const keep = onlyHl ? c.transcript.filter(l => isHl(c, l)) : txMatches(s, c);
  if (!keep.length) {
    return `<div class="empty sm"><p class="empty-t">${onlyHl ? 'No highlights yet' : 'No lines match'}</p><p class="empty-d">${onlyHl ? 'Bookmark a transcript line to keep it here.' : 'Try a shorter word.'}</p></div>`;
  }
  return keep.map(l => {
    const i = c.transcript.indexOf(l), on = isHl(c, l);
    return `<div class="tl${i === ci && (pos > 0 || s.playing) ? ' cur' : ''}${on ? ' is-hl' : ''}" data-i="${i}" data-t="${l.t}">
      <button type="button" class="ts" data-act="seek-t" data-id="${l.t}" aria-label="Play from ${fmt(l.t)}">${fmt(l.t)}</button>
      <div class="tl-b"><p>${markText(l.text, onlyHl ? '' : s.tq)}</p></div>
      <button type="button" class="hlb" data-act="toggle-hl" data-id="${l.t}" aria-pressed="${on}" aria-label="${on ? 'Remove highlight' : 'Highlight line'}">${ic('faBookmark')}</button>
    </div>`;
  }).join('');
}

function statHtml(s, c) {
  const r = rt(c), p = procLabel(r), m = syncLabel(s, c);
  return `<dl class="stat2 js-stat">
    <div><dt>Processing</dt><dd><i class="dot ${p[0]}${running(r) ? ' run' : ''}"></i>${esc(p[1])}</dd></div>
    <div><dt>Mac sync</dt><dd><i class="dot ${m[0]}"></i>${esc(m[1])}</dd></div>
  </dl>`;
}

function procHtml(s, c) {
  const r = rt(c);
  if (r.proc === 'ready') return '';
  const idx = STAGES.indexOf(r.proc);
  const labels = ['Upload audio', 'Transcribe', 'Title, tags and summary'];
  const steps = labels.map((l, i) => {
    const cls = i < idx ? 'done' : i === idx ? (r.err ? 'err' : 'cur') : 'todo';
    const icon = cls === 'done' ? 'faCircleCheck' : cls === 'err' ? 'faCircleExclamation' : 'faCircle';
    const v = cls === 'done' ? 'Done' : cls === 'err' ? 'Stopped' : cls === 'cur' ? (i === 0 ? r.pct + '%' : 'In progress') : '';
    return `<li class="${cls}">${ic(icon)}<span>${l}</span><span class="step-v">${v}</span></li>`;
  }).join('');
  let msg, btn = '';
  if (r.proc === 'saved') { msg = 'Saved on this phone. Not transcribed yet.'; btn = `<button type="button" class="btn btn-pri" data-act="transcribe">${ic('faWaveformLines')}Transcribe audio</button>`; }
  else if (r.err) {
    msg = r.proc === 'uploading' ? `Upload stopped at ${r.pct}%. Your audio is still on this phone.` : r.proc === 'transcribing' ? 'Transcription stopped. Your audio is still on this phone.' : 'Title, tags and summary did not finish. The transcript is ready to read.';
    btn = `<button type="button" class="btn btn-pri" data-act="resume">${r.proc === 'uploading' ? 'Resume upload' : 'Try again'}</button>`;
  } else {
    msg = r.proc === 'uploading' ? 'Uploading. You can leave this screen.' : r.proc === 'transcribing' ? 'Transcribing. You can leave this screen.' : 'The transcript is ready. Title, tags and summary are still being written.';
  }
  const meter = r.proc === 'saved' ? '' : r.proc === 'uploading' ? `<div class="meter${r.err ? ' halt' : ''}"><i style="width:${r.pct}%"></i></div>` : r.err ? '' : `<div class="meter ind"><i></i></div>`;
  return `<section class="col proc js-proc" aria-label="Processing">
    <ol class="steps3">${steps}</ol>${meter}
    <p class="proc-msg" role="status">${esc(msg)}</p>
    ${btn ? `<div class="proc-act">${btn}</div>` : ''}
  </section>`;
}

const titleH1 = c => `<h1 class="det-title"><button type="button" data-act="edit-title" data-tt="${c.id}" aria-label="Rename recording">${esc(titleOf(c))}</button></h1>`;

function tagsHtml(s, c) {
  const r = rt(c);
  if (!hasMeta(r)) return '';
  if (s.editTags) {
    return `<div class="tags js-tags" role="group" aria-label="Edit tags">
      ${r.tags.map((t, i) => `<button type="button" class="tag" data-act="tag-rm" data-id="${i}" aria-label="Remove tag ${esc(t)}">${esc(t)}${ic('faXmark')}</button>`).join('')}
      <span class="tag-form"><input class="field-in" data-in="tag" data-fk="tag" type="text" maxlength="24" enterkeyhint="done" autocapitalize="off" autocomplete="off" placeholder="Add a tag" aria-label="Add a tag" value="${esc(s.tagDraft)}">
      <button type="button" class="btn" data-act="tags-done">Done</button></span>
    </div>`;
  }
  return `<div class="tags js-tags">${r.tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}<button type="button" class="tag-edit" data-act="tags-edit">${r.tags.length ? 'Edit tags' : 'Add tags'}</button></div>`;
}

function suggHtml(s, c) {
  const r = rt(c);
  if (!hasMeta(r) || r.picked || c.titles.length < 2) return '';
  return `<section class="col sugg" aria-label="Suggested titles">
    <h2 class="eyebrow">${ic('faSparkles')}Suggested titles</h2>
    <div role="radiogroup" aria-label="Suggested titles">
      ${c.titles.map((t, i) => `<button type="button" class="sugg-opt" role="radio" aria-checked="${!r.title && r.pick === i}" data-act="pick-title" data-id="${i}"><span class="radio" aria-hidden="true"></span><span>${esc(t)}</span></button>`).join('')}
    </div>
    <div class="sugg-act"><button type="button" class="btn btn-pri" data-act="sugg-done">Keep this title</button><button type="button" class="btn btn-quiet" data-act="edit-title">Write my own</button></div>
  </section>`;
}

function bodyHtml(s, c) {
  const r = rt(c);
  if (s.dtab === 'transcript') {
    return `<label class="search tsearch">${ic('faMagnifyingGlass')}<span class="vh">Find in transcript</span>
      <input data-in="tq" data-fk="tq" type="search" enterkeyhint="search" placeholder="Find in transcript" value="${esc(s.tq)}" autocomplete="off">
      <span class="search-n js-tqn" aria-live="polite">${tqCount(s, c)}</span></label>
      <div class="tx-list">${txLines(s, c, false)}</div>`;
  }
  if (s.dtab === 'highlights') return `<div class="tx-list">${txLines(s, c, true)}</div>`;
  if (!hasMeta(r)) return `<div class="empty sm"><p class="empty-t">Summary not ready</p><p class="empty-d">It appears here once the title, tags and summary are written.</p></div>`;
  return `<p class="lead">${esc(c.summary.lead)}</p>
    <section class="sec"><h2 class="eyebrow">Key points</h2>
      <ol class="points">${c.summary.points.map((p, i) => `<li><span class="n">${pad(i + 1)}</span><span>${esc(p)}</span></li>`).join('')}</ol></section>`;
}

function playerHtml(s, c) {
  const pos = s.pos[c.id] || 0, b = bars(seedOf(c.id), 64), k = pos / c.dur * b.length;
  return `<footer class="player" aria-label="Playback">
    <button type="button" class="pbtn" data-act="play" aria-label="${s.playing ? 'Pause' : 'Play'}">${ic(s.playing ? 'faPause' : 'faPlay')}</button>
    <button type="button" class="skip" data-act="skip" data-id="-15" aria-label="Back 15 seconds">−15</button>
    <div class="pmid">
      <div class="pwave" data-act="seek" role="slider" tabindex="0" aria-label="Playback position" aria-valuemin="0" aria-valuemax="${c.dur}" aria-valuenow="${Math.round(pos)}" aria-valuetext="${fmt(pos)}">
        ${b.map((h, i) => `<i class="${i < k ? 'on' : ''}" style="height:${h}%"></i>`).join('')}
        ${hlLines(c).map(l => l.t).concat(c.marks || []).map(t => `<b style="left:${(Math.min(c.dur, t) / c.dur * 100).toFixed(1)}%"></b>`).join('')}
      </div>
      <div class="ptime"><span class="pcur">${fmt(pos)}</span><span>${fmt(c.dur)}</span></div>
    </div>
    <button type="button" class="skip" data-act="skip" data-id="15" aria-label="Forward 15 seconds">+15</button>
  </footer>`;
}

function inspHtml(s, c, overlay) {
  const r = rt(c), m = syncLabel(s, c);
  const note = !hasMeta(r) ? 'Syncs to your Mac after processing finishes.'
    : s.mac.status === 'unset' ? 'Add your Mac in Settings to keep a copy there.'
    : r.sync === 'synced' ? 'Saved on your Mac as a note with the transcript and links to related notes.'
    : s.mac.status === 'asleep' ? 'Your Mac is asleep. This recording syncs when it wakes.'
    : 'Sending the note to your Mac.';
  const links = r.ever && c.links.length
    ? c.links.map((l, i) => { const line = c.transcript.find(x => x.t === l.t); return `<button type="button" class="lnk" data-act="link" data-id="${i}" aria-label="${esc(l.note)}, at ${fmt(l.t)}">
        <span class="lnk-n">${ic('faLink')}<span>${esc(l.note)}</span><small>${esc(l.kind)} · ${fmt(l.t)}</small></span>
        <span class="lnk-q">${esc(line ? line.text : '')}</span></button>`; }).join('')
    : `<p class="insp-p">${r.ever ? 'No related notes found for this recording.' : 'Related notes appear after this recording syncs to your Mac.'}</p>`;
  return `<aside class="insp" aria-label="Details">
    <div class="insp-h"><h2>Details</h2><button type="button" class="iconbtn" data-act="${overlay ? 'close-sheet' : 'details'}" aria-label="Close details">${ic('faXmark')}</button></div>
    <div class="insp-sec"><h3 class="eyebrow">Recording</h3><dl>
      <div class="kv"><dt>Recorded</dt><dd>${esc(c.day)}, ${esc(c.time)}</dd></div>
      <div class="kv"><dt>Length</dt><dd>${fmt(c.dur)}</dd></div>
      <div class="kv"><dt>Source</dt><dd>${esc(c.src)}</dd></div>
      <div class="kv"><dt>Audio</dt><dd>Saved on this phone</dd></div>
    </dl></div>
    <div class="insp-sec"><h3 class="eyebrow">Mac note</h3>
      <p class="insp-st"><i class="dot ${m[0]}"></i>${esc(m[1])}</p><p class="insp-p">${note}</p></div>
    <div class="insp-sec"><h3 class="eyebrow">Related notes on your Mac</h3>${links}</div>
    ${hasMeta(r) && r.picked && c.titles.length > 1 ? `<div class="insp-sec"><button type="button" class="btn" data-act="sugg-show">${ic('faSparkles')}Show suggested titles</button></div>` : ''}
  </aside>`;
}

function detailPane(s) {
  const c = cur(s), two = isTwo(s);
  if (!c) {
    return `<section class="pane pane-detail" aria-label="Recording"><div class="empty-sel">${ic('faWaveformLines')}
      <p class="empty-t">No recording selected</p><p class="empty-d">Choose one from the library to read it here.</p></div></section>`;
  }
  const r = rt(c), nh = hlLines(c).length, docked = s.wc === 'wide' && s.inspector;
  const tabs = [['summary', 'Summary'], ['transcript', 'Transcript'], ['highlights', 'Highlights' + (nh ? ` <em>${nh}</em>` : '')]];
  return `<section class="pane pane-detail" aria-label="Recording">
    <div class="det-main">
      <header class="bar">
        ${two ? '' : `<button type="button" class="iconbtn${s.wc === 'medium' ? ' lbl' : ''}" data-act="back" aria-label="Back to library">${ic('faChevronLeft')}${s.wc === 'medium' ? '<span>Library</span>' : ''}</button>`}
        <button type="button" class="bar-title" data-act="top" data-collapse-title data-tt="${c.id}">${esc(titleOf(c))}</button>
        <button type="button" class="iconbtn${s.wc === 'compact' ? '' : ' lbl'}" data-act="details" aria-label="Details" aria-pressed="${docked}">${ic('faSliders')}${s.wc === 'compact' ? '' : '<span>Details</span>'}</button>
      </header>
      <div class="scroll" data-scroll="detail:${c.id}">
        <div class="col det-head" data-collapse>
          <p class="det-meta">${esc(c.day)}<span class="sep">·</span>${esc(c.time)}<span class="sep">·</span>${durLabel(c.dur)}</p>
          ${s.editTitle
            ? `<textarea class="det-title-in" data-in="title" data-fk="title" rows="1" maxlength="140" enterkeyhint="done" aria-label="Recording title">${esc(s.titleDraft)}</textarea><p class="edit-hint">Return saves. Esc cancels.</p>`
            : titleH1(c)}
          ${tagsHtml(s, c)}
          ${statHtml(s, c)}
        </div>
        ${suggHtml(s, c)}
        ${procHtml(s, c)}
        ${hasTx(r) ? `<div class="tabs-wrap"><div class="col tabs" role="tablist">
            ${tabs.map(([id, l]) => `<button type="button" class="dtab" role="tab" data-act="dtab" data-id="${id}" aria-selected="${s.dtab === id}">${l}</button>`).join('')}
          </div></div>
          <div class="col det-body" role="tabpanel">${bodyHtml(s, c)}</div>` : ''}
      </div>
      ${playerHtml(s, c)}
    </div>
    ${two && docked ? inspHtml(s, c, false) : ''}
  </section>`;
}

/* ---------- Pages ---------- */
function pageShell(key, label, title, inner, wide) {
  return `<section class="pane pane-page" aria-label="${label}">
    <div class="scroll" data-scroll="page:${key}">
      <div class="compact-head"><button type="button" class="bar-title" data-act="top" data-collapse-title>${label}</button></div>
      <div class="pg-col${wide ? ' two' : ''}">
        <header class="pg-head" data-collapse><span class="eyebrow">${label}</span><h1 class="display">${title}</h1></header>
        ${inner}
      </div>
    </div>
  </section>`;
}

/* Devices: recorder connection, processing availability and Mac knowledge sync as three separate roles. */
function devicesPage(s) {
  const d = s.dev, mac = s.mac.status;
  const recSt = { connected: ['ok', 'Connected'], connecting: ['warn', 'Connecting…'], disconnected: ['off', 'Not connected'] }[d.recorder];
  const hop1 = d.recorder === 'connected' ? 'up' : d.recorder === 'connecting' ? 'try' : 'down';
  const procSt = d.proc === 'checking' ? ['warn', 'Checking…'] : ['ok', 'Available'];
  const macSt = { awake: ['ok', 'Awake and reachable'], asleep: ['warn', 'Asleep. Sync waits until it wakes'], unset: ['off', 'No address set'] }[mac];
  const hop3 = mac === 'awake' ? 'up' : mac === 'asleep' ? 'try' : 'down';
  const head = d.recorder === 'connecting' ? 'Connecting to the recorder…' : d.recorder !== 'connected' ? 'Recorder not connected.'
    : mac === 'awake' ? 'Ready to record, transcribe and sync.' : mac === 'asleep' ? 'Ready to record and transcribe. Mac sync is waiting.' : 'Ready to record and transcribe. No Mac set up.';
  const list = convs(s).filter(c => hasMeta(rt(c)));
  const waiting = mac === 'unset' ? [] : list.filter(c => rt(c).sync !== 'synced');
  const done = list.filter(c => rt(c).sync === 'synced');
  const row = (c, txt) => { const m = syncLabel(s, c); return `<li><button type="button" class="qrow" data-act="open" data-id="${c.id}">
    <span class="qrow-t">${esc(titleOf(c))}</span><span class="qrow-d">${txt}</span>
    <span class="qrow-s"><i class="dot ${m[0]}"></i>${esc(m[1])}</span></button></li>`; };
  const node = (icon, name, role, st, desc, acts) => `<div class="node">
      <span class="node-ic">${icon}</span>
      <div class="node-body"><p class="node-name">${name} <span>${role}</span></p>
        <p class="node-st"><i class="dot ${st[0]}"></i>${st[1]}</p>${desc ? `<p class="node-desc">${desc}</p>` : ''}</div>
      ${acts ? `<div class="node-acts">${acts}</div>` : ''}
    </div>`;
  const hop = (cls, l, v) => `<div class="hop hop-${cls}"><span class="hop-l">${l}</span><span class="hop-s">${v}</span></div>`;
  const inner = `<p class="pg-st"><i class="dot ${d.recorder !== 'connected' ? 'off' : mac === 'awake' ? 'ok' : 'warn'}"></i>${head}</p>
    <div class="pg-grid">
      <section class="pg-sec"><h2 class="eyebrow">Roles</h2>
        <div class="chain">
          ${node(ic('faMicrophone'), 'Note Pro', 'Recorder', recSt, 'Originals stay on the recorder.',
            `<button type="button" class="btn" data-act="dev-rec"${d.recorder === 'connecting' ? ' disabled' : ''}>${d.recorder === 'connected' ? 'Disconnect' : d.recorder === 'connecting' ? 'Wait' : 'Reconnect'}</button>`)}
          ${hop(hop1, 'Bluetooth · encrypted', hop1 === 'up' ? 'Linked' : hop1 === 'try' ? 'Connecting' : 'No link')}
          ${node('<span class="phone-glyph" aria-hidden="true"></span>', 'This phone', 'Library', ['ok', 'Audio is saved here'], '', '')}
          ${hop('up', 'Encrypted upload', 'On request')}
          ${node(ic('faWaveformLines'), 'Transcription', 'Processing', procSt, 'Runs when you tap Transcribe audio.',
            `<button type="button" class="btn btn-quiet" data-act="dev-check"${d.proc === 'checking' ? ' disabled' : ''}>Check</button>`)}
          ${hop(hop3, 'Your network', hop3 === 'up' ? 'Reachable' : hop3 === 'try' ? 'Waiting' : 'No route')}
          ${node(ic('faLaptop'), 'Mac', 'Knowledge', macSt, `<span class="mono">${s.mac.addr ? esc(s.mac.addr) : 'Add the address of your Mac'}</span>`,
            `<button type="button" class="btn" data-act="sheet" data-id="mac">${s.mac.addr ? 'Edit' : 'Add'}</button>`)}
        </div>
      </section>
      <div>
        <section class="pg-sec"><h2 class="eyebrow">Mac sync</h2>
          ${waiting.length ? `<ul>${waiting.map(c => row(c, rt(c).ever ? 'Edited title or tags' : 'Waiting to sync')).join('')}</ul>` : ''}
          ${done.length ? `<ul>${done.map(c => row(c, 'Note on your Mac')).join('')}</ul>` : ''}
          ${!waiting.length && !done.length ? `<div class="empty sm"><p class="empty-t">Nothing to sync yet</p><p class="empty-d">${mac === 'unset' ? 'Add your Mac to keep notes there.' : 'Recordings sync to your Mac after they are transcribed.'}</p></div>` : ''}
          <p class="fine">Each transcribed recording is kept on your Mac as a note with its transcript and links to related notes.</p>
        </section>
      </div>
    </div>
    <p class="fine">Reconnect and Check are simulated in this preview. No hardware is contacted.</p>`;
  return pageShell('devices', 'Devices', 'Signal path', inner, true);
}

/* Agents: proposals for review. They will run on the phone; nothing is executed here. */
function agentsPage(s) {
  const count = st => SUGS.filter(a => s.agents[a.id].status === st).length;
  const fl = [['open', 'To review'], ['saved', 'Saved drafts'], ['dismissed', 'Dismissed']];
  const items = SUGS.filter(a => s.agents[a.id].status === s.agFilter).map(a => {
    const st = s.agents[a.id], c = CONVS.find(x => x.id === a.conv), open = s.agOpen === a.id, edit = s.agEdit === a.id;
    const b = (cls, act, l) => `<button type="button" class="btn${cls}" data-act="${act}" data-id="${a.id}">${l}</button>`;
    let acts;
    if (edit) acts = b(' btn-pri', 'ag-done', 'Done') + b('', 'ag-cancel', 'Cancel');
    else if (st.status === 'dismissed') acts = b('', 'ag-restore', 'Restore');
    else if (st.status === 'saved') acts = b('', 'ag-review', open ? 'Hide' : 'Review') + (open ? b('', 'ag-edit', 'Edit') : '') + b('', 'ag-restore', 'Move back');
    else acts = open ? b(' btn-pri', 'ag-save', 'Save draft') + b('', 'ag-edit', 'Edit') + b(' btn-quiet', 'ag-dismiss', 'Dismiss') : b('', 'ag-review', 'Review') + b(' btn-quiet', 'ag-dismiss', 'Dismiss');
    return `<article class="sug">
      <p class="sug-kind">${ic(a.icon)}${a.kind}${st.status === 'saved' ? '<span class="sep">·</span>Saved on this phone' : ''}</p>
      <h3 class="sug-title">${esc(a.title)}</h3>
      <button type="button" class="src" data-act="source" data-id="${a.id}" aria-label="Open source line at ${fmt(a.t)}">
        <span class="src-q">“${esc(a.quote)}”</span>
        <span class="src-m">${esc(titleOf(c))}<span class="sep">·</span>${fmt(a.t)} ${ic('faArrowUpRight')}</span>
      </button>
      ${edit ? `<textarea class="agdraft" data-in="agdraft" data-fk="agdraft" rows="7" aria-label="Edit draft">${esc(s.agTmp)}</textarea>` : open ? `<div class="draft">${esc(st.draft)}</div>` : ''}
      <div class="sug-act">${acts}</div>
    </article>`;
  }).join('');
  const emptyMsg = { open: 'No drafts to review', saved: 'No saved drafts', dismissed: 'Nothing dismissed' }[s.agFilter];
  const inner = `<p class="pg-st"><span class="simtag">Preview</span>Review suggested drafts. Nothing is sent or carried out.</p>
    <div class="pg-grid ag-grid">
      <section class="pg-sec"><h2 class="eyebrow">Proposals</h2>
        <div class="filters under" role="group" aria-label="Proposal status">
          ${fl.map(([id, l]) => `<button type="button" class="chip" data-act="ag-filter" data-id="${id}" aria-pressed="${s.agFilter === id}">${l} <em>${count(id)}</em></button>`).join('')}
        </div>
        <div class="sug-list">${items || `<div class="empty sm"><p class="empty-t">${emptyMsg}</p></div>`}</div>
      </section>
      <section class="pg-sec"><h2 class="eyebrow">Configuration · preview</h2>
        <div class="kv"><span>Runs on</span><span>This phone</span></div>
        <div class="kv"><span>Works from</span><span>Transcribed recordings</span></div>
        <div class="kv"><span>Before acting</span><span>Always asks you</span></div>
        <div class="kv"><span>Actions</span><span>Not available yet</span></div>
      </section>
    </div>`;
  return pageShell('agents', 'Agents', 'For your review', inner, true);
}

/* Record: saves audio to the library. Timer and levels are simulated; no microphone, no live transcript. */
function recStatusHtml(s) {
  const r = s.rec, lost = s.dev.recorder !== 'connected', p = r.status === 'paused';
  const a = p ? ['off', 'Paused'] : lost ? ['acc', 'On recorder'] : ['acc', 'Recording'];
  const b = lost ? ['warn', 'Link lost'] : p ? ['off', 'Idle'] : ['ok', 'To this phone'];
  const c = lost ? ['off', 'After reconnect'] : ['ok', 'Library'];
  return [['Recorder', a], ['Transfer', b], ['Saves to', c]].map(([l, [dot, v]]) => `<li><span class="eyebrow">${l}</span><span class="st"><i class="dot ${dot}"></i>${v}</span></li>`).join('');
}
function recordPage(s) {
  const r = s.rec, p = r.status === 'paused', lost = s.dev.recorder !== 'connected', lv = bars(31, 48);
  return `<section class="pane pane-page pane-rec" aria-label="Record"><div class="rec">
    <header class="rec-bar">
      <button type="button" class="iconbtn" data-act="rec-back" aria-label="Back to library, keep recording">${ic('faChevronLeft')}</button>
      <span class="rec-flag${p ? ' paused' : ''}"><i class="recdot"></i><span>${p ? 'Paused' : 'Rec'}</span></span>
      <span class="simtag">Simulated preview</span>
    </header>
    <div class="rec-clock">
      <div class="timer" role="timer" aria-label="Elapsed time">${fmt(r.elapsed)}</div>
      <p class="rec-title">New recording<span class="sep">·</span>Thu 3 Dec</p>
    </div>
    <div class="wave${p ? ' flat' : ''}" aria-hidden="true">${lv.map(h => `<i style="height:${p ? 4 : h}%"></i>`).join('')}</div>
    ${lost ? `<div class="rec-banner" role="status">${ic('faCircleExclamation')}<p>The link to the recorder dropped. The Note Pro keeps recording; transfer resumes on reconnect.</p></div>` : ''}
    <aside class="rec-side" aria-label="Status">
      <ul class="rec-status js-recst">${recStatusHtml(s)}</ul>
      <p class="fine">Stop saves the audio to your library. Transcribe it from there when you want the text.</p>
    </aside>
    <div class="rec-ctl">
      <button type="button" class="ctl" data-act="rec-mark" aria-label="Add a mark">${ic('faBookmark')}<span>Mark <em class="js-marks">${r.marks.length || ''}</em></span></button>
      <button type="button" class="stopbtn" data-act="rec-stop" aria-label="Stop and save">${ic('faStop')}</button>
      <button type="button" class="ctl" data-act="rec-pause" aria-pressed="${p}" aria-label="${p ? 'Resume' : 'Pause'} (proposed feature)">${ic(p ? 'faPlay' : 'faPause')}<span>${p ? 'Resume' : 'Pause'} <small>proposed</small></span></button>
    </div>
  </div></section>`;
}

function themePicker(sel) {
  return `<div class="theme-picker" role="group" aria-label="Color theme">${THEMES.map(([id, label]) =>
    `<button type="button" class="theme-choice" data-act="set-theme" data-id="${id}" aria-pressed="${sel === id}"><span class="theme-swatch swatch-${id}" aria-hidden="true"></span><span>${label}</span><span class="theme-check" aria-hidden="true">✓</span></button>`).join('')}</div>`;
}

function settingsPage(s) {
  const keys = [['Search the library', ['/']], ['Find in transcript', ['F']], ['Previous or next recording', ['↑', '↓']], ['Play or pause', ['Space']], ['Skip 15 seconds', ['←', '→']], ['Summary, Transcript, Highlights', ['1', '2', '3']], ['Show or hide details', ['I']], ['Close or go back', ['Esc']]];
  const macSt = { awake: 'Awake and reachable', asleep: 'Asleep', unset: 'Not set up' }[s.mac.status];
  const inner = `<div class="pg-grid">
    <section class="pg-sec"><h2 class="eyebrow">Appearance</h2>${themePicker(s.theme)}</section>
    <section class="pg-sec"><h2 class="eyebrow">Mac knowledge service</h2>
      <div class="set-row"><span>Address<small class="mono">${s.mac.addr ? esc(s.mac.addr) : 'Not set'}</small></span><button type="button" class="btn" data-act="sheet" data-id="mac">${s.mac.addr ? 'Edit' : 'Add'}</button></div>
      <div class="kv"><span>Status</span><span>${macSt}</span></div>
      <div class="kv"><span>Note format</span><span>OKF v0.2 Markdown</span></div>
      <div class="kv"><span>Each note holds</span><span>Transcript evidence and graph links</span></div>
      <div class="kv"><span>While the Mac sleeps</span><span>Sync waits, then resumes</span></div>
    </section>
    <section class="pg-sec"><h2 class="eyebrow">Transcription</h2>
      <div class="kv"><span>Upload</span><span>HTTPS, through your Cloudflare Worker</span></div>
      <div class="kv"><span>Speech to text</span><span>Whisper large-v3 on Modal</span></div>
      <div class="kv"><span>Title, tags, summary</span><span>Qwen</span></div>
      <div class="kv"><span>After a failure</span><span>Resumes from the stopped step</span></div>
    </section>
    <section class="pg-sec"><h2 class="eyebrow">Keyboard shortcuts</h2>
      ${keys.map(([l, ks]) => `<div class="kv"><span>${l}</span><span>${ks.map(k => `<kbd class="kbd">${k}</kbd>`).join(' ')}</span></div>`).join('')}
    </section>
    <section class="pg-sec"><h2 class="eyebrow">Preview data</h2>
      <div class="set-row"><span>Reset sample library<small>Clears edits, highlights and simulated progress.</small></span><button type="button" class="btn danger" data-act="reset">Reset</button></div>
    </section>
  </div>`;
  return pageShell('settings', 'Settings', 'Settings', inner, true);
}

/* ---------- Sheets ---------- */
let lastSheet = null;
function sheetHtml(s) {
  if (!s.sheet) return '';
  const enter = s.sheet !== lastSheet ? ' enter' : '';
  if (s.sheet === 'details') {
    const c = cur(s);
    if (!c) return '';
    return `<div class="scrim${enter}" data-act="close-sheet"></div><div class="sheet side${enter}" role="dialog" aria-modal="true" aria-label="Details">${inspHtml(s, c, true)}</div>`;
  }
  if (s.sheet === 'stop') {
    const n = s.rec.marks.length;
    return `<div class="scrim${enter}" data-act="close-sheet"></div><div class="sheet dialog${enter}" role="dialog" aria-modal="true" aria-label="Save recording">
      <div class="sheet-h"><h2>Save this recording?</h2></div>
      <p class="sheet-d">${fmt(s.rec.elapsed)} recorded${n ? `<span class="sep">·</span>${plural(n, 'mark')}` : ''}<br>Audio only. You can transcribe it from the library.</p>
      <label class="field"><span>Title</span><input data-in="rectitle" data-fk="rectitle" type="text" enterkeyhint="done" value="${esc(s.rec.title)}" placeholder="Untitled recording" maxlength="80"></label>
      <div class="sheet-acts">
        <button type="button" class="btn btn-pri" data-act="rec-save">Save to library</button>
        <button type="button" class="btn" data-act="rec-resume">Keep recording</button>
        <button type="button" class="btn btn-quiet danger" data-act="rec-discard">Discard</button>
      </div>
    </div>`;
  }
  return `<div class="scrim${enter}" data-act="close-sheet"></div><div class="sheet dialog${enter}" role="dialog" aria-modal="true" aria-label="Mac address">
    <div class="sheet-h"><h2>Mac address</h2><button type="button" class="iconbtn" data-act="close-sheet" aria-label="Close">${ic('faXmark')}</button></div>
    <p class="sheet-d">Enter your Mac’s hostname or IP address and port.</p>
    <label class="field"><span>Address</span><input data-in="mac" data-fk="mac" type="text" enterkeyhint="done" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false" value="${esc(s.macTmp)}" placeholder="${DEFAULT_MAC}" aria-invalid="${s.macErr ? 'true' : 'false'}"></label>
    <p class="field-err" role="alert">${esc(s.macErr)}</p>
    <div class="sheet-acts">
      <button type="button" class="btn btn-pri" data-act="mac-save">Save address</button>
      ${s.mac.addr ? `<button type="button" class="btn btn-quiet danger" data-act="mac-clear">Remove address</button>` : ''}
    </div>
  </div>`;
}

/* ---------- Shell ---------- */
function navHtml(s) {
  const items = [['library', 'faLayerGroup', 'Library'], ['agents', 'faBolt', 'Agents'], ['record', 'faMicrophone', 'Record'], ['devices', 'faLink', 'Devices'], ['settings', 'faGear', 'Settings']];
  const nOpen = SUGS.filter(a => s.agents[a.id].status === 'open').length, nWait = waitingCount(s), on = s.rec.status !== 'idle';
  return `<nav class="nav" aria-label="Sections"><div class="nav-in">${items.map(([id, icon, l]) => {
    const cur = s.dest === id ? ' aria-current="page"' : '';
    if (id === 'record') return `<button type="button" class="tab tab-rec" data-act="dest" data-id="record"${cur} aria-label="${on ? 'Recording in progress' : 'Start recording'}"><span class="recbtn${on ? ' live' : ''}">${ic(icon)}</span><span>Record</span></button>`;
    const badge = id === 'agents' && nOpen ? `<i class="badge" aria-label="${nOpen} to review">${nOpen}</i>` : id === 'devices' && nWait ? `<i class="badge" aria-label="${nWait} waiting to sync">${nWait}</i>` : '';
    return `<button type="button" class="tab${id === 'settings' ? ' tab-end' : ''}" data-act="dest" data-id="${id}"${cur}>${ic(icon)}<span>${l}</span>${badge}</button>`;
  }).join('')}</div></nav>`;
}

function appHtml(s) {
  const main = s.dest === 'library' ? listPane(s) + detailPane(s) : s.dest === 'agents' ? agentsPage(s) : s.dest === 'record' ? recordPage(s) : s.dest === 'devices' ? devicesPage(s) : settingsPage(s);
  return `${navHtml(s)}<main class="main">${main}</main>
    <div class="kbtools"><button type="button" data-act="kb-done">Done</button></div>
    ${s.toast ? `<div class="toast" role="status">${esc(s.toast)}</div>` : ''}
    ${sheetHtml(s)}`;
}

const rv = $('#rv'), win = $('#win'), stage = $('#rv-stage'), fit = $('#rv-fit'), frame = $('#rv-frame');
const scrolls = new Map();
let rendering = false, scale = 1, pointerDown = false;

function focusKey() {
  const a = document.activeElement;
  if (!a || !win.contains(a)) return null;
  const key = a.dataset.fk || (a.dataset.act ? 'act:' + a.dataset.act + ':' + (a.dataset.id || '') : null);
  if (!key) return null;
  let s = null, e = null;
  try { s = a.selectionStart; e = a.selectionEnd; } catch (err) { /* not a text field */ }
  return { key, s, e };
}
function restoreFocus(fk) {
  if (!fk) return;
  const visible = el => el.getClientRects().length > 0;
  let el;
  if (fk.key.startsWith('act:')) {
    const [, act, id] = fk.key.split(':');
    el = $$('[data-act]', win).find(x => x.dataset.act === act && (x.dataset.id || '') === id && visible(x));
  } else el = $$('[data-fk]', win).find(x => x.dataset.fk === fk.key && visible(x));
  if (!el) return;
  el.focus({ preventScroll: true });
  if (fk.s != null) { try { el.setSelectionRange(fk.s, fk.e); } catch (err) { /* ignore */ } }
}
function saveScrolls() { $$('.scroll', win).forEach(sc => { if (sc.getClientRects().length) scrolls.set(sc.dataset.scroll, sc.scrollTop); }); }
function bindScrollers() {
  $$('.scroll', win).forEach(sc => {
    const top = scrolls.get(sc.dataset.scroll);
    if (top) sc.scrollTop = top;
    const head = $('[data-collapse]', sc), pane = sc.closest('.pane');
    const upd = () => {
      if (sc.getClientRects().length) scrolls.set(sc.dataset.scroll, sc.scrollTop);
      if (!head || !pane) return;
      const collapsed = head.getBoundingClientRect().bottom - sc.getBoundingClientRect().top <= 10;
      pane.classList.toggle('is-collapsed', collapsed);
      head.style.setProperty('--collapse', Math.min(1, sc.scrollTop / 160));
      const t = $('[data-collapse-title]', pane);
      if (t) t.inert = !collapsed;
    };
    sc.addEventListener('scroll', upd, { passive: true });
    upd();
  });
}
function sizeTitle() {
  const t = $('.det-title-in', win);
  if (t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }
}
function updateTyping() {
  // A blur during a tap must not move the sheet between pointerdown and click.
  if (pointerDown && win.hasAttribute('data-typing')) return;
  const a = document.activeElement;
  win.toggleAttribute('data-typing', !!a && win.contains(a) && a.matches('input, textarea'));
}
function keepFieldVisible() {
  const a = document.activeElement;
  if (!a || !win.contains(a) || !a.matches('input, textarea')) return;
  const sc = a.closest('.sheet') || a.closest('.scroll');
  if (!sc) return;
  const r = a.getBoundingClientRect(), b = sc.getBoundingClientRect();
  if (r.bottom > b.bottom - 12 * scale) sc.scrollTop += (r.bottom - b.bottom) / scale + 16;
  else if (r.top < b.top + 56 * scale) sc.scrollTop -= (b.top + 56 * scale - r.top) / scale;
}

function render() {
  rendering = true;
  if (state.sel && !cur(state)) { state.sel = null; state.stackDetail = false; state.playing = false; state.editTitle = false; state.editTags = false; }
  if (state.sheet === 'details' && !cur(state)) state.sheet = null;
  const fk = focusKey(), opened = state.sheet && state.sheet !== lastSheet, two = isTwo(state);
  saveScrolls();
  document.documentElement.dataset.theme = state.theme;
  const d = win.dataset;
  d.wc = state.wc; d.hc = state.hc; d.dest = state.dest; d.stack = state.sel && state.stackDetail ? 'detail' : 'list';
  win.toggleAttribute('data-two', two);
  win.toggleAttribute('data-insp', state.wc === 'wide' && state.inspector && state.dest === 'library' && !!cur(state));
  win.toggleAttribute('data-hinge', state.hinge);
  win.innerHTML = appHtml(state);
  lastSheet = state.sheet;
  if (state.sheet) { $('.nav', win).inert = true; $('.main', win).inert = true; }
  bindScrollers(); sizeTitle();
  if (opened) { const f = $('.sheet input, .sheet button', win); if (f) f.focus({ preventScroll: true }); }
  else restoreFocus(fk);
  updateTyping();
  rendering = false;
  syncHarness();
}

/* ---------- Behaviour ---------- */
let toastTimer = null;
function toast(msg) {
  state.toast = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { state.toast = null; const t = $('.toast', win); if (t) t.remove(); }, 2800);
}
const dirty = c => { const r = rt(c); if (hasMeta(r)) r.sync = 'pending'; };
function patchOuter(sel, html) { const el = $(sel, win); if (el && html) el.outerHTML = html; else if (el) el.remove(); }

function commitTitle(full) {
  if (!state.editTitle) return;
  const c = cur(state), v = state.titleDraft.trim().replace(/\s+/g, ' ');
  state.editTitle = false;
  if (c) {
    const r = rt(c);
    if (v && v !== titleOf(c)) { r.title = v; dirty(c); }
    if (hasMeta(r)) r.picked = true;
  }
  if (full || !c) return render();
  /* Swap in place so a tap that caused the blur still lands on its target. */
  const ta = $('.det-title-in', win), hint = $('.edit-hint', win);
  if (ta) ta.outerHTML = titleH1(c);
  if (hint) hint.remove();
  $$(`[data-tt="${c.id}"]`, win).forEach(n => { n.textContent = titleOf(c); });
  patchOuter('.js-stat', statHtml(state, c));
  patchOuter('.sugg', '');
  patchOuter('.nav', navHtml(state));
  updateTyping();
}
function addTag() {
  const c = cur(state), v = state.tagDraft.trim().replace(/\s+/g, ' ').replace(/,+$/, '').slice(0, 24);
  state.tagDraft = '';
  if (!c || !v) return;
  const r = rt(c);
  if (r.tags.length >= 8 || r.tags.some(t => t.toLowerCase() === v.toLowerCase())) return;
  r.tags.push(v); dirty(c);
}
function leaveEdits() { if (state.editTitle) { rendering = true; commitTitle(true); } if (state.editTags) { addTag(); state.editTags = false; } }

function patchPlayer() {
  const c = cur(state), el = $('.player', win);
  if (!c || !el) return;
  const pos = state.pos[c.id] || 0;
  $('.pcur', el).textContent = fmt(pos);
  const bs = $$('.pwave i', el), k = pos / c.dur * bs.length;
  bs.forEach((b, i) => b.classList.toggle('on', i < k));
  const w = $('.pwave', el);
  w.setAttribute('aria-valuenow', Math.round(pos)); w.setAttribute('aria-valuetext', fmt(pos));
  const ci = curLine(c, pos);
  $$('.tl', win).forEach(tl => tl.classList.toggle('cur', +tl.dataset.i === ci));
}
function seekTo(t) {
  const c = cur(state);
  if (!c) return;
  state.pos[c.id] = Math.max(0, Math.min(c.dur, t));
  patchPlayer();
}
function revealLine(t) {
  const sc = $('.pane-detail .scroll', win), el = $(`.tl[data-t="${t}"]`, win);
  if (sc && el) sc.scrollTop += (el.getBoundingClientRect().top - sc.getBoundingClientRect().top) / scale - 72;
}
function focusField(k, select) { const f = $(`[data-fk="${k}"]`, win); if (f) { f.focus(); if (select) f.select(); keepFieldVisible(); } }

function saveRecording() {
  const r = state.rec, now = new Date(), dur = Math.max(1, r.elapsed), n = USER_PAYLOAD.lines.length;
  const c = {
    id: 'u' + now.getTime(), day: DAYS[0], time: pad(now.getHours()) + ':' + pad(now.getMinutes()), dur, src: 'Plaud Note Pro',
    titles: USER_PAYLOAD.titles, tags: USER_PAYLOAD.tags, summary: USER_PAYLOAD.summary, links: [], marks: r.marks.slice(),
    transcript: USER_PAYLOAD.lines.map((text, i) => ({ t: Math.floor(dur * i / n), text }))
  };
  state.user.unshift(c);
  state.user.splice(3).forEach(old => { delete state.rt[old.id]; });
  state.rt[c.id] = newRt(c, { proc: 'saved', title: r.title.trim().replace(/\s+/g, ' ') || null });
  Object.assign(state, { rec: freshRec(), sheet: null, q: '', filter: 'all', dest: 'library', sel: c.id, stackDetail: false, lib: 'sample' });
  toast('Saved to library.'); render();
}

const ACT = {
  dest: id => {
    leaveEdits();
    if (id === 'record' && state.rec.status === 'idle') { state.rec = freshRec(); state.rec.status = 'live'; }
    state.dest = id; state.sheet = null; state.playing = false; render();
  },
  'rec-back': () => { state.dest = 'library'; state.stackDetail = false; render(); },
  'rec-pause': () => { const r = state.rec; r.status = r.status === 'paused' ? 'live' : 'paused'; render(); },
  'rec-mark': () => { const r = state.rec; r.marks.push(r.elapsed); const m = $('.js-marks', win); if (m) m.textContent = r.marks.length; },
  'rec-stop': () => { const r = state.rec; r.prev = r.status === 'paused' ? 'paused' : 'live'; r.status = 'stopping'; state.sheet = 'stop'; render(); },
  'rec-resume': () => { state.rec.status = state.rec.prev; state.sheet = null; render(); },
  'rec-save': saveRecording,
  'rec-discard': () => { state.rec = freshRec(); state.sheet = null; state.dest = 'library'; toast('Recording discarded.'); render(); },
  'ag-filter': id => { state.agFilter = id; state.agOpen = state.agEdit = null; render(); },
  'ag-review': id => { state.agOpen = state.agOpen === id ? null : id; state.agEdit = null; render(); },
  'ag-edit': id => { state.agOpen = id; state.agEdit = id; state.agTmp = state.agents[id].draft; render(); focusField('agdraft'); },
  'ag-done': id => { if (state.agTmp.trim()) state.agents[id].draft = state.agTmp; state.agEdit = null; toast('Draft updated.'); render(); },
  'ag-cancel': () => { state.agEdit = null; render(); },
  'ag-save': id => { state.agents[id].status = 'saved'; state.agOpen = state.agEdit = null; toast('Draft saved on this phone.'); render(); },
  'ag-dismiss': id => { state.agents[id].status = 'dismissed'; state.agOpen = state.agEdit = null; toast('Dismissed. Restore it from Dismissed.'); render(); },
  'ag-restore': id => { state.agents[id].status = 'open'; state.agOpen = null; render(); },
  source: id => {
    const a = SUGS.find(x => x.id === id);
    if (!a) return;
    if (!convs(state).some(c => c.id === a.conv)) { toast('That recording is not in this library.'); return render(); }
    Object.assign(state, { dest: 'library', sel: a.conv, stackDetail: true, dtab: 'transcript', tq: '', playing: false });
    state.pos[a.conv] = a.t; render(); revealLine(a.t);
  },
  'dev-rec': () => {
    const d = state.dev;
    if (d.recorder === 'connected') { d.recorder = 'disconnected'; return render(); }
    d.recorder = 'connecting'; render();
    setTimeout(() => { if (d.recorder === 'connecting') { d.recorder = 'connected'; toast('Recorder connected (simulated).'); render(); } }, 1500);
  },
  'dev-check': () => {
    const d = state.dev; d.proc = 'checking'; render();
    setTimeout(() => { if (d.proc === 'checking') { d.proc = 'ok'; toast('Transcription is available (simulated).'); render(); } }, 1300);
  },
  open: id => {
    leaveEdits();
    if (state.sel !== id) { state.playing = false; state.tq = ''; }
    state.sel = id; state.stackDetail = true; state.dest = 'library'; state.sheet = null; render();
  },
  back: () => { leaveEdits(); state.stackDetail = false; state.playing = false; state.sheet = null; render(); const r = $(`.row[data-id="${state.sel}"]`, win); if (r) r.focus({ preventScroll: true }); },
  top: (id, el) => { const sc = $('.scroll', el.closest('.pane')); if (sc) sc.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); },
  filter: id => { state.filter = id; render(); },
  'clear-q': () => { state.q = ''; state.filter = 'all'; render(); },
  import: () => { toast('Import is not available in this preview.'); render(); },
  dtab: id => { state.dtab = id; render(); },
  play: () => {
    const c = cur(state);
    if (!c) return;
    if ((state.pos[c.id] || 0) >= c.dur) state.pos[c.id] = 0;
    state.playing = !state.playing; render();
  },
  skip: id => { const c = cur(state); if (c) seekTo((state.pos[c.id] || 0) + +id); },
  seek: (id, el, e) => { const r = el.getBoundingClientRect(), c = cur(state); if (c && r.width) seekTo((e.clientX - r.left) / r.width * c.dur); },
  'seek-t': id => seekTo(+id),
  'toggle-hl': id => {
    const c = cur(state), l = c && c.transcript.find(x => x.t === +id);
    if (!l) return;
    rt(c).hl[l.t] = !isHl(c, l); render();
  },
  'edit-title': () => { const c = cur(state); if (!c) return; state.editTitle = true; state.titleDraft = titleOf(c); state.sheet = null; render(); focusField('title', true); },
  'pick-title': id => { const c = cur(state); if (!c) return; const r = rt(c); r.pick = +id; r.title = null; dirty(c); render(); },
  'sugg-done': () => { const c = cur(state); if (c) rt(c).picked = true; render(); },
  'sugg-show': () => { const c = cur(state); if (!c) return; rt(c).picked = false; if (state.sheet === 'details') state.sheet = null; scrolls.set('detail:' + c.id, 0); render(); },
  'tags-edit': () => { state.editTags = true; state.tagDraft = ''; render(); focusField('tag'); },
  'tag-rm': id => { const c = cur(state); if (!c) return; rt(c).tags.splice(+id, 1); dirty(c); render(); if (!win.contains(document.activeElement) || document.activeElement === document.body) focusField('tag'); },
  'tags-done': () => { addTag(); state.editTags = false; render(); const b = $('[data-act="tags-edit"]', win); if (b) b.focus({ preventScroll: true }); },
  transcribe: () => { const c = cur(state); if (!c) return; Object.assign(rt(c), { proc: 'uploading', pct: 0, err: false, ticks: 0 }); state.hold = false; render(); },
  resume: () => { const c = cur(state); if (!c) return; Object.assign(rt(c), { err: false, ticks: 0 }); state.hold = false; render(); },
  details: () => {
    if (!cur(state)) return;
    if (state.wc === 'wide') { state.inspector = !state.inspector; persist(); }
    else state.sheet = state.sheet === 'details' ? null : 'details';
    render();
  },
  link: id => {
    const c = cur(state), l = c && c.links[+id];
    if (!l) return;
    state.dtab = 'transcript'; state.tq = ''; if (state.sheet === 'details') state.sheet = null;
    state.pos[c.id] = l.t; render(); revealLine(l.t);
  },
  sheet: id => { if (id === 'mac') { state.macTmp = state.mac.addr; state.macErr = ''; } state.sheet = id; render(); },
  'close-sheet': () => { if (state.sheet === 'stop') return ACT['rec-resume'](); state.sheet = null; render(); },
  'mac-save': () => {
    const v = state.macTmp.trim();
    if (!v) state.macErr = 'Enter a hostname or IP address.';
    else if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{2,5})?$/i.test(v)) state.macErr = 'Use a form like studio-mac.local:8765 or 192.168.1.20.';
    else { state.mac.addr = v; if (state.mac.status === 'unset') state.mac.status = 'asleep'; state.macErr = ''; state.sheet = null; toast('Address saved on this device.'); }
    render();
  },
  'mac-clear': () => { state.mac.addr = ''; state.mac.status = 'unset'; state.sheet = null; render(); },
  'set-theme': id => { if (!validTheme(id)) return; state.theme = id; persist(); render(); },
  'kb-done': () => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); },
  reset: () => {
    Object.assign(state, { rt: freshRt(), pos: {}, playing: false, q: '', tq: '', filter: 'all', editTitle: false, editTags: false, hold: true, failNext: false,
      user: [], rec: freshRec(), agents: freshAgents(), agFilter: 'open', agOpen: null, agEdit: null, agTmp: '' });
    Object.assign(state.dev, { recorder: 'connected', proc: 'ok' });
    if (state.dest === 'record') state.rec.status = 'live';
    Object.assign(state.mac, { status: 'asleep', addr: DEFAULT_MAC });
    toast('Sample library reset.'); render();
  }
};

win.addEventListener('pointerdown', () => { pointerDown = true; }, { capture: true });
for (const event of ['pointerup', 'pointercancel']) document.addEventListener(event, () => {
  setTimeout(() => { pointerDown = false; updateTyping(); }, 0);
});
win.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled || !win.contains(el)) return;
  const fn = ACT[el.dataset.act];
  if (fn) fn(el.dataset.id, el, e);
});

win.addEventListener('input', e => {
  const t = e.target, k = t.dataset.in;
  if (k === 'q') {
    state.q = t.value;
    const l = $('.lib-list', win), n = $('.lib-count', win);
    if (l) l.innerHTML = listInner(state);
    if (n) n.textContent = countText(state);
  } else if (k === 'tq') {
    state.tq = t.value;
    const c = cur(state), l = $('.tx-list', win), n = $('.js-tqn', win);
    if (c && l) l.innerHTML = txLines(state, c, false);
    if (c && n) n.textContent = tqCount(state, c);
  } else if (k === 'title') { state.titleDraft = t.value; sizeTitle(); }
  else if (k === 'tag') state.tagDraft = t.value;
  else if (k === 'mac') state.macTmp = t.value;
  else if (k === 'agdraft') state.agTmp = t.value;
  else if (k === 'rectitle') state.rec.title = t.value;
});

win.addEventListener('focusin', () => { updateTyping(); requestAnimationFrame(keepFieldVisible); });
win.addEventListener('focusout', e => {
  if (rendering) return;
  if (e.target.dataset && e.target.dataset.in === 'title') commitTitle(false);
  setTimeout(updateTyping, 0);
});

function moveSelection(step) {
  const rows = $$('.pane-list .row', win).filter(r => r.getClientRects().length);
  if (!rows.length) return;
  const a = document.activeElement;
  let i = rows.indexOf(a);
  if (i < 0) i = rows.findIndex(r => r.dataset.id === state.sel);
  const next = rows[Math.max(0, Math.min(rows.length - 1, i < 0 ? 0 : i + step))];
  if (isTwo(state)) { ACT.open(next.dataset.id); const r = $(`.row[data-id="${next.dataset.id}"]`, win); if (r) r.focus(); }
  else next.focus();
}

document.addEventListener('keydown', e => {
  const t = e.target, k = t.dataset ? t.dataset.in : null, two = isTwo(state);
  if (e.key === 'Escape') {
    if (k === 'title') { state.editTitle = false; return render(); }
    if (k === 'tag') { state.editTags = false; state.tagDraft = ''; return render(); }
    if (k === 'agdraft') return ACT['ag-cancel']();
    if (k === 'q' || k === 'tq') { if (t.value) { t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true })); } else t.blur(); return; }
    if (state.sheet) return ACT['close-sheet']();
    if (state.editTags) { state.editTags = false; return render(); }
    if (state.dest === 'library' && state.sel) {
      if (!two && state.stackDetail) return ACT.back();
      if (two) { state.sel = null; state.stackDetail = false; state.playing = false; return render(); }
    }
    return;
  }
  if (e.key === 'Enter' && k === 'agdraft') return;
  if (e.key === 'Enter' && k) {
    if (k === 'title') { e.preventDefault(); commitTitle(true); }
    else if (k === 'rectitle') { e.preventDefault(); saveRecording(); }
    else if (k === 'tag') { e.preventDefault(); addTag(); render(); }
    else if (k === 'q' || k === 'tq') { e.preventDefault(); t.blur(); }
    else if (k === 'mac') { e.preventDefault(); ACT['mac-save'](); }
    return;
  }
  if (k === 'tag' && e.key === ',') { e.preventDefault(); addTag(); render(); return; }
  if (t.classList && t.classList.contains('pwave') && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
    e.preventDefault(); ACT.skip(e.key === 'ArrowRight' ? 15 : -15); return;
  }
  if ((t.matches && t.matches('input, textarea, select')) || e.metaKey || e.ctrlKey || e.altKey || state.sheet) return;
  if (t !== document.body && !win.contains(t)) return;
  const c = cur(state), detailShown = !!c && state.dest === 'library' && (two || state.stackDetail);
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (key === '/') {
    e.preventDefault();
    if (state.dest !== 'library' || (!two && state.stackDetail)) { state.dest = 'library'; state.stackDetail = false; state.playing = false; render(); }
    focusField('q', true);
  } else if (key === 'f' && detailShown && hasTx(rt(c))) {
    e.preventDefault(); state.dtab = 'transcript'; render(); focusField('tq', true);
  } else if ((key === 'ArrowDown' || key === 'ArrowUp' || key === 'j' || key === 'k') && state.dest === 'library' && (two || !state.stackDetail)) {
    e.preventDefault(); moveSelection(key === 'ArrowDown' || key === 'j' ? 1 : -1);
  } else if (key === ' ' && detailShown && !(t.matches && t.matches('button, a, [role="slider"]'))) {
    e.preventDefault(); ACT.play();
  } else if ((key === 'ArrowLeft' || key === 'ArrowRight') && detailShown) {
    e.preventDefault(); ACT.skip(key === 'ArrowRight' ? 15 : -15);
  } else if (['1', '2', '3'].includes(key) && detailShown && hasTx(rt(c))) {
    ACT.dtab(['summary', 'transcript', 'highlights'][+key - 1]);
  } else if (key === 'i' && detailShown) ACT.details();
});

/* ---------- Simulated playback, processing and Mac sync ---------- */
setInterval(() => {
  const c = cur(state);
  if (!state.playing || !c) return;
  const pos = (state.pos[c.id] || 0) + 0.5;
  if (pos >= c.dur) { state.pos[c.id] = c.dur; state.playing = false; render(); } else { state.pos[c.id] = pos; patchPlayer(); }
}, 500);

function patchProgress(c) {
  const fk = focusKey();
  const row = $(`.row[data-id="${c.id}"]`, win);
  if (row) row.outerHTML = rowHtml(state, c);
  if (cur(state) === c) { patchOuter('.js-proc', procHtml(state, c)); patchOuter('.js-stat', statHtml(state, c)); }
  if (fk && !win.contains(document.activeElement)) restoreFocus(fk);
}

/* Record: simulated clock and input levels. No microphone is opened. */
setInterval(() => {
  const r = state.rec;
  if (r.status !== 'live') return;
  r.elapsed++;
  const t = $('.timer', win);
  if (t) t.textContent = fmt(r.elapsed);
}, 1000);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const levels = bars(31, 48);
setInterval(() => {
  if (state.dest !== 'record' || state.rec.status !== 'live') return;
  const bs = $$('.wave i', win);
  if (!bs.length) return;
  levels.shift();
  levels.push(Math.round(Math.sin(Date.now() / 900) > -0.4 ? 18 + Math.random() * 78 : 6 + Math.random() * 14));
  bs.forEach((b, i) => { b.style.height = levels[i] + '%'; });
}, calm ? 700 : 120);

setInterval(() => {
  let full = false; const part = [];
  everyConv().forEach(c => {
    const r = rt(c);
    if (!state.hold && running(r)) {
      if (state.failNext) { r.err = true; state.failNext = false; full = true; return; }
      if (r.proc === 'uploading') {
        r.pct = Math.min(100, r.pct + 6);
        if (r.pct >= 100) { r.proc = 'transcribing'; r.ticks = 0; full = true; } else part.push(c);
      } else if (++r.ticks >= (r.proc === 'transcribing' ? 9 : 6)) {
        r.ticks = 0;
        if (r.proc === 'transcribing') { r.proc = 'titling'; if (state.sel === c.id && state.dtab === 'summary') state.dtab = 'transcript'; }
        else { r.proc = 'ready'; r.sync = 'pending'; r.picked = c.titles.length < 2; }
        full = true;
      }
    }
    if (r.proc === 'ready' && state.mac.status === 'awake') {
      if (r.sync === 'pending') { r.sync = 'syncing'; r.ticks = 0; full = true; }
      else if (r.sync === 'syncing' && ++r.ticks >= 3) { r.sync = 'synced'; r.ever = true; full = true; }
    } else if (r.sync === 'syncing') { r.sync = 'pending'; full = true; }
  });
  if (full) render(); else part.forEach(patchProgress);
}, 700);

/* ---------- Preview harness ---------- */
const H = { presets: $('#rv-presets'), width: $('#rv-width'), wnum: $('#rv-wnum'), fold: $('#rv-fold'), hinge: $('#rv-hinge'), kb: $('#rv-kb'), lib: $('#rv-lib'), mac: $('#rv-mac'), hold: $('#rv-hold'), fail: $('#rv-fail'), theme: $('#rv-theme'), label: $('#rv-label'), kbd: $('#rv-kbd'), band: $('#rv-hingeband'), bar: $('#rv-bar') };

function layoutFrame() {
  const framed = !state.bare && state.preset !== 'fit';
  rv.toggleAttribute('data-framed', framed);
  rv.toggleAttribute('data-bare', state.bare);
  if (!framed) {
    fit.style.cssText = 'position:absolute;inset:0';
    frame.style.cssText = 'width:100%;height:100%';
    scale = 1;
  } else {
    const st = stage.getBoundingClientRect();
    scale = Math.max(0.2, Math.min(1, (st.width - 32) / state.cw, (st.height - 32) / state.ch));
    fit.style.cssText = `width:${state.cw * scale}px;height:${state.ch * scale}px`;
    frame.style.cssText = `width:${state.cw}px;height:${state.ch}px;transform:scale(${scale})`;
  }
  H.kbd.hidden = !state.kb;
  H.band.hidden = !state.hinge;
}

function syncHarness() {
  if (state.bare) return;
  $$('button', H.presets).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === state.preset)));
  H.width.value = state.preset === 'fit' ? Math.min(1440, state.w) : state.cw;
  H.wnum.textContent = (state.preset === 'fit' ? state.w : state.cw) + ' px';
  H.hinge.setAttribute('aria-pressed', String(state.hinge));
  H.kb.setAttribute('aria-pressed', String(state.kb));
  H.hold.setAttribute('aria-pressed', String(state.hold));
  H.hold.textContent = state.hold ? 'On hold' : 'Running';
  H.fail.setAttribute('aria-pressed', String(state.failNext));
  H.lib.value = state.lib; H.mac.value = state.mac.status; H.theme.value = state.theme;
  const p = PRESETS.find(x => x[0] === state.preset);
  const name = state.preset === 'custom' ? 'Custom width' : p[1];
  H.label.textContent = `${name} · ${state.w} × ${state.h} · window class: ${state.wc}${state.hc === 'short' ? ', short height' : ''}${scale < 1 ? ` · shown at ${Math.round(scale * 100)}%` : ''}. Fold 8 frames use published display proportions at illustrative 3× scaling; Android window density and insets are not measured.`;
}

function setPreset(id) {
  const p = PRESETS.find(x => x[0] === id);
  if (!p) return;
  state.preset = id;
  if (id !== 'fit') { state.cw = p[2]; state.ch = p[3]; }
  persist(); layoutFrame(); syncHarness();
}

if (!state.bare) {
  H.presets.innerHTML = PRESETS.map(([id, l, w, h]) => `<button type="button" class="rv-b" data-id="${id}" aria-pressed="false" title="${w ? `${w} × ${h}, representative` : 'Uses the browser window'}">${l}${w ? ` · ${w}` : ''}</button>`).join('');
  H.theme.innerHTML = THEMES.map(([id, l]) => `<option value="${id}">${l}</option>`).join('');
  if (window.innerWidth < 720) H.bar.removeAttribute('open');
  H.presets.addEventListener('click', e => { const b = e.target.closest('button'); if (b) setPreset(b.dataset.id); });
  H.width.addEventListener('input', () => { state.preset = 'custom'; state.cw = +H.width.value; persist(); layoutFrame(); syncHarness(); });
  H.fold.addEventListener('click', () => setPreset(state.wc === 'compact' ? 'unfold' : 'cover'));
  H.hinge.addEventListener('click', () => { state.hinge = !state.hinge; persist(); layoutFrame(); render(); });
  H.kb.addEventListener('click', () => { state.kb = !state.kb; layoutFrame(); syncHarness(); });
  H.lib.addEventListener('change', () => { state.lib = H.lib.value; render(); });
  H.mac.addEventListener('change', () => {
    state.mac.status = H.mac.value;
    if (H.mac.value === 'unset') state.mac.addr = ''; else if (!state.mac.addr) state.mac.addr = DEFAULT_MAC;
    render();
  });
  H.hold.addEventListener('click', () => { state.hold = !state.hold; syncHarness(); });
  H.fail.addEventListener('click', () => { state.failNext = !state.failNext; syncHarness(); });
  H.theme.addEventListener('change', () => ACT['set-theme'](H.theme.value));
  H.bar.addEventListener('toggle', () => requestAnimationFrame(layoutFrame));
}

function setVisibleHeight() {
  const vv = window.visualViewport;
  document.documentElement.style.setProperty('--vvh', (vv ? vv.height : window.innerHeight) + 'px');
}
window.addEventListener('resize', () => { setVisibleHeight(); layoutFrame(); });
if (window.visualViewport) visualViewport.addEventListener('resize', () => { setVisibleHeight(); layoutFrame(); });

new ResizeObserver(entries => {
  const r = entries[0].contentRect;
  state.w = Math.round(r.width); state.h = Math.round(r.height);
  const wc = classify(r.width), hc = r.height < 520 ? 'short' : 'regular';
  if (wc !== state.wc || hc !== state.hc) {
    state.wc = wc; state.hc = hc;
    if (state.sheet === 'details' && wc === 'wide') { state.sheet = null; state.inspector = true; }
    render();
  } else syncHarness();
  keepFieldVisible();
}).observe(win);

/* ---------- Boot ---------- */
setVisibleHeight();
layoutFrame();
state.w = win.clientWidth; state.h = win.clientHeight;
state.wc = classify(state.w); state.hc = state.h < 520 ? 'short' : 'regular';
render();
})();
