# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""``datalayer docs``: the docs command group, and the ``docs`` script.

Two doors to the same commands. Installed beside the Datalayer CLI, this
distribution advertises a plugin under the ``datalayer.cli`` entry-point group
and the ``datalayer`` command gains a ``docs`` group. On its own, ``docs``
runs the same group.

    datalayer docs server               # the API and the interface, one origin
    datalayer docs server notes.docs    # load and open one document file
    datalayer docs new notes.docs      # the starter document, as a file
    datalayer docs new research/notes  # ... or in the store
    datalayer docs ls                  # what the store holds
    datalayer docs show <id>           # one document, as JSON
    datalayer docs text <id|file>      # its plain text
    datalayer docs delete <id>
    datalayer docs share <id>          # a link to one document: view, or update
    datalayer docs unshare <link id>
"""

from __future__ import annotations

import json
import os
import re
import tempfile
import webbrowser
from contextlib import contextmanager, nullcontext
from pathlib import Path
from typing import TYPE_CHECKING, Any, Iterator, Optional

import typer
from reactor import PluginManifest

from .__version__ import __version__
from .commands import starter_content
from .storage import (
    LEGACY_SUFFIXES,
    STATE_DIR_VARIABLE,
    SUFFIX,
    DocNotFound,
    DocStore,
    InvalidDocId,
    migrate_store,
    plain_text,
    read_document,
    split_id,
)

if TYPE_CHECKING:
    from rich.console import Console

app = typer.Typer(
    name="docs",
    help="Serve, create, list and read documents: rich text with live Jupyter cells.",
    no_args_is_help=True,
)

DEFAULT_PORT = 8798
_SLUG_CHARACTER = re.compile(r"[^a-z0-9._-]+")


def _store(docs_dir: Optional[Path]) -> DocStore:
    return DocStore(docs_dir)


def _file_slug(path: Path) -> str:
    """A filename as the same conservative address the store accepts."""
    slug = _SLUG_CHARACTER.sub("-", path.stem.lower()).strip("-._")
    return (slug or "document")[:64]


def _title_of(name: str) -> str:
    """`q3-notes` → `Q3 notes`: a document named after its file or slug."""
    words = re.split(r"[-_.\s]+", name.strip())
    said = " ".join(word for word in words if word)
    return (said[:1].upper() + said[1:]) or "Untitled document"


def _refuse_old_name(path: Path) -> None:
    """A document file is named .docs: any earlier name is refused, never read."""
    if path.name.endswith(SUFFIX):
        return
    hint = (
        f" Rename it, or run `datalayer docs migrate --docs-dir {path.parent}`."
        if path.suffix in LEGACY_SUFFIXES
        else ""
    )
    raise ValueError(f"{path} is not a document file: a document is a {SUFFIX} file.{hint}")


def _load_file(path: Path) -> tuple[str, dict[str, Any]]:
    _refuse_old_name(path)
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise ValueError(f"Could not read {path}: {error}") from error
    return read_document(value, _title_of(path.stem))


#: The animated character that runs beside the line while Jupyter starts.
WAITING_SPINNER = "runner"


def starting_jupyter_message(folder: Path) -> str:
    """The line shown while Jupyter starts, naming the folder its kernel runs in."""
    return f"Starting Jupyter in {folder}…"


@contextmanager
def waiting_for_jupyter(folder: Path, console: Optional["Console"] = None) -> Iterator[None]:
    """Show that Jupyter is starting until the block ends.

    On a terminal, an animated character runs beside the line, which is
    cleared once Jupyter answers (or fails); elsewhere (a pipe, a log, CI)
    the line is printed once, plain.
    """
    from rich.console import Console

    console = console or Console(stderr=True)
    message = starting_jupyter_message(folder)
    if not console.is_terminal:
        console.print(message, highlight=False, markup=False, soft_wrap=True)
        yield
        return
    with console.status(message, spinner=WAITING_SPINNER):
        yield


@contextmanager
def _serving_sandbox(host: str) -> Iterator[Any]:
    """The agent's code sandbox for as long as the command serves, its start waited for.

    ``reactor.sandbox.serving_sandbox`` with :func:`waiting_for_jupyter`
    around the start only: the sandbox's ready line is printed once the
    waiting line is cleared, since a line printed while the animation runs
    is erased with it. Jupyter that does not answer within reactor's
    ``STARTUP_TIMEOUT`` ends the command with the reason (exit code 1), as
    does an interface refused a sandbox (then without the waiting line).
    """
    from reactor.sandbox import SANDBOX_TOOLS, SandboxUnavailable, is_loopback, start_local_sandbox

    folder = Path.cwd().resolve()
    try:
        with waiting_for_jupyter(folder) if is_loopback(host) else nullcontext():
            sandbox = start_local_sandbox(folder, host=host)
    except SandboxUnavailable as error:
        typer.secho(str(error), fg=typer.colors.RED, err=True)
        raise typer.Exit(1) from error
    typer.secho(
        f"The agent's code sandbox: a Jupyter kernel in {sandbox.root} (tools: {', '.join(SANDBOX_TOOLS)})",
        fg=typer.colors.GREEN,
        err=True,
    )
    try:
        yield sandbox
    finally:
        sandbox.stop()


@app.command()
def server(
    document: Optional[Path] = typer.Argument(
        None, exists=True, dir_okay=False, readable=True, resolve_path=True, help="A document file to open."
    ),
    port: int = typer.Option(DEFAULT_PORT, help="Port to listen on."),
    host: str = typer.Option("127.0.0.1", help="Interface to bind."),
    docs_dir: Optional[Path] = typer.Option(
        None, "--docs-dir", help="Where documents are stored (else $DATALAYER_DOCS_DIR, else ~/.datalayer/docs)."
    ),
    state_dir: Optional[Path] = typer.Option(
        None,
        "--state-dir",
        help="Where the rooms and the links are kept (else $DATALAYER_DOCS_STATE_DIR, else with the documents).",
    ),
    ui: bool = typer.Option(True, "--ui/--no-ui", help="Serve the built interface at /."),
    open_browser: bool = typer.Option(True, "--open/--no-open", help="Open the interface in a browser."),
    reload: bool = typer.Option(False, "--reload", help="Reload on code changes (development)."),
    user_name: Optional[str] = typer.Option(
        None, "--user-name", help="Who you are to the other tabs of a document (else $DATALAYER_DOCS_USER, else the OS user)."
    ),
) -> None:
    """Serve the documents API and interface, optionally opening one document file.

    The agent beside the documents gets a code sandbox: a Jupyter kernel on
    this machine, working in the folder the command runs in; and an MCP
    server at /mcp whose tools list, read and write the files of that folder.

    A document open in two tabs is edited together: each tab sees the other's
    changes, caret and selection. `docs share` makes a link to one document.
    """
    from reactor.host import run_reactor_host
    from reactor_mcp_server import local_mcp_line

    from .host import create_app, ui_directory

    if ui and ui_directory() is None:
        typer.secho(
            "The interface has not been built: only the API will be served.\n"
            "Build it with `make build-app` in the datalayer_docs checkout, or install a wheel that carries it.",
            fg=typer.colors.YELLOW,
            err=True,
        )
        ui = False

    loaded: tuple[str, dict[str, Any]] | None = None
    if document is not None:
        try:
            loaded = _load_file(document)
        except ValueError as error:
            raise typer.BadParameter(str(error), param_hint="DOCUMENT") from error

    # A file is copied to an ephemeral store unless a persistent one was
    # chosen: `server notes.docs` does not quietly write ~/.datalayer/docs.
    temporary: tempfile.TemporaryDirectory[str] | None = None
    selected_dir = docs_dir
    if loaded is not None and selected_dir is None:
        temporary = tempfile.TemporaryDirectory(prefix="datalayer-docs-")
        selected_dir = Path(temporary.name)
    # Every store of this command keeps its state in the one place: the environment names it.
    old_state = os.environ.get(STATE_DIR_VARIABLE)
    if state_dir is not None:
        os.environ[STATE_DIR_VARIABLE] = str(state_dir)
    try:
        path = ""
        if loaded is not None:
            assert selected_dir is not None and document is not None
            slug = _file_slug(document)
            DocStore(selected_dir).put("local", slug, *loaded)
            path = f"documents/local/{slug}"
        url = f"http://{host}:{port}/{path}"
        # Before the host listens: a sandbox that cannot start ends the command.
        with _serving_sandbox(host) as sandbox:
            # The agent's MCP server works in the sandbox's folder: loopback only, as it.
            application = create_app(
                with_ui=ui,
                docs_dir=selected_dir,
                sandbox=sandbox,
                files_root=sandbox.root,
                user_name=user_name,
                # Where the `documents` toolset joins this server's rooms.
                origin=f"http://{host}:{port}",
            )
            typer.secho(local_mcp_line(application.state.mcp_host, f"http://{host}:{port}"), fg=typer.colors.GREEN, err=True)
            typer.secho(f"Datalayer Docs on {url}", fg=typer.colors.GREEN, err=True)
            if open_browser and ui:
                try:
                    webbrowser.open(url)
                except Exception:  # noqa: BLE001 — a headless machine has no browser to open
                    pass
            run_reactor_host(application, host=host, port=port, reload=reload)
    finally:
        if old_state is None:
            os.environ.pop(STATE_DIR_VARIABLE, None)
        else:
            os.environ[STATE_DIR_VARIABLE] = old_state
        if temporary is not None:
            temporary.cleanup()


@app.command()
def new(
    document: str = typer.Argument(
        ..., help="A file (a name ending in .docs), or a document id in the store (`collection/slug` or `slug`)."
    ),
    title: Optional[str] = typer.Option(None, "--title", help="Its title (else made from its name)."),
    docs_dir: Optional[Path] = typer.Option(None, "--docs-dir"),
) -> None:
    """Create the document New document creates in the interface: a file, or a document in the store.

    An existing one is refused.
    """
    if document.endswith(LEGACY_SUFFIXES):
        typer.secho(
            f"{document} is not a document file: a document is a {SUFFIX} file.", fg=typer.colors.RED, err=True
        )
        raise typer.Exit(code=1)
    if document.endswith(SUFFIX):
        path = Path(document)
        if path.exists():
            typer.secho(f"{path} exists already.", fg=typer.colors.RED, err=True)
            raise typer.Exit(code=1)
        said = title or _title_of(path.stem)
        content = starter_content(said)
        # What the store keeps: the title beside the editor state.
        value: Any = {"title": said, "content": content}
        path.write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        typer.echo(f"Created {path}. Open it with `datalayer docs server {path}`.")
        return
    store = _store(docs_dir)
    try:
        collection, slug = split_id(document)
    except InvalidDocId:
        typer.secho(f"{document} is not a document id: `collection/slug` or `slug`.", fg=typer.colors.RED, err=True)
        raise typer.Exit(code=1) from None
    try:
        store.get(document)
    except DocNotFound:
        pass
    else:
        typer.secho(f"There is a document {document} already.", fg=typer.colors.RED, err=True)
        raise typer.Exit(code=1)
    said = title or _title_of(slug)
    record = store.put(collection, slug, said, starter_content(said))
    typer.echo(f"Created {record.id} in {store.path(record.id)}. Open it with `datalayer docs server`.")


@app.command()
def migrate(
    docs_dir: Optional[Path] = typer.Option(None, "--docs-dir"),
    dry_run: bool = typer.Option(False, "--dry-run", help="Say what would be renamed, and rename nothing."),
) -> None:
    """Rename the store's .json, .lexical and .dlex documents to .docs: the content is not touched.

    Every document of the store and of its collections; a file that holds
    something else is left alone. Run again, it finds nothing to rename. A
    .docs name taken already stops the command before anything is renamed.
    """
    try:
        renames = migrate_store(docs_dir, dry_run=dry_run)
    except FileExistsError as error:
        typer.secho(f"Nothing was renamed. {error}", fg=typer.colors.RED, err=True)
        raise typer.Exit(code=1) from error
    for path, target in renames:
        typer.echo(f"{path} -> {target.name}")
    done = "would be renamed" if dry_run else "renamed"
    typer.echo(f"{len(renames)} document{'' if len(renames) == 1 else 's'} {done}.")


@app.command("ls")
def list_docs(
    docs_dir: Optional[Path] = typer.Option(None, "--docs-dir"),
    as_json: bool = typer.Option(False, "--json", help="Machine-readable output."),
) -> None:
    """The documents in the store, one per line."""
    store = _store(docs_dir)
    records = store.list()
    if as_json:
        typer.echo(json.dumps([r.to_dict() for r in records], indent=2))
        return
    if not records:
        typer.echo(f"No documents in {store.directory}. Make one with `datalayer docs new`, or an agent.")
        return
    from rich.console import Console
    from rich.table import Table

    table = Table(box=None, header_style="bold", pad_edge=False)
    table.add_column("Document", style="cyan", no_wrap=True)
    table.add_column("Title")
    table.add_column("Location", style="dim", overflow="fold")
    for record in records:
        table.add_row(record.id, record.title, str(store.path(record.id)))
    Console().print(table)


@app.command()
def show(
    doc_id: str = typer.Argument(..., help="The document id, `collection/slug` or `slug`."),
    docs_dir: Optional[Path] = typer.Option(None, "--docs-dir"),
) -> None:
    """One document, as JSON."""
    try:
        record = _store(docs_dir).get(doc_id)
    except (DocNotFound, InvalidDocId):
        typer.secho(f"There is no document {doc_id}.", fg=typer.colors.RED, err=True)
        raise typer.Exit(code=1) from None
    typer.echo(json.dumps(record.to_dict(), indent=2))


@app.command()
def text(
    document: str = typer.Argument(..., help="A document id in the store, or a document file."),
    docs_dir: Optional[Path] = typer.Option(None, "--docs-dir"),
) -> None:
    """A document's plain text, one block a line."""
    if document.endswith((SUFFIX, *LEGACY_SUFFIXES)) and Path(document).is_file():
        try:
            _, content = _load_file(Path(document))
        except ValueError as error:
            typer.secho(str(error), fg=typer.colors.RED, err=True)
            raise typer.Exit(code=1) from None
    else:
        try:
            content = _store(docs_dir).get(document).content
        except (DocNotFound, InvalidDocId):
            typer.secho(f"There is no document {document}.", fg=typer.colors.RED, err=True)
            raise typer.Exit(code=1) from None
    typer.echo(plain_text(content))


