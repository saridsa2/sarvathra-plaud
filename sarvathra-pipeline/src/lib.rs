pub mod assistant;
pub mod audio;
pub mod engine;
pub mod llm;
pub mod pipeline;
pub mod storage;

use serde::{Deserialize, Serialize};

#[derive(Debug, thiserror::Error, Serialize, Deserialize)]
#[error("{0}")]
pub struct Failure(pub String);

pub type Result<T> = std::result::Result<T, Failure>;

impl From<std::io::Error> for Failure {
    fn from(_: std::io::Error) -> Self {
        Self("File operation failed".into())
    }
}
impl From<serde_json::Error> for Failure {
    fn from(_: serde_json::Error) -> Self {
        Self("Invalid JSON artifact".into())
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Provider {
    Mac,
    Modal,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Options {
    pub transcription: Provider,
    pub understanding: Provider,
    pub language: Option<String>,
    #[serde(default)]
    pub diarization: bool,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub categories: Vec<Category>,
}

impl Default for Options {
    fn default() -> Self {
        Self {
            transcription: Provider::Mac,
            understanding: Provider::Mac,
            language: None,
            diarization: false,
            categories: Vec::new(),
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Category {
    pub id: String,
    pub name: String,
    pub description: String,
}

pub fn validate_categories(values: &[Category]) -> Result<()> {
    let mut ids = std::collections::HashSet::new();
    if values.len() > 32
        || values.iter().any(|c| {
            c.id.is_empty()
                || c.id.len() > 60
                || !c
                    .id
                    .bytes()
                    .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
                || !ids.insert(c.id.clone())
                || c.name.trim().is_empty()
                || c.name.chars().count() > 40
                || c.description.trim().is_empty()
                || c.description.chars().count() > 1000
        })
    {
        return Err(Failure("Invalid recording categories".into()));
    }
    Ok(())
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Job {
    pub id: String,
    pub audio_sha256: String,
    pub configuration: String,
    pub options: Options,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Segment {
    pub start: f64,
    pub end: f64,
    pub text: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Chunk {
    pub index: usize,
    pub core_start: u64,
    pub core_end: u64,
    pub start: u64,
    pub end: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Manifest {
    pub samples: u64,
    pub chunks: Vec<Chunk>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Measurement {
    pub stage: String,
    pub provider: Provider,
    pub seconds: f64,
    pub model: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct TranscriptPart {
    pub segments: Vec<Segment>,
    pub measurement: Measurement,
}
