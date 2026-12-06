# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""The documents API, on /documents."""

from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI
from fastapi.testclient import TestClient

from datalayer_docs.api import build_docs_router
from datalayer_docs.commands import starter_content
from datalayer_docs.storage import DocStore


def _client(tmp_path: Path, ui_index: Path | None = None) -> TestClient:
    app = FastAPI()
    app.include_router(build_docs_router(DocStore(tmp_path), ui_index))
    return TestClient(app)


def test_create_read_rename_delete(tmp_path: Path) -> None:
    client = _client(tmp_path)
    content = starter_content("One")
    created = client.post("/documents", json={"collection": "t", "slug": "one", "title": "One", "content": content})
    assert created.status_code == 201 and created.json()["id"] == "t/one"
    assert client.get("/documents/t/one").json()["content"] == content
    moved = client.put("/documents/t/one", json={"collection": "t", "slug": "two", "title": "Two", "content": content})
    assert moved.json()["id"] == "t/two"
    assert client.get("/documents/t/one").status_code == 404
    assert [d["id"] for d in client.get("/documents").json()] == ["t/two"]
    assert client.delete("/documents/t/two").status_code == 204
    assert client.get("/documents").json() == []


def test_bad_ids_and_contents_are_refused(tmp_path: Path) -> None:
    client = _client(tmp_path)
    assert client.get("/documents/a/b/c").status_code == 400
    refused = client.post("/documents", json={"slug": "x", "content": {"nope": 1}})
    assert refused.status_code == 400


def test_a_browser_gets_the_interface(tmp_path: Path) -> None:
    index = tmp_path / "index.html"
    index.write_text("<html>docs</html>")
    client = _client(tmp_path / "store", index)
    page = client.get("/documents/t/one", headers={"Accept": "text/html,*/*"})
    assert page.status_code == 200 and "docs" in page.text