@app.command()
def delete(
    doc_id: str = typer.Argument(..., help="The document id, `collection/slug` or `slug`."),
    docs_dir: Optional[Path] = typer.Option(None, "--docs-dir"),
    yes: bool = typer.Option(False, "--yes", "-y", help="Do not ask."),
) -> None:
    """Delete a document.

    Irreversible.
    """
    store = _store(docs_dir)
    try:
        store.get(doc_id)
    except (DocNotFound, InvalidDocId):
        typer.secho(f"There is no document {doc_id}.", fg=typer.colors.RED, err=True)
        raise typer.Exit(code=1) from None
    if not yes and not typer.confirm(f"Delete {doc_id}?"):
        raise typer.Exit(code=1)
    store.delete(doc_id)
    # What was kept of its room, and its links, go with it.
    from .sync import DocShares, DocsRoomStore

    DocsRoomStore(store).forget(doc_id)
    DocShares(store.state_directory).forget(doc_id)
    typer.echo(f"Deleted {doc_id}.")


@app.command()
def share(
    doc_id: str = typer.Argument(..., help="The document id, `collection/slug` or `slug`."),
    access: str = typer.Option("view", "--access", help="What the link gives: view or update."),
    port: int = typer.Option(DEFAULT_PORT, help="The port `docs server` listens on, for the address printed."),
    docs_dir: Optional[Path] = typer.Option(None, "--docs-dir"),
) -> None:
    """Make a link to one document: whoever opens it may view it, or change it.

    The link works where `docs server` answers: this machine, or a tunnel you
    run to it. The server has no accounts: without a link, a visitor is you.
    The token is printed once and not kept; `docs unshare` takes a link away.
    """
    from .sync import SHARE_ARGUMENT, DocShares

    store = _store(docs_dir)
    try:
        store.get(doc_id)
    except (DocNotFound, InvalidDocId):
        typer.secho(f"There is no document {doc_id}.", fg=typer.colors.RED, err=True)
        raise typer.Exit(code=1) from None
    try:
        record, token = DocShares(store.state_directory).create(doc_id, access)
    except ValueError as error:
        typer.secho(str(error), fg=typer.colors.RED, err=True)
        raise typer.Exit(code=1) from None
    typer.echo(f"Link {record['id']} ({record['access']}) to {doc_id}:")
    typer.echo(f"http://127.0.0.1:{port}/documents/{doc_id}?{SHARE_ARGUMENT}={token}")


