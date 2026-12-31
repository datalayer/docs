# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""Collaboration on the local server: the door, the room, presence, links."""

from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any, Callable

import pytest
from fastapi.testclient import TestClient
from loro import EphemeralStore, LoroDoc
from loro_sync.kinds.document import DocumentModel, export_lexical, paragraph
from loro_sync.protocol import (
    ERROR,
    PRESENCE,
    PRESENCE_REQUEST,
    SYNC_DONE,
    SYNC_REQUEST,
    SYNC_SNAPSHOT,
    UPDATE,
    WELCOME,
    decode,
    decode_error,
    decode_welcome,
    encode,
)
from starlette.websockets import WebSocketDisconnect
from typer.testing import CliRunner

from datalayer_docs.cli import app as cli
from datalayer_docs.commands import starter_content
from datalayer_docs.host import create_app
from datalayer_docs.storage import DocStore, migrate_store
from datalayer_docs.sync import USER_COLORS, DocShares, user_color

DOC = "t/one"
ROOM = "/sync/ws/document/t%2Fone"


def _texts(content: dict[str, Any]) -> list[str]:
    """The text of each top-level block."""

    def text(node: dict[str, Any]) -> str:
        return node.get("text", "") + "".join(text(child) for child in node.get("children") or [])

    return [text(block) for block in content["root"]["children"]]


def _state(*lines: str) -> dict[str, Any]:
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


def _until(check: Callable[[], bool], seconds: float = 5.0) -> bool:
    limit = time.monotonic() + seconds
    while time.monotonic() < limit:
        if check():
            return True
        time.sleep(0.02)
    return check()


class Peer:
    """One tab: a Loro document over a room's socket, speaking the protocol by hand."""

    def __init__(self, socket: Any) -> None:
        self.socket = socket
        self.doc = LoroDoc()
        self.outbox: list[bytes] = []
        self.presence = EphemeralStore(30_000)
        self._subscription = self.doc.subscribe_local_update(self._local)
        access, kind = decode_welcome(self._expect(WELCOME))
        assert kind == "document"
        self.access = access

    def _local(self, update: bytes) -> bool:
        self.outbox.append(update)
        return True

    def _expect(self, message_type: int) -> bytes:
        received, payload = decode(self.socket.receive_bytes())
        assert received == message_type, f"expected {message_type:#04x}, got {received:#04x}"
        return payload

    def sync(self) -> "Peer":
        self.socket.send_bytes(encode(SYNC_REQUEST))
        self.doc.import_(self._expect(SYNC_SNAPSHOT))
        self._expect(SYNC_DONE)
        return self

    def append(self, line: str) -> None:
        """Type a paragraph and send it."""
        DocumentModel(self.doc).append_block(paragraph(line))
        for update in self.outbox:
            self.socket.send_bytes(encode(UPDATE, update))
        self.outbox.clear()

    def receive_update(self) -> None:
        self.doc.import_(self._expect(UPDATE))

    def texts(self) -> list[str]:
        return _texts(export_lexical(self.doc))

    def publish(self, key: str, name: str) -> None:
        self.presence.set(
            key,
            {
                "user": {"id": f"local:{name}", "name": name, "color": user_color(name)},
                "kind": "document",
                "selection": {"anchor": "YQ==", "focus": "YQ=="},
                "focused": True,
                "at": int(time.time() * 1000),
            },
        )
        self.socket.send_bytes(encode(PRESENCE, self.presence.encode_all()))

    def receive_presence(self) -> dict[str, Any]:
        self.presence.apply(self._expect(PRESENCE))
        return self.presence.get_all_states()


@pytest.fixture()
def served(tmp_path: Path):
    """A server on a store with one document, its lifespan running."""
    DocStore(tmp_path).put("t", "one", "One", _state("first"))
    application = create_app(with_ui=False, docs_dir=tmp_path, user_name="Ada Lovelace")
    with TestClient(application) as client:
        yield client, tmp_path


def _door(client: TestClient, share: str | None = None) -> dict[str, str]:
    answer = client.get(f"/sync/document/{DOC}", params={"share": share} if share else None)
    assert answer.status_code == 200, answer.text
    return answer.json()


