# Repository Guidelines

## Project Structure & Module Organization

This workspace currently contains one distribution artifact: `Plaud_+AI+Work+Companion_4.5.0_APKPure.xapk`. It is a ZIP-compatible Android package containing the base APK, language and device configuration APKs, `manifest.json`, and `icon.png`. The manifest identifies package `ai.plaud.android.plaud`, version `4.5.0` (code `1353`).

There are no source, test, or standalone asset directories. If tooling is added, place reusable scripts in `scripts/`, their tests in `tests/`, and investigation notes in `docs/`. Keep temporary extracted files outside the workspace.

## Build, Test, and Development Commands

No application build or local development command is configured. Run these inspection commands from the workspace root:

- `unzip -l 'Plaud_+AI+Work+Companion_4.5.0_APKPure.xapk'` lists archive contents without extracting them.
- `unzip -p 'Plaud_+AI+Work+Companion_4.5.0_APKPure.xapk' manifest.json` displays package metadata.
- `unzip -t 'Plaud_+AI+Work+Companion_4.5.0_APKPure.xapk'` checks archive integrity.
- `shasum -a 256 'Plaud_+AI+Work+Companion_4.5.0_APKPure.xapk'` computes a checksum for comparisons.

## Coding Style & Naming Conventions

No formatter, linter, or language-specific style is configured. For new tooling, use descriptive filenames such as `inspect_xapk.py`, four-space Python indentation, and explicit input/output paths. Quote archive paths in shell commands. Document dependencies and invocation examples alongside new scripts.

## Testing Guidelines

No testing framework or coverage threshold exists. Archive integrity checks do not validate application behavior. For new scripts, add tests covering missing inputs, malformed archives, and metadata parsing; document the exact test command. Use `test_*.py` filenames for Python tests.

## Commit & Pull Request Guidelines

This directory has no Git metadata, so no historical commit convention can be inferred. If version control is introduced, use short, imperative subjects such as `Add archive metadata inspector`. Pull requests should explain purpose, affected files, validation commands and results, and any artifact provenance or checksum changes.

## Artifact Handling

Preserve the supplied XAPK unchanged. Avoid committing extracted APKs, generated output, credentials, or personal recordings. Record tool versions and reproducible commands when documenting findings.
