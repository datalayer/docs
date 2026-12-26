# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""The entry point resolves to an extension whose Python half is the API."""

from __future__ import annotations

import json
from pathlib import Path

from reactor import PluginPlatform

from datalayer_docs.extension import extension

ROOT = Path(__file__).resolve().parents[2]


def test_the_extension_declares_the_backend_plugin() -> None:
    ext = extension()
    assert ext.name == "docs"
    [(manifest, plugin)] = ext.plugins
    assert manifest.name == "docs"
    assert plugin.router().prefix == "/documents"


def test_the_frontend_half_is_a_container_when_built() -> None:
    ext = extension()
    if ext.frontend is not None:
        assert ext.frontend.kind == "federated"
        assert ext.frontend.remote_name == "datalayer_docs"


def test_the_plugin_declares_its_agent_tools() -> None:
    ext = extension()
    [(manifest, plugin)] = ext.plugins
    platform = PluginPlatform()
    platform.register_plugin(manifest, plugin)
    [bundle] = platform.collect_agent_tools()
    assert bundle["id"] == "docs" and bundle["plugin"] == "@datalayer/docs"
    assert all(c["command"].startswith("docs.") for c in bundle["commands"])
    source = json.loads((ROOT / "src" / "plugin" / "agentTools.json").read_text())
    assert bundle["commands"] == source["commands"]


def test_the_starter_document_is_the_one_the_interface_makes() -> None:
    python = json.loads((ROOT / "datalayer_docs" / "starter_document.json").read_text())
    typescript = json.loads((ROOT / "src" / "plugin" / "starterDocument.json").read_text())
    assert python == typescript


def test_the_examples_are_the_ones_the_interface_offers() -> None:
    python = json.loads((ROOT / "datalayer_docs" / "example_documents.json").read_text())
    typescript = json.loads((ROOT / "src" / "plugin" / "exampleDocuments.json").read_text())
    assert python == typescript