def test_the_door_has_the_cloud_answer_shape(served) -> None:
    client, _ = served
    assert client.get("/config").json()["sync_url"] == "/sync"
    door = _door(client)
    assert set(door) == {"endpoint", "kind", "token", "access"}
    assert door["endpoint"] == "ws://testserver/sync/ws"
    assert (door["kind"], door["access"]) == ("document", "update")
    # The room is at <endpoint>/<kind>/<id>?token=: the id as one path segment.
    with client.websocket_connect(f"{ROOM}?token={door['token']}") as socket:
        assert Peer(socket).sync().texts() == ["first"]
    assert client.get("/sync/document/t/none").status_code == 404
    assert client.get("/sync/document/a/b/c").status_code == 400


def test_two_tabs_see_each_others_edits_and_presence(served) -> None:
    client, _ = served
    token = _door(client)["token"]
    with (
        client.websocket_connect(f"{ROOM}?token={token}") as first,
        client.websocket_connect(f"{ROOM}?token={token}") as second,
    ):
        ada, grace = Peer(first).sync(), Peer(second).sync()
        ada.append("from Ada")
        grace.receive_update()
        assert grace.texts() == ["first", "from Ada"]
        grace.append("from Grace")
        ada.receive_update()
        assert ada.texts() == ["first", "from Ada", "from Grace"]

        ada.publish("1", "Ada Lovelace")
        states = grace.receive_presence()
        assert states["1"]["user"]["name"] == "Ada Lovelace"
        assert states["1"]["selection"] == {"anchor": "YQ==", "focus": "YQ=="}
        # A tab that joins later asks who is there.
        with client.websocket_connect(f"{ROOM}?token={token}") as third:
            late = Peer(third).sync()
            third.send_bytes(encode(PRESENCE_REQUEST))
            assert late.receive_presence()["1"]["user"]["id"] == "local:Ada Lovelace"


def test_a_room_is_one_document_and_needs_its_token(served) -> None:
    client, _ = served
    for url, code in ((ROOM, 4001), (f"{ROOM}?token=nope", 4003)):
        with pytest.raises(WebSocketDisconnect) as refused:
            with client.websocket_connect(url) as socket:
                socket.receive_bytes()
        assert refused.value.code == code
    token = _door(client)["token"]
    # No room for a document there is not: nothing is created by joining.
    with pytest.raises(WebSocketDisconnect) as refused:
        with client.websocket_connect(f"/sync/ws/document/t%2Fnone?token={token}") as socket:
            socket.receive_bytes()
    assert refused.value.code == 4003


def test_a_view_link_reads_and_an_update_link_writes(served) -> None:
    client, directory = served
    made = client.post(f"/sync/shares/document/{DOC}", json={"access": "view"})
    assert made.status_code == 201
    view = made.json()
    assert view["path"] == f"/documents/{DOC}?share={view['token']}"
    update = client.post(f"/sync/shares/document/{DOC}", json={"access": "update"}).json()
    assert client.post(f"/sync/shares/document/{DOC}", json={"access": "admin"}).status_code == 400
    # The token is in the answer that made the link, and nowhere else.
    kept = (directory / ".sync" / "shares.json").read_text()
    assert view["token"] not in kept and update["token"] not in kept
    listed = client.get(f"/sync/shares/document/{DOC}").json()
    assert [(share["id"], share["access"]) for share in listed] == [(view["id"], "view"), (update["id"], "update")]
    assert all("token" not in share and "digest" not in share for share in listed)

    door = _door(client, view["token"])
    assert (door["access"], door["token"]) == ("view", view["token"])
    assert _door(client, update["token"])["access"] == "update"
    # A link opens its document and no other, and manages no link.
    DocStore(directory).put("t", "two", "Two", _state("second"))
    assert client.get("/sync/document/t/two", params={"share": view["token"]}).status_code == 403
    assert client.get(f"/sync/shares/document/{DOC}", headers={"X-Docs-Share": view["token"]}).status_code == 403
    assert client.post(f"/sync/shares/document/{DOC}?share={update['token']}", json={}).status_code == 403

    owner = _door(client)["token"]
    with (
        client.websocket_connect(f"{ROOM}?token={owner}") as mine,
        client.websocket_connect(f"{ROOM}?token={view['token']}") as theirs,
        client.websocket_connect(f"{ROOM}?token={update['token']}") as editors,
    ):
        me, reader, editor = Peer(mine).sync(), Peer(theirs).sync(), Peer(editors).sync()
        assert (me.access, reader.access, editor.access) == ("update", "view", "update")
        # The room refuses what a view connection writes: nobody receives it.
        reader.append("not allowed")
        code, _ = decode_error(reader._expect(ERROR))
        assert code == "read_only"
        editor.append("allowed")
        me.receive_update()
        reader.receive_update()
        assert me.texts() == ["first", "allowed"]
        # A reader is still seen.
        reader.publish("7", "Guest")
        assert me.receive_presence()["7"]["user"]["name"] == "Guest"


