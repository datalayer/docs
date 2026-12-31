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


def test_config(jp_fetch, jp_asyncio_loop):
    # A plain function driving pytest-jupyter's own loop, the one its server is
    # on: as a coroutine, pytest-asyncio (asyncio_mode = "auto") would run the
    # test on another loop, where the request to that server times out.
    response = jp_asyncio_loop.run_until_complete(jp_fetch("datalayer_docs", "config"))
    assert response.code == 200
    payload = json.loads(response.body)
    assert payload["extension"] == "datalayer_docs"
    assert payload["version"] == __version__
