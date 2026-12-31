# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""The `documents` toolset: read and edit a Lexical document, block by block."""

from __future__ import annotations

import base64
import json
from typing import Annotated, Any, Dict, List, Literal, Optional, Sequence

from loro_sync.kinds.document import DocumentModel, code, heading, jupyter_cell, node_text, paragraph, quote
from loro_sync.mcp import KindExtension, RoomSession, discover_rooms, page
from mcp.types import CallToolResult
from loro_sync.protocol import KIND_DOCUMENT
from pydantic import Field
from reactor_mcp_server import ToolSpec

from .__version__ import __version__

RoomId = Annotated[str, Field(description="The document's id: the room to work in.")]
Index = Annotated[int, Field(description="The block's position, from 0. Negative counts from the end.")]
At = Annotated[
    Optional[int],
    Field(description="The position to insert at, from 0. Omit to append at the end."),
]

# How many blocks the page of a document holds at once: the default, and the most.
SHOWN_BLOCKS = 200
SHOWN_BLOCKS_MAX = 500
# The longest picture written in a document (a `data:` address) the page is sent.
SHOWN_PICTURE_MAX = 400_000
# What the page has no drawing for, by node type: the fields that hold it.
_NOT_SHOWN = {"excalidraw": ("data",), "deck": ("spec",), "spreadsheet": ("workbook",)}
# The outputs of a Jupyter cell the page draws: text, and a PNG.
_SHOWN_MIME_TYPES = ("text/plain", "image/png")


def _shown(node: Any) -> Any:
    """A block as the page of `document_show` is sent it: what the page does
    not draw is not sent. A drawing's data, an embedded deck or workbook, an
    output that is markup or script, and a picture too long to pass in a
    result stay in the document; the node keeps its type, so the page names
    it where it stands."""
    if isinstance(node, list):
        return [_shown(each) for each in node]
    if not isinstance(node, dict):
        return node
    kind = node.get("type")
    out: Dict[str, Any] = {}
    for key, value in node.items():
        if key in _NOT_SHOWN.get(kind, ()):
            continue
        if key == "src" and isinstance(value, str) and len(value) > SHOWN_PICTURE_MAX:
            continue
        if kind == "jupyter-output" and key == "outputs" and isinstance(value, list):
            out[key] = [_shown_output(each) for each in value if isinstance(each, dict)]
            continue
        out[key] = _shown(value) if isinstance(value, (dict, list)) else value
    return out


def _shown_output(output: Dict[str, Any]) -> Dict[str, Any]:
    data = output.get("data")
    if not isinstance(data, dict):
        return {key: value for key, value in output.items() if key in ("output_type", "name", "text", "ename", "evalue")}
    kept = {
        mime: value
        for mime, value in data.items()
        if mime in _SHOWN_MIME_TYPES and len(str(value)) <= SHOWN_PICTURE_MAX
    }
    return {"output_type": output.get("output_type"), "data": kept}


def _summary(index: int, block: Dict[str, Any]) -> Dict[str, Any]:
    out: Dict[str, Any] = {"index": index, "type": block.get("type")}
    if block.get("tag"):
        out["tag"] = block["tag"]
    if block.get("language"):
        out["language"] = block["language"]
    out["text"] = node_text(block)
    return out


def _selection(session: RoomSession, index: int) -> Optional[Dict[str, str]]:
    """A caret at the start of a block, as a document's clients read it."""
    ids = session.model.block_ids()
    if not ids or not -len(ids) <= index < len(ids):
        return None
    node = ids[index]
    point = base64.b64encode(
        json.dumps([f"{node.counter}@{node.peer}", 0, 1], separators=(",", ":")).encode("utf-8")
    ).decode("ascii")
    return {"anchor": point, "focus": point}


