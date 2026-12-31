# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""Where documents live on disk: one ``.docs`` file per document, in one directory.

A document is a title and a Lexical editor state — the JSON the editor
serializes (``{"root": {...}}``) — stored as ``{"title": ..., "content": ...}``
in a file named after the document, in a directory the operator can back up,
version and read with ``cat``.

Addresses follow the frontend's: a document of a collection is
``collection/slug.docs``, a standalone one ``slug.docs``. The id the API
speaks is the address without the extension.

``.docs`` is the only name read or written. What documents were named before
(``.json`` in the store, ``.lexical`` and ``.dlex`` for a bare editor state)
is known to ``migrate_store`` alone, which renames them.
"""

from __future__ import annotations

import json
import os
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Optional

#: Where documents are kept when nothing says otherwise.
DEFAULT_DOCS_DIR = Path("~/.datalayer/docs").expanduser()
#: The environment variable that names the store's state directory.
STATE_DIR_VARIABLE = "DATALAYER_DOCS_STATE_DIR"

#: A document file's extension, in the store and anywhere else.
SUFFIX = ".docs"

#: What document files were named before ``.docs``: only ``migrate_store`` knows them.
LEGACY_SUFFIXES = (".json", ".lexical", ".dlex")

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
    an editor writes on its own (``{"root": ...}``).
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


def migrate_store(directory: Path | str | None = None, dry_run: bool = False) -> list[tuple[Path, Path]]:
    """Rename the documents of a directory (and its collections) to ``*.docs``.

    Every ``*.json``, ``*.lexical`` and ``*.dlex`` file that holds a document
    (a stored one, or a bare editor state) is renamed; its content is not
    touched, and a file that holds something else is left alone. Run again,
    it finds nothing left to rename. A ``.docs`` name that is taken, or
    wanted by two files, raises ``FileExistsError`` before anything is
    renamed: nothing is overwritten, and nothing is half done. Returns the
    renames, old path then new, in the order made.
    """
    chosen = directory or os.environ.get("DATALAYER_DOCS_DIR")
    root = Path(chosen).expanduser() if chosen else DEFAULT_DOCS_DIR
    if not root.is_dir():
        return []
    renames: list[tuple[Path, Path]] = []
    for path in sorted(root.rglob("*")):
        if not path.is_file() or path.suffix not in LEGACY_SUFFIXES:
            continue
        if any(part.startswith(".") for part in path.relative_to(root).parts):
            continue  # the store's own files (.sync keeps the rooms): not documents
        try:
            read_document(json.loads(path.read_text(encoding="utf-8")))
        except (OSError, ValueError):
            continue  # not a document: not ours to rename
        renames.append((path, path.with_suffix(SUFFIX)))
    targets = [target for _, target in renames]
    taken = sorted({target for target in targets if target.exists() or targets.count(target) > 1})
    if taken:
        raise FileExistsError("Already there, or wanted twice: " + ", ".join(str(target) for target in taken))
    if not dry_run:
        for path, target in renames:
            path.rename(target)
    return renames


#: What a store tells a subscriber: the document's id, the content written
#: (``None`` when it was deleted), and what the writer said it is.
DocListener = Callable[[str, Optional[dict[str, Any]], Any], None]


class DocStore:
    """The directory of documents.

    What is kept beside the documents (the rooms of open documents and the
    links, under ``.sync``) is in the store's state directory:
    ``state_directory``, else ``$DATALAYER_DOCS_STATE_DIR``, else the
    directory of documents itself. A state directory elsewhere leaves a
    folder of documents with its document files only.
    """

    def __init__(self, directory: Path | str | None = None, state_directory: Path | str | None = None) -> None:
        # The environment is the store's business, not each caller's: the
        # extension constructs a store with no arguments when a host discovers
        # it, and it must land in the same directory `--docs-dir` chose.
        chosen = directory or os.environ.get("DATALAYER_DOCS_DIR")
        self.directory = Path(chosen).expanduser() if chosen else DEFAULT_DOCS_DIR
        state = state_directory or os.environ.get(STATE_DIR_VARIABLE)
        #: Where the rooms and the links are kept.
        self.state_directory = Path(state).expanduser() if state else self.directory
        self._listeners: list[DocListener] = []

    def subscribe(self, listener: DocListener) -> Callable[[], None]:
        """Be told of every write and delete made through this store.

        ``listener(id, content, origin)``: the content written, or ``None``
        for a delete; ``origin`` is what the writer passed, so a listener
        knows its own writes. Called on the writer's thread, after the file
        changed. Returns the function that ends the subscription.
        """
        self._listeners.append(listener)

        def unsubscribe() -> None:
            if listener in self._listeners:
                self._listeners.remove(listener)

        return unsubscribe

    def _tell(self, identifier: str, content: Optional[dict[str, Any]], origin: Any) -> None:
        for listener in list(self._listeners):
            listener(identifier, content, origin)

    def path(self, identifier: str) -> Path:
        collection, slug = split_id(identifier)
        return self.directory / collection / f"{slug}{SUFFIX}" if collection else self.directory / f"{slug}{SUFFIX}"

    def _record(self, collection: str, slug: str, path: Path) -> DocRecord:
        title, content = read_document(json.loads(path.read_text(encoding="utf-8")), slug)
        return DocRecord(doc_id(collection, slug), collection, slug, title, content)

    def list(self) -> list[DocRecord]:
        if not self.directory.is_dir():
            return []
        records: list[DocRecord] = []
        for path in sorted(self.directory.rglob(f"*{SUFFIX}")):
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

    def put(
        self, collection: str, slug: str, title: str, content: dict[str, Any], *, origin: Any = None
    ) -> DocRecord:
        identifier = doc_id(collection, slug)
        path = self.path(identifier)
        read_document({"title": title, "content": content})  # refuses what is not a document
        path.parent.mkdir(parents=True, exist_ok=True)
        # Written beside and renamed over: a reader listing the directory never
        # sees half a document, and a crash mid-write leaves the old one intact.
        temporary = path.with_name(path.name + ".tmp")
        temporary.write_text(
            json.dumps({"title": title, "content": content}, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
        temporary.replace(path)
        self._tell(identifier, content, origin)
        return DocRecord(identifier, collection, slug, title, content)

    def delete(self, identifier: str, *, origin: Any = None) -> None:
        path = self.path(identifier)
        if not path.is_file():
            raise DocNotFound(identifier)
        path.unlink()
        self._tell(identifier, None, origin)
