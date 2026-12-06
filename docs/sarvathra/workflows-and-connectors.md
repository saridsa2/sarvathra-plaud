# Agents and connectors

> Current app scope (5 December, latest): agents are saved skills that run after each new recording is transcribed. Workflow editing and library-wide agent runs are superseded here. See [Recording agents — skills](skills.md). The separate personal agent builder specification is unchanged.

5 December 2026. Supersedes the saved-draft-only agent scope in FS-09 and the informational integrations catalogue. Existing saved instruction drafts remain on the phone and can be copied into a new workflow without modifying the original.

## Required scope correction — all recordings

Every agent operates across the user's entire recording library. Run starts a library-wide job directly; neither phone nor iPad asks the user to choose a recording. An agent may retrieve relevant passages or aggregate results across recordings according to its instructions. This scope is distinct from how much evidence fits in any one model request: use retrieval or staged processing, preserve source IDs, and do not silently restrict the job to one recording. Recordings without transcripts must be represented as unavailable/pending inputs, not as analyzed content.

Freeze the library revision/eligible recording IDs and workflow revision for each run. Evidence and citations retain recording and segment identity. Cards show latest run scope, time and outcome; activity provides cross-recording sources. External writes continue to use explicit approval of the exact proposed action.

On iPad, show agent cards first; tapping a card opens a dedicated full-width workflow. The input is **All recordings**. The Run action has no selection sheet. This is the required product behavior, superseding the single-recording implementation described below. The design preview reflects this; the deployed native submission and backend run schema still require migration before this behavior is live.

## Product behavior

An agent is a named, versioned workflow, edited on the phone as an ordered list of steps. Start a run by choosing a completed recording. Actions and field definitions come from the backend registry. Each run freezes the workflow revision and transcript passages used at submission, so later edits do not alter work in progress.

Initial actions:

| Action | Inputs | Output / behavior |
| --- | --- | --- |
| Find meetings | Reliable recording date and duration | Primary Google Calendar events overlapping the recording, with a five-minute margin. Read-only. Missing dates fail explicitly. |
| Generate | Saved instructions, transcript passages, previous step results | Generated text with verified transcript citations. Context limits and excerpt use remain visible. |
| Create page | Shared Notion parent page, optional title, preceding generated text | Review exact content and destination before publishing. A single new page containing the generated text. |

Add, remove and reorder steps; save changes explicitly. New runs use the latest saved revision. Concurrent/stale edits are rejected. Archive hides an agent; restore makes it runnable again. Existing runs retain their original definition. Up to eight steps per agent, four active/review runs per private installation and 100 retained runs. Results expire after seven days; workflow definitions remain.

A run shows each step’s progress, output and actionable failure. Retrying a failed step preserves completed outputs. If an external write might have succeeded but its response was lost, mark it **Check delivery** and do not automatically resend it. Stopping a run prevents subsequent steps; already submitted inference or completed provider writes cannot be undone by stopping.

## Ownership and execution

- Phone: editor, recording selection, canonical transcript selection, source navigation and explicit publication approval. Application credentials remain in Keychain; no provider tokens enter React state.
- Cloudflare Workflows Durable Object: saved definitions, immutable run snapshots, serial step execution, review checkpoints and retention. Its alarms continue when the phone is closed.
- Existing Ask job Durable Object: durable Modal submission and inference polling. Each generation step has a persistent request ID.
- Prior step outputs enter a bounded `workflow_context` field, separate from chat history and transcript evidence. The model may use them as auxiliary metadata or drafts; transcript citations must still quote canonical recording passages. Outputs without recording evidence abstain. The runner reports when context is truncated.
- Modal: model inference. Model output never chooses API endpoints, credentials or actions.
- Provider adapters: OAuth, encrypted token storage, refresh, revocation and API requests.

Notification permission is optional. Generic agent notifications signal completion, review or failure, and open Agents. They contain no transcript, title or generated content. Results remain available without notifications.

## Connector contract

`src/workflows/registry.ts` publishes connectors and versioned operations. An operation declares its ID, connector, effect (`read`, `generate`, `write`) and input fields, including resource-picker endpoints. The mobile editor renders these definitions. Provider adapters are in `connections.ts`; the runner dispatches supported operations in `engine.ts`. Adding a connector requires a server-side descriptor, credential handling, action implementation and contract tests. The initial runtime is sequential: branching, loops, schedules, automatic transcription triggers, arbitrary HTTP/code nodes and n8n workflow import are not implemented.

