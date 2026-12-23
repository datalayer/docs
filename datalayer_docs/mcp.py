# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""The MCP server ``docs server`` gives the agent beside its page.

A reactor MCP server (``reactor_mcp_server``), at ``/mcp`` of the host's own
origin: the file tools of the folder the command runs in
(:class:`~reactor_mcp_server.FilesExtension`: list, read and write, nothing
outside that folder), and :class:`DocsFilesNote`, Docs's word on
them. The page reads where it is from ``/config`` and its agent calls the
tools as its own.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

from reactor import PluginManifest
from reactor_mcp_server import (
    FilesExtension,
    McpExtension,
    describe_local_mcp_server,
    files_tool_note,
    include_local_mcp_server,
)

from .__version__ import __version__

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


def include_mcp_server(app: Any, root: Path) -> dict[str, Any]:
    """Serve the agent's MCP server on ``app`` for the files under ``root``; what ``/config`` says of it."""
    host = include_local_mcp_server(app, [FilesExtension(root), DocsFilesNote()], name=MCP_SERVER_NAME)
    return describe_local_mcp_server(host)
