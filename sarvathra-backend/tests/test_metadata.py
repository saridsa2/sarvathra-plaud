from unittest.mock import AsyncMock
from uuid import uuid4

from fastapi.testclient import TestClient

from sarvathra_backend.api import create_api


def test_recording_metadata_auth_bounds_and_validation():
    token = "x" * 40
    callback = AsyncMock(
        return_value={
            "titles": ["Design review", "Design review"],
            "tags": ["Design"],
            "category": "work",
            "summary": "Discussed design.",
        }
    )
    client = TestClient(
        create_api(token, AsyncMock(), AsyncMock(), AsyncMock(), metadata=callback)
    )
    body = {"request_id": str(uuid4()), "transcript": "We discussed the design."}
    assert client.post("/v1/recordings/metadata", json=body).status_code == 401
    callback.assert_not_called()
    auth = {"Authorization": "Bearer " + token}
    for text in [" ", "字" * 5000]:
        assert (
            client.post(
                "/v1/recordings/metadata",
                json={**body, "transcript": text},
                headers=auth,
            ).status_code
            == 422
        )
    callback.assert_not_called()
    result = client.post("/v1/recordings/metadata", json=body, headers=auth)
    assert result.status_code == 200
    assert result.json()["titles"] == ["Design review"]
    callback.return_value = {
        "titles": [""],
        "tags": [],
        "category": "work",
        "summary": "",
    }
    assert (
        client.post("/v1/recordings/metadata", json=body, headers=auth).status_code
        == 502
    )


def test_generated_titles_are_bounded_in_the_model_schema_and_validation():
    import pytest
    from pydantic import ValidationError

    from sarvathra_backend.contracts import RecordingMetadata

    schema = RecordingMetadata.model_json_schema()
    assert schema["properties"]["titles"]["items"]["maxLength"] == 40
    payload = {
        "titles": ["Security coordination"],
        "tags": [],
        "category": "work",
        "summary": "Teams will coordinate.",
    }
    assert RecordingMetadata.model_validate(payload).titles == ["Security coordination"]
    with pytest.raises(ValidationError):
        RecordingMetadata.model_validate(
            {**payload, "titles": ["Security Operations and Engineering Involvement"]}
        )


def test_custom_category_descriptions_reach_inference():
    token = "x" * 40
    callback = AsyncMock(return_value={"titles": ["Learning notes"], "tags": [], "category": "learning", "summary": "Reviewed a lesson."})
    client = TestClient(create_api(token, AsyncMock(), AsyncMock(), AsyncMock(), metadata=callback))
    category = {"id": "learning", "name": "Learning", "description": "Courses and study notes, excluding work meetings."}
    response = client.post("/v1/recordings/metadata", json={"request_id": str(uuid4()), "transcript": "We studied a lesson.", "categories": [category]}, headers={"Authorization": "Bearer " + token})
    assert response.status_code == 200
    assert response.json()["category"] == "learning"
    assert callback.call_args.args[0]["categories"] == [category]
