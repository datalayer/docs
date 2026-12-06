# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""Datalayer Docs: rich documents with live Jupyter cells, served by one command."""

from .__version__ import __version__
from .api import build_docs_router
from .extension import DocsPlugin, extension
from .host import APP_NAME, create_app, ui_directory
from .storage import DocNotFound, DocRecord, DocStore, InvalidDocId

__all__ = [
    "APP_NAME",
    "__version__",
    "DocNotFound",
    "DocRecord",
    "DocStore",
    "DocsPlugin",
    "InvalidDocId",
    "build_docs_router",
    "create_app",
    "extension",
    "ui_directory",
]
