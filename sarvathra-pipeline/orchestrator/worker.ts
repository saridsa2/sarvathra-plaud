import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DBOS } from '@dbos-inc/dbos-sdk';

export interface Job { id: string; audio_sha256: string; options: { transcription: 'mac' | 'modal'; understanding: 'mac' | 'modal'; language: string | null; diarization: boolean } }
export type Operation = { operation: string; job_id: string; [key: string]: unknown };
export type Runner = <T>(operation: Operation) => Promise<T>;

export function dataRoot(): string {
  const root = process.env.SARVATHRA_PIPELINE_DATA;
  if (!root) throw new Error('Set SARVATHRA_PIPELINE_DATA to a private persistent directory');
  return resolve(root);
}

export async function invoke<T>(args: string[], input?: unknown, signal?: AbortSignal): Promise<T> {
  const binary = process.env.SARVATHRA_WORKER ?? fileURLToPath(new URL('../../target/release/sarvathra-pipeline', import.meta.url));
  return new Promise((resolveResult, reject) => {
    const grouped = process.platform !== 'win32';
    const child = spawn(binary, ['--data', dataRoot(), ...args], { stdio: ['pipe', 'pipe', 'pipe'], detached: grouped });
    const stop = () => {
      try { if (grouped && child.pid) process.kill(-child.pid, 'SIGKILL'); else child.kill('SIGKILL'); } catch { /* Already stopped. */ }
    };
    if (signal?.aborted) stop();
    else signal?.addEventListener('abort', stop, { once: true });
    let output = '';
    let tooLarge = false;
    const deadline = setTimeout(stop, 30 * 60 * 1000);
    child.stdout.on('data', (data: Buffer) => {
      output += data.toString('utf8');
      if (output.length > 2 * 1024 * 1024) { tooLarge = true; stop(); }
    });
    // Model diagnostics may contain speech or file paths. Never forward them to Conductor.
    child.stderr.resume();
    child.on('error', () => { clearTimeout(deadline); reject(new Error('Rust worker could not run')); });
    child.on('close', (code) => {
      clearTimeout(deadline);
      signal?.removeEventListener('abort', stop);
      if (code !== 0 || tooLarge) return reject(new Error(`Rust worker failed (exit ${code ?? 'signal'}); saved artifacts retained`));
      try { resolveResult(JSON.parse(output) as T); } catch { reject(new Error('Invalid worker response')); }
    });
    child.stdin.on('error', () => {});
    child.stdin.end(input === undefined ? undefined : JSON.stringify(input));
  });
}

export class PersistentWorker {
  private child?: ChildProcessWithoutNullStreams;
  private pending?: { resolve: (value: unknown) => void; reject: (error: Error) => void };
  private tail: Promise<unknown> = Promise.resolve();
  private buffer = '';

  close() {
    const child = this.child;
    this.child = undefined;
    this.pending?.reject(new Error('Rust worker stopped; saved artifacts retained'));
    this.pending = undefined;
    if (!child) return;
    try {
      if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGKILL');
      else child.kill('SIGKILL');
    } catch { /* Already stopped. */ }
  }

  private start() {
    if (this.child) return this.child;
    const binary = process.env.SARVATHRA_WORKER ?? fileURLToPath(new URL('../../target/release/sarvathra-pipeline', import.meta.url));
    const child = spawn(binary, ['--data', dataRoot(), 'serve'], { stdio: ['pipe', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
    this.child = child;
    this.buffer = '';
    child.stderr.resume();
    const fail = () => { if (this.child === child) this.close(); };
    child.on('error', fail); child.on('close', fail); child.stdin.on('error', fail);
    child.stdout.on('data', (data: Buffer) => {
      if (this.child !== child) return;
      this.buffer += data.toString('utf8');
      if (this.buffer.length > 2 * 1024 * 1024) return fail();
      const end = this.buffer.indexOf('\n');
      if (end < 0) return;
      try {
        const response = JSON.parse(this.buffer.slice(0, end));
        this.buffer = this.buffer.slice(end + 1);
        if (!this.pending || this.buffer.trim()) return fail();
        const pending = this.pending;
        this.pending = undefined;
        if (response.ok === true) pending.resolve(response.result);
        else pending.reject(new Error('Rust processing step failed; saved artifacts retained'));
      } catch { fail(); }
    });
    return child;
  }

  request<T>(operation: Operation, signal?: AbortSignal): Promise<T> {
    const run = this.tail.catch(() => {}).then(async () => {
      if (signal?.aborted) throw new Error('Workflow paused');
      const child = this.start();
      const stop = () => this.close();
      const timeout = setTimeout(stop, 30 * 60 * 1000);
      signal?.addEventListener('abort', stop, { once: true });
      try {
        return await new Promise<T>((resolve, reject) => {
          this.pending = { resolve: value => resolve(value as T), reject };
          child.stdin.write(JSON.stringify(operation) + '\n');
        });
      } finally {
        clearTimeout(timeout);
        signal?.removeEventListener('abort', stop);
      }
    });
    this.tail = run;
    return run;
  }
}

const processor = new PersistentWorker();
export const closeWorker = () => processor.close();
export const runWorker: Runner = (operation) => processor.request(operation, DBOS.stepStatus?.cancelSignal);

export async function ingest(file: string, cloud: boolean, diarize: boolean, language?: string, categories?: unknown[]): Promise<Job> {
  const args = ['ingest', file];
  if (cloud) args.push('--cloud');
  if (diarize) args.push('--diarize');
  if (language) args.push('--language', language);
  if (categories?.length) args.push("--categories-stdin");
  return invoke<Job>(args, categories?.length ? categories : undefined);
}
