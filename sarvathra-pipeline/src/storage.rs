use crate::{Failure, Job, Options, Result};
use serde::{Serialize, de::DeserializeOwned};
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    path::{Path, PathBuf},
};
use uuid::Uuid;

#[derive(Clone)]
pub struct Store {
    pub root: PathBuf,
}

impl Store {
    pub fn new(root: PathBuf) -> Result<Self> {
        fs::create_dir_all(root.join("audio"))?;
        fs::create_dir_all(root.join("jobs"))?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&root, fs::Permissions::from_mode(0o700))?;
        }
        Ok(Self { root })
    }
    pub fn job_dir(&self, id: &str) -> Result<PathBuf> {
        Uuid::parse_str(id).map_err(|_| Failure("Invalid job ID".into()))?;
        Ok(self.root.join("jobs").join(id))
    }
    pub fn source(&self, digest: &str) -> Result<PathBuf> {
        if digest.len() != 64 || !digest.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err(Failure("Invalid audio digest".into()));
        }
        Ok(self.root.join("audio").join(digest))
    }
    pub fn ingest(&self, input: &Path, options: Options) -> Result<Job> {
        let temp = self
            .root
            .join("audio")
            .join(format!("{}.upload", Uuid::new_v4()));
        let result = (|| {
            let mut src = File::open(input)?;
            let mut out = private_file(&temp)?;
            let mut hash = Sha256::new();
            let mut bytes = 0_u64;
            let mut buf = [0_u8; 65536];
            loop {
                let n = src.read(&mut buf)?;
                if n == 0 {
                    break;
                }
                bytes += n as u64;
                if bytes > 2 * 1024 * 1024 * 1024 {
                    return Err(Failure("Audio exceeds 2 GiB".into()));
                }
                hash.update(&buf[..n]);
                out.write_all(&buf[..n])?;
            }
            if bytes == 0 {
                return Err(Failure("Empty audio".into()));
            }
            out.sync_all()?;
            let digest = hex::encode(hash.finalize());
            let target = self.source(&digest)?;
            fs::rename(&temp, target)?;
            let configuration = configuration_fingerprint(&options)?;
            let identity = format!(
                "pipeline-v1:{configuration}:{digest}:{}",
                serde_json::to_string(&options)?
            );
            let id = Uuid::new_v5(&Uuid::NAMESPACE_OID, identity.as_bytes()).to_string();
            let job = Job {
                id,
                audio_sha256: digest,
                configuration,
                options,
            };
            let dir = self.job_dir(&job.id)?;
            fs::create_dir_all(&dir)?;
            atomic_json(&dir.join("job.json"), &job)?;
            Ok(job)
        })();
        let _ = fs::remove_file(temp);
        result
    }
}

/// Bind cached work to model configuration. Never include credentials in this hash.
pub fn configuration_fingerprint(options: &Options) -> Result<String> {
    let mut config = serde_json::json!({"revision": "ts-rust-v1"});
    if options.transcription == crate::Provider::Mac {
        let path = std::env::var("SARVATHRA_WHISPER_MODEL").unwrap_or_default();
        let metadata = fs::metadata(&path).ok();
        config["whisper_path"] = path.into();
        config["whisper_size"] = metadata.as_ref().map(|m| m.len()).into();
        config["whisper_modified"] = metadata
            .and_then(|m| m.modified().ok())
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|t| t.as_nanos().to_string())
            .into();
    }
    if options.understanding == crate::Provider::Mac {
        config["llm_protocol"] = "openai-json-schema-v1".into();
        config["llm"] = std::env::var("SARVATHRA_LLM_MODEL")
            .unwrap_or(crate::llm::DEFAULT_MODEL.into())
            .into();
        config["llm_origin"] = std::env::var("SARVATHRA_LLM_ORIGIN")
            .unwrap_or(crate::llm::DEFAULT_ORIGIN.into())
            .into();
    }
    if options.transcription == crate::Provider::Modal
        || options.understanding == crate::Provider::Modal
        || options.diarization
    {
        config["modal_origin"] = std::env::var("SARVATHRA_MODAL_ORIGIN")
            .unwrap_or_default()
            .into();
    }
    // Increment when replacing model weights or serving configuration.
    config["model_revision"] = std::env::var("SARVATHRA_MODEL_REVISION")
        .unwrap_or("1".into())
        .into();
    Ok(hex::encode(Sha256::digest(serde_json::to_vec(&config)?)))
}

pub fn private_file(path: &Path) -> Result<File> {
    let mut options = OpenOptions::new();
    options.create_new(true).write(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    Ok(options.open(path)?)
}

pub fn atomic_json(path: &Path, value: &(impl Serialize + ?Sized)) -> Result<()> {
    let tmp = path.with_extension(format!("{}.tmp", Uuid::new_v4()));
    let mut file = private_file(&tmp)?;
    serde_json::to_writer(&mut file, value)?;
    file.sync_all()?;
    fs::rename(&tmp, path)?;
    File::open(
        path.parent()
            .ok_or_else(|| Failure("Missing parent".into()))?,
    )?
    .sync_all()?;
    Ok(())
}

pub fn read_json<T: DeserializeOwned>(path: &Path) -> Result<T> {
    Ok(serde_json::from_reader(File::open(path)?)?)
}
