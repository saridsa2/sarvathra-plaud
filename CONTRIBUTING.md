# Contributing

This monorepo preserves the original workspace's `AGENTS.md` unchanged. Its
single-XAPK inventory is historical; use the root README for the current layout.

## Development

Keep shared mobile UI in `sarvathra-mobile/app/features/companion/`, native device
code in `sarvathra-mobile/modules/`, and reproducible native project changes in
Expo config plugins. The generated `ios/` and `android/` directories are ignored;
never put the only copy of a native fix there. Generate licensed icons using the
root setup command before compiling mobile.

Use the existing TypeScript formatting configuration, four-space Python indentation,
and `cargo fmt` for Rust. Keep lockfiles with their owning component. Avoid renaming
component directories without updating relative paths and deployment installers.

## Checks

Run relevant checks from the named component directory:

| Component | Commands |
| --- | --- |
| Mobile | `pnpm compile`, `pnpm test --runInBand`, `pnpm lint:check` |
| iOS recorder | `sh scripts/check-recorder.sh` in mobile (macOS, OpenSSL, FFmpeg) |
| Android recorder | `sh scripts/check-android-recorder.sh` after Expo Android prebuild |
| Edge | `npm ci`, `npm run check`, `npm test` |
| Rust pipeline | `cargo test` |
| DBOS | `npm ci`, `npm run build`, `npm test` in `sarvathra-pipeline/orchestrator` (recovery tests require PostgreSQL) |
| Knowledge | `uv sync`, `uv run pytest -q`, `uv run ruff check .` |

Tests use synthetic fixtures. Hardware imports, playback, Bluetooth reconnects,
foldable layouts and notification delivery still require physical-device checks.
Do not treat a successful compile as evidence of those behaviors.

## Changes and publishing

Use short imperative commits. Describe the affected behavior, validation and any
configuration changes in pull requests. Run `gitleaks dir . --redact` and review
staged files before publishing. Private provisioning belongs outside the repository;
ignore rules are not a substitute for checking staged content. Do not commit
recordings, personal transcripts, model weights, licensed icon paths, signing keys
or extracted APK/firmware. Do not introduce a license for third-party code or grant
redistribution rights to assets you do not own.
