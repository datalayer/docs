# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""``docs server``: the documents API and its interface, one origin.

The interface is the Rsbuild app in ``app/``, built into the wheel's
``share/`` — or, in a checkout, whatever ``npm run app:build`` last wrote
there. Point ``DATALAYER_DOCS_DIR`` at a directory to choose where documents
are stored; ``~/.datalayer/docs`` otherwise.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from fastapi import FastAPI
from reactor import PluginPlatform, create_reactor_host, find_ui, mount_reactor_ui
from reactor.sandbox import LocalCodeSandbox, include_code_sandbox_routes

from .api import build_docs_router
from .extension import DOCS_PLUGIN_MANIFEST, DocsPlugin
from .mcp import include_mcp_server
from .storage import DocStore
from .sync import SYNC_ROUTE, include_sync

#: This application's UI directory, under ``share/datalayer/reactor/apps``.
APP_NAME = "docs"


def ui_directory() -> Path | None:
    """The built interface: from the wheel, else the checkout's ``share/``."""
    from_wheel = find_ui(__file__, APP_NAME)
    if from_wheel is not None:
        return from_wheel
    checkout = Path(__file__).resolve().parents[1] / "share" / "datalayer" / "reactor" / "apps" / APP_NAME
    return checkout if (checkout / "index.html").is_file() else None


def create_app(
    *,
    with_ui: bool = True,
    docs_dir: str | os.PathLike[str] | None = None,
    state_dir: str | os.PathLike[str] | None = None,
    ai_inference_url: str | None = None,
    sandbox: LocalCodeSandbox | None = None,
    files_root: str | os.PathLike[str] | None = None,
    user_name: str | None = None,
    origin: str | None = None,
) -> FastAPI:
    """One platform with the docs plugin, the API under ``/documents``, the UI at ``/``.

    A product host, not the generic ``reactor`` host: it registers only Docs,
    and scans an application-private extension group, so unrelated extensions
    installed in the same Python environment do not start with it.

    ``ai_inference_url`` is where the interface's agent reaches its model
    (``$DATALAYER_AI_INFERENCE_URL`` when unset; Datalayer's own beyond that),
    answered at ``GET /config``.

    ``state_dir`` is where the rooms of open documents and the links are kept
    (``$DATALAYER_DOCS_STATE_DIR`` when unset, else the documents directory):
    elsewhere, the folder of documents holds document files only.

    ``files_root`` is the folder the agent's MCP server works in
    (:mod:`datalayer_docs.mcp`, at ``/mcp``): ``server`` gives the folder it
    runs in, as it gives the code sandbox. Without it, no MCP server. With
    ``origin`` too, the address this server answers at
    (``http://127.0.0.1:8798``), the MCP server also has the ``documents``
    toolset: the ``document_`` tools, which join a document's room on this
    server.

    Every document is a room two tabs edit together (:mod:`datalayer_docs.sync`,
    under ``/sync``); ``user_name`` is who the local person is in it
    (``$DATALAYER_DOCS_USER`` when unset; the OS user beyond that).
    """
    platform = PluginPlatform(extension_group="datalayer.docs.extensions")
    plugin = DocsPlugin(DocStore(docs_dir, state_dir))
    platform.register_plugin(DOCS_PLUGIN_MANIFEST, plugin)
    app = create_reactor_host(platform, title="Datalayer Docs", discover=False)
    sync = include_sync(app, plugin.store, user_name=user_name)
    config: dict[str, Any] = {
        "documents_url": "/documents",
        # The rooms of the documents: the door, the room, who the person is, the links.
        "sync_url": SYNC_ROUTE,
        "ai_inference_url": ai_inference_url or os.environ.get("DATALAYER_AI_INFERENCE_URL") or None,
        # The agent's code sandbox, started by `server` before it listens.
        "sandbox": sandbox.describe() if sandbox is not None else None,
        # The agent's MCP server, at `/mcp`: the file tools of `files_root`,
        # and the `documents` toolset on the rooms above.
        "mcp_server": include_mcp_server(app, Path(files_root), sync, origin) if files_root is not None else None,
    }

    @app.get("/config", tags=["documents"])
    def host_config() -> dict[str, Any]:
        """What this host was started with, for the interface."""
        return config

    if sandbox is not None:
        include_code_sandbox_routes(app, sandbox)

    ui = ui_directory() if with_ui else None
    app.include_router(build_docs_router(plugin.store, ui / "index.html" if ui else None))
    # Last: this adds a catch-all, and every route above must win.
    if ui is not None:
        mount_reactor_ui(app, ui)
    return app
