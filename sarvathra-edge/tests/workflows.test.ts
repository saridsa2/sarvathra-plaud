import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { type Env } from '../src/index.ts';
import { Workflows, validateInput } from '../src/workflows/engine.ts';
import { Connections } from '../src/workflows/connections.ts';
import { validateWorkflow } from '../src/workflows/registry.ts';
const id = (n: number) => `${String(n).padStart(8,'0')}-1111-4111-8111-111111111111`;
const definition = { id: id(1), name: 'Follow-up', revision: 0, steps: [
  { id: id(2), operation: 'ai.generate', version: 1, config: { instructions: 'Extract next steps.' } },
  { id: id(3), operation: 'notion.create-page', version: 1, config: { parentPage: id(9), title: '' } },
] };
const input = { recordingID: 'one', title: 'Planning', duration: 30, startedAt: '2026-12-05T09:00:00Z', excerpts: false, segments: [{ id: 5, start: 10, text: 'Maya will review on Friday.', recording_id: 'one', title: 'Planning' }] };
function setup() {
  const data = new Map<string,any>(); let alarm = 0;
  const storage: any = { async get(k: string) { return structuredClone(data.get(k)); }, async put(k: string,v: any) { data.set(k,structuredClone(v)); }, async delete(k: string) { return data.delete(k); }, async list({prefix}: any) { return new Map([...data].filter(([k])=>k.startsWith(prefix)).map(([k,v])=>[k,structuredClone(v)])); }, async setAlarm(n:number) { alarm=n; }, async deleteAlarm(){alarm=0;}, async transaction(f:any) { return f(storage); } };
  const state = { storage } as DurableObjectState;
  const env = { CLIENT_TOKEN: 'x'.repeat(40), CONNECTOR_ENCRYPTION_KEY: btoa('a'.repeat(32)), GOOGLE_CLIENT_ID: 'google-client', GOOGLE_CLIENT_SECRET: 'google-secret', NOTION_CLIENT_ID: 'notion-client', NOTION_CLIENT_SECRET: 'notion-secret', PUBLIC_ORIGIN: 'https://edge.test' } as Env;
  let object = new Workflows(state,env); let posts = 0, writes = 0; let generation: any = null; let writeFails = false;
  env.ASK_JOBS = { idFromName:()=> 'private', get:()=> ({ fetch: async (req:Request) => {
    if(req.method === 'POST') { const p:any=await req.json(); posts++; generation = { request_id:p.request_id, phase:'complete', result:{ answer:'Maya reviews Friday.', sources:[{ recording_id:'one', title:'Planning', segment_id:5, start:10, quote:'Maya will review on Friday.' }] } }; return Response.json({request_id:p.request_id,phase:'queued'}); }
    return Response.json(generation);
  } }) } as any;
  function adapters() { (object as any).connections = { check: async()=>{}, statuses: async()=>[{id:'notion',status:'connected'}], createPage: async()=>{writes++; if(writeFails) throw new Error('lost response'); return {pageID:id(9),url:'https://www.notion.so/'+id(9).replaceAll('-',''),text:'Maya reviews Friday.'};} }; }
  adapters();
  env.WORKFLOWS = { idFromName:()=> 'private', get:()=>object } as any;
  const request = (path:string,body?:any,auth=true) => worker.fetch(new Request('https://edge.test'+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',Authorization:auth?`Bearer ${env.CLIENT_TOKEN}`:'wrong'},body:body===undefined?undefined:JSON.stringify(body)}),env);
  return {data,storage,env,state,object,request,posts:()=>posts,writes:()=>writes, failWrites(){writeFails=true;}, restart(){object=new Workflows(state,env);adapters();return object;},alarm:()=>alarm, corrupt(){generation.result.sources[0].quote='invented';} };
}
async function start(h: ReturnType<typeof setup>) { const saved:any=await(await h.request('/v1/workflows',definition)).json(); assert.equal(saved.revision,1); const payload={id:id(4),workflowID:id(1),revision:1,input}; assert.equal((await h.request('/v1/workflows/runs',payload)).status,202); return payload; }
test('registry validates ordering, versions, required fields and source bounds',()=>{
 assert.equal(validateWorkflow(definition).steps.length,2);
 assert.throws(()=>validateWorkflow({...definition,steps:[...definition.steps].reverse()}));
 assert.throws(()=>validateWorkflow({...definition,steps:[{...definition.steps[0],version:2}]}));
 assert.throws(()=>validateWorkflow({...definition,steps:[{...definition.steps[0],config:{instructions:'ok',url:'https://evil'}}]}));
 assert.throws(()=>validateInput({...input,segments:[...input.segments,...input.segments]}));
 assert.throws(()=>validateInput({...input,segments:[{...input.segments[0],start:900}]}));
});
test('later generation receives previous step output separately from transcript evidence',async()=>{
 const h=setup(), submitted:any[]=[];
 h.env.ASK_JOBS={idFromName:()=> 'private',get:()=>({fetch:async(req:Request)=>{
   if(req.method==='POST') { submitted.push(await req.json()); return Response.json({phase:'queued'}); }
   return Response.json({phase:'complete',result:{answer:'Maya reviews Friday.',sources:[{recording_id:'one',title:'Planning',segment_id:5,start:10,quote:'Maya will review on Friday.'}]}});
 }})} as any;
 await h.request('/v1/workflows',{...definition,steps:[definition.steps[0],{...definition.steps[0],id:id(6),config:{instructions:'Shorten the previous result.'}}]});
 await h.request('/v1/workflows/runs',{id:id(4),workflowID:id(1),revision:1,input});
 await h.object.alarm();await h.object.alarm();await h.object.alarm();await h.object.alarm();
 assert.equal(submitted.length,2);assert.equal(submitted[0].workflow_context,undefined);
 assert.match(submitted[1].workflow_context,/Maya reviews Friday/);
 assert.deepEqual(submitted[1].segments,input.segments);assert.deepEqual(submitted[1].history,[]);
 assert.equal((await(await h.request('/v1/workflows/runs/'+id(4))).json()).phase,'complete');
});
test('authentication, optimistic saves, frozen definitions and durable submit identities',async()=>{
 const h=setup(); assert.equal((await h.request('/v1/workflows',undefined,false)).status,401);
 const payload=await start(h); assert.ok(h.alarm());
 assert.equal((await h.request('/v1/workflows',definition)).status,409);
 assert.equal((await h.request('/v1/workflows/runs',payload)).status,200);
 assert.equal((await h.request('/v1/workflows/runs',{...payload,input:{...input,title:'Changed'}})).status,400);
 await h.request('/v1/workflows',{...definition,name:'Updated agent',revision:1});
 const run:any=await(await h.request('/v1/workflows/runs/'+id(4))).json(); assert.equal(run.workflow.name,'Follow-up');
 await h.restart().alarm(); assert.equal(h.posts(),1); await h.restart().alarm(); assert.equal(h.posts(),1);
});
test('publication pauses for exact-preview approval and is not duplicated on restart',async()=>{
 const h=setup(); await start(h); await h.object.alarm(); await h.restart().alarm(); await h.restart().alarm();
 let run:any=await(await h.request('/v1/workflows/runs/'+id(4))).json(); assert.equal(run.phase,'review');assert.equal(h.writes(),0);
 assert.equal((await h.request('/v1/workflows/runs/'+id(4)+'/approve',{stepID:id(3),previewHash:'wrong'})).status,409);
 const approval={stepID:id(3),previewHash:run.steps[1].output.previewHash};
 assert.equal((await h.request('/v1/workflows/runs/'+id(4)+'/approve',approval)).status,200);
 await h.restart().alarm(); await h.restart().alarm(); assert.equal(h.writes(),1);
 run=await(await h.request('/v1/workflows/runs/'+id(4))).json(); assert.equal(run.phase,'complete');
 assert.equal((await h.request('/v1/workflows/runs/'+id(4)+'/approve',approval)).status,409);
});
test('lost write response is uncertain and never blindly repeated',async()=>{
 const h=setup();await start(h);await h.object.alarm();await h.restart().alarm();await h.restart().alarm();
 const run:any=await(await h.request('/v1/workflows/runs/'+id(4))).json();
 await h.request('/v1/workflows/runs/'+id(4)+'/approve',{stepID:id(3),previewHash:run.steps[1].output.previewHash});h.failWrites();
 await h.restart().alarm();await h.restart().alarm();assert.equal(h.writes(),1);
 assert.equal((await(await h.request('/v1/workflows/runs/'+id(4))).json()).phase,'uncertain');
 assert.equal((await h.request('/v1/workflows/runs/'+id(4)+'/retry',{})).status,409);
});
test('tampered evidence cannot pass to a write, and cancellation stops later steps',async()=>{
 const h=setup(); await start(h); await h.object.alarm();h.corrupt();await h.restart().alarm();
 assert.equal((await(await h.request('/v1/workflows/runs/'+id(4))).json()).phase,'failed');assert.equal(h.writes(),0);
 await h.request('/v1/workflows/runs/'+id(4)+'/cancel',{});await h.restart().alarm();assert.equal(h.writes(),0);
});
test('expired results are removed while definitions remain',async()=>{
 const h=setup();await start(h);h.data.get('run:'+id(4)).expires=1;await h.restart().alarm();assert.equal((await h.request('/v1/workflows/runs/'+id(4))).status,404);assert.ok(h.data.has('workflow:'+id(1)));
});
test('OAuth binds provider and one-time state, encrypts secrets, and returns no tokens',async t=>{
 const h=setup(), connections=new Connections(h.storage,h.env);let calls=0;
 const link=await connections.connect('google-calendar');const state=new URL(link.url).searchParams.get('state')!;
 assert.equal(new URL(link.url).searchParams.get('scope'),'https://www.googleapis.com/auth/calendar.events.readonly'); assert.ok(new URL(link.url).searchParams.get('code_challenge'));
 await assert.rejects(()=>connections.callback('notion',new URL('https://edge.test?code=bad&state='+state)));
 t.mock.method(globalThis,'fetch',async(url:any,options:any)=>{calls++;assert.equal(String(url),'https://oauth2.googleapis.com/token');assert.equal(options.redirect,'manual');return Response.json({access_token:'ACCESS-SECRET',refresh_token:'REFRESH-SECRET',expires_in:3600,scope:'https://www.googleapis.com/auth/calendar.events.readonly'});});
 const callback=new URL('https://edge.test?code=valid&state='+state);await connections.callback('google-calendar',callback);
 await assert.rejects(()=>connections.callback('google-calendar',callback));assert.equal(calls,1);
 assert.equal(JSON.stringify([...h.data]).includes('ACCESS-SECRET'),false);assert.equal(JSON.stringify([...h.data]).includes('REFRESH-SECRET'),false);
 const statuses=await connections.statuses();assert.equal(statuses[0].status,'connected');assert.equal(JSON.stringify(statuses).includes('SECRET'),false);
 t.mock.restoreAll();t.mock.method(globalThis,'fetch',async(url:any)=>{assert.equal(String(url),'https://oauth2.googleapis.com/revoke');return new Response(null,{status:200});});
 await connections.disconnect('google-calendar');assert.equal((await connections.statuses())[0].status,'disconnected');
});
test('unconfigured providers expose actual setup state and cannot initiate OAuth',async()=>{
 const h=setup();delete h.env.GOOGLE_CLIENT_ID;const c=new Connections(h.storage,h.env);assert.equal((await c.statuses())[0].status,'not_configured');await assert.rejects(()=>c.connect('google-calendar'));
});

test('archive is reversible and existing runs keep their workflow snapshot',async()=>{
 const h=setup();await start(h);
 assert.equal((await h.request('/v1/workflows/'+id(1)+'/archive',{revision:1})).status,200);
 const listed:any=await(await h.request('/v1/workflows')).json();assert.equal(listed.workflows.length,0);assert.equal(listed.archived.length,1);
 assert.equal((await h.request('/v1/workflows/runs',{id:id(8),workflowID:id(1),revision:2,input})).status,409);
 assert.equal((await h.request('/v1/workflows/'+id(1)+'/restore',{revision:2})).status,200);
 assert.equal((await(await h.request('/v1/workflows')).json()).workflows[0].revision,3);
 assert.equal((await(await h.request('/v1/workflows/runs/'+id(4))).json()).workflow.revision,1);
});

test('skills expose only instructions and never convert multi-step definitions', async () => {
 const h=setup();
 assert.equal((await h.request('/v1/skills', undefined, false)).status,401);
 await h.request('/v1/workflows',definition);
 const single={id:id(20),name:'Decisions',revision:0,instructions:'List decisions.'};
 assert.equal((await h.request('/v1/skills',single)).status,200);
 assert.equal((await h.request('/v1/skills',{...single,id:id(1),revision:1})).status,409);
 assert.equal((await h.request('/v1/skills',{...single,steps:definition.steps})).status,400);
 const body:any=await(await h.request('/v1/skills')).json();
 assert.equal(body.skills.length,1);assert.equal(body.skills[0].instructions,'List decisions.');assert.equal(body.skills[0].steps,undefined);
 assert.equal((await h.request('/v1/skills',{...single,instructions:'Changed'})).status,409);
});
test('completion fans out to every skill once, freezes revisions, and excludes archived and connector workflows', async () => {
 const h=setup();await h.request('/v1/workflows',definition);
 for(let n=20;n<26;n++) await h.request('/v1/skills',{id:id(n),name:`Skill ${n}`,revision:0,instructions:'Find decisions.'});
 await h.request(`/v1/skills/${id(25)}/archive`,{revision:1});
 const event={eventID:id(30),input};
 const response=await h.request('/v1/skills/completions',event);assert.equal(response.status,202);
 const receipt:any=await response.json();assert.equal(receipt.runIDs.length,5);
 await h.request('/v1/skills',{id:id(20),name:'Edited',revision:1,instructions:'New instructions.'});
 const repeated:any=await(await h.request('/v1/skills/completions',event)).json();assert.deepEqual(repeated,receipt);
 const history:any=await(await h.request('/v1/skills/runs')).json();
 assert.equal(history.runs.length,5);assert.ok(history.runs.every((r:any)=>r.phase==='queued' && r.workflow.revision===1));
 await h.restart().alarm();assert.equal(h.posts(),4); // bounded inference concurrency
 for(let n=0;n<4;n++) await h.restart().alarm();
 assert.equal(h.posts(),5);assert.equal(h.writes(),0);
 assert.ok((await(await h.request('/v1/skills/runs')).json()).runs.every((r:any)=>r.phase==='complete'));
 assert.equal((await h.request('/v1/skills/completions',{...event,input:{...input,duration:40}})).status,409);
 // Receipts survive result expiry, preventing delayed events from executing again.
 for(const [key,value] of h.data) if(key.startsWith('run:')) value.expires=1;
 await h.restart().alarm();
 assert.equal((await h.request('/v1/skills/completions',event)).status,200);await h.restart().alarm();assert.equal(h.posts(),5);
});
test('no-agent receipt does not backfill later skills; queued runs can be stopped', async () => {
 const h=setup(), event={eventID:id(30),input};
 assert.deepEqual((await(await h.request('/v1/skills/completions',event)).json()).runIDs,[]);
 await h.request('/v1/skills',{id:id(20),name:'Decisions',revision:0,instructions:'List decisions.'});
 assert.deepEqual((await(await h.request('/v1/skills/completions',event)).json()).runIDs,[]);
 const receipt:any=await(await h.request('/v1/skills/completions',{...event,eventID:id(31)})).json();
 assert.equal((await h.request(`/v1/skills/runs/${receipt.runIDs[0]}/cancel`,{})).status,200);
 await h.restart().alarm();assert.equal(h.posts(),0);
 assert.equal((await h.request('/v1/skills/completions',{...event,input:{...input,segments:[]}})).status,400);
});

test('shared inference backpressure waits without failing or changing the request identity', async () => {
 const h=setup(), requests:string[]=[]; let busy=true;
 h.env.ASK_JOBS={idFromName:()=> 'private',get:()=>({fetch:async(req:Request)=>{
   if(req.method==='POST') { const data:any=await req.json(); requests.push(data.request_id); return busy ? Response.json({error:'busy'},{status:429}) : Response.json({phase:'queued'}); }
   return Response.json({phase:'complete',result:{answer:'Decisions.',sources:[]}});
 }})} as any;
 await h.request('/v1/skills',{id:id(20),name:'Decisions',revision:0,instructions:'List decisions.'});
 const receipt:any=await(await h.request('/v1/skills/completions',{eventID:id(30),input})).json();
 await h.restart().alarm();
 let run:any=await(await h.request(`/v1/skills/runs/${receipt.runIDs[0]}`)).json();assert.equal(run.phase,'running');assert.equal(run.steps[0].phase,'pending');
 busy=false;await h.restart().alarm();await h.restart().alarm();
 assert.equal(requests[0],requests[1]);
 run=await(await h.request(`/v1/skills/runs/${receipt.runIDs[0]}`)).json();assert.equal(run.phase,'complete');
});

test('categories persist with revisions, reject duplicates, and require authentication',async()=>{
 const h=setup();assert.equal((await h.request('/v1/categories',undefined,false)).status,401);
 const initial:any=await(await h.request('/v1/categories')).json();assert.equal(initial.categories.length,4);
 const category={id:'learning',name:'Learning',description:'Courses and study notes, excluding work meetings.',icon:'faLayerGroup',revision:0};
 assert.equal((await h.request('/v1/categories',category)).status,200);
 assert.equal((await h.request('/v1/categories',category)).status,409);
 assert.equal((await h.request('/v1/categories',{...category,id:'duplicate',name:' learning '})).status,409);
 assert.equal((await h.request('/v1/categories',{...category,id:'all'})).status,400);
 h.restart();const saved:any=await(await h.request('/v1/categories')).json();assert.equal(saved.categories.find((c:any)=>c.id==='learning').description,category.description);
});
test('editing disabled skills preserves disabled state and results',async()=>{
 const h=setup(),skill={id:id(1),name:'Notes',instructions:'Summarize',revision:0};
 await h.request('/v1/skills',skill);await h.request('/v1/skills/'+id(1)+'/archive',{revision:1});
 assert.equal((await h.request('/v1/skills',{...skill,revision:2,instructions:'Extract decisions'})).status,200);
 const data:any=await(await h.request('/v1/skills')).json();assert.equal(data.skills.length,0);assert.equal(data.archived[0].instructions,'Extract decisions');
});