`GET /v1/integrations` returns sanitized status and the action catalogue. OAuth starts with an authenticated `POST /v1/integrations/{provider}/connect`; only the single-use state-validated callback is public. Google requests `calendar.events.readonly` using PKCE and offline access. Notion grants selected-page access. Tokens are AES-GCM encrypted with a Worker secret and provider-bound authenticated data. Token refresh and provider requests never follow redirects. Disconnect revokes access; if revocation fails, access is paused and the encrypted token is retained for a retry.

`GET/POST /v1/workflows` lists or saves definitions with optimistic revision checks. `POST /v1/workflows/{id}/archive` and `/restore` are reversible. `GET/POST /v1/workflows/runs` lists or accepts runs. `GET /v1/workflows/runs/{id}` retrieves a run. `/approve`, `/retry` and `/cancel` require explicit authenticated POSTs. Approval binds to the step ID and exact preview hash. Repeating a submit ID with different inputs returns a conflict.

## Provider setup

One-time provider registration is still required; generic connectors do not remove OAuth requirements. Register dedicated Sarvathra web OAuth clients, then configure secrets using the owner-only provisioning file and script in `sarvathra-edge/scripts/provision-connectors.py`. Never paste client secrets into source, screenshots or chat.

Google: enable Calendar API, configure the consent screen/test user, and add this exact redirect URI:
`https://sarvathra-edge.s-satya-suman-f4c.workers.dev/v1/integrations/google-calendar/callback`.

Notion: create an OAuth integration with Read content (page selection) and Insert content capabilities, and add:
`https://sarvathra-edge.s-satya-suman-f4c.workers.dev/v1/integrations/notion/callback`.

The provisioning file accepts `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NOTION_CLIENT_ID`, `NOTION_CLIENT_SECRET`. Supply both values for each provider. The script generates its encryption key once at `~/.config/sarvathra/connectors/encryption-key`; keep it private and backed up. Replacing it without migrating encrypted credentials requires reconnecting accounts.

After provisioning, use Integrations → Connect on the phone, authorize the service and return to the app. Choose a shared destination page in the workflow editor. Unconfigured services display setup required and never pretend to be connected.

References: [Google server OAuth](https://developers.google.com/identity/protocols/oauth2/web-server), [Calendar events](https://developers.google.com/workspace/calendar/api/v3/reference/events/list), [Notion authorization](https://developers.notion.com/guides/authorization/overview), [Notion revocation](https://developers.notion.com/reference/revoke-token). Provider behavior was checked against these documents during implementation.

## Validation

Backend regression tests cover authentication, immutable snapshots, optimistic revisions, restart recovery, duplicate submissions, exact-content approval, uncertain writes, invalid citations, cancellation, retention, archival/restoration and OAuth state/token protection. Mobile tests cover editor discard/save/failure handling, provider status, navigation and existing Ask behavior. Live verification results are appended after testing; mocked adapter tests alone do not establish a live provider connection.

Validated commands: `npm test` and `npx tsc --noEmit` in `sarvathra-edge` (27 tests); `uv run pytest -q` in `sarvathra-backend` (26 tests); and `npx jest --runInBand supportingScreens Integrations CompanionScreen Ask` in `sarvathra-mobile` (41 tests), plus mobile TypeScript, scoped ESLint, signed iOS Release build and installation.

### Physical iPhone verification — 5 December 2026

- Created and edited a saved agent in the installed Release build. The first run retained its original revision after the agent was renamed and its instructions changed.
- A run survived backgrounding and an app update. A second run completed while Sarvathra was closed, delivered a generic APNs notification, and opened the saved result when tapped. Sleep Focus grouped the alert without preventing delivery.
- The summary returned three verified sources. Opening a source navigated to the corresponding highlighted transcript passage.
- Fixed long-sheet clipping; verified scrolling to Save and automatic keyboard clearance for the instructions field.
- Google Calendar and Notion correctly show setup required. Real OAuth authorization, Calendar reads and Notion publication remain unverified until dedicated provider clients are registered and accounts connected. External write approval/recovery currently has adapter-test coverage.
