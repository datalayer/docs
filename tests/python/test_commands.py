# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""The data commands, under the browser's ids, against the store."""

from __future__ import annotations

from pathlib import Path

import asyncio

import pytest
from reactor import PluginPlatform

from datalayer_docs.commands import DOCS_DATA_COMMANDS, doc_examples, example_content, starter_content
from datalayer_docs.extension import extension


def _platform(tmp_path: Path) -> PluginPlatform:
    from datalayer_docs.storage import DocStore

    ext = extension(DocStore(tmp_path))
    [(manifest, plugin)] = ext.plugins
    platform = PluginPlatform()
    platform.register_plugin(manifest, plugin)
    return platform


def _run(platform: PluginPlatform, command: str, argument=None):
    return asyncio.run(platform.execute_command(command, argument))


def test_the_commands_write_and_read_the_store(tmp_path: Path) -> None:
    platform = _platform(tmp_path)
    ids = {entry["id"] for entry in platform.describe_commands()}
    assert set(DOCS_DATA_COMMANDS.values()) <= ids
    created = _run(platform, "docs.createDoc", {"slug": "notes", "title": "Notes"})
    assert created["id"] == "notes"
    details = _run(platform, "docs.getDoc", '{"id": "notes"}')
    assert details["title"] == "Notes" and details["text"].startswith("Notes")
    content = starter_content("Changed")
    assert _run(platform, "docs.updateDoc", {"id": "notes", "content": content})["title"] == "Notes"
    assert _run(platform, "docs.getDoc", {"id": "notes"})["content"] == content
    assert [d["id"] for d in _run(platform, "docs.listDocs")] == ["notes"]
    assert _run(platform, "docs.deleteDoc", {"id": "notes"}) == {"ok": True, "id": "notes"}
    with pytest.raises(Exception, match="no document"):
        _run(platform, "docs.getDoc", {"id": "notes"})


def test_a_second_create_is_refused(tmp_path: Path) -> None:
    platform = _platform(tmp_path)
    _run(platform, "docs.createDoc", {"slug": "a", "title": "A"})
    with pytest.raises(Exception, match="already"):
        _run(platform, "docs.createDoc", {"slug": "a", "title": "A"})


def test_a_document_starts_as_a_copy_of_an_example(tmp_path: Path) -> None:
    platform = _platform(tmp_path)
    [example, *_] = doc_examples()
    created = _run(platform, "docs.createDoc", {"slug": "weekly", "title": "Weekly", "example": example["id"]})
    assert created["id"] == "weekly"
    details = _run(platform, "docs.getDoc", {"id": "weekly"})
    assert details["content"] == example_content(example["id"], "Weekly")
    assert details["text"].split("\n")[0] == "Weekly"
    assert "{title}" not in details["text"]
    # The example itself is unchanged.
    assert doc_examples()[0] == example


def test_an_unknown_example_is_refused(tmp_path: Path) -> None:
    platform = _platform(tmp_path)
    with pytest.raises(Exception, match='no example "nope"'):
        _run(platform, "docs.createDoc", {"slug": "a", "title": "A", "example": "nope"})
    with pytest.raises(Exception, match="must be the id of an example"):
        _run(platform, "docs.createDoc", {"slug": "a", "title": "A", "example": 3})
    with pytest.raises(Exception, match="not both"):
        _run(
            platform,
            "docs.createDoc",
            {"slug": "a", "title": "A", "example": "meeting-notes", "content": starter_content("A")},
        )
    assert _run(platform, "docs.listDocs") == []


def test_every_example_is_offered_to_the_agent() -> None:
    import json

    bundle = json.loads((Path(__file__).resolve().parents[2] / "datalayer_docs" / "agent_tools.json").read_text())
    [create] = [c for c in bundle["commands"] if c["command"] == "docs.createDoc"]
    assert create["parameters"]["properties"]["example"]["enum"] == [e["id"] for e in doc_examples()]
