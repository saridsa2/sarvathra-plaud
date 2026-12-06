use clap::{Parser, Subcommand};
use sarvathra_pipeline::{
    Job, Manifest, Options, Provider, audio,
    engine::Engines,
    pipeline::Pipeline,
    storage::{Store, configuration_fingerprint, read_json},
};
use serde::Deserialize;
use serde_json::json;
use std::{
    io::{BufRead, Read, Write},
    path::PathBuf,
};

#[derive(Parser)]
struct Args {
    #[arg(long, env = "SARVATHRA_PIPELINE_DATA")]
    data: PathBuf,
    #[command(subcommand)]
    command: Action,
}
#[derive(Subcommand)]
enum Action {
    Ingest {
        file: PathBuf,
        #[arg(long)]
        cloud: bool,
        #[arg(long)]
        diarize: bool,
        #[arg(long)]
        language: Option<String>,
        #[arg(long)]
        categories_stdin: bool,
    },
    /// One JSON request on stdin, one small JSON artifact reference on stdout.
    Step,
    /// Persistent JSON-lines processor; shares model weights across operations.
    Serve,
}
#[derive(Deserialize)]
#[serde(tag = "operation", rename_all = "snake_case", deny_unknown_fields)]
enum Operation {
    Inference {
        job_id: String,
        kind: String,
        request: serde_json::Value,
    },
    Prepare {
        job_id: String,
    },
    Transcribe {
        job_id: String,
        index: usize,
    },
    Diarize {
        job_id: String,
        index: usize,
    },
    Merge {
        job_id: String,
    },
    Summarize {
        job_id: String,
        input: String,
        key: String,
        reduction: bool,
    },
    Group {
        job_id: String,
        references: Vec<String>,
        level: usize,
    },
    Finish {
        job_id: String,
        summary: Option<String>,
        section_count: usize,
    },
}
impl Operation {
    fn id(&self) -> &str {
        match self {
            Self::Inference { job_id, .. }
            | Self::Prepare { job_id }
            | Self::Transcribe { job_id, .. }
            | Self::Diarize { job_id, .. }
            | Self::Merge { job_id }
            | Self::Summarize { job_id, .. }
            | Self::Group { job_id, .. }
            | Self::Finish { job_id, .. } => job_id,
        }
    }
}
fn reference(name: &str) -> anyhow::Result<()> {
    anyhow::ensure!(
        !name.is_empty()
            && name.len() <= 200
            && name
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || b"_-.".contains(&c))
            && !name.contains(".."),
        "Invalid artifact reference"
    );
    Ok(())
}
#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let args = Args::parse();
    let store = Store::new(args.data)?;
    let output = match args.command {
        Action::Ingest {
            file,
            cloud,
            diarize,
            language,
            categories_stdin,
        } => {
            anyhow::ensure!(
                !diarize || cloud,
                "Diarization requires explicit cloud mode"
            );
            let categories = if categories_stdin {
                let mut data = String::new();
                std::io::stdin().take(131073).read_to_string(&mut data)?;
                anyhow::ensure!(data.len() <= 131072, "Categories exceed limit");
                serde_json::from_str::<Vec<sarvathra_pipeline::Category>>(&data)?
            } else {
                Vec::new()
            };
            sarvathra_pipeline::validate_categories(&categories)?;
            let provider = if cloud {
                Provider::Modal
            } else {
                Provider::Mac
            };
            serde_json::to_value(store.ingest(
                &file,
                Options {
                    transcription: provider.clone(),
                    understanding: provider,
                    language,
                    diarization: diarize,
                    categories,
                },
            )?)?
        }
        Action::Serve => {
            let engines = Engines::from_env()?;
            let mut input = std::io::stdin().lock();
            loop {
                let mut line = String::new();
                if input.read_line(&mut line)? == 0 {
                    break;
                }
                anyhow::ensure!(line.len() <= 1024 * 1024, "Request too large");
                let result = match serde_json::from_str::<Operation>(&line) {
                    Ok(operation) => execute(store.clone(), engines.clone(), operation).await,
                    Err(_) => Err(anyhow::anyhow!("Invalid operation")),
                };
                let response = match result {
                    Ok(value) => json!({"ok": true, "result": value}),
                    Err(_) => {
                        json!({"ok": false, "error": "Processing step failed; saved artifacts retained"})
                    }
                };
                println!("{}", response);
                std::io::stdout().flush()?;
            }
            return Ok(());
        }
        Action::Step => {
            let mut request = String::new();
            std::io::stdin()
                .take(1024 * 1024)
                .read_to_string(&mut request)?;
            let operation: Operation = serde_json::from_str(&request)?;
            execute(store, Engines::from_env()?, operation).await?
        }
    };
    println!("{}", serde_json::to_string(&output)?);
    Ok(())
}

async fn execute(
    store: Store,
    engines: Engines,
    operation: Operation,
) -> anyhow::Result<serde_json::Value> {
    if let Operation::Inference { kind, request, .. } = &operation {
        return Ok(engines.assistant(kind, request).await?);
    }
    let dir = store.job_dir(operation.id())?;
    let mut lock_options = std::fs::OpenOptions::new();
    lock_options
        .create(true)
        .truncate(false)
        .read(true)
        .write(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        lock_options.mode(0o600);
    }
    // A worker may outlive a crashed orchestrator. Serialize recovered
    // workers with it so cached steps and decoded files stay consistent.
    let _job_lock = lock_options.open(dir.join("worker.lock"))?;
    _job_lock.lock()?;
    let job: Job = read_json(&dir.join("job.json"))?;
    anyhow::ensure!(
        job.configuration == configuration_fingerprint(&job.options)?,
        "Model configuration changed; restore it to resume or import a new job"
    );
    let pipeline = Pipeline { store, engines };
    let output = match operation {
        Operation::Prepare { .. } => serde_json::to_value(
            audio::prepare(&pipeline.store.source(&job.audio_sha256)?, &dir).await?,
        )?,
        op => {
            let manifest: Manifest = read_json(&dir.join("manifest.json"))?;
            match op {
                Operation::Transcribe { index, .. } => json!(
                    pipeline
                        .transcribe(
                            &job,
                            manifest
                                .chunks
                                .get(index)
                                .ok_or_else(|| anyhow::anyhow!("Invalid chunk"))?
                        )
                        .await?
                ),
                Operation::Diarize { index, .. } => json!(
                    pipeline
                        .diarize(
                            &job,
                            manifest
                                .chunks
                                .get(index)
                                .ok_or_else(|| anyhow::anyhow!("Invalid chunk"))?
                        )
                        .await?
                ),
                Operation::Merge { .. } => json!(pipeline.merge(&job, &manifest)?),
                Operation::Summarize {
                    input,
                    key,
                    reduction,
                    ..
                } => {
                    reference(&input)?;
                    reference(&key)?;
                    json!(pipeline.summarize(&job, &input, &key, reduction).await?)
                }
                Operation::Group {
                    references, level, ..
                } => {
                    for name in &references {
                        reference(name)?;
                    }
                    json!(pipeline.group(&job, &references, level)?)
                }
                Operation::Finish {
                    summary,
                    section_count,
                    ..
                } => {
                    if let Some(name) = &summary {
                        reference(name)?;
                    }
                    json!(pipeline.finish(&job, &manifest, summary.as_ref(), section_count)?)
                }
                Operation::Prepare { .. } | Operation::Inference { .. } => unreachable!(),
            }
        }
    };
    Ok(output)
}
