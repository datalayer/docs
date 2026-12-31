# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""What draws a document in a conversation (``datalayer_docs/view/``) is built by
``npm run build:view``, and a wheel carries it. A checkout that has not built
it tests the toolset with a stand-in drawing; ``test_view.py`` tests the built
one, and requires it where ``DATALAYER_DOCS_VIEW_BUILT`` is set (the release, which builds it
first)."""

import os
from importlib import resources

import pytest

from datalayer_docs.toolset import DocumentsExtension

VIEW_BUILT = (resources.files("datalayer_docs") / "view" / "view.js").is_file()
VIEW_REQUIRED = bool(os.environ.get("DATALAYER_DOCS_VIEW_BUILT"))

STAND_IN = "window.datalayerView = { render(root, data) { root.textContent = JSON.stringify(data); } };"


@pytest.fixture(autouse=True)
def document_view(monkeypatch):
    if not VIEW_BUILT and not VIEW_REQUIRED:
        monkeypatch.setattr(DocumentsExtension, "view_source", lambda self: (STAND_IN, ""))
