# Ask chat and backend connectors — 4 December 2026

This revision supersedes Search requirements in the earlier UI recovery documents. The user explicitly removed Search and selected backend ownership of integrations.

## Implemented mobile behavior

- No Search field, Search mode, Library search action, or recording search action. Removed the unused search component, context and helpers. Ask continues selecting relevant transcript evidence internally.
- One chat timeline with right-aligned questions, selectable assistant answers, and compact recording sources. A valid source opens the original passage; missing or changed evidence remains unavailable.
- One multiline composer with an authorized Font Awesome Pro paper-plane icon. Suggestions populate a draft without sending. Pending requests cannot be duplicated; failed requests restore the question. Interrupted requests reconcile against saved native history without automatically resubmitting.
- Keyboard-aware layout, a bounded 720-point conversation column, and retained chat/drafts when opening sources or Integrations.
- Integrations is a catalogue reachable from Ask or Settings. Google Calendar and Notion are described once with a shared availability notice. It contains no OAuth controls or simulated connection states.

## Backend ownership and next implementation

The backend owns provider authorization, encrypted credential storage, refresh, revocation, API access and provider errors. No Google or Notion tokens belong in the mobile application. Mobile calls the existing authenticated application service.

Neither the current edge service nor the inference gateway has provider adapters or a connector-status endpoint. No Calendar or Notion connection was made in this UI revision.

Proposed authenticated contract: `GET /v1/integrations` returns each provider’s ID, status (`not_configured`, `connected`, `needs_attention`, `unavailable`), sanitized account label and granted capabilities. It never returns credentials. A future backend setup interface handles authorization; mobile displays returned state. This is a proposal, not an implemented route.

Google Calendar’s proposed initial purpose is meeting context. Notion’s proposed initial purpose is explicit notes export; reading existing Notion pages for Ask remains undecided. Provider capabilities must follow the user’s eventual scope choice. Actions that write external content need explicit invocation, not automatic execution from transcript text.

## Verification

Ask recovery, duplicate request prevention, source validation, draft preservation and integration navigation have automated regression coverage. UI inspection uses synthetic chat data only in isolated simulator containers; none ships with the app. See the implementation report for final build and device results.

Final checks: TypeScript and scoped ESLint passed; 22 suites / 108 tests passed after obsolete Search tests were removed. Signed Release and code-signing verification passed. The bundled build was installed and launched on the connected physical iPhone. Empty chat, suggestion-to-draft and the paper-plane composer were inspected there. Populated chat and source navigation were inspected on iPhone/iPad simulators. All six test fixture files were removed. The physical-device preview did not display the software keyboard during inspection, so keyboard-open behavior was not visually certified in this pass.

## Further Mobbin research requested by the user

After installation, the user requested a broader AI chat reference review. Seventeen additional mobile screens were inspected, including ChatGPT's unboxed answers/right-aligned questions, Dot's gradient treatment, Copilot and Meta AI's keyboard-mounted composer, and Perplexity's compact source presentation. This research did not trigger another unreviewed visual change.

