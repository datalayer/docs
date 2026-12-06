# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""The documents API: list, read, write and delete documents as JSON.

Mounted under ``/documents`` by the host — not ``/docs``, which is where a
FastAPI application serves its OpenAPI page — and by any Reactor host that
installed this distribution, since the extension's Python plugin provides the
same router. The frontend plugin's ``backendUrl`` points here.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, Field

from .storage import DocNotFound, DocStore, InvalidDocId

#: The API's prefix, and the interface's addresses for a document.
DOCS_ROUTE = "/documents"


class DocPayload(BaseModel):
    """What a client sends to create or replace a document."""

    collection: str = Field(default="", description="The family, or empty for a standalone document.")
    slug: str = Field(min_length=1, description="The address segment: lowercase, digits, - _ .")
    title: str = Field(default="", description="The document's title.")
    content: dict[str, Any] = Field(description="The Lexical editor state, as the editor serializes it.")


_ONE_ADDRESS_TWO_ANSWERS = {"Vary": "Accept", "Cache-Control": "no-cache"}


def _wants_html(request: Request) -> bool:
    """A browser navigating (``text/html`` first), as opposed to a client fetching JSON."""
    accept = request.headers.get("accept", "")
    return accept.split(",", 1)[0].strip().lower().startswith("text/html")


def _refused(error: Exception, identifier: str = "") -> HTTPException:
    if isinstance(error, InvalidDocId):
        return HTTPException(status_code=400, detail=f"Not a document id: {error}")
    if isinstance(error, DocNotFound):
        return HTTPException(status_code=404, detail=f"No document {identifier}")
    return HTTPException(status_code=400, detail=str(error))


def build_docs_router(store: DocStore, ui_index: Path | None = None) -> APIRouter:
    """The API, and — given the interface's ``index.html`` — its addresses.

    A browser opening ``/documents/<id>`` gets the interface, which reads the
    address and opens the document; a client fetching the same address gets
    the JSON.
    """
    router = APIRouter(prefix=DOCS_ROUTE, tags=["documents"])

    @router.get("")
    def list_docs() -> list[dict[str, Any]]:
        return [record.to_dict() for record in store.list()]

    @router.get("/{identifier:path}", response_model=None)
    def get_doc(identifier: str, request: Request, response: Response) -> dict[str, Any] | Response:
        response.headers["Vary"] = "Accept"
        if ui_index is not None and _wants_html(request):
            return FileResponse(ui_index, headers=_ONE_ADDRESS_TWO_ANSWERS)
        try:
            return store.get(identifier).to_dict()
        except (InvalidDocId, DocNotFound) as error:
            raise _refused(error, identifier) from error

    @router.post("", status_code=201)
    def create_doc(payload: DocPayload) -> dict[str, Any]:
        try:
            return store.put(payload.collection, payload.slug, payload.title or payload.slug, payload.content).to_dict()
        except (InvalidDocId, ValueError) as error:
            raise _refused(error) from error

    @router.put("/{identifier:path}")
    def replace_doc(identifier: str, payload: DocPayload) -> dict[str, Any]:
        """Replace a document — and move it, when the payload names another address.

        The new record is written first and the old one removed after, so a
        failure on the way leaves the document where it was rather than nowhere.
        """
        try:
            store.get(identifier)
            record = store.put(payload.collection, payload.slug, payload.title or payload.slug, payload.content)
            if record.id != identifier:
                store.delete(identifier)
            return record.to_dict()
        except (InvalidDocId, DocNotFound, ValueError) as error:
            raise _refused(error, identifier) from error

    @router.delete("/{identifier:path}", status_code=204)
    def delete_doc(identifier: str) -> None:
        try:
            store.delete(identifier)
        except (InvalidDocId, DocNotFound) as error:
            raise _refused(error, identifier) from error

    return router
