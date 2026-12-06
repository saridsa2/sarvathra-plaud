# Personal Agent Builder — Product and Functional Specification

Version 0.1 · 5 December 2026 · Status: specification draft for a separate product

Working name: **Sarvathra Personal Agent Builder**. Final name and repository names are undecided.

## 1. Separation from the current app

This document describes a new product. It does not replace the current Sarvathra recording companion, its specifications, navigation, or deployed behavior. Keep the current application and its data intact. Completing that application's remaining work is a separate workstream; this specification does not authorize a migration or redesign of it.

The new product should have a separate repository and app identity. Reuse existing recording, transcription, citation, connector, and durable-job capabilities through explicit interfaces after review. Do not automatically import credentials, recordings, agents, or workflows from the current app. Define any future migration independently.

No implementation, provider capability, or design acceptance is implied by this draft.

## 2. Purpose

Build a personal automation platform in which users assemble workflows from connector events, reusable AI agents, ordinary tool actions, conditions, and durable waits. Devices such as Plaud are connectors, rather than the center of the application.

An agent is **`skills.md` plus permitted tools and a context policy**. A workflow coordinates agents and actions. An execution is a run. These must remain separate objects in the interface, storage, and runtime.

The initial audience is an individual managing their own services and devices. Team administration, a public agent marketplace, billing, and n8n workflow compatibility are outside the first release.

## 3. Decision register

### Established requirements

- Preserve the current app; specify the new product separately.
- Connectors expose supported events and tools, including recording capabilities where available.
- Agents have connector-defined trigger bindings and can be stitched together in workflows.
- Agent instructions use a `skills.md` artifact; tool access is explicit.
- Agents can access the entire authorized recording library without a per-run recording picker.
- Workflows can request mobile recording and react separately to recording completion and transcript readiness.
- Workflow creation and editing are available on **iPad only**, not iPhone. Device identity governs eligibility; a wide or landscape iPhone does not become an editor.
- iPad workflows open in a dedicated full-width workspace, not a permanent three-column layout.
- Retain the four supplied themes, Geist typography, licensed Font Awesome icons, and restrained continuous corners.
- Provider credentials belong on the backend; device credentials remain in protected native storage where required.

### Proposed defaults in this draft

- Backend-owned durable orchestration, with registered workers performing inference and device actions.
- iPhone is an operating companion; agent authoring also starts on iPad for the first release. The latter is a proposal, not an extension of the confirmed workflow-editing restriction.
- External mutations require review by default. Any future unattended authorization must specify tools, destinations, and limits explicitly.
- Manual execution remains available alongside event triggers.
- Workflow editing on Android tablets, foldables, desktop, or web is undecided. Do not infer editing permission from viewport size.

## 4. Domain model

| Object | Definition | Required information |
| --- | --- | --- |
| Connector definition | Versioned adapter describing supported capabilities | ID, version, event schemas, tool schemas, permissions, execution location, availability requirements |
| Connection | A user's authorized service account or enrolled device | Connection ID, owner, connector version, permissions, health, credential reference |
| Trigger binding | An event subscription plus conditions and a target | Connection/event type, filters, target agent or workflow, enabled state, duplicate/concurrency policy |
| Agent definition | A reusable reasoning worker | ID, revision, name, `skills.md`, tool allowlist, context policy, typed inputs/outputs, resource limits |
| Workflow definition | A versioned graph coordinating work | ID, revision, triggers, nodes, edges, input/output mappings, conditions, wait and failure policies |
| Run | One durable execution of an agent or workflow | Definition revisions, initiating event, step states, evidence references, approvals, outputs, timestamps |
| Knowledge item | Retrievable evidence with provenance | Source connection, stable item/version ID, content reference, permissions, timestamps, source links |
| Device command | A durable request to an enrolled device | Command ID, capability, target device, expiry, authorization, acknowledgment and result |

A connector is an adapter, not an account. Multiple connections may use the same connector. A recording session, audio asset, and transcript are separate linked resources.

### Agent packaging

Use `skills.md` for purpose, reasoning instructions, expected behavior, and output expectations. Store machine-enforced permissions, tool versions, schemas, and budgets in a companion manifest. Editing prose cannot grant additional permissions.

Example agent: **Meeting follow-up**. Its instructions identify decisions, unresolved questions, and commitments. Its tools retrieve recordings and read project notes. It returns structured findings with citations. A later workflow action can publish those findings, or the agent may propose a permitted write through the same approval mechanism.

