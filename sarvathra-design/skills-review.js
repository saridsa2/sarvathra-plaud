/* Design review only. In-memory fixtures; no service, recording, or AI calls. */
(() => {
  'use strict';
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const ic = name => {
    const icon = window.REVIEW_ICONS[name];
    return icon ? `<svg class="icon" viewBox="0 0 ${icon.width} ${icon.height}" aria-hidden="true">${icon.paths.map(d => `<path d="${d}"/>`).join('')}</svg>` : '';
  };
  const mark = () => `<span class="brand-mark" aria-hidden="true">${window.REVIEW_BRAND}</span>`;
  const iconButton = (icon, label, action, className = '') => `<button class="icon-button ${className}" aria-label="${esc(label)}" title="${esc(label)}" data-action="${action}">${ic(icon)}</button>`;
  const palettes = [
    ['india', 'India Sunrise', ['#72C3F1','#8CD0F1','#BCD9EA','#FEE7C9']],
    ['italy', 'Italy Midday', ['#7084D7','#8291DA','#A59EDC','#FDC192']],
    ['sunlit', 'Sunlit', ['#F0FCDE','#D6FCE3','#A7EECB','#95EDD8']],
    ['reef', 'Coral Reef', ['#48EEFD','#35E7FD','#14C1EF','#15BAF1']],
  ];
  const views = [['recording','Recording results'],['library','Library'],['settings','Settings'],['skills','Skills'],['categories','Categories'],['editor','Edit skill'],['keyboard','Keyboard open'],['processing','Results preparing'],['failed','Result needs retry'],['no-skills','No skills'],['ask','Ask']];
  const params = new URLSearchParams(location.search);
  const skills = [
    {id:'decisions', name:'Decisions & next steps', icon:'faCircleCheck', instructions:'Find decisions, action owners, and deadlines. Keep each next step concise and cite the supporting passage.', enabled:true},
    {id:'followup', name:'Follow-up draft', icon:'faPenToSquare', instructions:'Draft a short follow-up that captures agreed next steps. Use only commitments made in the recording.', enabled:true},
    {id:'questions', name:'Open questions', icon:'faFileLines', instructions:'Identify questions left unresolved and what information is needed to answer them.', enabled:false},
  ];
  const categories = [
    {id:'work',name:'Work',icon:'faFileLines',instructions:'Work meetings, project planning, budgets, and conversations with colleagues. Exclude personal errands and family plans.'},
    {id:'personal',name:'Personal',icon:'faCircle',instructions:'Family, friends, home life, and personal plans. Exclude work meetings.'},
    {id:'health',name:'Health',icon:'faShieldCheck',instructions:'Medical appointments, exercise, wellbeing, and discussions about treatment or recovery.'},
    {id:'ideas',name:'Ideas',icon:'faSparkles',instructions:'Brainstorming, concepts, and possibilities that are not yet part of an active project.'},
  ];
  const recordings = [
    {id:'launch',title:'Launch planning',day:'Today',time:'09:30',duration:'24 min',category:'work'},
    {id:'budget',title:'Budget review',day:'Yesterday',time:'14:00',duration:'18 min',category:'work'},
    {id:'weekend',title:'Weekend plans',day:'Yesterday',time:'18:40',duration:'6 min',category:'personal'},
  ];
  const state = {
    mode:views.some(v => v[0] === params.get('state')) ? params.get('state') : 'recording',
    theme:palettes.some(p => p[0] === params.get('theme')) ? params.get('theme') : 'india',
    size:params.get('size') === 'tablet' ? 'tablet' : 'phone', page:'recording', tab:'summary',
    expanded:new Set(['decisions']), source:null, returnPage:'library', skillsOrigin:'settings',
    categoryFilter:'all', editorKind:'skill', playing:false, status:'ready', editing:null, draft:null, emptySkills:false, notice:'', askDraft:'', asked:false,
  };
  let noticeTimer, retryTimer;
  const source = (id, time, label) => `<button class="source-time" data-source="${id}" aria-label="Read source at ${time}: ${esc(label)}">${ic('faPlay')}${time}</button>`;
  function selectedNav() { return ['recording','library'].includes(state.page) ? 'library' : state.page; }
  function nav(rail = false) {
    const tabs = [['library','faLayerGroup','Library'],['ask',null,'Ask'],['devices','faLink','Devices']];
    return `<nav class="${rail?'rail':'bottomnav'}" aria-label="App navigation">${tabs.map(([id, icon, label]) => `<button class="nav-item" data-nav="${id}" aria-current="${selectedNav() === id ? 'page' : 'false'}">${icon ? ic(icon) : mark()}<span>${label}</span></button>`).join('')}${rail ? `<button class="nav-item utility" data-nav="settings" aria-current="${['settings','skills','categories'].includes(state.page) ? 'page' : 'false'}">${ic('faGear')}<span>Settings</span></button>` : ''}</nav>`;
  }
  function statusbar() {
    return `<div class="statusbar" aria-hidden="true"><span>9:41</span><span class="island"></span><span class="status-symbols"><svg viewBox="0 0 18 12"><path d="M1 8h3v4H1zm4-3h3v7H5zm4-2h3v9H9zm4-3h3v12h-3z"/></svg><svg viewBox="0 0 16 12"><path d="M0 3a12 12 0 0 1 16 0l-2 2a9 9 0 0 0-12 0zm3 4a7 7 0 0 1 10 0l-2 2a4 4 0 0 0-6 0zm3 3a3 3 0 0 1 4 0l-2 2z"/></svg><svg viewBox="0 0 22 12"><rect x="0" y="1" width="18" height="10" rx="2"/><rect x="19" y="4" width="2" height="4" rx="1"/></svg></span></div>`;
  }
  function header(title, {back, right = 'settings', compact = false} = {}) {
    return `<header class="topbar">${back ? iconButton('faChevronLeft',back === 'skills' ? 'Back to Skills' : back === 'settings' ? 'Back to Settings' : 'Back',`back-${back}`,'back') : ''}<h2 class="${compact ? 'compact-title' : ''}">${title}</h2>${right === 'settings' ? iconButton('faGear','Settings','settings') : right === 'new-category' ? `<button class="new-skill" data-action="new-category">${ic('faPlus')}New category</button>` : right === 'new-skill' ? `<button class="new-skill" data-action="new-skill">${ic('faPlus')}New skill</button>` : right === 'recording' ? iconButton('faEllipsis','Recording options','recording-options') : right === 'chat' ? iconButton('faPenToSquare','New chat','new-chat') : ''}</header>`;
  }
  function resultBody(id) {
    if (id === 'decisions') return `<p>Keep Monday’s review. Share the checklist and revised budget beforehand. ${source('decision','03:42','Keep Monday’s review')}</p><h4>Next steps</h4><ul class="result-items"><li><p>Finish the launch checklist.</p><small>Maya · Friday ${source('checklist','08:14','Maya owns the checklist')}</small></li><li><p>Send the revised budget.</p><small>Arun · Tomorrow ${source('budget','12:06','Arun will send the figures')}</small></li></ul>`;
    return `<p>Hi Maya and Arun,</p><p>We’re keeping Monday’s launch review. Please share the checklist by Friday and the revised budget tomorrow so we can review both beforehand.</p><p>Thanks, everyone.</p><div class="result-actions"><button class="quiet-button" data-action="copy-followup">${ic('faCopy')}Copy draft</button></div>`;
  }
  function output(id, title, icon) {
    const expanded = state.expanded.has(id);
    return `<section class="skill-output"><button class="result-toggle" data-expand="${id}" aria-expanded="${expanded}" aria-controls="result-${id}">${ic(icon)}<strong>${title}</strong><span class="chevron">${ic('faChevronDown')}</span></button><div id="result-${id}" ${expanded ? '' : 'hidden'}>${state.status === 'pending' ? `<div class="skill-wait"><span class="spinner" aria-hidden="true"></span>Preparing this result…</div>` : state.status === 'failed' && id === 'followup' ? `<div class="skill-error"><p>The follow-up couldn’t finish.</p><button data-action="retry-result">${ic('faArrowRotateLeft')}Try again</button></div>` : `<div class="result-body">${resultBody(id)}</div>`}</div>${!expanded ? `<p class="result-description">${state.status === 'pending' ? 'Preparing this result…' : state.status === 'failed' && id === 'followup' ? 'Couldn’t finish. Tap to retry.' : id === 'decisions' ? 'One decision. Two next steps.' : 'A short message, ready to copy.'}</p>` : ''}</section>`;
  }
  const transcript = [
    ['decision','03:42','You','Let’s keep Monday’s launch review. We can share the checklist and the revised budget before then.'],
    ['checklist','08:14','Maya','I’ll finish the launch checklist by Friday. Let’s review it together on Monday before we send it out.'],
    ['budget','12:06','Arun','I’ll send the revised figures tomorrow. Can you check them against the original estimate before approving anything?'],
    ['closing','18:32','You','Thanks. We’ll use the checklist and budget as the starting point on Monday.'],
  ];
  function recording() {
    let body = '';
    if (state.tab === 'summary') body = `<p class="record-summary">We’re keeping Monday’s launch review. Maya owns the checklist; Arun is revising the budget.</p><div class="section-label"><h3>Skills</h3><button class="quiet-button" data-action="manage-skills" aria-label="Manage skills in Settings">${ic('faSliders')}Manage</button></div>${output('decisions','Decisions & next steps','faCircleCheck')}${output('followup','Follow-up draft','faPenToSquare')}`;
    if (state.tab === 'transcript') body = `${state.source ? `<button class="source-return" data-action="return-result">${ic('faChevronLeft')}Back to skill result</button>` : ''}${transcript.map(([id,time,who,text]) => `<article class="transcript-segment ${state.source === id ? 'active' : ''}" id="passage-${id}" ${state.source === id ? 'tabindex="-1"' : ''}><small>${time} · ${who}</small><p>${text}</p></article>`).join('')}`;
    if (state.tab === 'highlights') body = `<article class="transcript-segment"><small>08:14 · Maya</small><p>I’ll finish the launch checklist by Friday.</p>${source('checklist','08:14','Saved highlight')}</article>`;
    return `<section class="workspace recording-workspace">${header('Launch planning',{back:'library',right:'recording',compact:true})}<div class="chat-scroll" id="record-scroll"><div class="content"><h1 class="record-title">Launch planning</h1><div class="record-meta"><span>Today, 09:30</span><span aria-hidden="true">·</span><span>24 min</span><span class="category">${ic('faFileLines')}Work</span></div><div class="record-tabs" role="tablist" aria-label="Recording content">${['summary','transcript','highlights'].map(id => `<button role="tab" aria-selected="${state.tab === id}" data-record-tab="${id}">${id[0].toUpperCase()+id.slice(1)}</button>`).join('')}</div>${body}</div></div><div class="record-player"><button class="play" aria-label="${state.playing ? 'Pause' : 'Play'} recording preview" data-action="play">${ic(state.playing?'faPause':'faPlay')}</button><div class="player-track"><div class="player-timeline" aria-hidden="true"></div><div class="player-times"><span>${state.source ? transcript.find(t=>t[0]===state.source)[1] : '08:14'}</span><span>24:08</span></div></div><button class="speed" data-action="speed" aria-label="Playback speed">1×</button></div></section>`;
  }
  function library() {
    const visible = recordings.filter(r=>state.categoryFilter==='all'||r.category===state.categoryFilter);
    let day='';
    const rows=visible.map(r=>{
      const category=categories.find(c=>c.id===r.category);
      const heading=day!==r.day?`<h3 class="library-day">${r.day}</h3>`:'';day=r.day;
      return `${heading}<button class="library-item" data-action="${r.id==='launch'?'open-recording':'other-recording'}"><b>${r.title}</b><span class="item-meta">${r.time} <span aria-hidden="true">·</span>${r.duration}<span class="category">${ic(category.icon)}${esc(category.name)}</span></span>${r.id==='launch'?`<span class="ready-hint">${ic('faSparkles')}New skill results ${ic('faChevronDown')}</span>`:''}</button>`;
    }).join('');
    return `<section class="workspace">${header('Library')}<div class="category-filter-wrap"><div class="category-filters" role="group" aria-label="Filter recordings by category">${[{id:'all',name:'All'},...categories].map(c=>`<button data-category-filter="${c.id}" aria-pressed="${state.categoryFilter===c.id}">${c.icon?ic(c.icon):''}${esc(c.name)}</button>`).join('')}</div></div><div class="chat-scroll"><div class="content"><div class="library-kicker" role="status">${visible.length} ${visible.length===1?'recording':'recordings'}</div>${rows||`<div class="category-empty"><h3>No recordings yet</h3><p>Recordings matching ${esc(categories.find(c=>c.id===state.categoryFilter)?.name)} will appear here.</p><button class="quiet-button" data-category-filter="all">Show all recordings ${ic('faArrowRight')}</button></div>`}</div></div></section>`;
  }
  function categorySettings() {
    return `<section class="workspace">${header('Categories',{back:'settings',right:'new-category'})}<div class="chat-scroll"><div class="content"><p class="intro">Descriptions guide how AI categorizes each transcript.</p>${categories.map(c=>`<button class="category-setting-row" data-edit-category="${c.id}">${ic(c.icon)}<div><strong>${esc(c.name)}</strong><p>${esc(c.instructions)}</p></div>${ic('faArrowRight')}</button>`).join('')}<p class="list-caption">New recordings are matched automatically after transcription. You can change their category later.</p></div></div></section>`;
  }
  function settings() {
    const count = skills.filter(s=>s.enabled).length;
    return `<section class="workspace">${header('Settings',{back:state.returnPage,right:null})}<div class="chat-scroll"><div class="content"><div class="settings-group"><div class="settings-heading">Your recordings</div><button class="settings-row" data-action="manage-skills">${ic('faBolt')}<div><b>Skills</b></div><span class="count">${count} enabled</span>${ic('faArrowRight')}</button><button class="settings-row" data-action="manage-categories">${ic('faLayerGroup')}<div><b>Categories</b></div><span class="count">${categories.length}</span>${ic('faArrowRight')}</button><button class="settings-row" data-action="language">${ic('faFileLines')}<div><b>Transcription language</b></div><small>Automatic</small>${ic('faArrowRight')}</button></div><div class="settings-group"><div class="settings-heading">Preferences</div><button class="settings-row" data-action="palette">${ic('faSliders')}<div><b>Appearance</b></div><small>${palettes.find(p=>p[0]===state.theme)[1]}</small>${ic('faArrowRight')}</button><button class="settings-row" data-action="notifications">${ic('faCircleCheck')}<div><b>Notifications</b></div><small>On</small>${ic('faArrowRight')}</button></div></div></div></section>`;
  }
  function skillSettings() {
    const rows = state.emptySkills ? [] : skills;
    return `<section class="workspace">${header('Skills',{back:state.skillsOrigin,right:rows.length ? 'new-skill' : null})}<div class="chat-scroll"><div class="content">${rows.length ? `<p class="intro">Run automatically after each transcription.</p>${rows.map(s=>`<div class="skill-list-row"><button class="skill-list-edit" data-edit-skill="${s.id}" aria-label="Edit ${esc(s.name)}">${ic(s.icon)}<div><strong>${esc(s.name)}</strong><p>${esc(s.instructions)}</p></div></button><button class="skill-switch" role="switch" aria-checked="${s.enabled}" aria-label="${esc(s.name)}" data-toggle-skill="${s.id}"><span aria-hidden="true"></span></button></div>`).join('')}<p class="list-caption">Results appear in each recording’s summary.<br>Turning a skill off keeps its existing results.</p>` : `<div class="empty-skills">${ic('faBolt')}<h3>Make every recording useful.</h3><p>Add instructions for the notes you want: decisions, follow-ups, or questions to revisit.</p><button data-action="new-skill">${ic('faPlus')}Create a skill ${ic('faArrowRight')}</button></div>`}</div></div></section>`;
  }
  function ask() {
    return `<section class="workspace">${header('Ask',{right:'settings'})}<div class="chat-scroll"><div class="content ask-column ${state.asked ? '' : 'ask-intro'}">${state.asked ? `<div class="question">What needs my attention?</div><article class="ask-answer"><p>Check the launch checklist with Maya on Friday, and review Arun’s updated budget before Monday.</p><p>Both came up in <button class="quiet-button" data-action="open-recording">Launch planning ${ic('faArrowUpRight')}</button>.</p></article>` : `<div class="ask-welcome">${mark()}<h1>What’s on your mind?</h1></div><p>Ask across your recordings.</p><div class="ask-suggestions"><button data-action="ask-suggestion">What needs my attention? ${ic('faArrowUpRight')}</button><button data-action="ask-suggestion">What did we decide this week? ${ic('faArrowUpRight')}</button></div>`}</div></div><div class="composer-region"><form class="composer" id="ask-form"><textarea rows="1" id="ask-message" maxlength="2000" aria-label="Ask anything" placeholder="Ask anything…">${esc(state.askDraft)}</textarea><div class="composer-actions"><span class="composer-scope">${ic('faLayerGroup')}Your recordings</span><button class="send" type="submit" aria-label="Send message" ${state.askDraft.trim()?'':'disabled'}>${ic('faPaperPlane')}</button></div></form></div></section>`;
  }
  function devices() {
    return `<section class="workspace">${header('Devices')}<div class="chat-scroll"><div class="content"><div class="settings-row">${ic('faHeadphones')}<div><b>Plaud Note Pro</b><p>Connected · 82%</p></div>${ic('faCircleCheck')}</div><p class="list-caption">Illustrative connection state. This preview does not connect to a device.</p></div></div></section>`;
  }
  function editor() {
    const keyboard = state.mode === 'keyboard';
    const category = state.editorKind === 'category', noun = category ? 'category' : 'skill';
    return `<div class="edit-shade ${keyboard?'keyboard-open':''}"><section class="skill-editor" role="dialog" aria-modal="true" aria-labelledby="editor-heading"><form id="skill-form"><div class="edit-head"><h2 id="editor-heading">${state.editing === 'new'?'New':'Edit'} ${noun}</h2>${iconButton('faXmark',`Close ${noun} editor`,'close-editor')}</div><label class="edit-label" for="skill-name">Name</label><input id="skill-name" class="edit-input" maxlength="60" autocomplete="off" value="${esc(state.draft.name)}" placeholder="${category?'e.g. Learning':'e.g. Decisions & next steps'}" required><label class="edit-label" for="skill-instructions">${category?'Description':'Instructions'}</label><textarea id="skill-instructions" class="edit-instructions" maxlength="2000" placeholder="${category?'Describe which conversations belong here and what to exclude…':'Describe what you want from each recording…'}" required>${esc(state.draft.instructions)}</textarea><p class="edit-help">${category?'AI uses this description to match new transcripts. Existing categories stay unchanged.':'Applies to future recordings. Existing results stay unchanged.'}</p><div class="edit-footer">${keyboard?`<button type="button" class="quiet-button" data-action="hide-keyboard">Done typing</button>`:''}<button class="save-skill" type="submit" ${!state.draft.name.trim()||!state.draft.instructions.trim()?'disabled':''}>${ic('faCircleCheck')}Save ${noun}</button></div></form></section></div>${keyboard?illustrativeKeyboard():''}`;
  }
  function illustrativeKeyboard() {
    return `<div class="editor-keyboard"><div class="kbd" aria-label="Illustrative keyboard"><div class="prediction"><span>decisions</span><span>owners</span><span>deadlines</span></div>${['qwertyuiop','asdfghjkl','zxcvbnm'].map(row=>`<div class="keys-row">${[...row].map(key=>`<button class="key" data-key="${key}" tabindex="-1">${key}</button>`).join('')}</div>`).join('')}<div class="keys-row"><span class="key wide">123</span><button class="key space" data-key=" ">space</button><button class="key wide" data-action="hide-keyboard">done</button></div></div></div>`;
  }
  function controls() {
    $('#state-controls').innerHTML = views.map(([id,title])=>`<button data-view="${id}" aria-current="${state.mode === id ? 'page' : 'false'}">${title}${state.mode === id ? ic('faArrowRight') : ''}</button>`).join('');
    $('#palettes').innerHTML = palettes.map(([id,title,colors])=>`<button class="palette" data-theme="${id}" aria-pressed="${state.theme===id}"><span class="swatch" style="background:linear-gradient(180deg,${colors.join(',')})"></span>${title}${state.theme===id?ic('faCircleCheck'):''}</button>`).join('');
    $$('[data-size]').filter(e=>e.tagName==='BUTTON').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.size===state.size)));
  }
  function fit() {
    const width=state.size==='tablet'?1100:390, height=state.size==='tablet'?820:780;
    const stage=$('#stage'), styles=getComputedStyle(stage);
    const room=stage.clientWidth-parseFloat(styles.paddingLeft)-parseFloat(styles.paddingRight);
    const scale=Math.min(1,room/width,(window.innerWidth<650?780:Math.max(540,innerHeight-143))/height);
    const device=$('#device');device.style.transform=`scale(${scale})`;
    $('#frame-shell').style.width=width*scale+'px';$('#frame-shell').style.height=height*scale+'px';
  }
  function render({preserve=false}={}) {
    const top=preserve?$('.chat-scroll')?.scrollTop??0:0;
    controls();
    $('#device').dataset.size=state.size;
    const app=$('#app');app.dataset.theme=state.theme;
    const page={recording,library,settings,skills:skillSettings,categories:categorySettings,ask,devices}[state.page]();
    app.innerHTML=`${statusbar()}<div class="app-body">${nav(true)}${page}</div>${nav()}<div class="home-indicator" aria-hidden="true"></div>${state.editing?editor():''}${state.notice?`<div class="notice" role="status">${esc(state.notice)}</div>`:''}`;
    const scroll=$('.chat-scroll');if(scroll)scroll.scrollTop=top;
    if(state.editing){$('.app-body').inert=true;$('.bottomnav').inert=true;}
    $('#stage-caption').textContent=`${state.size==='tablet'?'iPad':'iPhone'} · ${palettes.find(p=>p[0]===state.theme)[1]} · Design preview only`;
    fit(); updateCollapsed();
    const p=new URLSearchParams(location.search);p.set('state',state.mode);p.set('theme',state.theme);p.set('size',state.size);history.replaceState(null,'',`${location.pathname}?${p}`);
  }
  function updateCollapsed(){const header=$('.recording-workspace .topbar');if(header)header.classList.toggle('collapsed',($('#record-scroll')?.scrollTop??0)>65);}
  function notify(message){state.notice=message;render({preserve:true});clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>{state.notice='';$('.notice')?.remove()},2500);}
  function openEditor(id,kind='skill') {
    state.editorKind=kind;
    state.editing=id;state.draft=id==='new'?{name:'',instructions:''}:{...(kind==='category'?categories:skills).find(s=>s.id===id)};
    render({preserve:true});$('#skill-name').focus({preventScroll:true});
  }
  function selectView(id) {
    clearTimeout(retryTimer);state.editorKind='skill';state.mode=id;state.editing=null;state.emptySkills=false;state.source=null;state.tab='summary';state.status='ready';state.notice='';
    state.page=['processing','failed'].includes(id)?'recording':['editor','keyboard','no-skills'].includes(id)?'skills':id;
    if(id==='processing')state.status='pending';
    if(id==='failed'){state.status='failed';state.expanded=new Set(['followup']);}
    else state.expanded=new Set(['decisions']);
    if(id==='no-skills')state.emptySkills=true;
    if(['editor','keyboard'].includes(id)){state.editing=skills[0].id;state.draft={...skills[0]};}
    if(id==='skills')state.skillsOrigin='settings';
    if(id==='settings')state.returnPage='library';
    render();
    if(state.editing){(id==='keyboard'?$('#skill-instructions'):$('#skill-name')).focus({preventScroll:true});}
  }
  function navigate(page){state.mode=page;state.page=page;state.editing=null;state.source=null;state.notice='';state.status='ready';if(page==='recording')state.tab='summary';render();}
  document.addEventListener('click',event=>{
    const button=event.target.closest('button');if(!button||button.disabled)return;
    if(button.dataset.action && button.closest('form'))event.preventDefault();
    if(button.dataset.view)return selectView(button.dataset.view);
    if(button.dataset.theme){state.theme=button.dataset.theme;return render({preserve:true});}
    if(button.dataset.size){state.size=button.dataset.size;return render({preserve:true});}
    if(button.dataset.nav){if(button.dataset.nav==='settings')state.returnPage=state.page;return navigate(button.dataset.nav);}
    if(button.dataset.expand){const id=button.dataset.expand;state.expanded.has(id)?state.expanded.delete(id):state.expanded.add(id);render({preserve:true});return;}
    if(button.dataset.recordTab){state.tab=button.dataset.recordTab;state.source=null;render();return;}
    if(button.dataset.source){state.source=button.dataset.source;state.tab='transcript';state.page='recording';render();const passage=$(`#passage-${state.source}`);passage?.scrollIntoView({block:'center',behavior:'smooth'});passage?.focus({preventScroll:true});return;}
    if(button.dataset.categoryFilter){state.categoryFilter=button.dataset.categoryFilter;render();$(`[data-category-filter="${state.categoryFilter}"]`)?.scrollIntoView({block:'nearest',inline:'nearest'});return;}
    if(button.dataset.editCategory)return openEditor(button.dataset.editCategory,'category');
    if(button.dataset.editSkill)return openEditor(button.dataset.editSkill);
    if(button.dataset.toggleSkill){const skill=skills.find(s=>s.id===button.dataset.toggleSkill);skill.enabled=!skill.enabled;render({preserve:true});$(`[data-toggle-skill="${skill.id}"]`).focus({preventScroll:true});return;}
    if(button.dataset.key){state.draft.instructions+=button.dataset.key;$('#skill-instructions').value=state.draft.instructions;return;}
    const action=button.dataset.action;
    if(action==='settings'){state.returnPage=state.page;return navigate('settings');}
    if(action?.startsWith('back-'))return navigate(action.slice(5));
    if(action==='manage-skills'){state.skillsOrigin=state.page;state.mode='skills';state.page='skills';return render();}
    if(action==='manage-categories')return navigate('categories');
    if(action==='new-category')return openEditor('new','category');
    if(action==='new-skill')return openEditor('new');
    if(action==='close-editor'){state.editing=null;state.mode=state.editorKind==='category'?'categories':'skills';render({preserve:true});return;}
    if(action==='hide-keyboard'){state.mode='editor';render({preserve:true});return;}
    if(action==='open-recording'){state.tab='summary';state.expanded=new Set(['decisions']);return navigate('recording');}
    if(action==='return-result'){state.tab='summary';state.source=null;state.expanded.add('decisions');return render();}
    if(action==='play'){state.playing=!state.playing;return notify('Playback appearance only · no audio');}
    if(action==='speed')return notify('Playback speed control · design only');
    if(action==='palette'){state.theme=palettes[(palettes.findIndex(p=>p[0]===state.theme)+1)%palettes.length][0];return render({preserve:true});}
    if(action==='retry-result'){state.status='pending';render({preserve:true});retryTimer=setTimeout(()=>{state.status='ready';notify('Sample result restored · no AI request')},1000);return;}
    if(action==='copy-followup'){navigator.clipboard?.writeText('Hi Maya and Arun,\n\nWe’re keeping Monday’s launch review. Please share the checklist by Friday and the revised budget tomorrow so we can review both beforehand.\n\nThanks, everyone.').then(()=>notify('Sample draft copied')).catch(()=>notify('Copy is unavailable in this browser'));return;}
    if(action==='ask-suggestion'){state.askDraft=button.textContent.trim();render();$('#ask-message')?.focus();return;}
    if(action==='new-chat'){state.asked=false;state.askDraft='';return navigate('ask');}
    if(action==='recording-options')return notify('Recording actions stay here · not part of this revision');
    if(action==='other-recording')return notify('Open Launch planning to review the proposed result design');
    if(action==='language')return notify('Transcription language is unchanged in this proposal');
    if(action==='notifications')return notify('Notifications open the recording’s skill result');
  });
  document.addEventListener('input',event=>{
    if(event.target.id==='skill-name'){state.draft.name=event.target.value;event.target.setCustomValidity('');}
    if(event.target.id==='skill-instructions')state.draft.instructions=event.target.value;
    if(['skill-name','skill-instructions'].includes(event.target.id))$('.save-skill').disabled=!state.draft.name.trim()||!state.draft.instructions.trim();
    if(event.target.id==='ask-message'){state.askDraft=event.target.value;$('.send').disabled=!state.askDraft.trim();}
  });
  document.addEventListener('submit',event=>{
    if(event.target.id==='skill-form'){
      event.preventDefault();if(!state.draft.name.trim()||!state.draft.instructions.trim())return;
      if(state.editorKind==='category'){
        const name=state.draft.name.trim();
        if(categories.some(c=>c.id!==state.editing&&c.name.toLowerCase()===name.toLowerCase())||name.toLowerCase()==='all'){const input=$('#skill-name');input.setCustomValidity('Use a unique category name.');input.reportValidity();return;}
        if(state.editing==='new')categories.push({id:`category-${Date.now()}`,name,instructions:state.draft.instructions.trim(),icon:'faLayerGroup'});
        else Object.assign(categories.find(c=>c.id===state.editing),{name,instructions:state.draft.instructions.trim()});
        state.editing=null;state.mode='categories';notify('Category saved in this preview only');return;
      }
      if(state.editing==='new'){skills.push({id:`skill-${Date.now()}`,name:state.draft.name.trim(),instructions:state.draft.instructions.trim(),icon:'faBolt',enabled:true});state.emptySkills=false;}
      else Object.assign(skills.find(s=>s.id===state.editing),{name:state.draft.name.trim(),instructions:state.draft.instructions.trim()});
      state.editing=null;state.mode='skills';notify('Saved in this preview only');
    }
    if(event.target.id==='ask-form'){event.preventDefault();if(!state.askDraft.trim())return;state.asked=true;state.askDraft='';notify('Sample response · no AI request');}
  });
  document.addEventListener('keydown',event=>{
    if(!state.editing)return;
    if(event.key==='Escape'){state.editing=null;state.mode=state.editorKind==='category'?'categories':'skills';render({preserve:true});}
    if(event.key==='Tab'){
      const elements=$$('.skill-editor button:not(:disabled),.skill-editor input,.skill-editor textarea');const first=elements[0],last=elements.at(-1);
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
    }
  });
  document.addEventListener('scroll',updateCollapsed,true);
  window.addEventListener('resize',fit);
  selectView(state.mode);
})();
