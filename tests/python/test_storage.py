# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""The store: one JSON file per document, addresses checked before they are paths."""

from __future__ import annotations

from pathlib import Path

import pytest

from datalayer_docs.commands import starter_content
from datalayer_docs.storage import DocNotFound, DocStore, InvalidDocId, plain_text, read_document


def test_put_get_list_delete(tmp_path: Path) -> None:
    store = DocStore(tmp_path)
    content = starter_content("Hello")
    record = store.put("notes", "hello", "Hello", content)
    assert record.id == "notes/hello"
    assert (tmp_path / "notes" / "hello.json").is_file()
    assert store.get("notes/hello").content == content
    assert [r.id for r in store.list()] == ["notes/hello"]
    store.delete("notes/hello")
    assert store.list() == []
    with pytest.raises(DocNotFound):
        store.get("notes/hello")


@pytest.mark.parametrize("identifier", ["../etc", "a/b/c", "a/..", "UPPER", ""])
def test_addresses_outside_the_store_are_refused(tmp_path: Path, identifier: str) -> None:
    with pytest.raises(InvalidDocId):
        DocStore(tmp_path).path(identifier)


def test_a_bare_editor_state_reads_as_a_document() -> None:
    state = starter_content("Notes")
    assert read_document(state, "Fallback") == ("Fallback", state)
    assert read_document({"title": "T", "content": state}) == ("T", state)
    with pytest.raises(ValueError):
        read_document({"title": "T"})


def test_plain_text_is_one_block_a_line() -> None:
    text = plain_text(starter_content("My notes"))
    assert text.splitlines()[0] == "My notes"
    assert "Excalidraw diagrams" in text.splitlines()[1]
    assert text.splitlines()[2] == "1. Text Formatting"