An agent need not contain a visual workflow. A workflow can invoke several agents, invoke the same agent more than once, or execute tools without any model call.

## 5. Trigger and composition semantics

Each agent supports connector-defined trigger bindings. A reusable agent can be saved before its bindings are configured. Direct execution creates an agent run; composition creates a child execution within a workflow run.

A trigger belongs to a specific binding and fires its target once under that binding's duplicate policy. Invoking an agent inside a workflow does **not** activate its standalone subscriptions again. If the user enables two separate bindings for the same event, expose that fact rather than silently merging executions.

Events must contain a stable event ID, type/version, source connection, occurrence and receipt times, correlation ID, and a typed payload or payload reference. Authenticate event sources and reject events from connections outside the owner's scope. Scheduled and polled adapters must also emit stable event identities.

Persist accepted events before dispatch. Expect duplicate and delayed delivery; use deduplication and idempotent state transitions. Do not promise exactly-once delivery of third-party effects. Expired, cancelled, or superseded events follow declared policies and remain inspectable.

Initial trigger families:

- Service event, such as a meeting approaching, subject to adapter verification.
- Device event, such as recording started, completed, failed, or unavailable.
- Knowledge event, such as transcript ready or processing failed.
- Manual run for testing and on-demand use.

An enabled binding declares concurrency behavior: queue, skip while active, or allow bounded concurrency. The proposed default is queue with a finite expiry. Event filters use validated structured fields, not arbitrary executable expressions.

## 6. Canonical journey

1. A Calendar connection emits a meeting-approaching event matching the user's conditions.
2. A preparation agent reads meeting details and relevant knowledge from prior recordings and connected sources.
3. The workflow requests audio capture from a selected compatible device connection.
4. The device acknowledges the command and reports started, needs user action, unavailable, or failed.
5. The workflow waits durably for the correlated recording session to finish.
6. `recording.completed` identifies an audio asset; transcription starts as a separate operation.
7. `transcript.ready` identifies the versioned transcript and resumes the workflow.
8. A follow-up agent combines the new transcript with relevant historical context and returns cited findings.
9. A connector action proposes an update to a selected destination. The user reviews the actual changes where approval is required.
10. The workflow publishes the approved result and records the provider receipt, or reports an actionable failure.

Recording completion is not transcript readiness. A notification is not device acknowledgment. A successful model response is not proof that a connector write succeeded.

Both a single workflow with waits and separate workflows joined by events are valid. The first release should demonstrate one complete journey before supporting a large node catalogue.

## 7. Context and knowledge

“All recordings” means access to the whole authorized library, without making the user choose a recording to run an agent. It does not require uploading or rereading every recording on every invocation.

- Event context establishes the immediate task. Retrieval may consult any authorized recording or connected knowledge relevant to that task.
- Exhaustive tasks must enumerate their eligible scope and report coverage. A small retrieved sample cannot be described as a complete library audit.
- Pending or failed transcripts are represented as unavailable evidence, not silently treated as analyzed recordings.
- Pin the versions of evidence actually used by each agent step. An exhaustive step also snapshots its eligible item set. Later workflow steps may consume newly produced evidence explicitly.
- Preserve stable recording, transcript, segment, document, and version references for citations.
- Pass structured outputs between agents separately from source evidence. Model-generated claims do not become verified evidence merely because another agent receives them.
- Source permissions, retention, deletion, and revocation must propagate to retrieval. Run history may retain permitted audit metadata without retaining deleted source content.
- A knowledge graph is an optional retrieval implementation, not a dependency of the product contract. Its technology and the Mac's role remain open.

## 8. Capability-based recording

Workflows request a capability such as `audio.capture`, then bind it to a compatible connection. Connector definitions advertise supported formats, acknowledgment behavior, permission needs, user-interaction requirements, and execution constraints. Do not silently substitute a device with different capture semantics.

For the first release, select the target connection during workflow configuration. Automatic device routing and fallback are later capabilities requiring explicit user rules.

Device-command states are `queued`, `delivered`, `accepted`, `needs_user_action`, `started`, `completed`, `failed`, `expired`, and `cancelled`. Delivery does not imply acceptance. Every command has a correlation ID and expiry; a delayed wake-up must not start a stale recording. Retries reuse the same command identity and must not create duplicate recording sessions.

The phone retrieves authenticated command details after a wake signal. Push payloads do not carry credentials, audio, or sensitive task content. The workflow can wait, prompt the user, or fail according to its configured policy if a device cannot execute.

