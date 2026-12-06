import { PersistentWorker, ingest, dataRoot } from './worker.js';
import { readFile, access, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const files = process.argv.slice(2);
if (!files.length) throw new Error('Supply one or more audio paths; use a fresh SARVATHRA_PIPELINE_DATA for each benchmark');
const worker = new PersistentWorker();
const results: unknown[] = [];
try {
  for (const [index, file] of files.entries()) {
    const job = await ingest(file, false, false, 'en');
    const dir = join(dataRoot(), 'jobs', job.id);
    if (await access(join(dir, 'transcript-0.json')).then(() => true, () => false)) throw new Error('Cached transcript exists; use fresh benchmark storage');
    const operation = (operation: string, extra = {}) => ({ operation, job_id: job.id, ...extra });
    const start = performance.now();
    const manifest = await worker.request<{ samples: number; chunks: { index: number }[] }>(operation('prepare'));
    for (const chunk of manifest.chunks) await worker.request(operation('transcribe', { index: chunk.index }));
    await worker.request(operation('merge'));
    const seconds = (performance.now() - start) / 1000;
    const transcript = JSON.parse(await readFile(join(dir, 'transcript.json'), 'utf8')) as { text: string }[];
    const duration = manifest.samples / 16000;
    const result = { job_id: job.id, worker: index === 0 ? 'cold' : 'warm', duration_seconds: duration, elapsed_seconds: seconds,
      realtime_factor: seconds / duration, chunks: manifest.chunks.length, characters: transcript.map(s => s.text).join(' ').length,
      transcript_artifact: join(dir, 'transcript.json') };
    results.push(result);
    console.log(JSON.stringify(result));
  }
  await writeFile(join(dataRoot(), 'benchmark.json'), JSON.stringify(results, null, 2), { mode: 0o600 });
} finally { worker.close(); }
