# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""The Jupyter server extension of Datalayer Docs (formerly ``jupyter_lexical``).

Needs the ``jupyter`` extra (``pip install 'datalayer_docs[jupyter]'``), then
``jupyter server extension enable datalayer_docs.jupyter``: the editor and its
examples at ``/datalayer_docs``, against the server's own kernels. The page is
the Vite application build (``make build-jupyter``) in ``static/``.
"""

from typing import Any, Dict, List

from .serverapplication import DatalayerDocsExtensionApp


def _jupyter_server_extension_points() -> List[Dict[str, Any]]:
    return [{
        "module": "datalayer_docs.jupyter",
        "app": DatalayerDocsExtensionApp,
    }]
