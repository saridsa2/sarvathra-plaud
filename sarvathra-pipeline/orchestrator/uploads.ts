/** Disk-backed multipart uploads. Every part is bounded, hashed and atomically committed. */
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, rename, rm, stat, open, readdir } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { join } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { validateCategories } from './categories.js';

export const PART_SIZE = 8 * 1024 * 1024;
type Manifest = { size: number; part_size: number; language?: string; categories: ReturnType<typeof validateCategories> };
export class UploadFault extends Error { constructor(public status: number, message: string) { super(message); } }
export class Uploads {
  private locks = new Map<string, Promise<unknown>>();
  constructor(private root: string, private complete: (file: string, manifest: Manifest) => Promise<unknown>) {}
  private dir(id: string) {
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id)) throw new UploadFault(400, 'Invalid upload ID');
    return join(this.root, 'uploads', id);
  }
  async exclusive<T>(id: string, fn: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(id) ?? Promise.resolve();
    const next = previous.catch(() => {}).then(fn); this.locks.set(id, next);
    try { return await next; } finally { if (this.locks.get(id) === next) this.locks.delete(id); }
  }
  async initialize(id: string, value: any) {
    if (!value || !Number.isSafeInteger(value.size) || value.size < 1 || value.size > 2 * 1024 ** 3 || value.part_size !== PART_SIZE ||
        value.language != null && (typeof value.language !== 'string' || !/^[a-z-]{2,10}$/i.test(value.language))) throw new UploadFault(400, 'Invalid upload');
    let categories;
    try { categories = validateCategories(value.categories ?? []); } catch { throw new UploadFault(400, 'Invalid categories'); }
    const manifest: Manifest = { size: value.size, part_size: PART_SIZE, ...(value.language ? { language: value.language } : {}), categories };
    const dir = this.dir(id); await mkdir(dir, { recursive: true, mode: 0o700 });
    try {
      const previous = await readFile(join(dir, 'manifest.json'), 'utf8');
      if (previous !== JSON.stringify(manifest)) throw new UploadFault(409, 'Upload ID already used for different audio or options');
    } catch (error: any) {
      if (error.code !== 'ENOENT') throw error;
      await this.atomic(dir, 'manifest.json', Buffer.from(JSON.stringify(manifest)));
    }
    return this.status(id);
  }
  private async manifest(id: string): Promise<Manifest> {
    try { return JSON.parse(await readFile(join(this.dir(id), 'manifest.json'), 'utf8')); }
    catch (error: any) { if (error.code === 'ENOENT') throw new UploadFault(404, 'Upload not found'); throw error; }
  }
  async status(id: string) {
    const manifest = await this.manifest(id), dir = this.dir(id);
    const count = Math.ceil(manifest.size / PART_SIZE);
    let next = 0;
    const files = new Set(await readdir(dir));
    while (next < count && files.has(`${next}.part`)) next++;
    let accepted;
    try { accepted = JSON.parse(await readFile(join(dir, 'accepted.json'), 'utf8')); } catch (e: any) { if (e.code !== 'ENOENT') throw e; }
    return { upload_id: id, part_size: PART_SIZE, next_part: next, part_count: count, uploaded_bytes: Math.min(next * PART_SIZE, manifest.size), ...(accepted ? { accepted } : {}) };
  }
  async part(id: string, index: number, expectedHash: string, data: Buffer) {
    const manifest = await this.manifest(id), state = await this.status(id);
    if (!Number.isSafeInteger(index) || index < 0 || index >= state.part_count || index > state.next_part) throw new UploadFault(409, 'Upload parts in order');
    const size = Math.min(PART_SIZE, manifest.size - index * PART_SIZE);
    if (data.length !== size || !/^[a-f0-9]{64}$/.test(expectedHash) || createHash('sha256').update(data).digest('hex') !== expectedHash) throw new UploadFault(422, 'Upload part checksum or size mismatch');
    const dir = this.dir(id), name = `${index}.part`;
    if (index < state.next_part) {
      const previous = await readFile(join(dir, name));
      if (createHash('sha256').update(previous).digest('hex') !== expectedHash) throw new UploadFault(409, 'Upload part already contains different bytes');
    } else await this.atomic(dir, name, data);
    return this.status(id);
  }
  async finish(id: string) {
    const manifest = await this.manifest(id), state = await this.status(id), dir = this.dir(id);
    if (state.accepted) return state.accepted;
    if (state.next_part !== state.part_count) throw new UploadFault(409, 'Upload is incomplete');
    const merged = join(dir, randomUUID() + '.audio');
    const output = await open(merged, 'wx', 0o600);
    try {
      for (let n = 0; n < state.part_count; n++) {
        const file = join(dir, `${n}.part`);
        if ((await stat(file)).size !== Math.min(PART_SIZE, manifest.size - n * PART_SIZE)) throw new UploadFault(422, 'Saved part size mismatch');
        for await (const block of createReadStream(file, { highWaterMark: 65536 })) {
          const bytes = block as Buffer; let offset = 0;
          while (offset < bytes.length) offset += (await output.write(bytes, offset, bytes.length - offset)).bytesWritten;
        }
      }
      await output.sync(); await output.close();
      // ingest is content-addressed and DBOS workflow IDs are idempotent, including crash recovery here.
      const accepted = await this.complete(merged, manifest);
      await this.atomic(dir, 'accepted.json', Buffer.from(JSON.stringify(accepted)));
      return accepted;
    } finally { await output.close().catch(() => {}); await rm(merged, { force: true }); }
  }
  private async atomic(dir: string, name: string, data: Buffer) {
    const temporary = join(dir, randomUUID() + '.tmp');
    const file = await open(temporary, 'wx', 0o600);
    try { await file.writeFile(data); await file.sync(); await file.close(); await rename(temporary, join(dir, name)); }
    finally { await file.close().catch(() => {}); await rm(temporary, { force: true }); }
  }
  async route(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean> {
    const match = path.match(/^\/v1\/uploads\/([a-f0-9-]+)(?:\/(complete|parts\/(\d+)))?$/);
    if (!match) return false;
    const reply = (status: number, value: unknown) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(value)); };
    try {
      await this.exclusive(match[1], async () => {
        if (!match[2] && req.method === 'GET') return reply(200, await this.status(match[1]));
        if (match[2] === 'complete' && req.method === 'POST') return reply(202, await this.finish(match[1]));
        if ((!match[2] && req.method === 'POST') || (match[3] && req.method === 'PUT')) {
          const limit = match[3] ? PART_SIZE : 65536;
          const blocks: Buffer[] = []; let length = 0;
          for await (const block of req) { length += block.length; if (length > limit) throw new UploadFault(413, 'Upload request exceeds limit'); blocks.push(block); }
          const bytes = Buffer.concat(blocks);
          let value;
          if (match[3]) value = await this.part(match[1], Number(match[3]), String(req.headers['x-content-sha256'] ?? ''), bytes);
          else { let input; try { input = JSON.parse(bytes.toString('utf8')); } catch { throw new UploadFault(400, 'Invalid upload'); } value = await this.initialize(match[1], input); }
          return reply(200, value);
        }
        reply(405, { error: 'Method not allowed' });
      });
    } catch (error) { reply(error instanceof UploadFault ? error.status : 503, { error: error instanceof UploadFault ? error.message : 'Upload unavailable; committed parts are retained' }); }
    return true;
  }
}
