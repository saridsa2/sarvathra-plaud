# SelfGraph evaluation — 2026-12-04

## Recommendation

SelfGraph is a candidate **derived index on the Mac**, not a replacement for the
portable OKF transcript library and not a dependency of phone Ask. Its Python and
TypeScript SDKs provide entity/relation extraction, temporal history and retrieval
with source passages. Apache-2.0 permits integration. The embedded Kuzu backend
can avoid another server process. This assessment inspected the upstream code
and documentation; no SelfGraph service is installed or connected yet.

## Proposed integration

1. Keep the existing recording/segment IDs and immutable OKF transcript snapshots.
2. Index each recording segment with a stable `source_id`, recording ID, start/end,
   title and transcript revision in metadata. Verify how structured source metadata
   is returned: a rendered context string alone is insufficient for seek links.
3. Supply an extraction client that calls our chosen local or Modal model. Default
   regex extraction only connects nearby names; it does not reliably understand
   meeting decisions. Explicitly mark extracted claims unverified.
4. Retrieve graph context plus original passages. Validate quotes and timestamp
   references against the canonical transcript before showing citations in Ask.
5. Benchmark against current SQLite FTS retrieval with repeated names, corrections,
   conflicting decisions, multilingual recordings, deletions and an asleep Mac.
   Keep phone-local transcript retrieval as the available fallback.

## Constraints to prove before adoption

- Python/Node support does not establish React Native or Hermes compatibility;
  embedded Kuzu is not a drop-in mobile database.
- Default retrieval uses lexical seeds and graph traversal. Embeddings require an
  explicit embedder; merely adding SelfGraph does not add semantic search.
- Insertion with an existing source ID creates history. Use `replace_source=True`
  for corrections; normal replacement retires facts rather than deleting history.
  A separate full-deletion workflow is needed when users delete a recording.
- Avoid automatically merging people based only on a shared speaker name.
- Pin a tested release/commit and exercise migrations and rollback on synthetic
  data before indexing personal recordings. No existing graph is migrated here.

## Sources

- [Repository and license](https://github.com/hydra-db/selfgraph)
- [Insertion, extraction and source replacement](https://github.com/hydra-db/selfgraph/blob/main/docs/inserting.md)
- [Retrieval, source passages and limits](https://github.com/hydra-db/selfgraph/blob/main/docs/retrieval.md)
