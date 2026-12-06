use crate::{Chunk, Failure, Manifest, Result, Segment};
use std::{
    fs::{self, File},
    io::{Read, Seek, SeekFrom},
    path::Path,
};
use tokio::process::Command;

pub const RATE: u64 = 16000;
const CORE: u64 = 110 * RATE;
const OVERLAP: u64 = 2 * RATE;

/// Decode to disk, never materializing an hours-long PCM buffer in memory.
pub async fn prepare(source: &Path, dir: &Path) -> Result<Manifest> {
    let manifest_path = dir.join("manifest.json");
    if manifest_path.exists() {
        return crate::storage::read_json(&manifest_path);
    }
    let pcm = dir.join("audio.pcm");
    let tmp = dir.join("audio.decoding");
    let status = Command::new("ffmpeg")
        .args(["-nostdin", "-v", "error", "-y", "-i"])
        .arg(source)
        .args([
            "-vn", "-ac", "1", "-ar", "16000", "-t", "86401", "-f", "s16le",
        ])
        .arg(&tmp)
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .kill_on_drop(true)
        .status()
        .await?;
    if !status.success() {
        return Err(Failure("Audio decoding failed".into()));
    }
    let samples = fs::metadata(&tmp)?.len() / 2;
    if !(1600..=86400 * RATE).contains(&samples) {
        let _ = fs::remove_file(tmp);
        return Err(Failure(
            "Audio must be between 0.1 seconds and 24 hours".into(),
        ));
    }
    File::open(&tmp)?.sync_all()?;
    fs::rename(&tmp, &pcm)?;
    let mut chunks = Vec::new();
    let mut start = 0;
    while start < samples {
        let target = (start + CORE).min(samples);
        let end = if target == samples {
            target
        } else {
            quiet_boundary(&pcm, target, samples)?
        };
        chunks.push(Chunk {
            index: chunks.len(),
            core_start: start,
            core_end: end,
            start: start.saturating_sub(OVERLAP),
            end: (end + OVERLAP).min(samples),
        });
        start = end;
    }
    let manifest = Manifest { samples, chunks };
    crate::storage::atomic_json(&manifest_path, &manifest)?;
    Ok(manifest)
}

fn quiet_boundary(pcm: &Path, target: u64, samples: u64) -> Result<u64> {
    let start = target.saturating_sub(RATE);
    let end = (target + RATE).min(samples);
    let data = read_pcm(pcm, start, end)?;
    let mut best = (f64::MAX, target);
    for (i, window) in data.chunks((RATE / 4) as usize).enumerate() {
        let energy = window.iter().map(|x| (*x as f64).powi(2)).sum::<f64>() / window.len() as f64;
        if energy < best.0 {
            best = (
                energy,
                start + i as u64 * RATE / 4 + window.len() as u64 / 2,
            );
        }
    }
    // If there is no quiet boundary, keep predictable windows instead of guessing a pause.
    Ok(if best.0 < 300_f64.powi(2) {
        best.1
    } else {
        target
    })
}

pub fn read_pcm(path: &Path, start: u64, end: u64) -> Result<Vec<i16>> {
    if end < start || end - start > 120 * RATE {
        return Err(Failure("Invalid chunk range".into()));
    }
    let mut file = File::open(path)?;
    file.seek(SeekFrom::Start(start * 2))?;
    let mut data = vec![0; ((end - start) * 2) as usize];
    file.read_exact(&mut data)?;
    Ok(data
        .chunks_exact(2)
        .map(|b| i16::from_le_bytes([b[0], b[1]]))
        .collect())
}

pub fn wav_bytes(samples: &[i16]) -> Result<Vec<u8>> {
    let mut cursor = std::io::Cursor::new(Vec::new());
    let spec = hound::WavSpec {
        channels: 1,
        sample_rate: 16000,
        bits_per_sample: 16,
        sample_format: hound::SampleFormat::Int,
    };
    {
        let mut writer = hound::WavWriter::new(&mut cursor, spec)
            .map_err(|_| Failure("WAV encoding failed".into()))?;
        for sample in samples {
            writer
                .write_sample(*sample)
                .map_err(|_| Failure("WAV encoding failed".into()))?;
        }
        writer
            .finalize()
            .map_err(|_| Failure("WAV encoding failed".into()))?;
    }
    Ok(cursor.into_inner())
}

/// Keep the owning core's words/segments and restore recording-relative time.
/// Segment-only backends have coarser boundary accuracy than token timestamps.
pub fn owned_segments(chunk: &Chunk, segments: Vec<Segment>) -> Result<Vec<Segment>> {
    let offset = chunk.start as f64 / RATE as f64;
    let duration = (chunk.end - chunk.start) as f64 / RATE as f64;
    let mut out = Vec::new();
    for mut s in segments {
        if !s.start.is_finite() || !s.end.is_finite() || s.end < s.start {
            return Err(Failure("Model returned invalid timestamps".into()));
        }
        s.start = s.start.clamp(0., duration) + offset;
        s.end = s.end.clamp(0., duration) + offset;
        let middle = (s.start + s.end) / 2.;
        if middle >= chunk.core_start as f64 / RATE as f64
            && middle < chunk.core_end as f64 / RATE as f64
            && !s.text.trim().is_empty()
        {
            out.push(s);
        }
    }
    Ok(out)
}

/// Every character is retained; boundaries obey the backend's UTF-8 byte limit.
pub fn text_sections(text: &str, max_bytes: usize) -> Vec<String> {
    assert!(max_bytes >= 4);
    let mut sections = Vec::new();
    let mut current = String::new();
    for c in text.chars() {
        if current.len() + c.len_utf8() > max_bytes {
            sections.push(std::mem::take(&mut current));
        }
        current.push(c);
    }
    if !current.is_empty() {
        sections.push(current);
    }
    sections
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn multilingual_sections_are_lossless() {
        let input = "नमस्ते 🌎 hello ".repeat(2000);
        let parts = text_sections(&input, 9000);
        assert_eq!(parts.concat(), input);
        assert!(parts.iter().all(|p| p.len() <= 9000));
    }
    #[test]
    fn overlap_has_single_owner_and_absolute_timestamps() {
        let chunk = Chunk {
            index: 1,
            core_start: 110 * RATE,
            core_end: 220 * RATE,
            start: 108 * RATE,
            end: 222 * RATE,
        };
        let got = owned_segments(
            &chunk,
            vec![
                Segment {
                    start: 0.,
                    end: 1.,
                    text: "previous".into(),
                },
                Segment {
                    start: 2.,
                    end: 3.,
                    text: "current".into(),
                },
                Segment {
                    start: 113.,
                    end: 114.,
                    text: "next".into(),
                },
            ],
        )
        .unwrap();
        assert_eq!(got.len(), 1);
        assert_eq!(got[0].start, 110.);
        assert!(
            owned_segments(
                &chunk,
                vec![Segment {
                    start: f64::NAN,
                    end: 2.,
                    text: "bad".into()
                }]
            )
            .is_err()
        );
    }
}
