use crate::{
    Chunk, Failure, Job, Manifest, Measurement, Result, Segment, TranscriptPart, audio,
    engine::Engines,
    storage::{Store, atomic_json, read_json},
};
use serde_json::{Value, json};
use std::{fs, time::Instant};
use uuid::Uuid;

#[derive(Clone)]
pub struct Pipeline {
    pub store: Store,
    pub engines: Engines,
}

impl Pipeline {
    pub async fn transcribe(&self, job: &Job, chunk: &Chunk) -> Result<String> {
        let dir = self.store.job_dir(&job.id)?;
        let name = format!("transcript-{}.json", chunk.index);
        let path = dir.join(&name);
        if path.exists() {
            let _: TranscriptPart = read_json(&path)?;
            return Ok(name);
        }
        let pcm = audio::read_pcm(&dir.join("audio.pcm"), chunk.start, chunk.end)?;
        let mut part = self
            .engines
            .transcribe(pcm, &job.options, &job.id, chunk.index)
            .await?;
        part.segments = audio::owned_segments(chunk, part.segments)?;
        atomic_json(&path, &part)?;
        atomic_json(
            &dir.join("progress.json"),
            &json!({"stage": "transcription", "completed_chunks": chunk.index + 1}),
        )?;
        Ok(name)
    }

    pub async fn diarize(&self, job: &Job, chunk: &Chunk) -> Result<String> {
        let dir = self.store.job_dir(&job.id)?;
        let name = format!("speakers-{}.json", chunk.index);
        let path = dir.join(&name);
        if path.exists() {
            let _: Value = read_json(&path)?;
            return Ok(name);
        }
        let pcm = audio::read_pcm(&dir.join("audio.pcm"), chunk.start, chunk.end)?;
        let started = Instant::now();
        let mut result = self.engines.diarize(&pcm, &job.id, chunk.index).await?;
        let turns = result["turns"]
            .as_array_mut()
            .ok_or_else(|| Failure("Invalid speaker turns".into()))?;
        for turn in turns {
            let start = turn["start"]
                .as_f64()
                .filter(|x| x.is_finite())
                .ok_or_else(|| Failure("Invalid speaker time".into()))?;
            let end = turn["end"]
                .as_f64()
                .filter(|x| x.is_finite())
                .ok_or_else(|| Failure("Invalid speaker time".into()))?;
            if start < 0.
                || end < start
                || end > (chunk.end - chunk.start) as f64 / audio::RATE as f64 + 0.1
            {
                return Err(Failure("Speaker turn outside chunk".into()));
            }
            turn["start"] = json!(start + chunk.start as f64 / audio::RATE as f64);
            turn["end"] = json!(end + chunk.start as f64 / audio::RATE as f64);
            turn["speaker"] = json!(format!(
                "chunk-{}:{}",
                chunk.index,
                turn["speaker"].as_str().unwrap_or("unknown")
            ));
        }
        result["measurement"] = serde_json::to_value(Measurement {
            stage: "diarization".into(),
            provider: crate::Provider::Modal,
            seconds: started.elapsed().as_secs_f64(),
            model: "nvidia/Nemotron-3-Diarization".into(),
        })?;
        result["speaker_scope"] = json!("chunk; cross-chunk identity not resolved");
        atomic_json(&path, &result)?;
        Ok(name)
    }

    pub fn merge(&self, job: &Job, manifest: &Manifest) -> Result<Vec<String>> {
        let dir = self.store.job_dir(&job.id)?;
        let mut segments: Vec<Segment> = Vec::new();
        for chunk in &manifest.chunks {
            let part: TranscriptPart =
                read_json(&dir.join(format!("transcript-{}.json", chunk.index)))?;
            segments.extend(part.segments);
        }
        segments.sort_by(|a, b| a.start.total_cmp(&b.start));
        atomic_json(&dir.join("transcript.json"), &segments)?;
        let text = segments
            .iter()
            .map(|s| format!("[{:.2}–{:.2}] {}\n", s.start, s.end, s.text.trim()))
            .collect::<String>();
        let sections = audio::text_sections(&text, 9000);
        let mut references = Vec::new();
        for (i, section) in sections.into_iter().enumerate() {
            let name = format!("section-input-{i}.json");
            atomic_json(&dir.join(&name), &section)?;
            references.push(name);
        }
        Ok(references)
    }

