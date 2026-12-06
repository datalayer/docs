# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""Docs as a Reactor extension: the API as a plugin, the UI as a frontend.

Installing ``datalayer_docs`` beside any Reactor host publishes this. The
Python plugin provides the ``/documents`` routes and registers the document
commands; the frontend half is the built ``@datalayer/docs/lib/plugin`` as a
Module Federation container, when the extension build has produced one, so a
shell that bootstraps its extensions gets the Docs view, list and commands
without importing the package.
"""

from __future__ import annotations

import json
from importlib import resources
from pathlib import Path

from reactor import (
    ExtensionManifest,
    FrontendExtension,
    FrontendPlugin,
    PluginManifest,
    ReactorExtension,
    find_extension_frontend,
)

from .__version__ import __version__
from .api import build_docs_router
from .commands import register_doc_commands
from .storage import DocStore

#: What an agent may do with the docs plugin, as the ``AgentTools`` bundle the
#: TypeScript half contributes to the reactor: the same file
#: (``src/plugin/agentTools.json``), copied here, and a test keeps them equal.
DOCS_AGENT_TOOLS: dict = json.loads(
    resources.files(__package__).joinpath("agent_tools.json").read_text(encoding="utf-8")
)

DOCS_PLUGIN_MANIFEST = PluginManifest(
    name="docs",
    version=__version__,
    display_name="Docs",
    description="Stores and serves documents as Lexical editor states.",
)


class DocsPlugin:
    """The server side: a router over a directory of documents."""

    def __init__(self, store: DocStore | None = None) -> None:
        self.store = store or DocStore()

    def provide_routes(self) -> list[dict]:
        return [{"path": "/documents", "method": "GET", "summary": "List documents."}]

    def provide_slash_commands(self, commands) -> None:  # noqa: ANN001 — reactor's PluginCommands
        """The document data commands, in the host's registry, under the browser's ids."""
        register_doc_commands(commands, self.store)

    def provide_agent_tools(self) -> list[dict]:
        """The bundle the TypeScript plugin contributes, for ``GET /plugins/agent-tools``."""
        return [DOCS_AGENT_TOOLS]

    def router(self):  # noqa: ANN201 — FastAPI's APIRouter, kept out of the import chain
        return build_docs_router(self.store)


#: The frontend, when it has been built as a container into ``share/``.
_FRONTEND: Path | None = find_extension_frontend(__file__, "docs")


def extension(store: DocStore | None = None) -> ReactorExtension:
    frontend = None
    if _FRONTEND is not None and (_FRONTEND / "remoteEntry.js").is_file():
        frontend = FrontendExtension(
            directory=_FRONTEND,
            entry="remoteEntry.js",
            api_version="v1",
            kind="federated",
            remote_name="datalayer_docs",
            module="./plugin",
            plugins=[
                FrontendPlugin(
                    name="@datalayer/docs",
                    version=__version__,
                    display_name="Docs",
                    description="List, open and create documents.",
                    octicon="file",
                    required_backend_plugins=["docs"],
                ),
            ],
        )
    return ReactorExtension(
        manifest=ExtensionManifest(
            name="docs",
            version=__version__,
            display_name="Docs",
            description="Rich documents with live Jupyter cells.",
            octicon="file",
            emoji="📄",
        ),
        plugins=[(DOCS_PLUGIN_MANIFEST, DocsPlugin(store))],
        frontend=frontend,
    )