class DocumentsExtension(KindExtension):
    kind = KIND_DOCUMENT
    toolset = "documents"
    plugin = "datalayer-docs"
    version = __version__
    model = DocumentModel
    where = "the block they are in"
    # What draws a document in a conversation (`document_show`): datalayer_docs/view/, built by `npm run build:view`.
    view = "datalayer_docs"
    description = "Read and edit a collaborative document, block by block, with the people who have it open."
    instructions = (
        "A document is a list of blocks (paragraphs, headings, quotes, code, Jupyter cells), addressed by "
        "position from 0. Read it with document_read before editing: positions change when others edit. "
        "Every edit is seen at once by everybody who has the document open. document_show draws the "
        "document in the conversation, for the person: call it when they ask to see it, not to read it yourself."
    )

    async def _insert(self, room_id: str, index: Optional[int], blocks: List[Dict[str, Any]]) -> Dict[str, Any]:
        async with self.write(room_id) as session:
            at = session.model.insert_blocks(index, blocks)
            session.show(_selection(session, at))
            return {"index": at, "inserted": len(blocks), "total_blocks": len(session.model)}

    def tools(self) -> Sequence[ToolSpec]:
        async def read(
            room_id: RoomId,
            offset: Annotated[int, Field(description="The first block to return, from 0.")] = 0,
            limit: Annotated[int, Field(description="How many blocks to return.")] = 50,
            format: Annotated[
                Literal["text", "lexical"],
                Field(description="`text`: each block's type and plain text. `lexical`: each block's Lexical JSON."),
            ] = "text",
        ) -> Dict[str, Any]:
            """Read a document's blocks, a page at a time.

            Returns `total_blocks`, the `blocks` of the page (each with its
            `index`), and `next_offset` when there are more.
            """
            async with self.read(room_id) as session:
                blocks = session.model.blocks()
                positions = page(len(blocks), offset, limit)
                out: Dict[str, Any] = {
                    "total_blocks": len(blocks),
                    "blocks": [
                        _summary(at, blocks[at]) if format == "text" else {"index": at, "block": blocks[at]}
                        for at in positions
                    ],
                }
                if positions.stop < len(blocks):
                    out["next_offset"] = positions.stop
                return out

        async def show(
            room_id: RoomId,
            offset: Annotated[int, Field(description="The first block the page holds, from 0.", ge=0)] = 0,
            limit: Annotated[int, Field(description="How many blocks the page holds.", ge=1, le=SHOWN_BLOCKS_MAX)] = SHOWN_BLOCKS,
        ) -> CallToolResult:
            """Show a document to the person, drawn in the conversation.

            For the person, where the conversation draws pages (MCP Apps).
            To read the document yourself, use document_read. The page holds
            a run of blocks and asks for the next run by itself. Drawings,
            videos, embedded decks and spreadsheets are named there, not
            drawn.

            Returns a sentence saying what is shown; the page is handed the
            `blocks` of the run, its `offset` and `total_blocks`.
            """
            async with self.read(room_id) as session:
                blocks = session.model.blocks()
                positions = page(len(blocks), offset, limit)
                shown = [_shown(blocks[at]) for at in positions]
                said = (
                    f"The document is shown to the person: blocks {positions.start + 1} to {positions.stop} of {len(blocks)}."
                    if shown
                    else f"The document is shown to the person: no block from {offset} (it has {len(blocks)})."
                )
                return self.shown(
                    said,
                    {"blocks": shown, "offset": positions.start, "total_blocks": len(blocks)},
                    {"room_id": room_id, "offset": positions.start, "limit": limit},
                )

        async def read_block(room_id: RoomId, index: Index) -> Dict[str, Any]:
            """Read one block in full.

            Returns its `index`, `type`, plain `text` and its Lexical JSON
            (`block`), which document_insert_block takes back.
            """
            async with self.read(room_id) as session:
                block = session.model.get_block(index)
                return {**_summary(index, block), "block": block}

        async def insert_paragraph(
            room_id: RoomId,
            text: Annotated[str, Field(description="The paragraph's text.")],
            index: At = None,
        ) -> Dict[str, Any]:
            """Insert a paragraph. Returns the `index` it took and `total_blocks`."""
            return await self._insert(room_id, index, [paragraph(text)])

        async def insert_heading(
            room_id: RoomId,
            text: Annotated[str, Field(description="The heading's text.")],
            level: Annotated[int, Field(description="1 (largest) to 6.", ge=1, le=6)] = 1,
            index: At = None,
        ) -> Dict[str, Any]:
            """Insert a heading. Returns the `index` it took and `total_blocks`."""
            return await self._insert(room_id, index, [heading(text, level)])

        async def insert_quote(
            room_id: RoomId,
            text: Annotated[str, Field(description="The quoted text.")],
            index: At = None,
        ) -> Dict[str, Any]:
            """Insert a quote. Returns the `index` it took and `total_blocks`."""
            return await self._insert(room_id, index, [quote(text)])

        async def insert_code(
            room_id: RoomId,
            source: Annotated[str, Field(description="The code.")],
            language: Annotated[str, Field(description="The code's language.")] = "python",
            index: At = None,
        ) -> Dict[str, Any]:
            """Insert a code block (shown, not run). Returns the `index` it took and `total_blocks`."""
            return await self._insert(room_id, index, [code(source, language)])

        async def insert_jupyter_cell(
            room_id: RoomId,
            source: Annotated[str, Field(description="The cell's code.")],
            language: Annotated[str, Field(description="The code's language.")] = "python",
            index: At = None,
        ) -> Dict[str, Any]:
            """Insert a Jupyter cell: two blocks, its input and its (empty) output.

            The cell is not run. Returns the `index` of the input block,
            `inserted` (2) and `total_blocks`.
            """
            return await self._insert(room_id, index, jupyter_cell(source, language))

        async def insert_block(
            room_id: RoomId,
            block: Annotated[
                Dict[str, Any],
                Field(description="The block as Lexical JSON: an object with a `type`, and `children` for its inline nodes."),
            ],
            index: At = None,
        ) -> Dict[str, Any]:
            """Insert any block given as Lexical JSON (a list, a table, a horizontal rule...).

            Returns the `index` it took and `total_blocks`.
            """
            return await self._insert(room_id, index, [block])

        async def set_block_text(
            room_id: RoomId,
            index: Index,
            text: Annotated[str, Field(description="The block's new text.")],
        ) -> Dict[str, Any]:
            """Replace the text of a block, keeping the block and its type.

            Returns the block's `index`, `type` and new `text`.
            """
            async with self.write(room_id) as session:
                session.model.set_block_text(index, text)
                session.show(_selection(session, index))
                return _summary(index, session.model.get_block(index))

        async def delete_block(room_id: RoomId, index: Index) -> Dict[str, Any]:
            """Delete a block. Returns the `deleted` block's summary and `total_blocks`."""
            async with self.write(room_id) as session:
                deleted = _summary(index, session.model.get_block(index))
                session.model.delete_block(index)
                return {"deleted": deleted, "total_blocks": len(session.model)}

        async def move_block(
            room_id: RoomId,
            from_index: Annotated[int, Field(description="The block's position, from 0.")],
            to_index: Annotated[int, Field(description="The position it ends at, from 0.")],
        ) -> Dict[str, Any]:
            """Move a block to another position. Returns `from_index`, `to_index` and `total_blocks`."""
            async with self.write(room_id) as session:
                session.model.move_block(from_index, to_index)
                session.show(_selection(session, to_index))
                return {"from_index": from_index, "to_index": to_index, "total_blocks": len(session.model)}


        return [
            self.spec("read", read, "Read Document", read_only=True),
            self.spec("read_block", read_block, "Read Document Block", read_only=True),
            self.show_spec(show, "Show Document"),
            self.spec("insert_paragraph", insert_paragraph, "Insert Paragraph"),
            self.spec("insert_heading", insert_heading, "Insert Heading"),
            self.spec("insert_quote", insert_quote, "Insert Quote"),
            self.spec("insert_code", insert_code, "Insert Code Block"),
            self.spec("insert_jupyter_cell", insert_jupyter_cell, "Insert Jupyter Cell"),
            self.spec("insert_block", insert_block, "Insert Block"),
            self.spec("set_block_text", set_block_text, "Set Block Text", destructive=True, idempotent=True),
            self.spec("delete_block", delete_block, "Delete Block", destructive=True),
            self.spec("move_block", move_block, "Move Block"),
            *self.shared(),
        ]


def extension() -> DocumentsExtension:
    """The `reactor.mcp.extensions` entry point: on the rooms of the process."""
    return DocumentsExtension(discover_rooms())


__all__ = ["DocumentsExtension", "extension"]