@app.command()
def unshare(
    share_id: str = typer.Argument(..., help="The link's id, as `docs share` printed it."),
    docs_dir: Optional[Path] = typer.Option(None, "--docs-dir"),
) -> None:
    """Take a link away: it opens nothing from now on.

    A tab already in the room through it stays until it reconnects; the
    interface's Share dialog closes it at once.
    """
    from .sync import DocShares

    record = DocShares(_store(docs_dir).state_directory).revoke(share_id)
    if record is None:
        typer.secho(f"There is no link {share_id}.", fg=typer.colors.RED, err=True)
        raise typer.Exit(code=1)
    typer.echo(f"Link {share_id} to {record['document']} is gone.")


#: What `docs about` says: what Docs is, what it does here, where to read more.
ABOUT_LINES: tuple[tuple[str, str], ...] = (
    ("📄", "Rich documents built on Lexical: headings, lists, tables, equations, diagrams, images and video."),
    ("🪐", "Live Jupyter cells inside the text: run code on a kernel and keep its outputs in the document."),
    ("🧩", "A Reactor plugin: the same documents open in any Reactor shell, Datalayer's included."),
    ("🤖", "Agent tools: list, read, write and open documents, from the browser or a server."),
)
#: The commands `docs about` points at first.
ABOUT_COMMANDS: tuple[tuple[str, str], ...] = (
    ("datalayer docs server [DOCUMENT]", "the documents in your browser"),
    ("datalayer docs new DOCUMENT", "the starter document, as New document makes it"),
    ("datalayer docs ls", "the documents of the store"),
    ("datalayer docs text DOCUMENT", "a document's plain text"),
)
ABOUT_LINK = "https://github.com/datalayer/docs"


