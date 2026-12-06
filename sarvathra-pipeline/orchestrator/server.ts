import { DBOS } from '@dbos-inc/dbos-sdk';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, rm, open, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { dataRoot, ingest, closeWorker } from './worker.js';
import { processRecording } from './workflow.js';
import { validateCategories } from './categories.js';
import { startInferenceServer } from './inference.js';
import { Uploads } from './uploads.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const root = dataRoot();
const token = process.env.SARVATHRA_PIPELINE_TOKEN ?? '';
if (token.length < 32) throw new Error('Set a random SARVATHRA_PIPELINE_TOKEN (at least 32 characters)');
if (!process.env.DBOS_SYSTEM_DATABASE_URL) throw new Error('Set DBOS_SYSTEM_DATABASE_URL');

DBOS.setConfig({ name: 'sarvathra-pipeline', applicationVersion: 'ts-rust-v1',
  systemDatabaseUrl: process.env.DBOS_SYSTEM_DATABASE_URL,
  systemDatabaseSchemaName: 'sarvathra_pipeline_ts', enableOTLP: false });
await DBOS.launch({
  conductorKey: process.env.DBOS_CONDUCTOR_KEY,
  conductorURL: process.env.DBOS_CONDUCTOR_URL,
  conductorMetadataOnlyMode: true,
});
await DBOS.registerQueue('recordings', { concurrency: 1, workerConcurrency: 1 });
await DBOS.registerQueue('inference', { concurrency: 1, workerConcurrency: 1 });
const inferenceServer = startInferenceServer();
await mkdir(root, { recursive: true, mode: 0o700 });

function reply(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
}
function authorized(req: IncomingMessage) {
  const supplied = Buffer.from((req.headers.authorization ?? '').replace(/^Bearer /, ''));
  const expected = Buffer.from(token);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}
async function artifact(id: string, name: string) { return JSON.parse(await readFile(join(root, 'jobs', id, name), 'utf8')); }
const uploads = new Uploads(root, async (file, manifest) => {
  const job = await ingest(file, false, false, manifest.language, manifest.categories);
  await DBOS.startWorkflow(processRecording, { workflowID: job.id, queueName: 'recordings' })(job);
  return { job_id: job.id, status_url: `/v1/processing/jobs/${job.id}` };
});
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname === '/health') return reply(res, 200, { service: 'sarvathra-pipeline', protocol: 1 });
    if (!authorized(req)) return reply(res, 401, { error: 'Unauthorized' });
    if (await uploads.route(req, res, url.pathname)) return;
    if (req.method === 'POST' && url.pathname === '/v1/preferences/categories') {
      const chunks: Buffer[] = []; let bytes = 0;
      for await (const chunk of req) { bytes += chunk.length; if (bytes > 131072) return reply(res, 413, { error: 'Categories exceed limit' }); chunks.push(chunk); }
      let categories;
      try { categories = validateCategories(JSON.parse(Buffer.concat(chunks).toString('utf8')).categories); }
      catch { return reply(res, 400, { error: 'Invalid categories' }); }
      const temporary = join(root, `${randomUUID()}.categories`);
      try { await writeFile(temporary, JSON.stringify(categories), { mode: 0o600 }); await rename(temporary, join(root, 'categories.json')); }
      finally { await rm(temporary, { force: true }); }
      return reply(res, 200, { saved: true });
    }
    if (req.method === 'POST' && url.pathname === '/v1/jobs') {
      const categories = await readFile(join(root, 'categories.json'), 'utf8').then(s => validateCategories(JSON.parse(s))).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return []; throw e; });
      const cloud = url.searchParams.get('cloud') === 'true';
      if (cloud) return reply(res, 400, { error: 'Cloud inference is disabled; use local processing' });
      const diarize = url.searchParams.get('diarize') === 'true';
      const language = url.searchParams.get('language') ?? undefined;
      if ((diarize && !cloud) || (language && !/^[a-z-]{2,10}$/i.test(language))) return reply(res, 400, { error: 'Invalid processing options' });
      const temp = join(root, `${randomUUID()}.upload`);
      let size = 0;
      try {
        await pipeline(req, new Transform({ transform(chunk: Buffer, _encoding, done) {
          size += chunk.length;
          done(size > 2 * 1024 ** 3 ? new Error('Audio exceeds 2 GiB') : null, chunk);
        }}), createWriteStream(temp, { flags: 'wx', mode: 0o600 }));
        if (!size) return reply(res, 400, { error: 'Empty audio' });
        const file = await open(temp, 'r'); await file.sync(); await file.close();
        const job = await ingest(temp, cloud, diarize, language, categories);
        await DBOS.startWorkflow(processRecording, { workflowID: job.id, queueName: 'recordings' })(job);
        return reply(res, 202, { job_id: job.id, status_url: `/v1/jobs/${job.id}` });
      } finally { await rm(temp, { force: true }); }
    }
    const match = url.pathname.match(/^\/v1\/jobs\/([^/]+)(?:\/(result|transcript|pause|resume|steps))?$/);
    if (!match || !uuid.test(match[1])) return reply(res, 404, { error: 'Not found' });
    const [, id, action] = match;
    const status = await DBOS.getWorkflowStatus(id);
    if (!status) return reply(res, 404, { error: 'Job not found' });
    if (req.method === 'POST' && action === 'pause') {
      await DBOS.cancelWorkflow(id);
      return reply(res, 200, { status: 'pause_requested', saved_progress_retained: true });
    }
    if (req.method === 'POST' && action === 'resume') {
      if (!['CANCELLED', 'ERROR', 'MAX_RECOVERY_ATTEMPTS_EXCEEDED'].includes(status.status)) return reply(res, 409, { error: 'Only paused or failed jobs can resume' });
      await DBOS.resumeWorkflow(id);
      return reply(res, 202, { status: 'resume_requested' });
    }
    if (req.method !== 'GET') return reply(res, 405, { error: 'Method not allowed' });
    if (action === 'result') return status.status === 'SUCCESS' ? reply(res, 200, await artifact(id, 'result.json')) : reply(res, 202, { status: status.status });
    if (action === 'transcript') {
      try { return reply(res, 200, await artifact(id, 'transcript.json')); }
      catch { return reply(res, 202, { status: 'not_ready' }); }
    }
    if (action === 'steps') {
      const steps = await DBOS.listWorkflowSteps(id);
      return reply(res, 200, steps?.map(s => ({ name: s.name, id: s.functionID })) ?? []);
    }
    const progress = await artifact(id, 'progress.json').catch(() => ({ stage: 'queued_or_preparing' }));
    reply(res, 200, { job_id: id, status: status.status, progress });
  } catch {
    if (!res.headersSent && !res.destroyed) reply(res, 500, { error: 'Processing operation failed; saved progress is retained' });
  }
});
const host = process.env.SARVATHRA_LISTEN_HOST ?? '127.0.0.1';
const port = Number(process.env.SARVATHRA_LISTEN_PORT ?? 8788);
server.requestTimeout = 60 * 60 * 1000;
server.listen(port, host, () => console.log(`Sarvathra pipeline listening on ${host}:${port}`));
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => {
  inferenceServer?.close();
  server.close(() => { void DBOS.shutdown().then(() => { closeWorker(); process.exit(0); }); });
});