def test_revoking_a_link_closes_its_connections(served) -> None:
    client, _ = served
    share = client.post(f"/sync/shares/document/{DOC}", json={"access": "update"}).json()
    with client.websocket_connect(f"{ROOM}?token={share['token']}") as socket:
        Peer(socket).sync()
        assert client.delete(f"/sync/shares/{share['id']}").status_code == 204
        with pytest.raises(WebSocketDisconnect) as closed:
            socket.receive_bytes()
        assert closed.value.code == 4003
    assert client.delete(f"/sync/shares/{share['id']}").status_code == 404
    assert client.get(f"/sync/document/{DOC}", params={"share": share["token"]}).status_code == 403


def test_the_room_is_written_to_the_docs_file_and_found_again(served) -> None:
    client, directory = served
    path = directory / "t" / "one.docs"
    token = _door(client)["token"]
    with client.websocket_connect(f"{ROOM}?token={token}") as socket:
        Peer(socket).sync().append("kept")

    def saved() -> bool:
        return _texts(json.loads(path.read_text())["content"]) == ["first", "kept"]

    # An empty room is saved at once: the file every other tool reads follows.
    assert _until(saved)
    assert json.loads(path.read_text())["title"] == "One"
    assert _until((directory / ".sync" / "document" / "t@one.loro").is_file)
    assert client.get(f"/documents/{DOC}").json()["content"]["root"]["children"][1]["children"][0]["text"] == "kept"
    assert [doc["id"] for doc in client.get("/documents").json()] == [DOC]


def test_a_document_written_by_the_api_reaches_its_open_room(served) -> None:
    client, _ = served
    token = _door(client)["token"]
    with client.websocket_connect(f"{ROOM}?token={token}") as socket:
        peer = Peer(socket).sync()
        replaced = client.put(
            f"/documents/{DOC}",
            json={"collection": "t", "slug": "one", "title": "One", "content": _state("replaced", "by the API")},
        )
        assert replaced.status_code == 200
        peer.receive_update()
        assert peer.texts() == ["replaced", "by the API"]
        # Deleted, its room closes for good.
        assert client.delete(f"/documents/{DOC}").status_code == 204
        with pytest.raises(WebSocketDisconnect) as closed:
            socket.receive_bytes()
        assert closed.value.code == 4003
    assert client.get(f"/sync/document/{DOC}").status_code == 404


def test_a_file_changed_outside_its_room_is_read_again(tmp_path: Path) -> None:
    store = DocStore(tmp_path)
    store.put("t", "one", "One", _state("first"))

    def read() -> list[str]:
        with TestClient(create_app(with_ui=False, docs_dir=tmp_path)) as client:
            token = _door(client)["token"]
            with client.websocket_connect(f"{ROOM}?token={token}") as socket:
                return Peer(socket).sync().texts()

    with TestClient(create_app(with_ui=False, docs_dir=tmp_path)) as client:
        with client.websocket_connect(f"{ROOM}?token={_door(client)['token']}") as socket:
            Peer(socket).sync().append("typed")
    # The server stopped: the room was saved. Started again, it is found with its history.
    assert (tmp_path / ".sync" / "document" / "t@one.loro").is_file()
    assert read() == ["first", "typed"]
    # Another tool rewrites the file: the room starts from the file, not from its old snapshot.
    store.put("t", "one", "One", _state("rewritten"))
    assert read() == ["rewritten"]


