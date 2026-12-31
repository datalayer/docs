# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""The `documents` toolset against a room server over real WebSockets: what a
tool writes, a second client of the room sees."""

import asyncio

import pytest
from loro_sync import DocumentModel, MemoryStore, RoomClient, RoomServer
from loro_sync.mcp import Caller, DirectLocator, Rooms
from loro_sync.rooms import serve_websockets
from mcp.server.mcpserver.exceptions import ToolError
from reactor_mcp_server import build_host
from reactor_mcp_server.extensions import apps

from datalayer_docs.toolset import DocumentsExtension
from datalayer_docs.__version__ import __version__


class Served:
    """A room server, an MCP host on it, and who the next tool call is for."""

    def __init__(self, listener, server):
        self.listener = listener
        self.server = server
        self.url = f"ws://localhost:{listener.sockets[0].getsockname()[1]}"
        self.who = Caller(credential="editor", user_id="agent:ada", name="Ada's agent")
        self.rooms = Rooms(locator=DirectLocator(self.url), caller=self.caller, open_timeout=3.0)
        self.extensions = [DocumentsExtension(self.rooms), apps.extension()]
        self.host = build_host(self.extensions, name="toolset-test")
        self.mcp = self.host.build().server

    async def caller(self) -> Caller:
        return self.who

    async def call(self, tool: str, **arguments):
        result = await self.mcp.call_tool(tool, arguments)
        assert not result.is_error
        return result.structured_content

    def client(self, kind: str, room_id: str, token: str = "editor") -> RoomClient:
        return RoomClient(self.url, kind, room_id, token=token, open_timeout=3.0)


async def admit(request):
    """`viewer` may only view; everybody else edits."""
    return "view" if request.token == "viewer" else "update"


@pytest.fixture
async def served():
    server = RoomServer(MemoryStore(), admit=admit, autosave_delay=0.05, idle_timeout=0.5)
    listener = await serve_websockets(server, "localhost", 0)
    served = Served(listener, server)
    yield served
    await served.rooms.sessions.close()
    listener.close()
    await server.shutdown()
    await listener.wait_closed()


async def until(condition, timeout=3.0):
    deadline = asyncio.get_running_loop().time() + timeout
    while not condition():
        if asyncio.get_running_loop().time() > deadline:
            raise AssertionError("Condition not met in time")
        await asyncio.sleep(0.005)


async def until_async(read, timeout=3.0):
    deadline = asyncio.get_running_loop().time() + timeout
    while not await read():
        if asyncio.get_running_loop().time() > deadline:
            raise AssertionError("Condition not met in time")
        await asyncio.sleep(0.005)


# -- decks


async def refused(served, tool: str, **arguments) -> str:
    with pytest.raises(ToolError) as caught:
        await served.mcp.call_tool(tool, arguments)
    return str(caught.value)


# -- what is served


async def test_the_toolset_says_what_it_is(served):
    (toolset,) = served.host.declared_toolsets()
    assert toolset.name == "documents" and toolset.instructions
    extension = served.extensions[0]
    assert extension.manifest().name == "datalayer-docs" and extension.manifest().version == __version__
    tools = await served.mcp.list_tools()
    assert len(tools) == 13 and "document_list" not in {tool.name for tool in tools}
    for tool in tools:
        assert tool.name.startswith("document_"), tool.name
        assert tool.title and tool.annotations.title == tool.title, tool.name
        assert "Returns" in tool.description, tool.name
        said = tool.annotations
        assert None not in (said.read_only_hint, said.destructive_hint, said.idempotent_hint), tool.name
        assert said.open_world_hint is False, tool.name
        assert "room_id" in tool.input_schema["required"], tool.name
        for name, argument in tool.input_schema["properties"].items():
            assert argument.get("description"), f"{tool.name}.{name}"
        reads = tool.name.split("_", 1)[1].startswith(("read", "list", "get", "show"))
        assert said.read_only_hint is reads, tool.name
    # Destructive is a tool that removes something. An edit that replaces a text is a write.
    assert sorted(tool.name for tool in tools if tool.annotations.destructive_hint) == ['document_delete_block']


def test_the_entry_point_is_the_toolset():
    import tomllib
    from pathlib import Path

    project = tomllib.loads((Path(__file__).resolve().parents[2] / "pyproject.toml").read_text())["project"]
    assert project["entry-points"]["reactor.mcp.extensions"] == {"datalayer-docs": "datalayer_docs.toolset:extension"}


async def test_a_catalogue_gives_the_toolset_its_list(served):
    async def catalogue(kind, caller, space):
        return [{"id": "a", "name": "First"}, {"id": "b", "name": "Second"}]

    rooms = Rooms(locator=DirectLocator(served.url), caller=served.caller, catalogue=catalogue)
    host = build_host([DocumentsExtension(rooms), apps.extension()], name="listed")
    answer = (await host.build().server.call_tool("document_list", {"limit": 1})).structured_content
    assert answer == {"total": 2, "offset": 0, "documents": [{"id": "a", "name": "First"}]}
    host.stop()


async def test_document_tools_edit_what_a_second_client_sees(served):
    async with served.client("document", "d1") as other:
        document = DocumentModel(other.doc)
        inserted = await served.call("document_insert_paragraph", room_id="d1", text="Hello")
        assert inserted == {"index": 1, "inserted": 1, "total_blocks": 2}
        await served.call("document_insert_heading", room_id="d1", text="Title", level=2, index=0)
        await served.call("document_insert_quote", room_id="d1", text="Quoted")
        await served.call("document_insert_code", room_id="d1", source="print(1)", language="python")
        cell = await served.call("document_insert_jupyter_cell", room_id="d1", source="1 + 1")
        assert cell["inserted"] == 2
        await served.call(
            "document_insert_block", room_id="d1", block={"type": "horizontalrule", "version": 1}, index=1
        )
        await until(lambda: len(document) == 8)
        assert [block["type"] for block in document.blocks()] == [
            "heading", "horizontalrule", "paragraph", "paragraph", "quote", "code", "jupyter-input", "jupyter-output",
        ]
        assert document.get_block(0)["tag"] == "h2"

        read = await served.call("document_read", room_id="d1", limit=3)
        assert read["total_blocks"] == 8 and read["next_offset"] == 3
        assert read["blocks"][0] == {"index": 0, "type": "heading", "tag": "h2", "text": "Title"}
        page = await served.call("document_read", room_id="d1", offset=6, format="lexical")
        assert [each["index"] for each in page["blocks"]] == [6, 7] and "next_offset" not in page
        assert page["blocks"][0]["block"]["type"] == "jupyter-input"

        assert (await served.call("document_set_block_text", room_id="d1", index=3, text="Hello, all"))["text"] == "Hello, all"
        assert (await served.call("document_read_block", room_id="d1", index=3))["block"]["children"][0]["text"] == "Hello, all"
        await served.call("document_move_block", room_id="d1", from_index=3, to_index=0)
        deleted = await served.call("document_delete_block", room_id="d1", index=2)
        assert deleted["deleted"]["type"] == "horizontalrule" and deleted["total_blocks"] == 7
        await until(lambda: len(document) == 7 and document.text().startswith("Hello, all\nTitle\n"))

        assert "No block at index 40" in await refused(served, "document_delete_block", room_id="d1", index=40)


# -- notebooks


async def test_a_read_only_room_reads_and_refuses_writes(served):
    async with served.client("document", "r1") as owner:
        await owner.flush()
        served.who = Caller(credential="viewer")

        async def readable():
            try:
                return await served.call("document_read", room_id="r1")
            except ToolError:
                return None

        await until_async(readable)
        version = owner.doc.oplog_vv.encode()
        message = await refused(served, "document_insert_paragraph", room_id="r1", **{"text": "no"})
        assert "You may only view the document r1" in message and "nothing was changed" in message
        (session,) = served.rooms.sessions._sessions.values()
        assert session.read_only and session.client.access == "view"
        await asyncio.sleep(0.05)
        assert owner.doc.oplog_vv.encode() == version
        assert (await served.call("document_get_presence", room_id="r1"))["access"] == "view"


async def test_a_tool_call_is_one_update_on_the_wire(served):
    async with served.client("document", "u1") as other:
        await served.call("document_read", room_id="u1")
        frames = []
        receive = other._receive
        other._receive = lambda frame: (frames.append(frame[0]), receive(frame))[1]
        await served.call("document_insert_jupyter_cell", room_id="u1", source="1")
        await until(lambda: len(DocumentModel(other.doc)) == 3)
        await asyncio.sleep(0.05)
        assert frames.count(0x03) == 1
