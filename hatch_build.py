# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""Build the JavaScript halves into ``share/`` when the wheel is built and asked to.

The wheel can carry two things besides the Python package: the standalone
interface (``share/datalayer/reactor/apps/docs``) and the Module Federation
container that lets any Reactor host load the docs plugin
(``share/datalayer/reactor/extensions/docs``). Both are ``npm`` builds of the
whole editor — Lexical, the Jupyter stack, Excalidraw — and heavy, so unlike
decks this hook builds them only when ``DATALAYER_DOCS_BUILD_JS=1`` says so.
Whatever ``make build`` already wrote to ``share/`` is packaged either way;
without it the wheel is the CLI, the API and the Reactor extension, and
``docs server`` says the interface is missing.
"""

from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path

from hatchling.builders.hooks.plugin.interface import BuildHookInterface

ROOT = Path(__file__).parent
APP = ROOT / "share" / "datalayer" / "reactor" / "apps" / "docs" / "index.html"
CONTAINER = ROOT / "share" / "datalayer" / "reactor" / "extensions" / "docs" / "remoteEntry.js"
# What draws a document in a conversation (`document_show`, MCP Apps): the toolset refuses to load without it.
VIEW = ROOT / "datalayer_docs" / "view" / "view.js"
HALVES = (("interface", APP), ("container", CONTAINER), ("conversation view", VIEW))


class JavaScriptBuildHook(BuildHookInterface):
    PLUGIN_NAME = "custom"

    def initialize(self, version: str, build_data: dict) -> None:  # noqa: ARG002
        if version == "editable" or not os.environ.get("DATALAYER_DOCS_BUILD_JS"):
            return
        missing = [name for name, marker in HALVES if not marker.is_file()]
        if not missing:
            return
        npm = shutil.which("npm")
        if npm is None:
            raise RuntimeError(f"The wheel was asked for the built {' and '.join(missing)}, and npm is not on PATH.")
        self.app.display_info(f"Building the {' and '.join(missing)} into share/ ...")
        subprocess.run([npm, "run", "build:all"], cwd=ROOT, check=True)
        for name, marker in HALVES:
            if not marker.is_file():
                raise RuntimeError(f"The {name} build finished but {marker} is not there.")
