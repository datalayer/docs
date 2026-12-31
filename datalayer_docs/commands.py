# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""The docs plugin's commands, on the Python side.

The twin of the data commands ``src/plugin/index.tsx`` registers in the
browser: the same ids, the same arguments, the same answers, against the
:class:`~datalayer_docs.storage.DocStore` instead of the browser's catalog, so
the one ``agent_tools.json`` bundle describes both halves.

The data commands only: ``docs.list`` and ``docs.open`` move a document on a
screen, which a store does not have; a host with a browser gets them from the
TypeScript plugin, in the same registry, under the same ids.
"""

from __future__ import annotations

import json
from importlib import resources
from typing import Any, Mapping

from reactor import Command, PluginCommands

from .storage import DocNotFound, DocRecord, DocStore, plain_text, split_id

#: The ids of the data commands, as the TypeScript half spells them.
DOCS_DATA_COMMANDS: dict[str, str] = {
    "listDocs": "docs.listDocs",
    "getDoc": "docs.getDoc",
    "createDoc": "docs.createDoc",
    "updateDoc": "docs.updateDoc",
    "deleteDoc": "docs.deleteDoc",
}

#: The commands that need a screen, registered by the TypeScript plugin only.
DOCS_SCREEN_COMMANDS: tuple[str, ...] = ("docs.list", "docs.new", "docs.open", "docs.delete")


def _with_title(value: Any, title: str) -> Any:
    if isinstance(value, str):
        return value.replace("{title}", title)
    if isinstance(value, list):
        return [_with_title(item, title) for item in value]
    if isinstance(value, dict):
        return {key: _with_title(item, title) for key, item in value.items()}
    return value


def starter_content(title: str) -> dict[str, Any]:
    """The editor state *New document* starts from: ``starter_document.json``,
    the copy of ``src/plugin/starterDocument.json`` (a test keeps the two equal),
    with the title said."""
    starter = json.loads(resources.files(__package__).joinpath("starter_document.json").read_text(encoding="utf-8"))
    return _with_title(starter, title)


def doc_examples() -> list[dict[str, Any]]:
    """The documents a new one can start from as a copy: ``example_documents.json``,
    the copy of ``src/plugin/exampleDocuments.json`` (a test keeps the two equal).
    Each is an ``id``, a ``name``, a one-line ``description`` and its ``content``."""
    return json.loads(resources.files(__package__).joinpath("example_documents.json").read_text(encoding="utf-8"))


def example_content(example: str, title: str) -> dict[str, Any]:
    """A copy of an example's editor state, its title heading saying ``title``.
    An unknown example is refused, naming those there are."""
    examples = doc_examples()
    for candidate in examples:
        if candidate["id"] == example:
            return _with_title(candidate["content"], title)
    known = ", ".join(candidate["id"] for candidate in examples)
    raise ValueError(f'There is no example "{example}". The examples: {known}.')


def _argument(value: Any) -> Mapping[str, Any]:
    """A command's argument as a mapping; JSON text means the object it spells."""
    if value is None:
        return {}
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except json.JSONDecodeError as error:
            raise ValueError(f"The argument is not valid JSON: {error}") from None
    if not isinstance(value, Mapping):
        raise ValueError("The argument must be an object.")
    return value


def _text(argument: Mapping[str, Any], key: str) -> str:
    value = argument.get(key)
    return value if isinstance(value, str) else ""


def _example_of(argument: Mapping[str, Any]) -> str | None:
    """The example asked for, by id, or none; anything else than an id is refused."""
    example = argument.get("example")
    if example is None:
        return None
    if not isinstance(example, str) or not example.strip():
        known = ", ".join(candidate["id"] for candidate in doc_examples())
        raise ValueError(f"`example` must be the id of an example: {known}.")
    return example.strip()


def _id_of(argument: Mapping[str, Any]) -> str:
    identifier = _text(argument, "id")
    if not identifier:
        raise ValueError("Which document? Pass its `id`, as listed by docs_list_docs.")
    return identifier


