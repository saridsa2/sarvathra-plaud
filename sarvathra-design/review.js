/* Design-only review. Synthetic content; no AI, connector or device requests. */
(() => {
'use strict';
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons=window.REVIEW_ICONS;
const ic=n=>{const i=icons[n];return i?`<svg class="icon" viewBox="0 0 ${i.width} ${i.height}" style="width:${i.width/i.height}em" aria-hidden="true">${i.paths.map(d=>`<path d="${d}"/>`).join('')}</svg>`:''};
const mark=()=>`<span class="brand-mark" aria-hidden="true">${window.REVIEW_BRAND}</span>`;
const button=(name,label,act)=>`<button class="icon-button" aria-label="${label}" title="${label}" data-action="${act}">${ic(name)}</button>`;
const palettes=[['india','India Sunrise',['#72C3F1','#8CD0F1','#BCD9EA','#FEE7C9']],['italy','Italy Midday',['#7084D7','#8291DA','#A59EDC','#FDC192']],['sunlit','Sunlit',['#F0FCDE','#D6FCE3','#A7EECB','#95EDD8']],['reef','Coral Reef',['#48EEFD','#35E7FD','#14C1EF','#15BAF1']]];
const states=[['agents','Agents'],['agent-review','Agent detail'],['agent-empty','No agents'],['conversation','Conversation'],['empty','New chat'],['keyboard','Keyboard open'],['sources','Recording sources'],['error','Try again']];
const params=new URLSearchParams(location.search);
const state={mode:states.some(v=>v[0]===params.get('state'))?params.get('state'):'conversation',theme:palettes.some(v=>v[0]===params.get('theme'))?params.get('theme'):'india',size:params.get('size')==='tablet'?'tablet':'phone',tab:params.get('state')?.startsWith('agent')?'agents':'ask',draft:'',source:0,reader:null,pending:false,extra:[],notice:'',playing:false,chatTop:0};
const sourceData=[
 {title:'Launch planning',date:'Today · 09:30',time:'08:14',who:'Maya',quote:'I’ll finish the launch checklist by Friday. Let’s review it together on Monday before we send it out.'},
 {title:'Budget review',date:'Yesterday · 14:00',time:'12:06',who:'Arun',quote:'I’ll send the revised figures tomorrow. Can you check them against the original estimate before we approve anything?'},
 {title:'Weekly team sync',date:'Wed, 2 Dec · 10:00',time:'06:32',who:'You',quote:'I’ll put together the agenda for next week. Please send me your discussion points by the end of Thursday.'}
];
const query='What should I follow up on this week?';
const navItems=[['library','faLayerGroup','Library'],['agents','faBolt','Agents'],['ask',null,'Ask'],['devices','faLink','Devices'],['settings','faGear','Settings']];
function nav(s,rail=false){return `<nav class="${rail?'rail':'bottomnav'}" aria-label="App navigation">${navItems.map(([id,icon,name])=>`<button class="nav-item" data-nav="${id}" aria-current="${s.tab===id}" aria-label="${name}">${icon?ic(icon):mark()}<span>${name}</span></button>`).join('')}</nav>`}
function status(){return `<div class="statusbar" aria-hidden="true"><span>9:41</span><span class="island"></span><span class="status-symbols"><svg viewBox="0 0 18 12"><path d="M1 8h3v4H1zm4-3h3v7H5zm4-2h3v9H9zm4-3h3v12h-3z"/></svg><svg viewBox="0 0 16 12"><path d="M0 3a12 12 0 0 1 16 0l-2 2a9 9 0 0 0-12 0zm3 4a7 7 0 0 1 10 0l-2 2a4 4 0 0 0-6 0zm3 3a3 3 0 0 1 4 0l-2 2z"/></svg><svg viewBox="0 0 22 12"><rect x="0" y="1" width="18" height="10" rx="2"/><rect x="19" y="4" width="2" height="4" rx="1"/></svg></span></div>`}
const cite=n=>`<button class="citation" data-source="${n}" aria-label="Source ${n+1}: ${sourceData[n].title} at ${sourceData[n].time}">${n+1}</button>`;
function answer(){return `<article class="answer"><div class="answer-lead">Three things to close the loop on.</div><section class="answer-item"><h3>The launch checklist</h3><p>Check in with Maya on Friday, ahead of Monday’s review. ${cite(0)}</p></section><section class="answer-item"><h3>The revised budget</h3><p>Review Arun’s updated figures against the original estimate before approving. ${cite(1)}</p></section><section class="answer-item"><h3>Next week’s agenda</h3><p>Collect the team’s discussion points by Thursday, then put the agenda together. ${cite(2)}</p></section><div class="answer-tools"><button class="source-link" data-action="sources"><span class="source-stack" aria-hidden="true"><i>${ic('faFileLines')}</i><i>${ic('faFileLines')}</i><i>${ic('faFileLines')}</i></span>3 recordings ${ic('faChevronDown')}</button>${button('faCopy','Copy answer','copy')}${button('faArrowRotateLeft','Show retry design','retry-state')}</div></article>`}
function keyboard(){return `<div class="kbd" aria-label="Illustrative keyboard"><div class="prediction"><span>I</span><span>The</span><span>Thanks</span></div>${['qwertyuiop','asdfghjkl','zxcvbnm'].map((r,i)=>`<div class="keys-row">${i===2?'<span class="key wide">⇧</span>':''}${[...r].map(k=>`<button class="key" data-key="${k}" tabindex="-1">${k}</button>`).join('')}${i===2?`<button class="key wide" data-key="backspace" aria-label="Delete character">⌫</button>`:''}</div>`).join('')}<div class="keys-row"><span class="key wide">123</span><button class="key space" data-key=" ">space</button><button class="key wide" data-action="hide-keyboard">done</button></div></div>`}
function composer(s){return `<div class="composer-region"><form class="composer" aria-label="Ask composer"><textarea id="message" aria-label="Message Sarvathra" placeholder="Ask a follow-up…" rows="${s.mode==='keyboard'?2:1}" maxlength="2000">${esc(s.draft)}</textarea><div class="composer-actions"><span class="composer-scope">${ic('faLayerGroup')}Your recordings</span><button class="send" type="submit" aria-label="Send message" ${!s.draft.trim()||s.pending?'disabled':''}>${ic('faPaperPlaneTop')}</button></div></form></div>`}
function sourcePanel(s){return `<div class="source-overlay" role="presentation"><section class="source-sheet" role="dialog" aria-label="Recording sources" ${s.size==='phone'?'aria-modal="true"':''}><div class="handle" aria-hidden="true"></div><div class="sheet-head"><h3>Recording sources</h3>${button('faXmark','Close sources','close-sources')}</div>${sourceData.map((r,i)=>`<button class="source-row" data-recording="${i}" aria-label="Open ${r.title} at ${r.time}"><span class="source-num">${i+1}</span><div class="source-info"><b>${r.title}</b><small>${r.date}</small><span class="source-offset">${ic('faPlay')} ${r.time} in recording</span>${s.source===i?`<p class="source-excerpt">“${r.quote}”</p>`:''}</div>${ic('faArrowUpRight')}</button>`).join('')}</section></div>`}
function chat(s){
 const empty=s.mode==='empty';
 return `<section class="workspace"><header class="topbar"><h2>Ask</h2>${button('faPenToSquare','New chat','new-chat')}</header><div class="chat-scroll"><div class="chat-column ${empty?'empty-chat':''}">${empty?`${mark()}<h1>What’s on<br>your mind?</h1><p>Bring your conversations together.</p><div class="suggestions"><button data-prompt="What should I follow up on this week?">What needs my attention? ${ic('faArrowUpRight')}</button><button data-prompt="What decisions did we make recently?">Connect the dots across meetings ${ic('faArrowUpRight')}</button></div>`:`<div class="question">${query}</div>${s.mode==='error'?`<div class="error-box"><p>Couldn’t get an answer.</p><button data-action="retry">${ic('faArrowRotateLeft')}Try again</button></div>`:answer()}${s.extra.map(v=>`<div class="question">${esc(v)}</div><article class="answer"><p>Start with the launch checklist: confirm it with Maya on Friday, then take it into Monday’s review. ${cite(0)}</p></article>`).join('')}${s.pending?`<div class="pending" role="status">${mark()}Finding the relevant moments…</div>`:''}${!s.extra.length&&!s.pending&&s.mode!=='error'?'<div class="followups"><button class="followup" data-prompt="What is due first?">What is due first?'+ic('faArrowUpRight')+'</button></div>':''}`}</div></div>${composer(s)}</section>`;
}
function reader(s){const r=sourceData[s.reader??0];return `<section class="workspace"><header class="topbar">${button('faChevronLeft','Back to Ask','back-chat')}<h2></h2>${button('faEllipsis','Recording actions','recording-menu')}</header><div class="chat-scroll"><div class="chat-column" style="gap:0"><h1 class="reader-title">${r.title}</h1><div class="reader-meta">${r.date} · 24 min <span class="pill">Work</span></div><div class="reader-tabs"><span>Summary</span><b>Transcript</b><span>Highlights</span></div><div class="passage"><small>07:52 · You</small><p>Let’s make sure everyone has what they need before the review.</p></div><div class="passage active"><small>${r.time} · ${r.who}</small><p>${r.quote}</p></div><div class="passage"><small>08:36 · You</small><p>Great. We’ll use that as the starting point for our next conversation.</p></div></div></div><div class="mini-player"><button data-action="play" aria-label="${s.playing?'Pause':'Play'} preview">${ic(s.playing?'faPause':'faPlay')}</button><div class="track"><hr><div><span>${r.time}</span><span>24:08</span></div></div></div></section>`}
function otherScreen(s){
 if(s.tab==='agents')return window.agentDesign.render(s,ic,button);
 const title=navItems.find(n=>n[0]===s.tab)[2];
 let body='';
 if(s.tab==='library')body=sourceData.map((r,i)=>`<button class="library-row" data-recording="${i}"><b>${r.title}</b><small>${r.date} · 24 min <span class="pill">Work</span></small></button>`).join('');
 if(s.tab==='agents')body=`<div class="settings-row">${ic('faBolt')}<div><b>Weekly review</b><p>Gather decisions and follow-ups.</p></div><small>Draft</small></div><p class="secondary-text" style="margin-top:24px">Saved instructions. Agent execution is outside this design review.</p>`;
 if(s.tab==='devices')body=`<div class="settings-row">${ic('faHeadphones')}<div><b>Plaud Note Pro</b><p>Recorder</p></div><small>Connected</small></div><p class="secondary-text" style="margin-top:24px">Sample device state. No recorder is connected to this preview.</p>`;
 if(s.tab==='settings')body=`<button class="settings-row" data-action="palette">${ic('faSliders')}<div><b>Appearance</b><p>${palettes.find(p=>p[0]===s.theme)[1]}</p></div>${ic('faArrowUpRight')}</button><button class="settings-row" data-action="integrations">${ic('faLink')}<div><b>Integrations</b><p>Google Calendar, Notion</p></div>${ic('faArrowUpRight')}</button>`;
 if(s.tab==='integrations')body='';
 return `<section class="workspace"><header class="topbar"><h2>${title}</h2></header><div class="chat-scroll"><div class="chat-column" style="gap:0">${body}</div></div></section>`;
}
function appHtml(s){const kb=s.mode==='keyboard'&&s.tab==='ask'&&s.reader===null;return `${status()}<div class="app-body">${nav(s,true)}${s.reader!==null?reader(s):s.tab==='ask'?chat(s):otherScreen(s)}${s.mode==='sources'&&s.reader===null?sourcePanel(s):''}</div>${kb?keyboard():nav(s)}<div class="home-indicator" aria-hidden="true"></div>${s.notice?`<div class="notice" role="status">${esc(s.notice)}</div>`:''}`}
function controls(){
 $('#state-controls').innerHTML=states.map(([id,label])=>`<button data-state="${id}" aria-current="${state.mode===id}">${label}${state.mode===id?ic('faArrowRight'):''}</button>`).join('');
 $('#palettes').innerHTML=palettes.map(([id,name,colors])=>`<button class="palette" data-theme="${id}" aria-pressed="${state.theme===id}"><span class="swatch" style="background:linear-gradient(180deg,${colors.join(',')})"></span>${name}${state.theme===id?ic('faCircleCheck'):''}</button>`).join('');
 $$('[data-size]').filter(e=>e.tagName==='BUTTON').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.size===state.size)));
}
function fit(){
 const shell=$('#frame-shell'),device=$('#device');if(!shell||!device)return;
 const width=state.size==='tablet'?1100:390,height=state.size==='tablet'?820:780;
 const stage=$('#stage'),styles=getComputedStyle(stage);const room=stage.clientWidth-parseFloat(styles.paddingLeft)-parseFloat(styles.paddingRight);
 const small=window.innerWidth<650;const roomHeight=small?780:Math.max(540,window.innerHeight-143);
 const scale=Math.min(1,room/width,roomHeight/height);
 device.style.transform=`scale(${scale})`;shell.style.width=width*scale+'px';shell.style.height=height*scale+'px';
}
function render({bottom=false}={}){
 const old=$('.chat-scroll'),top=old?.scrollTop??0;
 controls();
 const notes=$('.design-notes');
 if(!notes.dataset.original)notes.dataset.original=notes.innerHTML;
 notes.innerHTML=state.tab==='agents'?`<div class="section-head">The direction</div><h1>A clear purpose.<br>A visible outcome.</h1><p>Each agent shows its purpose, actions, and latest run. Its workflow opens in a dedicated view.</p><div class="note-rule"></div><ol><li><span>01</span><div><b>Recognizable agents</b><p>Compact cards with Font Awesome icons and a short instruction preview.</p></div></li><li><span>02</span><div><b>Visible actions</b><p>See the workflow and review a proposed change before sending it.</p></div></li><li><span>03</span><div><b>Your palette</b><p>Soft gradients drawn from the active theme. Compact cards on phones. Tap an agent to open its workflow across the iPad canvas.</p></div></li></ol><div class="references"><span class="section-head">Reference</span><a href="https://www.affectui.com/screens/agents" target="_blank" rel="noreferrer">affectUI · Agents ↗</a><a href="https://www.affectui.com/screens/agent-skills" target="_blank" rel="noreferrer">affectUI · Skills ↗</a><a href="https://www.affectui.com/screens/workflow-builder" target="_blank" rel="noreferrer">affectUI · Workflow Builder ↗</a><a href="https://www.affectui.com/components/chat-composer" target="_blank" rel="noreferrer">affectUI · Chat Composer ↗</a></div>`:notes.dataset.original;
 $('#device').dataset.size=state.size;const app=$('#app');app.dataset.theme=state.theme;app.className='app'+(state.mode==='keyboard'&&state.reader===null?' keyboard-state':'');app.innerHTML=appHtml(state);
 const scroll=$('.chat-scroll');if(scroll)scroll.scrollTop=bottom?scroll.scrollHeight:top;
 $('#stage-caption').textContent=`${state.size==='tablet'?'iPad · responsive reading column':'Phone · 390 × 780'} / ${palettes.find(p=>p[0]===state.theme)[1]} / ${states.find(p=>p[0]===state.mode)[1]}`;
 const ta=$('#message');if(ta)ta.style.height=Math.min(104,Math.max(32,ta.scrollHeight))+'px';
 fit();
 if(state.mode==='sources'&&state.size==='phone'){
   $('.workspace').inert=true;$('.bottomnav').inert=true;
   $('.source-sheet button').focus({preventScroll:true});
 }
}
let timer,noticeTimer;
function notify(text){state.notice=text;render();clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>{state.notice='';$('.notice')?.remove()},2300)}
function mode(id){clearTimeout(timer);state.pending=false;state.mode=id;state.tab=id.startsWith('agent')?'agents':'ask';state.reader=null;state.extra=[];state.draft=id==='keyboard'?'Can you turn those into a short checklist?':'';render({bottom:id==='keyboard'})}
function submit(){if(!state.draft.trim()||state.pending)return;const draft=state.draft.trim();state.draft='';state.mode='conversation';state.extra.push(draft);state.pending=true;render({bottom:true});timer=setTimeout(()=>{state.pending=false;render({bottom:true});notify('Sample response · no AI request was made')},850)}
document.addEventListener('click',e=>{
 const b=e.target.closest('button,[data-agent]');if(!b||b.disabled)return;
 if(window.agentDesign.handle(b,state,render,notify))return;
 if(b.dataset.state)return mode(b.dataset.state);
 if(b.dataset.theme){state.theme=b.dataset.theme;render();return}
 if(b.dataset.size){state.size=b.dataset.size;render();return}
 if(b.dataset.nav){state.tab=b.dataset.nav;state.reader=null;state.mode=state.mode==='sources'?'conversation':state.mode;render();return}
 if(b.dataset.prompt){state.draft=b.dataset.prompt;state.mode=state.mode==='empty'?'empty':'conversation';render();$('#message')?.focus();return}
 if(b.dataset.source!==undefined){state.source=+b.dataset.source;state.mode='sources';render();return}
 if(b.dataset.recording!==undefined){state.chatTop=$('.chat-scroll')?.scrollTop??0;state.reader=+b.dataset.recording;state.mode='conversation';render();$('.chat-scroll').scrollTop=0;return}
 if(b.dataset.key){const ta=$('#message');state.draft=b.dataset.key==='backspace'?state.draft.slice(0,-1):state.draft+b.dataset.key;if(ta){ta.value=state.draft;ta.style.height=Math.min(104,Math.max(32,ta.scrollHeight))+'px';$('.send').disabled=!state.draft.trim()}return}
 const a=b.dataset.action;
 if(a==='new-chat')return mode('empty');
 if(a==='sources'){state.mode='sources';state.source=0;render()}
 if(a==='close-sources'){state.mode='conversation';render();$('.source-link')?.focus({preventScroll:true})}
 if(a==='back-chat'){state.reader=null;state.tab='ask';render();$('.chat-scroll').scrollTop=state.chatTop}
 if(a==='hide-keyboard'){state.mode='conversation';render()}
 if(a==='retry-state')mode('error');
 if(a==='retry'){state.mode='conversation';render();notify('Showing the recovered answer · preview')}
 if(a==='copy'){const text='Three things to close the loop on.\n\nThe launch checklist: Check in with Maya on Friday, ahead of Monday’s review.\n\nThe revised budget: Review Arun’s updated figures against the original estimate before approving.\n\nNext week’s agenda: Collect discussion points by Thursday.';navigator.clipboard?.writeText(text).then(()=>notify('Answer copied')).catch(()=>notify('Copy is unavailable in this browser'))}
 if(a==='palette'){state.theme=palettes[(palettes.findIndex(p=>p[0]===state.theme)+1)%palettes.length][0];render()}
 if(a==='integrations')notify('Calendar and Notion connections are managed on the backend.');
 if(a==='play'){state.playing=!state.playing;render();notify('Playback appearance only · no audio')}
 if(a==='recording-menu')notify('This review focuses on Ask and recording sources.');
});
document.addEventListener('input',e=>{window.agentDesign.input(e);if(e.target.id!=='message')return;state.draft=e.target.value;e.target.style.height='32px';e.target.style.height=Math.min(104,e.target.scrollHeight)+'px';$('.send').disabled=!state.draft.trim()||state.pending});
document.addEventListener('submit',e=>{if(window.agentDesign.submit(e,state,render,notify))return;if(!e.target.matches('.composer'))return;e.preventDefault();submit()});
document.addEventListener('keydown',e=>{window.agentDesign.key(e,state,render);if(e.key==='Escape'&&state.mode==='sources'){state.mode='conversation';render();$('.source-link')?.focus({preventScroll:true})}if((e.metaKey||e.ctrlKey)&&e.key==='Enter'&&e.target.id==='message'){e.preventDefault();submit()}if(e.key==='Tab'&&state.mode==='sources'&&state.size==='phone'){const list=$$('.source-sheet button');const first=list[0],last=list.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}});
function board(){document.body.classList.add('board-page');$('#stage').innerHTML=`<div class="board-head"><div><h1>One conversation. Every state.</h1><p class="board-caption">India Sunrise · Geist · Phone / design-only specimens</p></div><a href="./">Interactive preview ↗</a></div><div class="board-stage">${states.map(([id,label])=>{const s={...state,mode:id,tab:id.startsWith('agent')?'agents':'ask',draft:id==='keyboard'?'Can you turn those into a short checklist?':'',size:'phone'};return `<figure><div class="board-col"><div class="device" data-size="phone"><div class="app ${id==='keyboard'?'keyboard-state':''}" data-theme="${state.theme}" inert>${appHtml(s)}</div></div></div><figcaption>${label}</figcaption></figure>`}).join('')}</div>`;fitBoard()}
function fitBoard(){$$('.board-col').forEach(col=>{const d=$('.device',col),scale=Math.min(1,col.clientWidth/390);d.style.transform=`scale(${scale})`;col.style.height=780*scale+'px';if($('.chat-scroll',col)&&$('.keyboard-state',col))$('.chat-scroll',col).scrollTop=100})}
window.addEventListener('resize',()=>params.get('view')==='board'?fitBoard():fit());
if(params.get('view')==='board')board();else render();
})();