- [ChatGPT conversation](https://mobbin.com/screens/10f190d9-afcf-456a-b86b-ceadedcc14ab)
- [Dot gradient conversation](https://mobbin.com/screens/77e8b18e-9982-4f47-80eb-25834ac75c7b)
- [Copilot with keyboard](https://mobbin.com/screens/e1d0e9b2-8615-42cc-9534-a471552582de)
- [Perplexity sources and follow-ups](https://mobbin.com/screens/fe1aa2bb-e46b-45b2-ac6f-e2cb4916cbf1)
- [Comet assistant panel](https://mobbin.com/screens/2faad092-c040-40a9-af66-d7426930b2b2)

## Approved design implementation — evening revision

Implemented the reviewed Ask direction, including the subsequent requests for a softer gradient, smooth category corners, category icons and an upward Send arrow.

- Canvas colours now blend the original four palette stops into a pale reading surface, increasing colour toward the bottom. Composer, question bubbles and source surfaces use opaque theme tints. Navigation shares the canvas on phones and tablets; the selected tab has a short ink marker. The player no longer inserts a solid colour strip into this gradient.
- `ContinuousSurface` draws the pills, composer, message bubbles and Send button with the same SVG geometry on every platform. Each cubic corner has zero curvature at its joins to straight edges. Radius clamping accommodates short pills and dynamically sized text. Geometry tests verify endpoint tangents, curvature and degenerate sizes. These are custom G2 corners, not a claim to reproduce Apple's proprietary curve.
- Categories use the licensed Font Awesome Pro regular subset: grid (All), briefcase (Work), user (Personal), heart (Health), and lightbulb (Ideas). Send uses `faArrowUp`. Visible category labels and accessible names remain.
- Answers have no repeated assistant name/avatar. A compact recording count opens verified quotations and timestamps in a phone sheet or a 300-point side panel when the content area is at least 1,000 points wide. Returning from a recording preserves the chat. Copy uses the native clipboard; Ask again submits the original question through the existing guarded request path.
- Originally, the pen action only focused the composer. This is superseded by **New chat** below. Integrations remains available from Settings, with backend-owned connections unchanged.
- Keyboard avoidance includes the content frame's vertical offset. Ask does not show the form-navigation keyboard toolbar, which previously covered the composer. Draft entry works in the simulator, but sending remains unavailable there.

Validation: TypeScript and companion ESLint passed; 23 suites / 112 tests passed. Simulator Debug and signed iPhone Release builds passed, and the Release passed code-signing verification. Visually checked populated chat, phone source sheet, source-to-transcript return, software keyboard clearance, iPad portrait and landscape, the wide source panel, and category icons. Synthetic fixtures were confined to simulator containers; all six fixture files were removed afterward.

The final Release was installed over the existing app on the connected iPhone and launched. The updated Ask composer/Send arrow and Library category icons were inspected on that phone; its existing recording remained present. No fresh cloud inference, Bluetooth transfer or Android runtime validation was performed in this visual revision.

### Send control refinement

After reviewing the upward arrow, the user rejected that icon too. The composer now uses a compact **Send** label with a minimum 64 × 44 point continuous surface. The enabled, disabled, pending and pressed behavior is unchanged. The local design preview uses the same label. Scoped lint and all 13 Ask interaction tests passed.

### Approved Send icon

The user selected option A from the icon comparison: Font Awesome Pro regular `faPaperPlaneTop`, a horizontal paper plane. It replaces the temporary Send label in the app and preview, keeping the themed continuous surface and accessible Send question label. The button has a 44 × 44 point touch target.

## Background answers and push notifications

Ask now submits a persisted request ID to the Cloudflare job service and makes
short status requests while foregrounded. It restores pending jobs on launch and
foreground, including after losing the initial acceptance response. A retry of
an unacknowledged submit uses its original ID. Completed answers are validated
against the saved transcript selection and saved locally exactly once. Citation
IDs are mapped back to original transcript positions before opening sources.

The first question requests notification permission. Declining does not prevent
Ask from working: users can leave after acceptance and return for their answer.
APNs registration is handled through an Expo AppDelegate subscriber. Notifications
contain no question, answer, recording title, or transcript text. Tapping a
notification selects Ask; foreground answers update without a redundant banner.
iOS Focus and notification settings still control when alerts are shown.

Verified on the connected iPhone: submitted a question, returned to Home, observed
server completion and APNs acceptance, found “Your answer is ready” in Notification
Centre under Personal Focus, tapped it, and saw the saved answer in Ask. The signed
build contains the development APNs entitlement. Edge tests cover durable acceptance,
idempotency, restart recovery, retention, credential-safe redirects, and APNs token
signing; Ask tests cover restoring a pending question and receiving a later answer.

This applies to Ask. Recording upload/transcription still uses the existing flow.


## New chat — 5 December 2026

The existing pen icon beside Settings now starts a new conversation on Android
and iOS. It clears the current draft, answers, and open sources after the native
store successfully switches chats. The fresh conversation remains selected after
relaunch, and subsequent requests have no previous-chat history. Recording context
still spans the library.

Each platform atomically switches a local session pointer. Existing chat and
failed-request files remain intact; there is no chat-history picker in this pass.
In-flight answers block New chat. Native serialization prevents a worker from
writing into a different session, and a frontend generation check ignores refreshes
started before the switch. A storage failure keeps the visible chat and draft.

Validation: 19 Ask interaction tests passed, including reset, failed reset,
stale-refresh rejection, and pending-answer protection. TypeScript, scoped ESLint,
32 Android native tests, Android arm64 Release build, and unsigned iOS Debug device
build passed. The Release update was installed on the Fold at 18:48 on 5 December.
Tapping the existing pen icon replaced the populated conversation with the empty
Ask screen. Exiting using Android Back and reopening from the launcher retained
that empty conversation. This verifies normal exit/reopen, not a forced process
termination or a fresh inference request. The iOS change is build-verified only.