def _content_of(argument: Mapping[str, Any]) -> dict[str, Any] | None:
    content = argument.get("content")
    if content is None:
        return None
    if isinstance(content, str):
        try:
            content = json.loads(content)
        except json.JSONDecodeError:
            raise ValueError("`content` is not valid JSON.") from None
    if not isinstance(content, Mapping) or not isinstance(content.get("root"), Mapping):
        raise ValueError("`content` must be a Lexical editor state: an object with a `root`.")
    return dict(content)


def _existing(store: DocStore, identifier: str) -> DocRecord:
    try:
        return store.get(identifier)
    except DocNotFound:
        raise ValueError(f"There is no document {identifier}.") from None


def doc_summary(record: DocRecord) -> dict[str, Any]:
    return {"id": record.id, "collection": record.collection, "slug": record.slug, "title": record.title}


def doc_details(record: DocRecord) -> dict[str, Any]:
    return {**doc_summary(record), "content": record.content, "text": plain_text(record.content)}


def register_doc_commands(commands: PluginCommands, store: DocStore) -> None:
    """The data commands, in the host's registry."""

    def list_docs() -> list[dict[str, Any]]:
        return [doc_summary(record) for record in store.list()]

    def get_doc(argument: Any = None) -> dict[str, Any]:
        return doc_details(_existing(store, _id_of(_argument(argument))))

    def create_doc(argument: Any = None) -> dict[str, Any]:
        values = _argument(argument)
        slug = _text(values, "slug")
        if not slug:
            raise ValueError("Pass a `slug`: the document's address.")
        collection = _text(values, "collection")
        identifier = f"{collection}/{slug}" if collection else slug
        split_id(identifier)
        try:
            store.get(identifier)
        except DocNotFound:
            pass
        else:
            raise ValueError(f"There is a document {identifier} already.")
        title = _text(values, "title") or slug
        content = _content_of(values)
        example = _example_of(values)
        if content is not None and example is not None:
            raise ValueError("Pass `content` or `example`, not both.")
        if content is None:
            content = example_content(example, title) if example is not None else starter_content(title)
        return doc_summary(store.put(collection, slug, title, content))

    def update_doc(argument: Any = None) -> dict[str, Any]:
        values = _argument(argument)
        record = _existing(store, _id_of(values))
        content = _content_of(values)
        if content is None:
            raise ValueError("Pass the `content`: the whole Lexical editor state.")
        title = _text(values, "title") or record.title
        return doc_summary(store.put(record.collection, record.slug, title, content))

    def delete_doc(argument: Any = None) -> dict[str, Any]:
        identifier = _id_of(_argument(argument))
        _existing(store, identifier)
        store.delete(identifier)
        return {"ok": True, "id": identifier}

    registrations: list[tuple[str, str, str, Any, str]] = [
        (DOCS_DATA_COMMANDS["listDocs"], "List the documents", "Every document in the store: id, title", list_docs, "\U0001f4c4"),
        (DOCS_DATA_COMMANDS["getDoc"], "Read a document", "A document's title, editor state and text, by id", get_doc, ""),
        (DOCS_DATA_COMMANDS["createDoc"], "Create a document", "A document under a slug, from a title and content or an example", create_doc, "✨"),
        (DOCS_DATA_COMMANDS["updateDoc"], "Replace a document", "A document's title and content, by id", update_doc, ""),
        (DOCS_DATA_COMMANDS["deleteDoc"], "Delete a document", "Remove a document by id. Irreversible.", delete_doc, ""),
    ]
    for order, (identifier, name, description, execute, emoji) in enumerate(registrations):
        commands.register(
            Command(
                id=identifier,
                name=name,
                description=description,
                execute=execute,
                category="Docs",
                octicon="file",
                emoji=emoji,
                order=order,
            )
        )


__all__ = [
    "DOCS_DATA_COMMANDS",
    "DOCS_SCREEN_COMMANDS",
    "doc_details",
    "doc_examples",
    "doc_summary",
    "example_content",
    "register_doc_commands",
    "starter_content",
]
