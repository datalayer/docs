# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""The agent's MCP server ``server`` puts on the host: the file tools of its folder, at ``/mcp``."""

from __future__ import annotations

import asyncio
import socket
from pathlib import Path

import pytest
import uvicorn
from fastapi.testclient import TestClient
from loro_sync.kinds.document import paragraph
from mcp.server.mcpserver.exceptions import ToolError
from reactor_mcp_server import parse_selection

from datalayer_docs.host import create_app
from datalayer_docs.storage import DocStore, plain_text


def _app(root: Path, tmp_path: Path):
    return create_app(with_ui=False, docs_dir=tmp_path / "store", files_root=root)


def _call(app, name: str, arguments: dict):
    server = app.state.mcp_host.build().server
    return asyncio.run(server.call_tool(name, arguments))


@pytest.fixture
def root(tmp_path: Path) -> Path:
    folder = tmp_path / "folder"
    folder.mkdir()
    (tmp_path / "secret.txt").write_text("not yours", encoding="utf-8")
    return folder


def test_config_names_the_server_and_its_tools(root: Path, tmp_path: Path) -> None:
    client = TestClient(_app(root, tmp_path), base_url="http://127.0.0.1:8796")
    assert client.get("/config").json()["mcp_server"] == {
        "url": "/mcp",
        "name": "datalayer-docs",
        "toolsets": ["files"],
        "tools": ["list_files", "read_file", "write_file"],
    }


def test_without_a_folder_there_is_no_server(tmp_path: Path) -> None:
    app = create_app(with_ui=False, docs_dir=tmp_path / "store")
    assert TestClient(app, base_url="http://127.0.0.1:8796").get("/config").json()["mcp_server"] is None


def test_the_tools_are_registered_with_the_products_note(root: Path, tmp_path: Path) -> None:
    built = _app(root, tmp_path).state.mcp_host.build()
    assert set(built.tool_names) == {"list_files", "read_file", "write_file"}
    [write] = [spec for spec in built.tools if spec.name == "write_file"]
    assert write.documentation.startswith("Write a text file (UTF-8)")
    assert len(write.documentation) > len("Write a text file (UTF-8): created, with its folders, or replaced whole.") + 40


def test_write_then_read_round_trips_inside_the_folder(root: Path, tmp_path: Path) -> None:
    app = _app(root, tmp_path)
    wrote = _call(app, "write_file", {"path": "notes/plan.md", "content": "Step one"})
    assert not wrote.is_error
    assert (root / "notes" / "plan.md").read_text(encoding="utf-8") == "Step one"
    read = _call(app, "read_file", {"path": "notes/plan.md"})
    assert read.structured_content["content"] == "Step one"
    listed = _call(app, "list_files", {})
    assert [entry["path"] for entry in listed.structured_content["entries"]] == ["notes"]


def test_a_path_outside_the_folder_is_refused(root: Path, tmp_path: Path) -> None:
    app = _app(root, tmp_path)
    with pytest.raises(ToolError, match="outside the folder"):
        _call(app, "read_file", {"path": "../secret.txt"})
    with pytest.raises(ToolError, match="outside the folder"):
        _call(app, "write_file", {"path": str(tmp_path / "secret.txt"), "content": "mine"})
    assert (tmp_path / "secret.txt").read_text(encoding="utf-8") == "not yours"


def test_the_endpoint_answers_this_machines_own_page_only(root: Path, tmp_path: Path) -> None:
    with TestClient(_app(root, tmp_path), base_url="http://127.0.0.1:8796") as client:
        assert client.get("/mcp/toolsets").json()["tools"] == ["list_files", "read_file", "write_file"]
        foreign = client.post("/mcp", headers={"Origin": "https://elsewhere.example"}, json={})
        assert foreign.status_code == 403
    with TestClient(_app(root, tmp_path), base_url="http://rebound.example:8797") as client:
        assert client.get("/mcp/toolsets").status_code == 403


# -- the `documents` toolset, on this server's rooms


def _state(*lines: str) -> dict:
    return {
        "root": {
            "children": [paragraph(line) for line in lines],
            "direction": None,
            "format": "",
            "indent": 0,
            "type": "root",
            "version": 1,
        }
    }


def test_the_toolset_is_served_to_whoever_asks_for_it(root: Path, tmp_path: Path) -> None:
    app = create_app(with_ui=False, docs_dir=tmp_path / "store", files_root=root, origin="http://127.0.0.1:8798")
    host = app.state.mcp_host
    # The page's agent has the docs_ commands: by default it sees the file tools only.
    assert set(host.build().tool_names) == {"list_files", "read_file", "write_file"}
    asked = host.build(parse_selection("documents"))
    assert asked.toolsets == {"files", "documents"}
    assert {"document_list", "document_read", "document_insert_paragraph", "document_get_presence"} <= set(asked.tool_names)
    # Without the server's address there are no rooms to join: file tools only.
    assert [toolset.name for toolset in _app(root, tmp_path).state.mcp_host.declared_toolsets()] == ["files"]


async def test_a_document_file_is_edited_in_its_room_by_the_tools(root: Path, tmp_path: Path) -> None:
    """The tools the Datalayer MCP server serves for a document of a space,
    on a `.docs` file: the room is filled from the file, an edit is one
    operation in the room, and the server writes the file from the room."""
    store = DocStore(tmp_path / "store")
    store.put("notes", "plan", "Plan", _state("First"))
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    app = create_app(with_ui=False, docs_dir=tmp_path / "store", files_root=root, origin=f"http://127.0.0.1:{port}")
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="error"))
    serving = asyncio.create_task(server.serve())
    try:
        while not server.started:
            await asyncio.sleep(0.01)
        mcp = app.state.mcp_host.build(parse_selection("documents")).server

        async def call(tool: str, **arguments):
            return (await mcp.call_tool(tool, arguments)).structured_content

        assert await call("document_list") == {
            "total": 1,
            "offset": 0,
            "documents": [{"id": "notes/plan", "name": "Plan", "space": "notes"}],
        }
        read = await call("document_read", room_id="notes/plan")
        assert [block["text"] for block in read["blocks"]] == ["First"]
        await call("document_insert_paragraph", room_id="notes/plan", text="Second")
        await call("document_set_block_text", room_id="notes/plan", index=0, text="First, changed")
        # One room, one socket, kept between the calls.
        assert len(app.state.docs_sync.rooms.get_room("document", "notes/plan").connections) == 1
        with pytest.raises(ToolError, match="No document notes/nothing"):
            await mcp.call_tool("document_read", {"room_id": "notes/nothing"})

        # The server writes the document's file from the room.
        deadline = asyncio.get_running_loop().time() + 20
        while plain_text(DocStore(tmp_path / "store").get("notes/plan").content).splitlines() != ["First, changed", "Second"]:
            assert asyncio.get_running_loop().time() < deadline
            await asyncio.sleep(0.1)
    finally:
        server.should_exit = True
        await serving
