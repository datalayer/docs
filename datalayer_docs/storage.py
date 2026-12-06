# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""Where documents live on disk: one JSON file per document, in one directory.

A document is a title and a Lexical editor state — the JSON the editor
serializes (``{"root": {...}}``) — stored as ``{"title": ..., "content": ...}``
in a file named after the document, in a directory the operator can back up,
version and read with ``cat``.

Addresses follow the frontend's: a document of a collection is
``collection/slug.json``, a standalone one ``slug.json``. The id the API
speaks is the address without the extension.
"""

from __future__ import annotations

import json
import os
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

#: Where documents are kept when nothing says otherwise.
DEFAULT_DOCS_DIR = Path("~/.datalayer/docs").expanduser()

_SEGMENT = re.compile(r"^[a-z0-9][a-z0-9._-]{0,63}$")


class DocNotFound(KeyError):
    """No document at that id."""


class InvalidDocId(ValueError):
    """An id that could reach outside the directory, or is not an address."""


@dataclass(frozen=True)
class DocRecord:
    """One stored document, as the API returns it."""

    id: str
    collection: str
    slug: str
    title: str
    content: dict[str, Any]

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "collection": self.collection,
            "slug": self.slug,
            "title": self.title,
            "content": self.content,
        }


def doc_id(collection: str, slug: str) -> str:
    return f"{collection}/{slug}" if collection else slug


def split_id(identifier: str) -> tuple[str, str]:
    """``collection/slug`` → ``("collection", "slug")``; ``slug`` → ``("", "slug")``.

    Every segment is checked against a strict pattern before it becomes part
    of a path: ``..``, absolute paths and separators are refused rather than
    resolved.
    """
    parts = identifier.strip("/").split("/")
    if len(parts) > 2 or not all(_SEGMENT.match(part) for part in parts):
        raise InvalidDocId(identifier)
    return (parts[0], parts[1]) if len(parts) == 2 else ("", parts[0])


def read_document(value: Any, fallback_title: str = "") -> tuple[str, dict[str, Any]]:
    """A title and a Lexical state from what a file holds.

    A stored document (``{"title", "content"}``) or a bare editor state — what
    a ``.lexical`` file holds (``{"root": ...}``).
    """
    if not isinstance(value, dict):
        raise ValueError("A document must be a JSON object.")
    if "root" in value:
        return fallback_title, value
    content = value.get("content")
    if not isinstance(content, dict) or not isinstance(content.get("root"), dict):
        raise ValueError('A document needs `content`, a Lexical editor state with a `root`.')
    title = value.get("title")
    return (title if isinstance(title, str) and title else fallback_title), content


#: The element nodes that sit in a line of text rather than make a block.
INLINE_TYPES = frozenset({"linebreak", "link", "autolink", "tab", "hashtag", "mention", "equation"})


def plain_text(content: dict[str, Any]) -> str:
    """The text of a Lexical state, one block a line, as a reader would skim it."""
    lines: list[str] = []

    def inline(node: dict[str, Any]) -> str:
        if isinstance(node.get("text"), str):
            return node["text"]
        if node.get("type") == "linebreak":
            return "\n"
        return "".join(inline(child) for child in node.get("children") or [] if isinstance(child, dict))

    def is_inline(node: dict[str, Any]) -> bool:
        return isinstance(node.get("text"), str) or node.get("type") in INLINE_TYPES

    def block(node: dict[str, Any]) -> None:
        children = [child for child in node.get("children") or [] if isinstance(child, dict)]
        # Blocks, unless one of them is inline: a block without children (a rule,
        # an embed, a cell's output) is still a block, and has no text.
        if children and not any(is_inline(child) for child in children):
            for child in children:
                block(child)
            return
        text = inline(node)
        if text.strip():
            lines.append(text)

    root = content.get("root")
    if isinstance(root, dict):
        block(root)
    return "\n".join(lines)


class DocStore:
    """The directory of documents."""

    def __init__(self, directory: Path | str | None = None) -> None:
        # The environment is the store's business, not each caller's: the
        # extension constructs a store with no arguments when a host discovers
        # it, and it must land in the same directory `--docs-dir` chose.
        chosen = directory or os.environ.get("DATALAYER_DOCS_DIR")
        self.directory = Path(chosen).expanduser() if chosen else DEFAULT_DOCS_DIR

    def path(self, identifier: str) -> Path:
        collection, slug = split_id(identifier)
        return self.directory / collection / f"{slug}.json" if collection else self.directory / f"{slug}.json"

    def _record(self, collection: str, slug: str, path: Path) -> DocRecord:
        title, content = read_document(json.loads(path.read_text(encoding="utf-8")), slug)
        return DocRecord(doc_id(collection, slug), collection, slug, title, content)

    def list(self) -> list[DocRecord]:
        if not self.directory.is_dir():
            return []
        records: list[DocRecord] = []
        for path in sorted(self.directory.rglob("*.json")):
            parts = path.relative_to(self.directory).with_suffix("").parts
            if len(parts) > 2:
                continue  # deeper than an address can say; not ours
            collection, slug = (parts[0], parts[1]) if len(parts) == 2 else ("", parts[0])
            if not all(_SEGMENT.match(part) for part in (collection or "x", slug)):
                continue
            try:
                records.append(self._record(collection, slug, path))
            except (json.JSONDecodeError, ValueError):
                continue  # a half-written or foreign file is not a document
        return records

    def get(self, identifier: str) -> DocRecord:
        path = self.path(identifier)
        if not path.is_file():
            raise DocNotFound(identifier)
        collection, slug = split_id(identifier)
        return self._record(collection, slug, path)

    def put(self, collection: str, slug: str, title: str, content: dict[str, Any]) -> DocRecord:
        identifier = doc_id(collection, slug)
        path = self.path(identifier)
        read_document({"title": title, "content": content})  # refuses what is not a document
        path.parent.mkdir(parents=True, exist_ok=True)
        # Written beside and renamed over: a reader listing the directory never
        # sees half a document, and a crash mid-write leaves the old one intact.
        temporary = path.with_suffix(".json.tmp")
        temporary.write_text(
            json.dumps({"title": title, "content": content}, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
        temporary.replace(path)
        return DocRecord(identifier, collection, slug, title, content)

    def delete(self, identifier: str) -> None:
        path = self.path(identifier)
        if not path.is_file():
            raise DocNotFound(identifier)
        path.unlink()
