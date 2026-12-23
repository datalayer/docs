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
    """A stand-in for the Jupyter kernel `server` starts: nothing runs."""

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
    """``server`` starts its agent's sandbox on a stand-in kernel, not a Jupyter server."""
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
    for command in ("about", "new", "server", "ls", "show", "text", "delete"):
        assert command in result.output


def test_serve_is_gone() -> None:
    """``server`` starts the documents; the old ``serve`` is no command at all."""
    result = runner.invoke(app, ["serve", "--no-ui", "--no-open"])
    assert result.exit_code != 0
    assert "No such command 'serve'" in result.output


def test_about_prints_the_version() -> None:
    from datalayer_docs import __version__

    about = runner.invoke(app, ["about"]).output
    assert __version__ in about and "Datalayer Docs" in about and "docs server" in about


def test_server_gives_the_agent_a_sandbox_in_the_folder_it_runs_in(tmp_path: Path, monkeypatch) -> None:
    from fastapi.testclient import TestClient

    captured: dict = {}

    def run(application, **options) -> None:
        client = TestClient(application, base_url="http://127.0.0.1:8796")
        captured["sandbox"] = client.get("/config").json()["sandbox"]
        captured["ran"] = client.post("/sandbox/execute", json={"code": "print(1)"}).status_code
        captured["mcp"] = client.get("/config").json()["mcp_server"]
        captured["files"] = [toolset.description for toolset in application.state.mcp_host.declared_toolsets()]

    no_kernel(monkeypatch)
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr("reactor.host.run_reactor_host", run)
    stopped = _Kernel.stopped
    result = runner.invoke(app, ["server", "--no-ui", "--no-open", "--docs-dir", str(tmp_path / "store")])
    assert result.exit_code == 0, result.output
    # And an MCP server, with the file tools of the same folder.
    assert captured["mcp"]["url"] == "/mcp" and "write_file" in captured["mcp"]["tools"]
    assert captured["files"] == [f"List, read and write the files under {tmp_path.resolve()}."]
    assert "The agent's MCP server: http://127.0.0.1:" in result.output
    assert captured["sandbox"]["root"] == str(tmp_path.resolve())
    assert captured["sandbox"]["variant"] == "jupyter-server" and captured["ran"] == 200
    assert _Kernel.stopped == stopped + 1
    # Off a terminal: one plain waiting line, then the sandbox's own line.
    waiting = result.output.index(f"Starting Jupyter in {tmp_path.resolve()}\u2026")
    assert waiting < result.output.index("code sandbox: a Jupyter kernel in")

    refused = runner.invoke(app, ["server", "--no-ui", "--no-open", "--host", "0.0.0.0"])
    assert refused.exit_code == 1 and "loopback" in refused.output
    assert "Starting Jupyter" not in refused.output


class _RecordingConsole:
    """A rich console that keeps the status it shows, to see it start and stop."""

    @staticmethod
    def make(terminal: bool):
        import io

        from rich.console import Console

        class Recording(Console):
            shown: list = []

            def status(self, *args, **kwargs):  # type: ignore[override]
                status = super().status(*args, **kwargs)
                status.running = False
                start, stop = status.start, status.stop
                status.start = lambda: (start(), setattr(status, "running", True))[0]
                status.stop = lambda: (stop(), setattr(status, "running", False))[0]
                self.shown.append((kwargs.get("spinner"), status))
                return status

        return Recording(file=io.StringIO(), force_terminal=terminal, width=200)


def test_waiting_for_jupyter_on_a_terminal_runs_until_jupyter_is_ready(tmp_path: Path) -> None:
    from datalayer_docs.cli import WAITING_SPINNER, waiting_for_jupyter

    console = _RecordingConsole.make(terminal=True)
    with waiting_for_jupyter(tmp_path, console=console):
        # Jupyter is starting: the animated character runs beside the line.
        [(spinner, status)] = console.shown
        assert spinner == WAITING_SPINNER == "runner"
        assert status.running
    # Jupyter answered: the line is cleared.
    assert not status.running
    assert f"Starting Jupyter in {tmp_path}…" in console.file.getvalue()


def test_waiting_for_jupyter_stops_when_jupyter_does_not_start(tmp_path: Path) -> None:
    import pytest

    from datalayer_docs.cli import waiting_for_jupyter

    console = _RecordingConsole.make(terminal=True)
    with pytest.raises(RuntimeError):
        with waiting_for_jupyter(tmp_path, console=console):
            raise RuntimeError("Timed out waiting for Jupyter Server after 60s")
    [(_, status)] = console.shown
    assert not status.running


def test_waiting_for_jupyter_off_a_terminal_is_one_plain_line(tmp_path: Path) -> None:
    from datalayer_docs.cli import starting_jupyter_message, waiting_for_jupyter

    console = _RecordingConsole.make(terminal=False)
    with waiting_for_jupyter(tmp_path, console=console):
        pass
    assert console.shown == []
    assert console.file.getvalue() == f"Starting Jupyter in {tmp_path}…\n"
    assert starting_jupyter_message(tmp_path) == f"Starting Jupyter in {tmp_path}…"