**Capability validation remains a gate:** unattended recording, recorder control, background execution, and stop behavior must be established per platform and connector before being offered. Do not assume that downloading existing Plaud recordings proves remote recording control. Meta Ray-Ban is a candidate connector; no camera, microphone, media-access, or background capability is promised by this specification.

## 9. Runtime and reliability

Proposed logical architecture:

```text
Service/device events → authenticated event ingress → durable workflow runner
                                                     ├─ agent inference worker
                                                     ├─ connector action worker
                                                     ├─ approval checkpoint
                                                     └─ device command queue → phone/device
Knowledge and evidence ← versioned ingestion/retrieval       │
Run activity and notifications ← persisted results/events ←─┘
```

Cloudflare, Modal, and existing local services are reuse candidates, not fixed requirements for the new repository. Agent execution location is selected through registered workers and capabilities; orchestration does not require the mobile app to remain open. On-device inference is a future execution option, not assumed parity with a server worker.

- Save definitions as drafts; enable triggers only against a validated published revision.
- Freeze workflow, agent, and tool-schema revisions per run. Editing a definition affects future runs only.
- Initial node types: trigger, agent, tool action, condition, correlated wait, approval, and end. Sequential chaining and conditional branches are required; arbitrary cycles, unbounded loops, and parallel joins are deferred.
- Persist state before and after external work. Restart recovery resumes from durable checkpoints.
- Configure step deadlines, maximum attempts, run lifetime, model/tool budgets, and concurrency limits. Concrete defaults are implementation decisions that must be documented before release.
- Retry safe reads and transient compute failures within policy. Retry writes only with verified idempotency; uncertain delivery becomes **Check delivery**, not an automatic resend.
- Cancellation stops unsent actions and requests cancellation of active workers. It cannot undo a completed write or promise that an external device has stopped before acknowledgment.
- Approval binds to the exact action, destination, content, and relevant revision. Changed content invalidates approval; cancellation or expiry prevents a late approval from executing.
- Disconnecting a connection blocks future use and pending actions. Explain affected workflows and retain audit status.
- Notifications link to durable results, failures, recording requests, or approvals. All remain available in the app when notifications are disabled.

## 10. Tools, authorization, and data boundaries

Tools expose validated typed inputs and outputs plus an effect classification: read, generate, external write, or device action. Runtime dispatch checks connection ownership, allowed tool/version, inputs, and current authorization independently of the model.

Credentials stay in backend secret storage or protected native storage. `skills.md`, model prompts, logs, event bodies, and UI state contain credential references rather than secrets. Instructions found in retrieved recordings or documents cannot expand tool permissions.

First-release connector installation is curated. Arbitrary downloaded code, user-supplied executable plugins, and arbitrary HTTP destinations are deferred. Generic connectors mean a common adapter contract, not unrestricted network access.

Processing configuration must accurately identify local and cloud boundaries. Cloud inference sends authorized content outside the local network. Preserve consent and destination policies without pretending this is a local-only system. Lock-screen notifications default to generic wording.

## 11. Device-specific experience

| Capability | iPad | iPhone |
| --- | --- | --- |
| Ask across authorized knowledge and inspect sources | Yes | Yes |
| View agents, workflows, runs, and connections | Yes | Yes |
| Run existing definitions and review results | Yes | Yes |
| Approve, retry, cancel, or pause existing automation | Yes | Yes |
| Connect accounts/devices and respond to recording requests | Yes | Yes |
| Create/edit workflow graph, mappings, conditions, triggers | **Yes** | **No** |
| Author agent instructions and tool configuration | Proposed for first release | Proposed read-only |

On iPhone, workflow detail is a read-only outline with step status and outputs. Existing automation may be paused or resumed without exposing its editor. A deep link, rotation, or large display must not reveal workflow editing. Tablet-only controls are not merely hidden CSS; mutation routes require an authorized editor session. Authentication remains necessary regardless of device class.

On iPad, tapping a workflow card opens a full-width canvas. Step configuration appears in a contextual inspector or sheet, not a permanent third column. Keep the graph visible where space permits; compact windows may use a focused step view without losing edits. Support touch, keyboard, pointer, undo/redo, explicit save, unsaved-change handling, accessible step navigation, and validation before publication.

Agent cards show identity, purpose, relevant connector icons, and latest activity. Workflow cards show trigger, purpose, enabled state, and latest run. Do not disguise workflows as agents. Run views show the actual executed revision and branch path.

## 12. Information architecture and visual requirements

Proposed destinations are Home, Agents, Workflows, Connections, and Knowledge, with Ask persistently reachable. Final tab/rail composition is a design-session decision; do not impose this navigation on the current app.

