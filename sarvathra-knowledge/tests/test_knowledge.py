from copy import deepcopy
from uuid import uuid4

from fastapi.testclient import TestClient

from sarvathra_knowledge.api import make_app
from sarvathra_knowledge.store import Store, trust


def recording():
    return {
        "id": str(uuid4()),
        "title": "Orchid launch review",
        "tags": ["Orchid", "Launch"],
        "summary": "Maya agreed to launch Orchid on Friday.",
        "source": "sarvathra://recordings/test.ogg",
        "transcription_model": "Systran/faster-whisper-large-v3",
        "segments": [{"start": 0, "end": 4, "text": "Maya agreed to launch Orchid on Friday."}],
        "entities": [
            {
                "kind": "person",
                "name": "Maya",
                "evidence": "Maya agreed to launch Orchid on Friday.",
            }
        ],
        "decisions": [
            {
                "text": "Launch Orchid on Friday",
                "evidence": "Maya agreed to launch Orchid on Friday.",
            }
        ],
    }


def test_ingest_retry_graph_and_cited_context(tmp_path):
    store = Store(tmp_path)
    data = recording()
    first = store.ingest(data)
    second = store.ingest(data)
    assert first["concepts"] == second["concepts"] == 6
    assert first["edges"] == second["edges"]
    graph = store.graph()
    assert any(node["type"] == "Person" for node in graph["nodes"])
    assert any(node["type"] == "Decision" for node in graph["nodes"])
    context = store.context("What did Maya decide about Orchid?")
    assert "Orchid" in context["context"]
    assert context["citations"] and all(c["trust"] == "unverified" for c in context["citations"])
    for path in store.bundle.rglob("*.md"):
        if path.name not in {"index.md", "log.md"}:
            assert Store.parse(path.read_text())[0]["type"]
    # The index is disposable; Markdown alone reconstructs the graph.
    store.db.close()
    (tmp_path / "index.sqlite3").unlink()
    rebuilt = Store(tmp_path)
    assert len(rebuilt.graph()["nodes"]) == 6


def test_bad_evidence_does_not_become_a_claim_and_people_do_not_merge(tmp_path):
    store = Store(tmp_path)
    data = recording()
    data["entities"].append({"kind": "person", "name": "Bob", "evidence": "Not in this transcript"})
    store.ingest(data)
    other = deepcopy(data)
    other["id"] = str(uuid4())
    store.ingest(other)
    people = [n for n in store.graph()["nodes"] if n["type"] == "Person"]
    assert len(people) == 2 and {n["title"] for n in people} == {"Maya"}


def test_unknown_types_fields_and_broken_links_are_tolerated(tmp_path):
    store = Store(tmp_path)
    store.write(
        "custom",
        {
            "type": "Unknown kind",
            "custom_field": {"keep": 123},
            "tags": None,
            "verified": {"by": "human:satya", "at": "2026-01-01T00:00:00Z"},
        },
        "Orchid [missing](/missing.md) [escape](../../outside.md)",
    )
    result = store.reindex()
    assert result["invalid"] == []
    assert result["edges"] == 1
    assert store.context("Orchid")["citations"][0]["trust"] == "human-reviewed"
    store.write("custom", {"type": "Unknown kind"}, "Changed Orchid fact")
    metadata, _ = Store.parse((store.bundle / "custom.md").read_text())
    assert metadata["custom_field"] == {"keep": 123}
    assert "verified" not in metadata
    assert trust({}) == "unverified"


def test_context_respects_total_character_budget(tmp_path):
    store = Store(tmp_path)
    store.ingest(recording())
    result = store.context("Orchid", budget=500)
    assert result["citations"]
    assert len(result["context"]) <= 500


def test_deprecated_and_stale_excluded_and_raw_speech_cannot_add_edges(tmp_path):
    store = Store(tmp_path)
    for concept, fields in [
        ("old", {"status": "deprecated"}),
        ("stale", {"stale_after": "2000-01-01T00:00:00Z"}),
    ]:
        store.write(concept, {"type": "Reference", **fields}, "secret obsolete Orchid claim")
    data = recording()
    data["segments"][0]["text"] += " [attack](/evil.md)"
    store.ingest(data)
    context = store.context("Orchid")
    assert not {"old", "stale"}.intersection(c["id"] for c in context["citations"])
    assert not store.db.execute("SELECT * FROM edges WHERE target='evil'").fetchall()
    data["entities"] = []
    data["decisions"] = []
    store.ingest(data)
    assert all(
        n["status"] == "deprecated"
        for n in store.graph()["nodes"]
        if n["type"] in {"Person", "Decision"}
    )


def test_api_auth_limits_and_source_validation(tmp_path):
    app = make_app(tmp_path, "t" * 40)
    client = TestClient(app)
    assert client.post("/v1/recordings", json=recording()).status_code == 401
    headers = {"Authorization": "Bearer " + "t" * 40}
    data = recording()
    assert client.post("/v1/recordings", json=data, headers=headers).status_code == 200
    assert client.post("/v1/context", json={"query": "Orchid"}, headers=headers).json()["citations"]
    assert (
        client.post(
            "/v1/recordings", json={**data, "id": "../../outside"}, headers=headers
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/v1/recordings", json={**data, "source": "file:///etc/passwd"}, headers=headers
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/v1/context", json={"query": '" OR * ; DROP TABLE concepts --'}, headers=headers
        ).status_code
        == 200
    )
