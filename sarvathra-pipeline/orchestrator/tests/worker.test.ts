import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { PersistentWorker, ingest } from '../worker.js';

test('real Rust worker preserves artifacts across cancellation and restart', { timeout: 20000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sarvathra-worker-'));
  const original = { data: process.env.SARVATHRA_PIPELINE_DATA, origin: process.env.SARVATHRA_LLM_ORIGIN, token: process.env.SARVATHRA_LLM_TOKEN };
  process.env.SARVATHRA_PIPELINE_DATA = dir;
  let hold = true;
  let reached!: () => void;
  const requestReached = new Promise<void>(resolve => { reached = resolve; });
  const llm = createServer(async (req, res) => {
    let body = ''; for await (const part of req) body += part;
    assert.equal(req.url, '/v1/chat/completions');
    assert.equal(req.headers.authorization, 'Bearer ' + 'test-only'.repeat(4));
    assert.equal(JSON.parse(body).response_format.type, 'json_schema');
    assert.ok(JSON.parse(body).messages[1].content.includes('fixture'));
    assert.ok(JSON.parse(body).messages[0].content.includes('Recordings made for verification'));
    reached();
    if (hold) return;
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ titles: ['Fixture notes'], summary: 'A fixture summary.', tags: ['testing'], category: 'verification' }) } }] }));
  });
  llm.listen(0, '127.0.0.1'); await once(llm, 'listening');
  const address = llm.address(); assert.ok(address && typeof address !== 'string');
  process.env.SARVATHRA_LLM_ORIGIN = `http://127.0.0.1:${address.port}`;
  process.env.SARVATHRA_LLM_TOKEN = 'test-only'.repeat(4);
  const worker = new PersistentWorker();
  try {
    const wav = Buffer.alloc(44 + 32000);
    wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
    wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28);
    wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(32000, 40);
    const input = join(dir, 'input.wav'); await writeFile(input, wav);
    const job = await ingest(input, false, false, undefined, [{id:'verification',name:'Verification',description:'Recordings made for verification'}]);
    const operation = (operation: string, extra = {}) => ({ operation, job_id: job.id, ...extra });
    const manifest = await worker.request<{ samples: number }>(operation('prepare'));
    assert.equal(manifest.samples, 16000);
    // Inference fixture: test actual audio decode, bridge and LLM adapter without downloading a model.
    const jobDir = join(dir, 'jobs', job.id);
    await writeFile(join(jobDir, 'transcript-0.json'), JSON.stringify({ segments: [{ start: 0, end: 1, text: 'A fixture recording.' }], measurement: { stage: 'transcription', provider: 'mac', seconds: 0, model: 'test-fixture' } }));
    const sections = await worker.request<string[]>(operation('merge'));
    const summary = operation('summarize', { input: sections[0], key: 'section_0', reduction: false });
    const abort = new AbortController();
    const pending = worker.request(summary, abort.signal);
    const rejected = assert.rejects(pending, /stopped/);
    await requestReached; abort.abort(); await rejected;
    hold = false;
    const reference = await worker.request<string>(summary);
    assert.equal(reference, 'section_0.json');
    await worker.request(operation('finish', { summary: reference, section_count: 1 }));
    const result = JSON.parse(await readFile(join(jobDir, 'result.json'), 'utf8'));
    assert.equal(result.metadata.summary, 'A fixture summary.');
    assert.equal(result.metadata.category, 'verification');
    assert.equal(result.duration_seconds, 1);
    assert.equal(result.billing.actual_usd, null);
    const event = JSON.parse(await readFile(join(jobDir, 'ready-event.json'), 'utf8'));
    assert.equal(event.job_id, job.id);
  } finally {
    worker.close(); llm.closeAllConnections(); await new Promise<void>(resolve => llm.close(() => resolve()));
    if (original.data === undefined) delete process.env.SARVATHRA_PIPELINE_DATA; else process.env.SARVATHRA_PIPELINE_DATA = original.data;
    if (original.token === undefined) delete process.env.SARVATHRA_LLM_TOKEN; else process.env.SARVATHRA_LLM_TOKEN = original.token;
    if (original.origin === undefined) delete process.env.SARVATHRA_LLM_ORIGIN; else process.env.SARVATHRA_LLM_ORIGIN = original.origin;
    await rm(dir, { recursive: true, force: true });
  }
});
