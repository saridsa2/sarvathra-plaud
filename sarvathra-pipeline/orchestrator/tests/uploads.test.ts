import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { Uploads, PART_SIZE } from '../uploads.js';
const hash = (b: Buffer) => createHash('sha256').update(b).digest('hex');
test('multipart survives restart and lost responses, assembles exact bytes and submits only once', async () => {
  const root = await mkdtemp(join(tmpdir(), 'sarvathra-upload-'));
  const id = randomUUID(), first = Buffer.alloc(PART_SIZE, 37), last = Buffer.from('last audio bytes');
  let completions = 0;
  const finish = async (path: string) => { completions++; assert.deepEqual(await readFile(path), Buffer.concat([first, last])); return {job_id: 'accepted'}; };
  try {
    const uploads = new Uploads(root, finish);
    const manifest = {size: first.length + last.length, part_size: PART_SIZE};
    assert.equal((await uploads.initialize(id, manifest)).next_part, 0);
    await assert.rejects(uploads.part(id, 1, hash(last), last), {status: 409});
    await assert.rejects(uploads.part(id, 0, '0'.repeat(64), first), {status: 422});
    assert.equal((await uploads.part(id, 0, hash(first), first)).uploaded_bytes, PART_SIZE);
    await assert.rejects(uploads.finish(id), {status: 409});
    const restarted = new Uploads(root, finish);
    assert.equal((await restarted.initialize(id, manifest)).next_part, 1);
    assert.equal((await restarted.part(id, 0, hash(first), first)).next_part, 1);
    await assert.rejects(restarted.initialize(id, {...manifest, language: 'en'}), {status: 409});
    const changed = Buffer.alloc(PART_SIZE, 38);
    await assert.rejects(restarted.part(id, 0, hash(changed), changed), {status: 409});
    await restarted.part(id, 1, hash(last), last);
    assert.deepEqual(await restarted.finish(id), {job_id: 'accepted'});
    assert.deepEqual(await new Uploads(root, finish).finish(id), {job_id: 'accepted'});
    assert.equal(completions, 1);
  } finally { await rm(root, {recursive: true, force: true}); }
});
test('rejects invalid sizes and IDs; retries completion after a service failure', async () => {
  const root = await mkdtemp(join(tmpdir(), 'sarvathra-upload-'));
  let attempts = 0;
  const uploads = new Uploads(root, async () => { if (++attempts === 1) throw Error('offline'); return {job_id:'accepted'}; });
  const id = randomUUID();
  try {
    for (const size of [0, -1, 2**31 + 1, 1.5]) await assert.rejects(uploads.initialize(id, {size, part_size:PART_SIZE}), {status:400});
    await assert.rejects(uploads.initialize('../escape', {size:1, part_size:PART_SIZE}), {status:400});
    await uploads.initialize(id, {size:1, part_size:PART_SIZE});
    const data = Buffer.from('a'); await uploads.part(id, 0, hash(data), data);
    await assert.rejects(uploads.finish(id), /offline/);
    assert.equal((await uploads.status(id)).next_part, 1);
    assert.deepEqual(await uploads.finish(id), {job_id:'accepted'});
  } finally { await rm(root, {recursive:true, force:true}); }
});
