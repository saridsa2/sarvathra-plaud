import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, access, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

test('process crash resumes the production workflow without repeating checkpointed work', { timeout: 60000, skip: !process.env.DBOS_SYSTEM_DATABASE_URL }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sarvathra-recovery-'));
  const id = randomUUID();
  const env = { ...process.env, PROBE_DIR: dir, PROBE_JOB: id, PROBE_SCHEMA: `test_${id.replaceAll('-', '')}` };
  const launch = () => spawn(process.execPath, ['dist/tests/recovery-probe.js'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  const first = launch();
  let second: ReturnType<typeof launch> | undefined;
  try {
    const deadline = Date.now() + 30000;
    while (await access(join(dir, 'blocked')).then(() => false, () => true)) {
      assert.equal(first.exitCode, null, 'probe exited before reaching second chunk');
      assert.ok(Date.now() < deadline, 'probe did not reach second chunk');
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    const exited = once(first, 'exit'); first.kill('SIGKILL'); await exited;
    await writeFile(join(dir, 'release'), 'continue');
    second = launch();
    let errors = ''; second.stderr.on('data', data => { errors += String(data); });
    const [code] = await once(second, 'exit'); assert.equal(code, 0, errors);
    const operations = (await readFile(join(dir, 'operations.jsonl'), 'utf8')).trim().split('\n').map(line => JSON.parse(line));
    assert.equal(operations.filter(op => op.operation === 'prepare').length, 1);
    assert.deepEqual(operations.filter(op => op.operation === 'transcribe').map(op => op.index), [0, 1, 2]);
    assert.deepEqual(operations.filter(op => op.operation === 'diarize').map(op => op.index), [0, 1, 2]);
    assert.equal(operations.filter(op => op.operation === 'summarize' && !op.reduction).length, 5);
    assert.deepEqual(operations.filter(op => op.operation === 'group').map(op => op.references.length), [5, 3, 2]);
    assert.equal(operations.filter(op => op.operation === 'finish').length, 1);
    const result = JSON.parse(await readFile(join(dir, 'result.json'), 'utf8'));
    assert.equal(result.status.status, 'SUCCESS');
    assert.ok(result.steps.some((step: { name: string }) => step.name === 'publish_result'));
  } finally {
    first.kill('SIGKILL'); second?.kill('SIGKILL');
    await rm(dir, { recursive: true, force: true });
  }
});
