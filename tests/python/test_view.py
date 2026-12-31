# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""The page of a document (`ui://datalayer-docs/view.html`): served, named
by `document_show`, one document that fetches nothing; and, where the
drawing is built, the document drawn by it in a browser's DOM (jsdom, under
Node) with the conversation's host played by the test."""

import json
import re
import shutil
import subprocess
from html import unescape
from pathlib import Path

import pytest
from conftest import VIEW_BUILT, VIEW_REQUIRED
from loro_sync import MemoryStore, RoomServer
from loro_sync.mcp import Caller, DirectLocator, Rooms
from loro_sync.rooms import serve_websockets
from reactor_mcp_server import build_host
from reactor_mcp_server.extensions import apps
from reactor_mcp_server.extensions.apps import APP_MIME_TYPE

from datalayer_docs.toolset import SHOWN_BLOCKS, SHOWN_PICTURE_MAX, DocumentsExtension

ROOT = Path(__file__).parent.parent.parent
URI = "ui://datalayer-docs/view.html"
ROOM = "notes"


def text(said: str, **more) -> dict:
    return {"type": "text", "text": said, "format": 0, "style": "", "detail": 0, "mode": "normal", "version": 1, **more}


def block(kind: str, *children: dict, **more) -> dict:
    return {"type": kind, "children": list(children), "direction": "ltr", "format": "", "indent": 0, "version": 1, **more}


# What a document may hold that a page must not act on.
HOSTILE = [
    block("paragraph", text('<img src=x onerror="parent.postMessage(1,\'*\')"><script>parent.postMessage(2,"*")</script>')),
    block(
        "paragraph",
        block("link", text("a script's address"), url="javascript:parent.postMessage(3,'*')"),
        block("link", text("a site"), url="https://datalayer.ai/docs"),
    ),
    block("paragraph", text("coloured", style="color: red; background-image: url(https://example.com/x.png)")),
    {"type": "image", "src": "https://example.com/track.png", "altText": "a tracker", "version": 1},
    {"type": "image", "src": "data:image/png;base64," + "A" * (SHOWN_PICTURE_MAX + 1), "altText": "too long", "version": 1},
    {"type": "excalidraw", "data": json.dumps({"elements": [{"id": "secret-drawing"}]}), "version": 1},
    {
        "type": "jupyter-output",
        "version": 1,
        "outputs": [
            {"output_type": "stream", "name": "stdout", "text": "42\n"},
            {"output_type": "display_data", "data": {"text/html": "<script>parent.postMessage(4,'*')</script>", "text/plain": "a table"}},
        ],
    },
]


@pytest.fixture
async def server():
    rooms_server = RoomServer(MemoryStore(), autosave_delay=0.05, idle_timeout=0.5)
    listener = await serve_websockets(rooms_server, "localhost", 0)

    async def caller() -> Caller:
        return Caller(credential="editor", user_id="agent:ada", name="Ada's agent")

    url = f"ws://localhost:{listener.sockets[0].getsockname()[1]}"
    rooms = Rooms(locator=DirectLocator(url), caller=caller, open_timeout=3.0)
    host = build_host([DocumentsExtension(rooms), apps.extension()], name="view-test")
    server = host.build().server
    await server.call_tool("document_insert_heading", {"room_id": ROOM, "text": "Field notes", "level": 1, "index": 0})
    await server.call_tool("document_insert_paragraph", {"room_id": ROOM, "text": "Seen on Monday."})
    for hostile in HOSTILE:
        await server.call_tool("document_insert_block", {"room_id": ROOM, "block": hostile})
    await server.call_tool("document_insert_paragraph", {"room_id": ROOM, "text": "The end."})
    yield server
    await rooms.sessions.close()
    listener.close()
    await rooms_server.shutdown()
    await listener.wait_closed()


async def page_of(server) -> str:
    [content] = list(await server.read_resource(URI))
    assert content.mime_type == APP_MIME_TYPE
    return content.content


