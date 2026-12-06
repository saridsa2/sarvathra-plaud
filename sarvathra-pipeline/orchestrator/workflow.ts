import { DBOS } from '@dbos-inc/dbos-sdk';
import { type Job, type Operation, type Runner, runWorker } from './worker.js';

export function registerPipeline(run: Runner, name = 'process_recording_v1') {
  async function processRecording(job: Job): Promise<{ job_id: string; artifact: string }> {
    const step = <T>(name: string, operation: Omit<Operation, 'job_id'>) =>
      DBOS.runStep(() => run<T>({ ...operation, job_id: job.id } as Operation), {
        name, retriesAllowed: true, maxAttempts: 3, intervalSeconds: 3, backoffRate: 2,
      });
    const manifest = await step<{ chunks: { index: number }[]; samples: number }>('decode_and_plan', { operation: 'prepare' });
    for (const chunk of manifest.chunks) {
      await step(`transcribe_${chunk.index}`, { operation: 'transcribe', index: chunk.index });
      if (job.options.diarization) await step(`diarize_${chunk.index}`, { operation: 'diarize', index: chunk.index });
      await DBOS.setEvent('progress', { stage: 'transcription', completed: chunk.index + 1, total: manifest.chunks.length });
    }
    const sections = await step<string[]>('merge_and_section', { operation: 'merge' });
    let summaries: string[] = [];
    for (const [index, input] of sections.entries()) {
      const key = `section_${index}`;
      summaries.push(await step<string>(key, { operation: 'summarize', input, key, reduction: false }));
    }
    for (let level = 0; summaries.length > 1; level++) {
      const groups = await step<string[]>(`group_summaries_${level}`, { operation: 'group', references: summaries, level });
      if (groups.length >= summaries.length) throw new Error('Summary reduction must make progress');
      const next: string[] = [];
      for (const [index, input] of groups.entries()) {
        const key = `synthesis_${level}_${index}`;
        next.push(await step<string>(key, { operation: 'summarize', input, key, reduction: true }));
      }
      summaries = next;
    }
    const artifact = await step<string>('publish_result', { operation: 'finish', summary: summaries[0] ?? null, section_count: sections.length });
    await DBOS.setEvent('progress', { stage: 'complete', completed: manifest.chunks.length, total: manifest.chunks.length });
    return { job_id: job.id, artifact };
  }
  return DBOS.registerWorkflow(processRecording, { name });
}

export const processRecording = registerPipeline(runWorker);
