import { DBOS } from '@dbos-inc/dbos-sdk';
import { appendFile, access, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { registerPipeline } from '../workflow.js';
import type { Job, Operation, Runner } from '../worker.js';

const dir = process.env.PROBE_DIR!;
const job: Job = { id: process.env.PROBE_JOB!, audio_sha256: '0'.repeat(64), options: {
  transcription: 'mac', understanding: 'mac', language: null, diarization: true,
}};
// Exercises the production workflow graph without inference or paid requests.
const run: Runner = async <T>(op: Operation): Promise<T> => {
  if (op.operation === 'transcribe' && op.index === 1) {
    await writeFile(join(dir, 'blocked'), 'ready');
    while (await access(join(dir, 'release')).then(() => false, () => true)) {
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  }
  await appendFile(join(dir, 'operations.jsonl'), JSON.stringify(op) + '\n');
  let output: unknown = 'artifact.json';
  if (op.operation === 'prepare') output = { samples: 4800000, chunks: [{ index: 0 }, { index: 1 }, { index: 2 }] };
  if (op.operation === 'merge') output = ['a.json', 'b.json', 'c.json', 'd.json', 'e.json'];
  if (op.operation === 'group') output = Array.from({ length: Math.ceil((op.references as string[]).length / 2) }, (_, i) => `group-${op.level}-${i}.json`);
  if (op.operation === 'summarize') output = `${op.key}.json`;
  return output as T;
};
const workflow = registerPipeline(run, 'recovery_probe');
DBOS.setConfig({ name: 'sarvathra-recovery-test', applicationVersion: 'test-v1',
  executorID: process.env.PROBE_JOB, systemDatabaseUrl: process.env.DBOS_SYSTEM_DATABASE_URL,
  systemDatabaseSchemaName: process.env.PROBE_SCHEMA, enableOTLP: false, logLevel: 'error' });
await DBOS.launch();
const handle = await DBOS.startWorkflow(workflow, { workflowID: job.id })(job);
await handle.getResult();
await writeFile(join(dir, 'result.json'), JSON.stringify({ status: await DBOS.getWorkflowStatus(job.id), steps: await DBOS.listWorkflowSteps(job.id) }));
await DBOS.shutdown();
