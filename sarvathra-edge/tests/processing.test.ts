import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { type Env } from '../src/index.ts';
const env = {CLIENT_TOKEN:'client'.repeat(8), INFERENCE_TOKEN:'private-backend', INFERENCE_ORIGIN:'https://compute.example'} as Env;
const path = '/v1/processing/uploads/11111111-1111-4111-8111-111111111111';
function request(route = path, method = 'POST', body?: string | Uint8Array, extra: Record<string,string> = {}) {
  return new Request('https://edge.example' + route, {method, body, headers:{Authorization:'Bearer ' + env.CLIENT_TOKEN, ...extra}});
}
test('processing only relays authenticated allowlisted operations and replaces credentials', async t => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (url: URL, options: RequestInit) => {
    calls++;
    assert.equal(url.origin, env.INFERENCE_ORIGIN); assert.equal(url.pathname, path);
    assert.equal(new Headers(options.headers).get('authorization'), 'Bearer private-backend');
    assert.equal(options.redirect, 'manual');
    assert.equal(await new Response(options.body).text(), '{}');
    return Response.json({next_part:0}, {headers:{'Set-Cookie':'private-cookie', 'X-Internal':'private'}});
  });
  assert.equal((await worker.fetch(request(path, 'POST', '{}', {Authorization:'Bearer wrong'}), env)).status, 401);
  for (const route of ['/v1/processing/admin', path+'?origin=https://evil.example', '/v1/knowledge/config'])
    assert.equal((await worker.fetch(request(route, 'POST', '{}'), env)).status, 404);
  const response = await worker.fetch(request(path, 'POST', '{}'), env);
  assert.equal(response.status, 200); assert.equal(response.headers.get('set-cookie'), null);
  assert.equal(response.headers.get('x-internal'), null); assert.equal(calls, 1);
});
test('part checksums and both declared and streamed size limits are enforced', async t => {
  t.mock.method(globalThis, 'fetch', async (_:unknown, options:RequestInit) => {
    await new Response(options.body).arrayBuffer(); return Response.json({next_part:1});
  });
  const route = path+'/parts/0', checksum = {'x-content-sha256':'a'.repeat(64)};
  assert.equal((await worker.fetch(request(route, 'PUT', 'data'), env)).status, 400);
  assert.equal((await worker.fetch(request(route, 'PUT', 'data', {...checksum,'content-length':String(8*1024*1024+1)}), env)).status, 413);
  assert.equal((await worker.fetch(request(route, 'PUT', new Uint8Array(8*1024*1024+1), checksum), env)).status, 413);
  assert.equal((await worker.fetch(request(route, 'PUT', 'data', checksum), env)).status, 200);
});
test('offline processing and redirects give retriable errors without leaking upstream data', async t => {
  let response = new Response('sensitive', {status:503});
  t.mock.method(globalThis, 'fetch', async () => response);
  let result = await worker.fetch(request(path, 'GET'), env);
  assert.equal(result.status,503); assert.ok(!(await result.text()).includes('sensitive'));
  response = new Response(null,{status:302,headers:{location:'https://elsewhere.example'}});
  result = await worker.fetch(request(path,'GET'),env); assert.equal(result.status,502);
});