@app.command()
def about() -> None:
    """What Docs is, and its version."""
    from rich.console import Console
    from rich.padding import Padding
    from rich.table import Table

    console = Console()
    points = Table.grid(padding=(0, 2))
    points.add_column(no_wrap=True)
    points.add_column()
    for emoji, line in ABOUT_LINES:
        points.add_row(emoji, line)
    starts = Table.grid(padding=(0, 2))
    starts.add_column(style="green", no_wrap=True)
    starts.add_column(style="dim")
    for command, what in ABOUT_COMMANDS:
        starts.add_row(command, what)
    console.print()
    console.print(f"[bold]☰ 📄 Datalayer Docs[/bold] [dim]{__version__}[/dim]", highlight=False)
    console.print()
    console.print(Padding(points, (0, 0, 0, 2)))
    console.print()
    console.print("  [bold]Start with[/bold]")
    console.print(Padding(starts, (0, 0, 0, 4)))
    console.print()
    console.print(f"  📖 [link={ABOUT_LINK}]{ABOUT_LINK}[/link]", highlight=False)
    console.print()


# ── The Datalayer CLI plugin ──────────────────────────────────────────────

#: The identity of the extension, for the reactor that hosts the CLI.
manifest = PluginManifest(
    name="docs",
    version=__version__,
    description="The `docs` command group: about, new, server, ls, show, text, delete, share, unshare.",
    author="Datalayer",
    tags=["cli", "docs"],
)


class DocsCliExtension:
    """The plugin: registers the ``docs`` group into the host CLI."""

    def provide_cli(self, cli: "typer.Typer") -> None:
        cli.add_typer(app, name="docs")


def plugin() -> tuple[PluginManifest, DocsCliExtension]:
    """What the ``datalayer.cli`` entry point resolves to."""
    return manifest, DocsCliExtension()


def main() -> None:
    """The ``docs`` console script: the same group, on its own."""
    app()