def scripts_of(html: str) -> list[str]:
    return re.findall(r"<script>(.*?)</script>", html, flags=re.S)


async def test_the_page_is_served_and_document_show_names_it(server):
    tools = {tool.name: tool for tool in await server.list_tools()}
    assert tools["document_show"].meta == {"ui": {"resourceUri": URI}}
    assert tools["document_show"].annotations.read_only_hint is True
    # No other tool of the document draws a page: a read by the agent shows nothing.
    assert [name for name, tool in tools.items() if tool.meta] == ["document_show"]
    [resource] = [each for each in await server.list_resources() if str(each.uri) == URI]
    assert resource.mime_type == APP_MIME_TYPE
    # No origin to reach, no permission asked.
    assert resource.meta == {"ui": {"prefersBorder": True}}
    html = await page_of(server)
    assert html.startswith("<!doctype html>") and '"document_show"' in scripts_of(html)[1]


async def test_the_page_is_one_document_that_fetches_nothing(server):
    html = unescape(await page_of(server))
    assert len(scripts_of(html)) == 2
    assert not re.search(r"<(script|link|iframe|object|embed)[^>]+(src|href|data)\s*=", html, flags=re.I)
    assert "default-src 'none'" in html and "connect-src 'none'" in html and "unsafe-eval" not in html


async def test_document_show_answers_a_sentence_and_the_run_of_blocks(server):
    result = await server.call_tool("document_show", {"room_id": ROOM})
    assert not result.is_error
    shown = result.structured_content
    total = shown["total_blocks"]
    assert [part.text for part in result.content] == [f"The document is shown to the person: blocks 1 to {total} of {total}."]
    assert shown["offset"] == 0 and len(shown["blocks"]) == total
    assert shown["query"] == {"room_id": ROOM, "offset": 0, "limit": SHOWN_BLOCKS}
    kinds = [each["type"] for each in shown["blocks"]]
    assert kinds[0] == "heading" and "excalidraw" in kinds and "jupyter-output" in kinds
    sent = json.dumps(shown)
    # What the page does not draw is not sent: a drawing's data, markup outputs, a picture too long to pass.
    assert "secret-drawing" not in sent and "text/html" not in sent and "A" * 1000 not in sent
    assert "a table" in sent and "42" in sent


async def test_document_show_pages(server):
    shown = (await server.call_tool("document_show", {"room_id": ROOM, "offset": 1, "limit": 2})).structured_content
    assert shown["offset"] == 1 and len(shown["blocks"]) == 2
    assert shown["query"] == {"room_id": ROOM, "offset": 1, "limit": 2}


# -- the built drawing

built = pytest.mark.skipif(
    not VIEW_BUILT and not VIEW_REQUIRED, reason="datalayer_docs/view/ is not built (npm run build:view)"
)

