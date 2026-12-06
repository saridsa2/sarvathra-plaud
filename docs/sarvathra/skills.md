# Recording agents — skills

5 December 2026 · Current app scope; supersedes workflow and library-wide agent execution proposals for this application.

The separate personal agent builder remains a specification in `../personal-agent-builder/SPEC.md`. It is not being introduced into the recording companion.

## Behavior

An agent is a saved name and instructions. Every active agent runs automatically against each newly completed recording transcript. There is no workflow editor, connector step, recording picker, or manual Run button. Recording completion means the existing batch transcription and metadata pipeline has reached its completed state; receiving audio alone is not sufficient evidence for a skill. No-speech recordings do not invoke agents.

Create/edit agents on either iPhone or iPad. Saving makes the skill eligible for subsequent completion events. Archive stops future invocations while preserving existing runs; restore re-enables it. Retry and Stop operate on an existing run. Existing recordings are not automatically backfilled on upgrade or when creating/restoring an agent.

Results identify the recording and saved skill revision, show verified source links, and disclose sampled evidence. The current inference contract accepts at most 120 passages and 8,000 UTF-8 bytes of passage text plus repeated titles. Short transcripts are passed in full; longer ones are sampled across their duration, with excerpts labelled. This is not exhaustive analysis of long recordings.

## Execution and recovery

- The native processing actor freezes a credential-free event alongside the completed recording job using an atomic protected write. The stable transcription session ID is the event ID. The event contains canonical passage IDs, timing, text, and title.
- Submission is independent of mounting the Agents tab. It is attempted after completion, with pending deliveries retried by native state refresh at most once per minute. A visible Retry submission action is also available.
- Until acceptance, mobile suspension or lack of connectivity can delay submission. The event survives restart; existing pre-upgrade completed jobs have no event and remain untouched. Once accepted, backend alarms execute skills without the app remaining open.
- The authenticated completion endpoint atomically snapshots all active skills at first receipt, writes their queued runs, and saves an idempotency receipt. A duplicate returns the original run IDs; changed input under the same ID conflicts. Even a zero-skill receipt prevents later accidental backfill.
- Each run freezes instructions and evidence. Up to four workflow-runner jobs are active; additional skill runs wait. Shared inference backpressure retains the same request identity and retries later.
- Failures remain retryable results; no external connector actions are executed by a skill. Push notifications use the existing generic agent-result notification path and are optional.
- Results retain the existing seven-day expiry. Completion receipts persist after result expiry to prevent delayed events from running again. Receipt compaction and longer result retention remain future work.

The first receipt determines eligible skill revisions when an offline completion is delivered later. Pending delivery does not freeze backend definitions before the server receives the event.

## Interfaces

- `GET /v1/skills`: active and archived skill definitions, containing only ID, name, revision, instructions, and update time.
- `POST /v1/skills`: optimistic-revision save of a name and instructions (60 / 2,000 character limits).
- `POST /v1/skills/{id}/archive` or `/restore`: reversible lifecycle change.
- `POST /v1/skills/completions`: native completion event; accepted receipt and queued run IDs.
- `GET /v1/skills/runs` or `/{runID}`: persisted results.
- `POST /v1/skills/runs/{runID}/retry` or `/cancel`: recovery for an existing run.

The authenticated native bridge exposes only the permitted skills management/result routes to JavaScript. Completion payload creation and submission remain native. Existing single-generation definitions are usable as skills. Previous multi-step definitions and runs remain stored but are excluded from automatic skills and this UI. Older locally saved instruction drafts remain available to copy into the new editor; they are not silently activated.

## Validation

- Edge tests: schema isolation, authentication, immutable skill revisions, fan-out, exclusion of archived/multi-step definitions, deduplication after restart and result expiry, zero-skill receipt, cancellation, shared inference backpressure, citations, and prior regression coverage.
- Native payload checks: empty/silent input, stable passage identity, Unicode limits, bounded sampling, first/last passage coverage, and serialized event round-trip.
- UI tests: name/instruction editing, failure and discard handling, absence of workflow controls and recording picker, and retrying a pending native submission.

Build, deployment, and physical-device verification results are recorded after completion rather than inferred from these automated checks.

### Verified 5 December 2026

- Edge TypeScript and all **31 backend tests** passed. Worker deployed with the authenticated skills routes; the deployed catalogue returned HTTP 200 and retained the existing active skill.
- Mobile TypeScript, scoped ESLint, and all **116 mobile tests** passed. Standalone Swift completion payload checks passed, including multi-byte titles and bounded long-transcript sampling.
- A synthetic transcript went through the actual inference service using an isolated in-memory skill runner. It completed with one verified source, and repeated completion delivery returned the same receipt. No production skill definition or recording was added for the check.
- A signed Release build passed code-signing verification and was installed over the existing physical iPhone app. The agent list, retained results, instructions-only editor, keyboard appearance, and keyboard dismissal were visually checked. Existing recording and chat data remained visible.
- A new physical recorder capture through transcription and automatic skill delivery has **not** been exercised in this pass. Automatic completion dispatch is implemented in the native processing path; end-to-end hardware acceptance remains distinct from the live synthetic inference check.
