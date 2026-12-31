# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""Collaboration on the local server: a room per document, and links to it.

A document opened in two tabs is one room of ``loro-sync``: the tabs see
each other's edits, carets and selections. The routes have the shape of the
Datalayer cloud's, so the interface has one code path for both:

- ``GET /sync/document/{id}`` is the door: ``{endpoint, kind, token,
  access}``. The room is at ``<endpoint>/<kind>/<id>?token=<token>``.
- ``WS /sync/ws/document/{id}`` is the room, served by ``RoomServer``.
- ``GET /sync/user`` says who the local person is: the OS user or the name
  the server was configured with, and a color that is always the same for a
  name.
- ``/sync/shares…`` makes, lists and revokes link tokens.

A room is kept by a ``LocalDirectoryStore`` under ``<state dir>/.sync`` (the
Loro snapshot, with its history) and written back to the document's
``.docs`` file, which stays what every other tool reads.

What sharing is here, and is not: this server has no accounts and listens on
a loopback interface only. A link token opens one document's room with
``view`` or ``update`` access, and the room refuses the updates of a ``view``
connection. Whoever reaches the server without a link is the person at this
machine and may do everything; a link is for another browser of this
machine, or for somebody let in through a tunnel its owner runs.
"""

from __future__ import annotations

import asyncio
import getpass
import hashlib
import hmac
import json
import os
import secrets
import threading
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, AsyncIterator, Callable, Optional

from fastapi import APIRouter, FastAPI, HTTPException, Request, Response, WebSocket
from loro_sync.kinds.document import DocumentHandler, DocumentModel
from loro_sync.protocol import ACCESS_UPDATE, ACCESS_VIEW, CLOSE_REFUSED, KIND_DOCUMENT
from loro_sync.rooms import AdmissionRequest, LocalDirectoryStore, RoomServer, starlette_endpoint
from pydantic import BaseModel, Field

from .storage import DocNotFound, DocStore, InvalidDocId, split_id

#: The prefix of the collaboration routes.
SYNC_ROUTE = "/sync"

#: Where rooms and links are kept, inside the documents directory.
SYNC_DIRECTORY = ".sync"

#: The query argument, and the header, a link's token travels in.
SHARE_ARGUMENT = "share"
SHARE_HEADER = "x-docs-share"

#: The environment variable that names the local person, instead of the OS user.
USER_ENVIRONMENT = "DATALAYER_DOCS_USER"

#: What a person's color is picked from: readable on light and dark pages.
USER_COLORS = (
    "#0969da",
    "#1a7f37",
    "#9a6700",
    "#bc4c00",
    "#cf222e",
    "#bf3989",
    "#8250df",
    "#1b7c83",
)

_ACCESS_LEVELS = (ACCESS_VIEW, ACCESS_UPDATE)


def user_color(name: str) -> str:
    """The color of a name: the same one in every process, on every day."""
    digest = hashlib.sha256(name.encode("utf-8")).digest()
    return USER_COLORS[int.from_bytes(digest[:4], "big") % len(USER_COLORS)]


def local_user_name(configured: Optional[str] = None) -> str:
    """The local person's name: the one configured, else the OS user's."""
    said = (configured or os.environ.get(USER_ENVIRONMENT) or "").strip()
    if said:
        return said[:64]
    try:
        return getpass.getuser()
    except (KeyError, OSError):  # no passwd entry and no LOGNAME: a bare container
        return "Me"


def presence_user(name: str) -> dict[str, str]:
    """A name as the ``user`` of a presence value."""
    return {"id": f"local:{name}", "name": name, "color": user_color(name)}


def _room_file(identifier: str) -> str:
    """A document id as one file name: ``@`` is in no id, ``/`` is in no file name."""
    return identifier.replace("/", "@")


class DocShares:
    """The link tokens of a documents directory, in ``.sync/shares.json`` of its state directory.

    A token is shown once, when the link is made: only its SHA-256 is kept.
    The file is read again when another process changed it (``docs share``
    beside a running server): one ``stat`` per lookup, no read.
    """

    def __init__(self, directory: Path) -> None:
        self.path = directory / SYNC_DIRECTORY / "shares.json"
        self._lock = threading.Lock()
        self._stamp: Optional[int] = None
        self._shares: list[dict[str, Any]] = []
        # Which access a token's digest gives to which document.
        self._by_digest: dict[tuple[str, str], str] = {}

    @staticmethod
    def _digest(token: str) -> str:
        return hashlib.sha256(token.encode("utf-8")).hexdigest()

    def _read(self) -> None:
        try:
            stamp = self.path.stat().st_mtime_ns
        except FileNotFoundError:
            stamp = 0
        if stamp == self._stamp:
            return
        shares = json.loads(self.path.read_text(encoding="utf-8"))["shares"] if stamp else []
        self._shares = shares
        self._by_digest = {(share["document"], share["digest"]): share["access"] for share in shares}
        self._stamp = stamp

    def _write(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        temporary = self.path.with_name(self.path.name + ".tmp")
        temporary.write_text(json.dumps({"shares": self._shares}, indent=2) + "\n", encoding="utf-8")
        temporary.replace(self.path)
        self._by_digest = {(share["document"], share["digest"]): share["access"] for share in self._shares}
        self._stamp = self.path.stat().st_mtime_ns

    @staticmethod
    def _public(share: dict[str, Any]) -> dict[str, Any]:
        return {key: share[key] for key in ("id", "document", "access", "created")}

    def create(self, document: str, access: str) -> tuple[dict[str, Any], str]:
        """A new link to a document; the record, and the token, said this once."""
        if access not in _ACCESS_LEVELS:
            raise ValueError(f"A link gives `view` or `update`, not {access!r}.")
        token = secrets.token_urlsafe(24)
        share = {
            "id": secrets.token_hex(6),
            "document": document,
            "access": access,
            "digest": self._digest(token),
            "created": int(time.time()),
        }
        with self._lock:
            self._read()
            self._shares = [*self._shares, share]
            self._write()
        return self._public(share), token

    def list(self, document: Optional[str] = None) -> list[dict[str, Any]]:
        with self._lock:
            self._read()
            return [self._public(share) for share in self._shares if document in (None, share["document"])]

    def revoke(self, share_id: str) -> Optional[dict[str, Any]]:
        """Take a link away; the record it was, or None when there was none."""
        with self._lock:
            self._read()
            found = next((share for share in self._shares if share["id"] == share_id), None)
            if found is None:
                return None
            self._shares = [share for share in self._shares if share is not found]
            self._write()
            return self._public(found)

    def forget(self, document: str) -> None:
        """Take every link of a document away: the document is gone."""
        with self._lock:
            self._read()
            kept = [share for share in self._shares if share["document"] != document]
            if len(kept) != len(self._shares):
                self._shares = kept
                self._write()

    def access(self, document: str, token: Optional[str]) -> Optional[str]:
        """What a token may do with a document: ``view``, ``update`` or None."""
        if not token:
            return None
        with self._lock:
            self._read()
            return self._by_digest.get((document, self._digest(token)))


class DocsRoomStore:
    """Where a document's room is kept: a ``RoomStore`` of ``loro-sync``.

    The snapshot (the room's history, which a reconnecting tab still holds)
    is a ``LocalDirectoryStore`` file under ``.sync``. The canonical format
    is the document's ``.docs`` file; a copy of what the room last wrote
    there is kept beside the snapshot, and says whether the snapshot still
    describes the file: a ``.docs`` file changed by something else than its
    room is read again, and the snapshot it no longer matches is left out.
    """

    def __init__(self, docs: DocStore) -> None:
        self.docs = docs
        self.rooms = LocalDirectoryStore(docs.state_directory / SYNC_DIRECTORY)

    def _content(self, identifier: str) -> Optional[dict[str, Any]]:
        try:
            return self.docs.get(identifier).content
        except (DocNotFound, InvalidDocId, ValueError):
            return None

    async def load_snapshot(self, kind: str, room_id: str) -> Optional[bytes]:
        name = _room_file(room_id)
        content = await asyncio.to_thread(self._content, room_id)
        if content is None or await self.rooms.load_canonical(kind, name) != content:
            return None
        return await self.rooms.load_snapshot(kind, name)

    async def save_snapshot(self, kind: str, room_id: str, snapshot: bytes) -> None:
        await self.rooms.save_snapshot(kind, _room_file(room_id), snapshot)

    async def load_canonical(self, kind: str, room_id: str) -> Optional[Any]:
        content = await asyncio.to_thread(self._content, room_id)
        if content is not None:
            # The room starts from this file: the snapshot saved next describes it.
            await self.rooms.save_canonical(kind, _room_file(room_id), content)
        return content

    def _write_document(self, identifier: str, content: dict[str, Any]) -> bool:
        try:
            record = self.docs.get(identifier)
        except DocNotFound:
            return False  # deleted while its room was open: not brought back
        self.docs.put(record.collection, record.slug, record.title, content, origin=self)
        return True

    async def save_canonical(self, kind: str, room_id: str, data: Any) -> None:
        if await asyncio.to_thread(self._write_document, room_id, data):
            await self.rooms.save_canonical(kind, _room_file(room_id), data)

    def forget(self, room_id: str) -> None:
        """Remove what is kept of a room: its document is gone."""
        name = _room_file(room_id)
        for suffix in (".loro", ".json"):
            (self.rooms.root / KIND_DOCUMENT / f"{name}{suffix}").unlink(missing_ok=True)


class SharePayload(BaseModel):
    """What a client sends to make a link."""

    access: str = Field(default=ACCESS_VIEW, description="What the link gives: `view` or `update`.")


class DocsSync:
    """The rooms of a documents directory, their door and their links."""

    def __init__(self, docs: DocStore, *, user_name: Optional[str] = None) -> None:
        self.docs = docs
        self.user_name = local_user_name(user_name)
        self.shares = DocShares(docs.state_directory)
        self.store = DocsRoomStore(docs)
        # What the person at this machine joins a room with: new at each start,
        # and asked for again at the door by a tab that reconnects.
        self.owner_token = secrets.token_urlsafe(32)
        self.rooms = RoomServer(
            self.store,
            admit=self._admit,
            handlers={KIND_DOCUMENT: DocumentHandler()},
            require_token=True,
            # A local file is cheap to write: the .docs file follows the room closely.
            canonical_interval=5.0,
        )
        self._loop: Optional[asyncio.AbstractEventLoop] = None
        self._tasks: set[asyncio.Task[Any]] = set()
        self._unsubscribe: Callable[[], None] = docs.subscribe(self._document_changed)

    # -- access

    def _exists(self, identifier: str) -> bool:
        try:
            return self.docs.path(identifier).is_file()
        except InvalidDocId:
            return False

    def access(self, identifier: str, token: Optional[str]) -> Optional[str]:
        """What a room token may do with a document."""
        if not token:
            return None
        if hmac.compare_digest(token.encode("utf-8"), self.owner_token.encode("utf-8")):
            return ACCESS_UPDATE
        return self.shares.access(identifier, token)

    async def _admit(self, request: AdmissionRequest) -> Optional[str]:
        if request.kind != KIND_DOCUMENT or not self._exists(request.room_id):
            return None
        return self.access(request.room_id, request.token)

    # -- the documents written outside their room

    def _document_changed(self, identifier: str, content: Optional[dict[str, Any]], origin: Any) -> None:
        """A document was written or deleted through the store.

        By the API, a command, an agent: when its room is open, the room
        takes the new content, so every tab sees it; a deleted document's
        room is closed. The room's own saves are not news to it.
        """
        loop = self._loop
        if origin is self.store or loop is None or loop.is_closed():
            return
        if content is None:
            loop.call_soon_threadsafe(self._spawn, self._deleted(identifier))
        else:
            loop.call_soon_threadsafe(self._replace, identifier, content)

    def _spawn(self, coroutine: Any) -> None:
        task = asyncio.ensure_future(coroutine)
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)

    def _replace(self, identifier: str, content: dict[str, Any]) -> None:
        room = self.rooms.get_room(KIND_DOCUMENT, identifier)
        if room is None or room.closed or room.export_canonical() == content:
            return
        model = DocumentModel(room.doc, origin="datalayer-docs")
        with model.batch():
            for block in model.block_ids():
                model.tree.delete(block)
            model.insert_blocks(0, list(content["root"].get("children") or []))

    async def _deleted(self, identifier: str) -> None:
        await self.rooms.evict(KIND_DOCUMENT, identifier, save=False, code=CLOSE_REFUSED, reason="document deleted")
        await asyncio.to_thread(self.store.forget, identifier)
        await asyncio.to_thread(self.shares.forget, identifier)

    # -- routes

    def _document(self, identifier: str) -> str:
        """The id of a document there is, or the refusal."""
        try:
            split_id(identifier)
        except InvalidDocId as error:
            raise HTTPException(status_code=400, detail=f"Not a document id: {error}") from error
        if not self._exists(identifier):
            raise HTTPException(status_code=404, detail=f"No document {identifier}")
        return identifier

    @staticmethod
    def _share_of(request: Request) -> Optional[str]:
        return request.query_params.get(SHARE_ARGUMENT) or request.headers.get(SHARE_HEADER) or None

    def _owner(self, request: Request) -> None:
        if self._share_of(request):
            raise HTTPException(status_code=403, detail="A link does not manage links.")

    def door(self, identifier: str, request: Request) -> dict[str, str]:
        """Where a document's room is, and what the caller may do in it."""
        self._document(identifier)
        share = self._share_of(request)
        if share:
            access = self.shares.access(identifier, share)
            if access is None:
                raise HTTPException(status_code=403, detail=f"This link does not open {identifier}.")
            token = share
        else:
            access, token = ACCESS_UPDATE, self.owner_token
        scheme = "wss" if request.url.scheme == "https" else "ws"
        return {
            "endpoint": f"{scheme}://{request.url.netloc}{SYNC_ROUTE}/ws",
            "kind": KIND_DOCUMENT,
            "token": token,
            "access": access,
        }

    def router(self) -> APIRouter:
        router = APIRouter(prefix=SYNC_ROUTE, tags=["sync"])

        @router.get("/user")
        def user(request: Request, name: str = "") -> dict[str, Any]:
            """Who the caller is in a room: names are said, not checked.

            The person at this machine is the OS user, or the name the server
            was configured with; a link's holder is a guest. Either may say
            another name (``?name=``), to tell two tabs apart.
            """
            owner = self._share_of(request) is None
            said = name.strip()[:64] or (self.user_name if owner else "Guest")
            return {**presence_user(said), "owner": owner}

        @router.get("/document/{identifier:path}")
        def door(identifier: str, request: Request) -> dict[str, str]:
            return self.door(identifier, request)

        @router.websocket("/ws/document/{identifier:path}")
        async def room(websocket: WebSocket, identifier: str, token: Optional[str] = None) -> None:
            self._loop = asyncio.get_running_loop()
            await starlette_endpoint(self.rooms, websocket, KIND_DOCUMENT, identifier, token)

        @router.get("/shares/document/{identifier:path}")
        def list_shares(identifier: str, request: Request) -> list[dict[str, Any]]:
            self._owner(request)
            return self.shares.list(self._document(identifier))

        @router.post("/shares/document/{identifier:path}", status_code=201)
        def create_share(identifier: str, payload: SharePayload, request: Request) -> dict[str, Any]:
            """A link to a document. Its token is in this answer and nowhere else."""
            self._owner(request)
            self._document(identifier)
            try:
                share, token = self.shares.create(identifier, payload.access)
            except ValueError as error:
                raise HTTPException(status_code=400, detail=str(error)) from error
            return {**share, "token": token, "path": f"/documents/{identifier}?{SHARE_ARGUMENT}={token}"}

        @router.delete("/shares/{share_id}", status_code=204)
        async def revoke_share(share_id: str, request: Request) -> Response:
            """Take a link away: the connections that came through it are closed."""
            self._owner(request)
            share = await asyncio.to_thread(self.shares.revoke, share_id)
            if share is None:
                raise HTTPException(status_code=404, detail=f"No link {share_id}")
            await self.rooms.recheck_room(KIND_DOCUMENT, share["document"])
            return Response(status_code=204)

        return router

    async def shutdown(self) -> None:
        """Save every open room and close its connections."""
        self._unsubscribe()
        await self.rooms.shutdown()


def include_sync(app: FastAPI, docs: DocStore, *, user_name: Optional[str] = None) -> DocsSync:
    """Serve the rooms of a documents directory on ``app``, saved when it stops."""
    sync = DocsSync(docs, user_name=user_name)
    app.include_router(sync.router())
    previous = app.router.lifespan_context

    @asynccontextmanager
    async def lifespan(application: FastAPI) -> AsyncIterator[Any]:
        async with previous(application) as state:
            try:
                yield state
            finally:
                await sync.shutdown()

    app.router.lifespan_context = lifespan
    app.state.docs_sync = sync
    return sync
