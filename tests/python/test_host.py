# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""The standalone host: only Docs, and its API on the same store."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from datalayer_docs.commands import starter_content
from datalayer_docs.host import create_app


def test_the_plugin_is_registered_once_and_the_api_uses_its_store(tmp_path: Path) -> None:
    app = create_app(with_ui=False, docs_dir=tmp_path, ai_inference_url="https://inference.test")
    platform = app.state.reactor
    assert [record["name"] for record in platform.list_plugins()] == ["docs"]
    client = TestClient(app)
    created = client.post(
        "/documents", json={"collection": "t", "slug": "one", "title": "One", "content": starter_content("One")}
    )
    assert created.status_code == 201
    assert (tmp_path / "t" / "one.docs").is_file()
    assert [d["id"] for d in client.get("/documents").json()] == ["t/one"]
    assert client.get("/config").json() == {
        "documents_url": "/documents",
        "sync_url": "/sync",
        "ai_inference_url": "https://inference.test",
        "sandbox": None,
        "mcp_server": None,
    }
    plugin = platform.implementation_of("docs")
    assert plugin is not None and Path(plugin.store.directory) == tmp_path