def test_who_the_local_person_is(served, monkeypatch) -> None:
    client, _ = served
    me = client.get("/sync/user").json()
    assert me == {"id": "local:Ada Lovelace", "name": "Ada Lovelace", "color": user_color("Ada Lovelace"), "owner": True}
    assert me["color"] in USER_COLORS and me["color"] == client.get("/sync/user").json()["color"]
    # A second tab may say another name; a link's holder is a guest.
    assert client.get("/sync/user", params={"name": "Grace"}).json()["id"] == "local:Grace"
    share = client.post(f"/sync/shares/document/{DOC}", json={}).json()
    guest = client.get("/sync/user", params={"share": share["token"]}).json()
    assert (guest["name"], guest["owner"]) == ("Guest", False)
    # Unconfigured, the name is the environment's, else the OS user's.
    from datalayer_docs.sync import local_user_name

    monkeypatch.setenv("DATALAYER_DOCS_USER", "Configured")
    assert local_user_name() == "Configured"
    monkeypatch.delenv("DATALAYER_DOCS_USER")
    monkeypatch.setattr("getpass.getuser", lambda: "osuser")
    assert local_user_name() == "osuser"


def test_the_rooms_directory_holds_no_document(tmp_path: Path) -> None:
    store = DocStore(tmp_path)
    store.put("t", "one", "One", starter_content("One"))
    with TestClient(create_app(with_ui=False, docs_dir=tmp_path)) as client:
        with client.websocket_connect(f"{ROOM}?token={_door(client)['token']}") as socket:
            Peer(socket).sync().append("typed")
    assert (tmp_path / ".sync" / "document" / "t@one.json").is_file()
    assert [record.id for record in store.list()] == [DOC]
    assert migrate_store(tmp_path) == []


def test_a_state_directory_leaves_the_folder_with_its_document_files_only(tmp_path: Path, monkeypatch) -> None:
    folder, state = tmp_path / "docs", tmp_path / "state"
    DocStore(folder, state).put("t", "one", "One", _state("first"))
    path = folder / "t" / "one.docs"
    with TestClient(create_app(with_ui=False, docs_dir=folder, state_dir=state)) as client:
        with client.websocket_connect(f"{ROOM}?token={_door(client)['token']}") as socket:
            Peer(socket).sync().append("typed")
        assert _until(lambda: _texts(json.loads(path.read_text())["content"]) == ["first", "typed"])
        # A link is state too.
        assert client.post(f"/sync/shares/document/{DOC}", json={"access": "view"}).status_code < 300
    # The folder holds the document, and nothing its rooms or its links keep.
    assert sorted(each.relative_to(folder).as_posix() for each in folder.rglob("*")) == ["t", "t/one.docs"]
    assert (state / ".sync" / "document" / "t@one.loro").is_file()
    assert (state / ".sync" / "shares.json").is_file()
    # The environment names it to every command.
    assert DocStore(folder).state_directory == folder
    monkeypatch.setenv("DATALAYER_DOCS_STATE_DIR", str(state))
    assert DocStore(folder).state_directory == state
    made = CliRunner().invoke(cli, ["share", DOC, "--docs-dir", str(folder)])
    assert made.exit_code == 0, made.output
    assert len(DocShares(state).list(DOC)) == 2
    assert sorted(each.relative_to(folder).as_posix() for each in folder.rglob("*")) == ["t", "t/one.docs"]


def test_share_and_unshare_from_the_command_line(tmp_path: Path) -> None:
    DocStore(tmp_path).put("t", "one", "One", _state("first"))
    runner = CliRunner()
    made = runner.invoke(cli, ["share", DOC, "--access", "update", "--docs-dir", str(tmp_path)])
    assert made.exit_code == 0, made.output
    link = made.output.strip().splitlines()[-1]
    assert link.startswith(f"http://127.0.0.1:8798/documents/{DOC}?share=")
    token = link.split("share=")[1]
    shares = DocShares(tmp_path)
    assert shares.access(DOC, token) == "update" and shares.access("t/two", token) is None
    # A running server reads a link made beside it.
    with TestClient(create_app(with_ui=False, docs_dir=tmp_path)) as client:
        assert _door(client, token)["access"] == "update"
        share_id = shares.list(DOC)[0]["id"]
        assert runner.invoke(cli, ["unshare", share_id, "--docs-dir", str(tmp_path)]).exit_code == 0
        assert client.get(f"/sync/document/{DOC}", params={"share": token}).status_code == 403
    assert runner.invoke(cli, ["unshare", share_id, "--docs-dir", str(tmp_path)]).exit_code == 1
    assert runner.invoke(cli, ["share", "t/none", "--docs-dir", str(tmp_path)]).exit_code == 1
    assert runner.invoke(cli, ["share", DOC, "--access", "admin", "--docs-dir", str(tmp_path)]).exit_code == 1
