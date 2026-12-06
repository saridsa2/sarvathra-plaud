import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { type Env } from '../src/index.ts';
import { AskJobs } from '../src/askJobs.ts';
import { sendPush } from '../src/push.ts';
const id = 'aa111111-1111-4111-8111-111111111111';
const deviceID = 'bb111111-1111-4111-8111-111111111111';
const payload = { request_id: id, question: 'When?', segments: [{ id: 0, recording_id: 'one', title: 'Launch', start: 0, text: 'Friday.' }], device_id: deviceID };
const result = { request_id: id, answer: 'Friday.', sources: [] };
function setup() {
  const records = new Map<string, any>(); let alarm: number | null = null;
  const storage: any = {
    async get(k: string) { return structuredClone(records.get(k)); },
    async put(k: string, v: any) { records.set(k, structuredClone(v)); },
    async delete(k: string) { records.delete(k); },
    async list({ prefix }: any) { return new Map([...records].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k, structuredClone(v)])); },
    async setAlarm(v: number) { alarm = v; }, async deleteAlarm() { alarm = null; },
    async transaction(fn: any) { return fn(storage); },
  };
  const state = { storage } as DurableObjectState;
  const env = { CLIENT_TOKEN: 'x'.repeat(40), INFERENCE_ORIGIN: 'https://test.modal.run', INFERENCE_TOKEN: 'private' } as Env;
  let object = new AskJobs(state, env);
  env.ASK_JOBS = { idFromName: () => 'private', get: () => object } as any;
  const request = (path = '/jobs', data?: any, auth = true) => worker.fetch(new Request('https://edge.test/v1/ask' + path, {
    method: data ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Authorization: auth ? `Bearer ${env.CLIENT_TOKEN}` : 'wrong' }, body: data ? JSON.stringify(data) : undefined,
  }), env);
  return { env, state, records, request, object, alarm: () => alarm, restart() { object = new AskJobs(state, env); return object; } };
}
test('acceptance is durable before inference; lost acknowledgement and object restart do not duplicate jobs', async t => {
  const h = setup(); let starts = 0;
  t.mock.method(globalThis, 'fetch', async (_url: any, options: any) => {
    if (options.method === 'POST') { starts++; return Response.json({ ticket: 'secret-ticket' }, { status: 202 }); }
    return Response.json(result);
  });
  assert.equal((await h.request('/jobs', payload, false)).status, 401);
  assert.equal(h.records.size, 0);
  assert.equal((await h.request('/jobs', payload)).status, 202);
  assert.ok(h.alarm()); assert.equal(starts, 0);
  assert.equal((await h.request('/jobs', payload)).status, 200);
  assert.equal((await h.request('/jobs', { ...payload, question: 'Other' })).status, 409);
  await h.restart().alarm(); assert.equal(starts, 1);
  const pending = await (await h.request('/jobs/' + id)).json();
  assert.equal(pending.phase, 'running'); assert.equal(JSON.stringify(pending).includes('secret-ticket'), false);
  await h.restart().alarm();
  assert.deepEqual((await (await h.request('/jobs/' + id)).json()).result, result);
  await h.restart().alarm(); assert.equal(starts, 1);
  assert.equal(h.records.get('job:' + id).payload, undefined);
  assert.equal(h.records.get('job:' + id).ticket, undefined);
});
test('uncertain submission is failed rather than spawning twice, and retention cleans stored answers', async t => {
  const h = setup(); let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => { calls++; throw new Error('lost response'); });
  await h.request('/jobs', payload); await h.object.alarm(); await h.restart().alarm();
  assert.equal(calls, 1);
  assert.equal((await (await h.request('/jobs/' + id)).json()).phase, 'failed');
  h.records.get('job:' + id).expires = 1;
  assert.equal((await h.request('/jobs/' + id)).status, 404);
  await h.object.alarm(); assert.equal(h.records.has('job:' + id), false); assert.equal(h.alarm(), null);
});
test('missing push configuration cannot discard a completed answer; device opt-out removes token', async t => {
  const h = setup();
  await h.request('/devices', { device_id: deviceID, token: 'a'.repeat(64) });
  t.mock.method(globalThis, 'fetch', async () => Response.json(result));
  await h.request('/jobs', payload); await h.object.alarm();
  const saved = await (await h.request('/jobs/' + id)).json();
  assert.equal(saved.phase, 'complete'); assert.equal(saved.notification, 'skipped');
  await h.request('/devices', { device_id: deviceID, token: null });
  assert.equal(h.records.has('device:' + deviceID), false);
});
test('external redirect never receives service credentials', async t => {
  const h = setup(); let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => { calls++; return new Response(null, { status: 303, headers: { location: 'https://evil.test/' } }); });
  await h.request('/jobs', payload); await h.object.alarm();
  assert.equal(calls, 1); assert.equal(h.records.get('job:' + id).phase, 'failed');
});
test('APNs uses a valid ES256 token, correct topic/environment, and generic content', async t => {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const key = await crypto.subtle.exportKey('pkcs8', pair.privateKey);
  const env = { APNS_PRIVATE_KEY: `-----BEGIN PRIVATE KEY-----\n${Buffer.from(key).toString('base64')}\n-----END PRIVATE KEY-----`, APNS_KEY_ID: 'TEST123', APNS_TEAM_ID: 'TEAM123', APNS_TOPIC: 'dev.sarvathra.mobile', APNS_ENVIRONMENT: 'sandbox' as const };
  t.mock.method(globalThis, 'fetch', async (url: any, options: any) => {
    assert.equal(new URL(url).host, 'api.sandbox.push.apple.com');
    const token = options.headers.authorization.slice(7).split('.');
    assert.deepEqual(JSON.parse(Buffer.from(token[0], 'base64url').toString()), { alg: 'ES256', kid: 'TEST123' });
    assert.equal(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, Buffer.from(token[2], 'base64url'), new TextEncoder().encode(token.slice(0, 2).join('.'))), true);
    assert.equal(options.headers['apns-topic'], env.APNS_TOPIC);
    assert.equal(options.headers['apns-push-type'], 'alert');
    const body = JSON.parse(options.body);
    assert.equal(body.aps.alert.body, 'Your answer is ready.'); assert.equal(body.job_id, id);
    return new Response(null, { status: 200 });
  });
  assert.equal(await sendPush(env, 'a'.repeat(64), id, false), 'sent');
  t.mock.restoreAll();
  t.mock.method(globalThis, 'fetch', async () => Response.json({ reason: 'Unregistered' }, { status: 410 }));
  assert.equal(await sendPush(env, 'a'.repeat(64), id, false), 'invalid');
});

