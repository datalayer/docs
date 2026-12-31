# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""The MCP server ``docs server`` gives the agent beside its page.

A reactor MCP server (``reactor_mcp_server``), at ``/mcp`` of the host's own
origin:

- the file tools of the folder the command runs in
  (:class:`~reactor_mcp_server.FilesExtension`: list, read and write, nothing
  outside that folder), and :class:`DocsFilesNote`, Docs's word on them. The
  page reads where it is from ``/config`` and its agent calls the tools as
  its own;
- the ``documents`` toolset (:mod:`datalayer_docs.toolset`), on this
  server's own rooms (:func:`local_rooms`): the ``document_`` tools the
  Datalayer MCP server serves for a document of a space, here for a
  ``.docs`` file. Asked for by name (``/mcp?documents``): the page's agent
  has the ``docs_`` commands, an agent outside the page (a terminal, an
  editor) asks for the toolset.
"""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any

from fastapi import HTTPException
from loro_sync.mcp import Caller, RoomLocation, RoomLocator, Rooms, RoomUnavailable
from loro_sync.protocol import KIND_DOCUMENT
from reactor import PluginManifest
from reactor_mcp_server import (
    FilesExtension,
    McpExtension,
    describe_local_mcp_server,
    files_tool_note,
    include_local_mcp_server,
)

from reactor_mcp_server.extensions import apps

from .__version__ import __version__
from .sync import SYNC_ROUTE, DocsSync
from .toolset import DocumentsExtension

#: The name the MCP server says it has.
MCP_SERVER_NAME = "datalayer-docs"


class DocsFilesNote(McpExtension):
    """What the files of the folder are to Docs: an extension of the file tools, no tool of its own."""

    def manifest(self) -> PluginManifest:
        return PluginManifest(
            name="docs-files",
            version=__version__,
            display_name="Docs files",
            description="What the file tools are for beside Docs.",
        )

    def toolsets(self) -> tuple[()]:
        return ()

    def tool_extensions(self):  # noqa: ANN201 — reactor_mcp_server's pairs
        return (
            files_tool_note("write_file", "Documents are not files here: create and change them with the docs_ tools. This writes the person's other files, such as notes, data or code beside the documents."),
            files_tool_note("read_file", "A document is read with docs_get_doc; this reads the person's other files."),
        )


class LocalDoor(RoomLocator):
    """This server's own door, asked in the process: the room of a document
    is on this server, joined as the person at this machine."""

    def __init__(self, sync: DocsSync, origin: str) -> None:
        if not origin.startswith(("http://", "https://")):
            raise ValueError(f"The server's origin starts with http:// or https://, not {origin!r}")
        self.sync = sync
        # `ws` for `http`, `wss` for `https`.
        self.base_url = f"ws{origin.rstrip('/')[len('http'):]}{SYNC_ROUTE}/ws"

    async def locate(self, kind: str, room_id: str, credential: str | None) -> RoomLocation:
        if kind != KIND_DOCUMENT:
            raise RoomUnavailable(f"This server keeps documents, not {kind}s.")
        try:
            await asyncio.to_thread(self.sync._document, room_id)
        except HTTPException as error:
            raise RoomUnavailable(f"{error.detail}.") from error
        return RoomLocation(self.base_url, self.sync.owner_token)


def local_rooms(sync: DocsSync, origin: str) -> Rooms:
    """Where the ``documents`` toolset finds its rooms on this server, and
    the documents there are. A document's room is filled by the server, from
    its ``.docs`` file."""
    store = sync.docs

    async def catalogue(kind: str, caller: Caller, space: str | None) -> list[dict[str, Any]]:
        return [
            {"id": record.id, "name": record.title, "space": record.collection}
            for record in await asyncio.to_thread(store.list)
            if not space or record.collection == space
        ]

    return Rooms(locator=LocalDoor(sync, origin), catalogue=catalogue, default=False)


def include_mcp_server(app: Any, root: Path, sync: DocsSync | None = None, origin: str | None = None) -> dict[str, Any]:
    """Serve the agent's MCP server on ``app`` for the files under ``root``; what ``/config`` says of it.

    With the server's rooms (``sync``) and its ``origin``
    (``http://127.0.0.1:8798``), the ``documents`` toolset is served too, for
    whoever asks for it.
    """
    extensions: list[Any] = [FilesExtension(root), DocsFilesNote()]
    if sync is not None and origin:
        # The toolset, and the foundation's extension that serves its page (`document_show`, MCP Apps).
        extensions.extend([DocumentsExtension(local_rooms(sync, origin)), apps.extension()])
    host = include_local_mcp_server(app, extensions, name=MCP_SERVER_NAME)
    return describe_local_mcp_server(host)
