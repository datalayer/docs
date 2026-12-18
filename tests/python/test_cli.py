# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""The ``docs`` command group, on its own and as a Datalayer CLI plugin."""

from __future__ import annotations

import json
from pathlib import Path

import typer
from typer.testing import CliRunner

from datalayer_docs.cli import app, plugin
from datalayer_docs.storage import DocStore

runner = CliRunner()


class _Kernel:
    """A stand-in for the Jupyter kernel `serve` starts: nothing runs."""

    stopped = 0

    def start(self) -> None: ...

    def stop(self) -> None:
        _Kernel.stopped += 1

    def run_code(self, code: str, timeout: float) -> object:
        from types import SimpleNamespace

        return SimpleNamespace(
            execution_ok=True, execution_error=None, code_error=None, interrupted=False,
            success=True, stdout="", stderr="", results=[],
        )


def no_kernel(monkeypatch) -> None:
    """``serve`` starts its agent's sandbox on a stand-in kernel, not a Jupyter server."""
    import reactor.sandbox as sandbox

    real = sandbox.start_local_sandbox
    monkeypatch.setattr(
        sandbox,
        "start_local_sandbox",
        lambda root, *, host, factory=None: real(root, host=host, factory=lambda _root: _Kernel()),
    )


def test_new_list_show_text_delete(tmp_path: Path) -> None:
    created = runner.invoke(app, ["new", "research/notes", "--docs-dir", str(tmp_path)])
    assert created.exit_code == 0, created.output
    again = runner.invoke(app, ["new", "research/notes", "--docs-dir", str(tmp_path)])
    assert again.exit_code == 1
    listed = runner.invoke(app, ["ls", "--docs-dir", str(tmp_path)], env={"COLUMNS": "400"})
    row = next(line for line in listed.output.splitlines() if "research/notes" in line)
    assert row.split()[:2] == ["research/notes", "Notes"]
    as_json = runner.invoke(app, ["ls", "--docs-dir", str(tmp_path), "--json"])
    assert json.loads(as_json.output)[0]["id"] == "research/notes"
    shown = runner.invoke(app, ["show", "research/notes", "--docs-dir", str(tmp_path)])
    assert json.loads(shown.output)["title"] == "Notes"
    said = runner.invoke(app, ["text", "research/notes", "--docs-dir", str(tmp_path)])
    assert said.output.splitlines()[0] == "Notes"
    assert runner.invoke(app, ["show", "nope", "--docs-dir", str(tmp_path)]).exit_code == 1
    deleted = runner.invoke(app, ["delete", "research/notes", "--docs-dir", str(tmp_path), "--yes"])
    assert deleted.exit_code == 0 and DocStore(tmp_path).list() == []


def test_new_writes_a_lexical_file(tmp_path: Path) -> None:
    path = tmp_path / "q3-notes.lexical"
    result = runner.invoke(app, ["new", str(path)])
    assert result.exit_code == 0, result.output
    state = json.loads(path.read_text())
    assert state["root"]["children"][0]["children"][0]["text"] == "Q3 notes"
    assert runner.invoke(app, ["text", str(path)]).output.splitlines()[0] == "Q3 notes"
    assert runner.invoke(app, ["new", str(path)]).exit_code == 1


def test_the_plugin_adds_the_group_to_a_host_cli() -> None:
    manifest, extension = plugin()
    assert manifest.name == "docs"
    host = typer.Typer()
    extension.provide_cli(host)
    result = runner.invoke(host, ["docs", "--help"])
    assert result.exit_code == 0
    for command in ("about", "new", "serve", "ls", "show", "text", "delete"):
        assert command in result.output


def test_about_prints_the_version() -> None:
    from datalayer_docs import __version__

    about = runner.invoke(app, ["about"]).output
    assert __version__ in about and "Datalayer Docs" in about and "docs serve" in about


def test_serve_gives_the_agent_a_sandbox_in_the_folder_it_runs_in(tmp_path: Path, monkeypatch) -> None:
    from fastapi.testclient import TestClient

    captured: dict = {}

    def run(application, **options) -> None:
        client = TestClient(application, base_url="http://127.0.0.1:8796")
        captured["sandbox"] = client.get("/config").json()["sandbox"]
        captured["ran"] = client.post("/sandbox/execute", json={"code": "print(1)"}).status_code

    no_kernel(monkeypatch)
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr("reactor.host.run_reactor_host", run)
    stopped = _Kernel.stopped
    result = runner.invoke(app, ["serve", "--no-ui", "--no-open", "--docs-dir", str(tmp_path / "store")])
    assert result.exit_code == 0, result.output
    assert captured["sandbox"]["root"] == str(tmp_path.resolve())
    assert captured["sandbox"]["variant"] == "jupyter-server" and captured["ran"] == 200
    assert _Kernel.stopped == stopped + 1

    refused = runner.invoke(app, ["serve", "--no-ui", "--no-open", "--host", "0.0.0.0"])
    assert refused.exit_code == 1 and "loopback" in refused.output
