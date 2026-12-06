use sarvathra_pipeline::{
    Options, audio,
    storage::{Store, read_json},
};
use std::fs;

#[test]
fn uploads_are_content_addressed_and_options_change_identity() {
    let temp = tempfile::tempdir().unwrap();
    let store = Store::new(temp.path().join("data")).unwrap();
    let file = temp.path().join("input");
    fs::write(&file, b"original audio bytes").unwrap();
    let first = store.ingest(&file, Options::default()).unwrap();
    let second = store.ingest(&file, Options::default()).unwrap();
    assert_eq!(first.id, second.id);
    let categorized = Options {
        categories: vec![sarvathra_pipeline::Category {
            id: "reading".into(),
            name: "Reading".into(),
            description: "Book discussions".into(),
        }],
        ..Options::default()
    };
    assert_ne!(first.id, store.ingest(&file, categorized).unwrap().id);
    let changed = Options {
        language: Some("hi".into()),
        ..Options::default()
    };
    assert_ne!(first.id, store.ingest(&file, changed).unwrap().id);
    assert_eq!(
        fs::read(store.source(&first.audio_sha256).unwrap()).unwrap(),
        b"original audio bytes"
    );
    assert!(store.job_dir("../escape").is_err());
    assert!(store.source("../../escape").is_err());
    fs::write(&file, b"").unwrap();
    assert!(store.ingest(&file, Options::default()).is_err());
}

#[tokio::test]
async fn decoding_is_bounded_and_chunk_cores_cover_every_sample() {
    let temp = tempfile::tempdir().unwrap();
    let source = temp.path().join("sample.wav");
    let spec = hound::WavSpec {
        channels: 1,
        sample_rate: 16000,
        bits_per_sample: 16,
        sample_format: hound::SampleFormat::Int,
    };
    let mut writer = hound::WavWriter::create(&source, spec).unwrap();
    for n in 0..241 * 16000 {
        let signal = if n % (110 * 16000) > 109 * 16000 {
            0
        } else {
            ((n as f32 / 10.).sin() * 2000.) as i16
        };
        writer.write_sample(signal).unwrap();
    }
    writer.finalize().unwrap();
    let dir = temp.path().join("job");
    fs::create_dir(&dir).unwrap();
    let manifest = audio::prepare(&source, &dir).await.unwrap();
    assert_eq!(manifest.samples, 241 * 16000);
    assert_eq!(manifest.chunks.first().unwrap().core_start, 0);
    assert_eq!(manifest.chunks.last().unwrap().core_end, manifest.samples);
    for pair in manifest.chunks.windows(2) {
        assert_eq!(pair[0].core_end, pair[1].core_start);
    }
    assert!(
        manifest
            .chunks
            .iter()
            .all(|c| c.end - c.start <= 120 * 16000)
    );
    let first = &manifest.chunks[0];
    let samples = audio::read_pcm(&dir.join("audio.pcm"), first.start, first.end).unwrap();
    let wav = audio::wav_bytes(&samples).unwrap();
    let reader = hound::WavReader::new(std::io::Cursor::new(wav)).unwrap();
    assert_eq!(reader.duration() as u64, first.end - first.start);
    assert_eq!(reader.spec().sample_rate, 16000);
    let cached: sarvathra_pipeline::Manifest = read_json(&dir.join("manifest.json")).unwrap();
    assert_eq!(cached.chunks.len(), manifest.chunks.len());
}