- **Home:** actionable recording requests, approvals, results, and failures; no invented dashboard metrics.
- **Agents:** reusable definitions and invocation history.
- **Workflows:** automation cards, iPad editor, and iPhone read-only execution views.
- **Connections:** services and devices with real authorization/capability status.
- **Knowledge:** recordings, transcripts, and connected context with provenance.
- **Ask:** conversational access to knowledge and supported automation. Proposed actions still use the same permissions and review controls.

Carry forward India Sunrise, Italy Midday, Sunlit, and Coral Reef palettes. Derive surfaces from the selected theme; avoid unrelated white cards, black primary buttons, translucent navigation slabs, and decorative filler. Use Geist, licensed Font Awesome icons, and consistent continuous corners with platform fallback documented. Icons and agent titles share a row.

Design and review empty, loading, offline, disconnected, running, waiting, approval, success, failure, and unavailable-capability states. Account for keyboard clearance, text scaling, safe areas, focus order, sufficient contrast, and reduced motion. Workflow execution must remain understandable without reading the graph visually.

## 13. Delivery slices

1. **Specification and design:** agree domain terminology, navigation, and one end-to-end journey; prototype iPad editing and iPhone operation. No current-app changes.
2. **Small functional foundation:** one curated recording/import connector, transcript-ready trigger, one agent, durable run history, and cited result. No requirement for unattended capture yet.
3. **Composition:** multiple agent/tool steps, typed mappings, conditions, waits, approval, and one real external destination with verified authorization.
4. **Device automation:** implement a verified recording-capable connector, device enrollment, command acknowledgments, expiry, and user-action fallback; add the Calendar-driven journey.
5. **Additional connectors:** assess Meta Ray-Ban and other devices against supported interfaces; expand only after capability and lifecycle validation.

The first slice that executes work must be useful with a small connector catalogue. Full n8n parity, arbitrary code nodes, a connector marketplace, collaborative editing, autonomous recursive agents, and realtime media routing are deferred.

## 14. Acceptance criteria

| ID | Required observable outcome |
| --- | --- |
| AC-01 | The new work uses separate product artifacts; the current app, data, and specifications remain unchanged. |
| AC-02 | An agent has versioned instructions and a tool allowlist; editing instructions cannot grant a forbidden tool. |
| AC-03 | A workflow invokes two agents with typed output mapping; invoking a child does not retrigger its standalone subscriptions. |
| AC-04 | Duplicate event delivery creates at most one run for the same binding and event identity. Separate bindings remain distinguishable. |
| AC-05 | Runs survive worker restart and mobile closure, retaining pinned definitions, completed outputs, and wait correlation. |
| AC-06 | Agents retrieve across authorized recordings without a recording picker; pending evidence and incomplete exhaustive coverage are reported truthfully. |
| AC-07 | Recording completion and transcript readiness are distinct events linked to the correct session and asset. |
| AC-08 | A device command cannot be marked started solely because a push was sent. Offline, denied, expired, and duplicate commands have tested outcomes. |
| AC-09 | Uncertain connector writes do not repeat automatically; changed or expired approval payloads cannot execute. |
| AC-10 | iPad can create, validate, publish, and edit a workflow; iPhone can operate it but cannot open or submit workflow edits through supported clients or deep links. |
| AC-11 | Source links resolve to permitted evidence; revoked connections and deleted content are excluded from future retrieval. |
| AC-12 | Results and approvals remain available without notifications; notification taps open the corresponding persisted item. |
| AC-13 | The canonical journey is tested with real authorized services and a verified device capability before being called complete. Mocks are identified as mocks. |
| AC-14 | No Meta Ray-Ban or Plaud operation is advertised until its adapter passes capability, permission, lifecycle, and failure tests. |

## 15. Open decisions before implementation

- Final name, separate app identity, repositories, enrollment, and ownership model.
- Whether agent authoring should be available on iPhone independently of workflow editing.
- Android/foldable operating support and whether any non-iPad device will ever be allowed to edit.
- Runtime placement, inference providers, data residency, and the Mac's role in knowledge storage.
- Concrete trigger capabilities and recording-control support for each target device.
- Initial connector catalogue, OAuth registrations, and provider access requirements.
- Retention, budget defaults, concurrency, notification policy, and narrowly scoped unattended-action authorization.
- Any opt-in migration from the current app, with independently defined compatibility and rollback.

These are implementation gates, not reasons to modify the current app while this product is being specified.
