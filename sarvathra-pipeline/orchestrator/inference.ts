/** Authenticated compatibility endpoints: all inference runs locally in DBOS + Rust. */
import { DBOS } from '@dbos-inc/dbos-sdk';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createHash, timingSafeEqual, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, rename, rm, link } from 'node:fs/promises';
import { join } from 'node:path';
import { dataRoot, runWorker } from './worker.js';
import { validateCategories } from './categories.js';
import { relayMobile } from './mobile-relay.js';

type Kind = 'chat' | 'metadata' | 'transcription';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ticketPattern = /^[a-f0-9]{64}$/;
const digest = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const directory = (ticket: string) => join(dataRoot(), 'inference', ticket);

export function validateInput(kind: 'chat' | 'metadata', input: any) {
  if (!input || !uuid.test(input.request_id)) throw Error('request_id');
  if (kind === 'metadata') {
    if (typeof input.transcript !== 'string' || !input.transcript.trim() || Buffer.byteLength(input.transcript) > 12000) throw Error('transcript');
    if (input.categories !== undefined) validateCategories(input.categories);
    return;
  }
  if (typeof input.question !== 'string' || !input.question.trim() || input.question.length > 2000 || !Array.isArray(input.segments) || !input.segments.length || input.segments.length > 120) throw Error('question');
  const ids = new Set(); let bytes = Buffer.byteLength(input.question);
  for (const s of input.segments) {
    if (!s || !Number.isInteger(s.id) || s.id < 0 || s.id > 100000 || ids.has(s.id) || !Number.isFinite(s.start) || s.start < 0 ||
        typeof s.text !== 'string' || !s.text.trim() || typeof s.title !== 'string' || !s.title || s.title.length > 80 ||
        typeof s.recording_id !== 'string' || !s.recording_id || s.recording_id.length > 200) throw Error('segment');
    ids.add(s.id); bytes += Buffer.byteLength(s.text + s.title);
  }
  if (input.history !== undefined && (!Array.isArray(input.history) || input.history.length > 8)) throw Error('history');
  for (const message of input.history ?? []) {
    if (!['user', 'assistant'].includes(message.role) || typeof message.content !== 'string' || message.content.length > 4000) throw Error('history');
    bytes += Buffer.byteLength(message.content);
  }
  if (input.workflow_context !== undefined && (typeof input.workflow_context !== 'string' || input.workflow_context.length > 2000)) throw Error('context');
  bytes += Buffer.byteLength(input.workflow_context ?? '');
  if (bytes > 12000) throw Error('context limit');
}

const infer = DBOS.registerWorkflow(async (ticket: string, kind: Kind) => {
  return DBOS.runStep(async () => {
    const dir = directory(ticket);
    try { return JSON.parse(await readFile(join(dir, 'result.json'), 'utf8')); }
    catch (e: any) { if (e.code !== 'ENOENT') throw e; }
    const request = JSON.parse(await readFile(join(dir, 'input.json'), 'utf8'));
    const output = await runWorker({ operation: 'inference', job_id: ticket, kind, request });
    const temporary = join(dir, randomUUID() + '.result');
    await writeFile(temporary, JSON.stringify(output), { mode: 0o600 });
    await rename(temporary, join(dir, 'result.json'));
    return output;
  }, { name: `local_${kind}`, retriesAllowed: true, maxAttempts: 2, intervalSeconds: 5 });
}, { name: 'local_inference_v1' });

export async function acceptInference(kind: Kind, input: any, audio?: Buffer): Promise<string> {
  const encoded = JSON.stringify(input);
  const ticket = digest(kind + ':' + (audio ? digest(audio) + ':' + encoded : input.request_id));
  const dir = directory(ticket); await mkdir(dir, { recursive: true, mode: 0o700 });
  if (audio) {
    const temporary = join(dir, randomUUID() + '.wav');
    await writeFile(temporary, audio, { mode: 0o600 });
    await rename(temporary, join(dir, 'audio.wav'));
    input = { ...input, file: join(dir, 'audio.wav') };
  }
  const saved = JSON.stringify(input);
  const temporaryInput = join(dir, randomUUID() + '.input');
  await writeFile(temporaryInput, saved, { flag: 'wx', mode: 0o600 });
  // Publish complete input atomically without overwriting an existing request ID.
  try { await link(temporaryInput, join(dir, 'input.json')); }
  catch (e: any) {
    if (e.code !== 'EEXIST') throw e;
    if (await readFile(join(dir, 'input.json'), 'utf8') !== saved) throw Error('conflict');
  } finally { await rm(temporaryInput, { force: true }); }
  await DBOS.startWorkflow(infer, { workflowID: 'inference-' + ticket, queueName: 'inference' })(ticket, kind);
  return ticket;
}