    pub async fn summarize(
        &self,
        job: &Job,
        input: &str,
        key: &str,
        reduction: bool,
    ) -> Result<String> {
        let dir = self.store.job_dir(&job.id)?;
        let name = format!("{key}.json");
        let path = dir.join(&name);
        if path.exists() {
            let _: Value = read_json(&path)?;
            return Ok(name);
        }
        let text: String = read_json(&dir.join(input))?;
        let request_id =
            Uuid::new_v5(&Uuid::NAMESPACE_OID, format!("{}:{key}", job.id).as_bytes()).to_string();
        let (output, measurement) = self
            .engines
            .understand(
                &text,
                &job.options.understanding,
                &request_id,
                reduction,
                &job.options.categories,
            )
            .await?;
        atomic_json(
            &path,
            &json!({"output": output, "measurement": measurement, "source": input, "derived_from_summaries": reduction}),
        )?;
        Ok(name)
    }

    pub fn group(&self, job: &Job, references: &[String], level: usize) -> Result<Vec<String>> {
        let dir = self.store.job_dir(&job.id)?;
        let mut groups = Vec::new();
        let mut text = String::new();
        // Two summaries per reduce node: each is <= 1200 Unicode chars, so even
        // four-byte text fits the 12 KB endpoint bound. Every leaf participates.
        for (i, reference) in references.iter().enumerate() {
            let data: Value = read_json(&dir.join(reference))?;
            text.push_str(&format!(
                "Section {}:\n{}\n\n",
                i + 1,
                data["output"]["summary"]
                    .as_str()
                    .ok_or_else(|| Failure("Missing section summary".into()))?
            ));
            if i % 2 == 1 || i + 1 == references.len() {
                let name = format!("reduce-input-{level}-{}.json", groups.len());
                atomic_json(&dir.join(&name), &text)?;
                atomic_json(
                    &dir.join(format!("reduce-sources-{level}-{}.json", groups.len())),
                    &references[i.saturating_sub(i % 2)..=i],
                )?;
                groups.push(name);
                text.clear();
            }
        }
        Ok(groups)
    }

    pub fn finish(
        &self,
        job: &Job,
        manifest: &Manifest,
        summary: Option<&String>,
        section_count: usize,
    ) -> Result<String> {
        let dir = self.store.job_dir(&job.id)?;
        let output = match summary {
            Some(name) => read_json::<Value>(&dir.join(name))?["output"].clone(),
            None => {
                json!({"titles": ["No speech detected"], "summary": "", "tags": [], "category": "other"})
            }
        };
        let mut measurements = Vec::new();
        for entry in fs::read_dir(&dir)? {
            let entry = entry?;
            if entry.path().extension().and_then(|s| s.to_str()) != Some("json") {
                continue;
            }
            let data: Value = read_json(&entry.path())?;
            if !data["measurement"].is_null() {
                measurements.push(data["measurement"].clone());
            }
        }
        let result = json!({"job_id": job.id, "audio_sha256": job.audio_sha256, "duration_seconds": manifest.samples as f64 / audio::RATE as f64,
            "transcript_artifact": "transcript.json", "metadata": output, "source_sections": section_count,
            "summary_method": "all sections, hierarchical synthesis", "measurements": measurements,
            "billing": {"actual_usd": null, "note": "Measured call times include waiting/loading; they are not Modal billable GPU time. Reconcile with provider billing."},
            "speaker_scope": if job.options.diarization {"chunk only"} else {"not requested"},
            "boundary_alignment": "silence-aware cuts, overlap midpoint ownership; segment-level alignment is approximate"});
        atomic_json(&dir.join("result.json"), &result)?;
        // An immutable local outbox event. A push adapter must acknowledge/dedupe by job_id.
        atomic_json(
            &dir.join("ready-event.json"),
            &json!({"event_id": job.id, "type": "recording.processed", "job_id": job.id}),
        )?;
        atomic_json(
            &dir.join("progress.json"),
            &json!({"stage": "complete", "completed_chunks": manifest.chunks.len()}),
        )?;
        Ok("result.json".into())
    }
}
