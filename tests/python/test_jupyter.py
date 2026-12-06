# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""The Jupyter server extension (formerly jupyter_lexical) answers its config."""

import json

import pytest

pytest.importorskip("jupyter_server")
pytest.importorskip("jupyterlab_server")

from datalayer_docs import __version__  # noqa: E402

pytest_plugins = ("pytest_jupyter.jupyter_server",)


@pytest.fixture
def jp_server_config(jp_server_config):
    return {"ServerApp": {"jpserver_extensions": {"datalayer_docs.jupyter": True}}}


async def test_config(jp_fetch):
    response = await jp_fetch("datalayer_docs", "config")
    assert response.code == 200
    payload = json.loads(response.body)
    assert payload["extension"] == "datalayer_docs"
    assert payload["version"] == __version__