test('local inference waits through Mac downtime and retries lost acknowledgements with the same request ID', async t => {
  const h = setup(); h.env.INFERENCE_PROVIDER = 'mac';
  let payloads: string[] = [];
  t.mock.method(globalThis, 'fetch', async (_url: any, options: any) => {
    payloads.push(options.body); throw new Error('Mac offline');
  });
  await h.request('/jobs', payload); await h.object.alarm();
  assert.equal(h.records.get('job:' + id).phase, 'queued');
  h.records.get('job:' + id).phase = 'starting'; // interrupted object after committing submission
  await h.restart().alarm();
  assert.equal(payloads.length, 2); assert.equal(payloads[0], payloads[1]);
  t.mock.restoreAll();
  t.mock.method(globalThis, 'fetch', async () => Response.json({ ticket: 'local-ticket' }, { status: 202 }));
  await h.object.alarm();
  assert.equal(h.records.get('job:' + id).phase, 'running');
  t.mock.restoreAll();
  t.mock.method(globalThis, 'fetch', async () => Response.json({ terminal: true, code: 'generation_failed' }, { status: 422 }));
  await h.object.alarm();
  assert.equal(h.records.get('job:' + id).phase, 'failed');
});

test('a completed but invalid answer fails immediately rather than polling until timeout', async t => {
  const h = setup(); h.env.INFERENCE_PROVIDER = 'mac';
  t.mock.method(globalThis, 'fetch', async () => Response.json({ ticket: 'local-ticket' }, { status: 202 }));
  await h.request('/jobs', payload); await h.object.alarm();
  t.mock.restoreAll();
  t.mock.method(globalThis, 'fetch', async () => Response.json({ ...result, request_id: deviceID }));
  await h.object.alarm();
  assert.equal(h.records.get('job:' + id).phase, 'failed');
});