export async function inferenceResult(ticket: string) {
  if (!ticketPattern.test(ticket)) return { status: 404, body: { error: 'Job not found' } };
  const status = await DBOS.getWorkflowStatus('inference-' + ticket);
  if (!status) return { status: 404, body: { error: 'Job not found' } };
  if (status.status === 'SUCCESS') return { status: 200, body: JSON.parse(await readFile(join(directory(ticket), 'result.json'), 'utf8')) };
  if (['ERROR', 'CANCELLED', 'MAX_RECOVERY_ATTEMPTS_EXCEEDED'].includes(status.status)) return { status: 422, body: { error: 'Local generation failed', code: 'generation_failed', terminal: true } };
  return { status: 202, body: { ticket } };
}

async function body(req: IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = []; let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size > limit) throw Error('size'); chunks.push(chunk); }
  return Buffer.concat(chunks);
}
export function startInferenceServer() {
  const token = process.env.SARVATHRA_INFERENCE_TOKEN;
  if (!token) return; // Existing installations must provision the private ingress first.
  if (token.length < 32) throw Error('Invalid inference token');
  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const reply = (status: number, value: unknown) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(value)); };
    try {
      const supplied = Buffer.from((req.headers.authorization ?? '').replace(/^Bearer /, ''));
      const expected = Buffer.from(token);
      if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return reply(401, { error: 'Unauthorized' });
      const url = new URL(req.url ?? '/', 'http://localhost');
      if (relayMobile(req, res, url)) return;
      if (url.pathname === '/health') return reply(200, { service: 'sarvathra-mac', inference: 'local', protocol: 1 });
      const resultPath = url.pathname.match(/^\/v1\/recordings\/(chat|metadata)\/result$/);
      if (resultPath && req.method === 'GET') { const result = await inferenceResult(url.searchParams.get('ticket') ?? ''); return reply(result.status, result.body); }
      if (req.method !== 'POST') return reply(404, { error: 'Not found' });
      const kind: Kind | undefined = url.pathname === '/v1/recordings/chat' ? 'chat' : url.pathname === '/v1/recordings/metadata' ? 'metadata' : url.pathname === '/v1/transcriptions' ? 'transcription' : undefined;
      if (!kind) return reply(404, { error: 'Not found' });
      if (kind === 'transcription') {
        if (req.headers['content-type']?.split(';')[0] !== 'audio/wav') return reply(415, { error: 'Use audio/wav' });
        const start = Number(url.searchParams.get('start_sample') ?? 0), index = Number(url.searchParams.get('chunk_index'));
        const session = url.searchParams.get('session_id'), language = url.searchParams.get('language');
        if (!session || !uuid.test(session) || !Number.isSafeInteger(start) || start < 0 || start > 16000 * 86400 || !Number.isSafeInteger(index) || index < 0 || language && !/^[a-z-]{2,10}$/i.test(language)) return reply(422, { error: 'Invalid audio parameters' });
        const audio = await body(req, 16000 * 2 * 120 + 4096);
        const ticket = await acceptInference(kind, { session_id: session, chunk_index: index, start_sample: start, language }, audio);
        // Existing iPhone clients expect a synchronous chunk. The DBOS job survives a disconnected caller.
        for (let n = 0; n < 90 && !res.destroyed; n++) {
          const result = await inferenceResult(ticket);
          if (result.status !== 202) return reply(result.status, result.body);
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
        if (!res.destroyed) reply(503, { error: 'Chunk queued locally; retry to retrieve it' });
        return;
      }
      if (req.headers['content-type']?.split(';')[0] !== 'application/json') return reply(415, { error: 'Use application/json' });
      let input;
      try { input = JSON.parse((await body(req, 65536)).toString('utf8')); validateInput(kind, input); }
      catch { return reply(422, { error: 'Invalid inference input' }); }
      const ticket = await acceptInference(kind, input);
      const result = await inferenceResult(ticket);
      return reply(result.status, result.body);
    } catch (e: any) {
      if (!res.headersSent && !res.destroyed) reply(e.message === 'conflict' ? 409 : e.message === 'size' ? 413 : 503, { error: 'Local inference request unavailable; retry with the same request ID' });
    }
  });
  server.requestTimeout = 120000;
  server.listen(18793, '127.0.0.1', () => console.log('Local inference ingress listening on loopback port 18793'));
  return server;
}