BROWSER = r"""
const { createRequire } = require("module");
const { JSDOM } = createRequire(process.argv[1] + "/")("jsdom");
const [html, shown] = JSON.parse(require("fs").readFileSync(0, "utf8"));
const sent = [];
const dom = new JSDOM(html, { runScripts: "dangerously", pretendToBeVisual: true, beforeParse(window) {
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  window.parent.postMessage = (message) => sent.push(message);
} });
const { window } = dom;
const deliver = (data) => window.dispatchEvent(new window.MessageEvent("message", { data, source: window.parent }));
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));
const view = () => window.document.getElementById("dla-view");
(async () => {
  await settle();
  const first = sent.shift();
  deliver({ jsonrpc: "2.0", id: first.id, result: { protocolVersion: first.params.protocolVersion,
    hostCapabilities: { serverTools: {}, openLinks: {} }, hostContext: { theme: "light" } } });
  await settle();
  deliver({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { content: [], structuredContent: shown } });
  await settle();
  const out = { first: first.method, text: view().textContent, note: window.document.getElementById("dla-note").textContent };
  out.heading = view().querySelector("h1 + article h1, article h1").textContent;
  out.elements = view().querySelectorAll("script, iframe, object, embed, [onerror], [onclick]").length;
  out.pictures = [...view().querySelectorAll("img")].map((image) => image.getAttribute("src").slice(0, 30));
  out.links = [...view().querySelectorAll("a")].map((link) => link.getAttribute("href"));
  out.styled = [...view().querySelectorAll("[style]")].map((element) => element.getAttribute("style"));
  for (const link of view().querySelectorAll("a")) link.click();
  await settle();
  out.opened = sent.filter((message) => message.method === "ui/open-link").map((message) => message.params.url);
  [...view().querySelectorAll("button")].find((button) => button.textContent === "Next").click();
  await settle();
  out.asked = sent.filter((message) => message.method === "tools/call").map((message) => message.params);
  // Nothing of the document ran: the only messages are the page's own.
  out.ran = sent.filter((message) => !message || message.jsonrpc !== "2.0");
  console.log(JSON.stringify(out));
  window.close();
})();
"""


@built
@pytest.mark.skipif(shutil.which("node") is None, reason="Node runs the page")
async def test_the_built_page_draws_the_document_and_runs_nothing_of_it(server):
    if not (ROOT / "node_modules" / "jsdom").exists() and not VIEW_REQUIRED:
        pytest.skip("jsdom is not installed beside the package (npm install)")
    html = await page_of(server)
    total = (await server.call_tool("document_show", {"room_id": ROOM})).structured_content["total_blocks"]
    # All but the last block, so the page has a next run to ask for.
    shown = (await server.call_tool("document_show", {"room_id": ROOM, "limit": total - 1})).structured_content
    ran = subprocess.run(
        ["node", "-e", BROWSER, str(ROOT)], input=json.dumps([html, shown]), capture_output=True, text=True, timeout=120
    )
    assert ran.returncode == 0, ran.stderr[-2000:]
    out = json.loads(ran.stdout.strip().splitlines()[-1])
    assert out["first"] == "ui/initialize" and out["note"] == ""
    assert out["heading"] == "Field notes" and "Seen on Monday." in out["text"]
    # Markup in a document's text is letters: no element came of it, and nothing ran.
    assert '<img src=x onerror="parent.postMessage(1,\'*\')">' in out["text"]
    assert out["elements"] == 0 and out["ran"] == []
    # No picture is fetched: one kept at an address is named, not drawn.
    assert out["pictures"] == [] and "A picture (a tracker) kept at an address" in out["text"]
    # A script's address is no link; a site is opened by the host, not by the page.
    assert out["links"] == ["https://datalayer.ai/docs"] and out["opened"] == ["https://datalayer.ai/docs"]
    # Of a text's style, its colours only.
    assert out["styled"] == ["color: red;"]
    assert "A drawing is shown in the document's own page." in out["text"]
    assert "42" in out["text"] and "a table" in out["text"]
    assert out["asked"] == [
        {"name": "document_show", "arguments": {"room_id": ROOM, "offset": total - 1, "limit": total - 1}}
    ]


@built
def test_the_built_drawing_is_what_the_page_allows():
    script = (ROOT / "datalayer_docs" / "view" / "view.js").read_text(encoding="utf-8")
    style = (ROOT / "datalayer_docs" / "view" / "view.css").read_text(encoding="utf-8")
    assert "datalayerView" in script
    # Nothing evaluated, nothing written as markup, nothing fetched.
    assert not re.search(r"\beval\(|new Function\(|innerHTML|insertAdjacentHTML|document\.write", script)
    assert "</script" not in script.lower() and "</style" not in style.lower()
    assert not re.search(r"@import|url\(", style, flags=re.I)
    # No editor and no framework: the drawing is small.
    assert len(script) < 20_000
