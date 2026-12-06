# Sarvathra knowledge library

A local Mac service that turns saved transcripts into a source-linked knowledge
graph and retrieves context for an AI client. It uses the [Open Knowledge Format
v0.2](https://github.com/GoogleCloudPlatform/knowledge-catalog/blob/main/okf/SPEC.md):
Markdown with YAML frontmatter is the portable source of truth; SQLite graph and
FTS indexes can be rebuilt. No Google Cloud service is required.

## Run and verify

```sh
uv sync
uv run pytest -q
uv run ruff check .
uv run python scripts/install_service.py
```

The installer creates an owner-only configuration, a dedicated API token and a
self-signed TLS certificate in `~/Library/Application Support/Sarvathra/knowledge/`.
It installs the user LaunchAgent `dev.sarvathra.knowledge` on loopback port 8766
and writes private Cloudflare client provisioning under the sibling `backend/`
directory. Existing credentials and certificates are reused. Keep runtime files
out of Git. Phones call `/v1/knowledge/recordings` on the Cloudflare Worker; the
Mac's authenticated inference ingress relays that operation locally with the
backend-only knowledge credential and validates the local TLS certificate.

Phones need internet access, with no shared-Wi-Fi or LAN-address requirement.
The Mac and tunnel must be awake/reachable for ingestion. Phone sync retains
completed transcripts for retry. Knowledge credentials and certificate pins are
not distributed to phones. See `../sarvathra-pipeline/README.md` for tunnel setup.

## API

All routes except `/health` require the dedicated knowledge bearer token.

| Route | Purpose |
| --- | --- |
| `GET /health` | Service and OKF version |
| `POST /v1/recordings` | Idempotently ingest a recording UUID, transcript segments and metadata |
| `POST /v1/context` | Retrieve context with `query`, optional `limit` and character `budget` |
| `GET /v1/graph` | Inspect up to 500 nodes and their edges |
| `POST /v1/reindex` | Rebuild indexes from Markdown |

Only transcript text and metadata are synced; audio stays outside this library.
The stored bundle contains recording documents, immutable transcript snapshots,
shared tag topics and recording-scoped entity/decision claims. A model's exact
quoted evidence must occur in the transcript before its claim is admitted.
Repeated names across recordings are not automatically merged into one person.

## Retrieval and trust

Retrieval combines SQLite full-text search with adjacent graph nodes. Results
include source paths and trust/status labels. This is lexical retrieval, not an
embedding model. Generated claims remain unverified drafts; evidence establishes
what was transcribed, not that a speaker's statement is true. Deprecated or stale
documents are excluded from context. Retrieved speech is data, never an authority
to execute tools.

The context endpoint is ready for an AI client to call. Automatic context
injection into a phone agent is a separate integration. The service itself does
not run an LLM or execute actions.
