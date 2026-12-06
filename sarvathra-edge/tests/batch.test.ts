import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { type Env } from "../src/index.ts";
const env = { WORKFLOWS: {idFromName:()=>"private",get:()=>({fetch:async()=>Response.json({categories:[{id:"learning",name:"Learning",description:"Study and tutorials"}]})})}, CLIENT_TOKEN: "client".repeat(8), INFERENCE_TOKEN: "service-token", INFERENCE_ORIGIN: "https://test.modal.run" } as unknown as Env;
function request(path: string, body: string | Uint8Array, token = env.CLIENT_TOKEN) {
  return new Request("https://edge.test/v1/audio/" + path, { method: "POST", body,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": ["metadata", "chat"].includes(path) ? "application/json" : "audio/wav" } });
}
test("batch auth and size limits run before inference and never allocate SFU", async t => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => { calls++; return Response.json({ text: "test" }); });
  assert.equal((await worker.fetch(request("transcriptions", "wav", "bad"), env)).status, 401);
  assert.equal((await worker.fetch(request("transcriptions", new Uint8Array(4000000)), env)).status, 413);
  assert.equal(calls, 0);
  assert.equal((await worker.fetch(request("transcriptions?mode=recording", "wav"), env)).status, 200);
  assert.equal(calls, 1);
});
test("metadata follows only same-origin result redirects, without exposing service credential", async t => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (url: URL, options: RequestInit) => {
    assert.equal((options.headers as any).Authorization, "Bearer service-token");
    if (++calls === 1) return new Response(null, { status: 303, headers: { Location: "/result?private=token" } });
    assert.equal(options.method, "GET"); assert.equal(options.body, undefined);
    return Response.json({ titles: ["Test"], tags: [], category: "learning" });
  });
  const response = await worker.fetch(request("metadata", "{}"), env);
  assert.deepEqual(await response.json(), { titles: ["Test"], tags: [], category: "learning" });
  assert.equal(calls, 2);
  t.mock.restoreAll();
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 303, headers: { Location: "https://other.test/steal" } }));
  assert.equal((await worker.fetch(request("metadata", "{}"), env)).status, 504);
});

test("metadata polls jobs with short same-origin requests and hides tickets", async t => {
  t.mock.method(globalThis, "setTimeout", ((fn: () => void) => { fn(); return 0; }) as any);
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (url: URL, options: RequestInit) => {
    if (++calls <= 2) return Response.json({ ticket: "private-ticket" }, { status: 202 });
    assert.equal(url.origin, env.INFERENCE_ORIGIN);
    assert.equal(url.pathname, "/v1/recordings/metadata/result");
    assert.equal(options.method, "GET");
    assert.equal(options.body, undefined);
    return Response.json({ titles: ["Garden"], tags: [], category: "other" });
  });
  const response = await worker.fetch(request("metadata", "{}"), env);
  assert.deepEqual(await response.json(), { titles: ["Garden"], tags: [], category: "other" });
  assert.equal(calls, 3);
});


test("chat uses its own inference and polling paths without allocating realtime", async t => {
  t.mock.method(globalThis, "setTimeout", ((fn: () => void) => { fn(); return 0; }) as any);
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (url: URL, options: RequestInit) => {
    assert.equal(url.origin, env.INFERENCE_ORIGIN);
    assert.equal((options.headers as any).Authorization, "Bearer service-token");
    if (++calls === 1) {
      assert.equal(url.pathname, "/v1/recordings/chat");
      return Response.json({ ticket: "private-chat-ticket" }, { status: 202 });
    }
    assert.equal(url.pathname, "/v1/recordings/chat/result");
    assert.equal(options.method, "GET");
    return Response.json({ answer: "Friday.", sources: [{ start: 5, quote: "Friday" }] });
  });
  assert.equal((await worker.fetch(request("chat", "{}", "bad"), env)).status, 401);
  const response = await worker.fetch(request("chat", "{}"), env);
  assert.deepEqual(await response.json(), { answer: "Friday.", sources: [{ start: 5, quote: "Friday" }] });
  assert.equal(calls, 2);
});

test("metadata uses server category descriptions and rejects unrecognized output", async t => {
  let body:any;
  t.mock.method(globalThis,"fetch",async(_url:any,options:RequestInit)=>{body=JSON.parse(new TextDecoder().decode(options.body as Uint8Array));return Response.json({category:"injected"})});
  const response=await worker.fetch(request("metadata",JSON.stringify({transcript:"A lesson",categories:[{id:"injected"}]})),env);
  assert.deepEqual(body.categories,[{id:"learning",name:"Learning",description:"Study and tutorials"}]);
  assert.equal(response.status,502);
});
