# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""``jupyter-react``: the command, and ``datalayer notebooks``, the same group in the Datalayer CLI.

    jupyter-react server              # the notebooks of this directory, in the browser
    jupyter-react server ~/analysis   # ... of another directory
    jupyter-react ls                 # the notebooks `server` would list

Installed beside the Datalayer CLI, this distribution advertises a plugin
under the ``datalayer.cli`` entry-point group, and ``datalayer notebooks
server`` is the same command.
"""

from __future__ import annotations

import signal
import sys
import webbrowser
from contextlib import contextmanager
from pathlib import Path
from typing import TYPE_CHECKING, Iterator, Optional

import typer
from reactor import PluginManifest

from .__version__ import __version__
from .storage import NotebookStore

if TYPE_CHECKING:
    from rich.console import Console

app = typer.Typer(
    name="notebooks",
    help="Serve the Jupyter notebooks of a directory in the browser, with kernels and an AI agent.",
    no_args_is_help=True,
)

DEFAULT_PORT = 8796

_DIRECTORY = typer.Argument(
    None,
    exists=True,
    file_okay=False,
    dir_okay=True,
    resolve_path=True,
    help="The directory whose notebooks are served (the current one by default).",
)


#: The animated character beside the waiting line (one of rich's spinners).
WAITING_SPINNER = "runner"


def starting_jupyter_message(folder: Path) -> str:
    """The line shown while Jupyter starts, naming the folder its kernels run in."""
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


@app.command()
def server(
    directory: Optional[Path] = _DIRECTORY,
    port: int = typer.Option(DEFAULT_PORT, help="Port to listen on."),
    host: str = typer.Option("127.0.0.1", help="Interface to bind."),
    ui: bool = typer.Option(True, "--ui/--no-ui", help="Serve the built interface at /."),
    open_browser: bool = typer.Option(True, "--open/--no-open", help="Open the interface in a browser."),
) -> None:
    """Serve the notebooks of a directory: the list, the editor, the kernels and the agent, from one origin.

    The agent gets an MCP server at /mcp whose tools list, read and write the files of that directory.
    """
    from reactor.host import run_reactor_host
    from reactor_mcp_server import local_mcp_line

    from .host import create_app, ui_directory
    from .sandbox import LocalJupyterServer

    from .host import is_loopback

    if not is_loopback(host):
        typer.secho(
            f"The kernels run code as you, so the notebooks are served on a loopback interface only, "
            f"and {host} is not one: serve on 127.0.0.1 (the default) or localhost.",
            fg=typer.colors.RED,
            err=True,
        )
        raise typer.Exit(code=1)
    root = directory or Path.cwd()
    if ui and ui_directory() is None:
        typer.secho(
            "The interface has not been built: only the API will be served.\n"
            "Build it with `npm run build` in packages/react/app, or install the wheel, which carries it.",
            fg=typer.colors.YELLOW,
            err=True,
        )
        ui = False

    # uvicorn hands a SIGTERM back to the process once it has shut down; as an
    # exit rather than the default kill, so the `finally` below stops the kernels.
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    kernels = LocalJupyterServer(root)
    try:
        with waiting_for_jupyter(kernels.root_dir):
            connection = kernels.start()
    except RuntimeError as error:
        typer.secho(str(error), fg=typer.colors.RED, err=True)
        raise typer.Exit(code=1) from error
    try:
        # The agent's MCP server works in the served folder: loopback only, as the kernels.
        application = create_app(with_ui=ui, notebooks_dir=root, jupyter=connection, files_root=root)
        url = f"http://{host}:{port}/"
        typer.secho(f"Jupyter React on {url}: the notebooks of {root}", fg=typer.colors.GREEN, err=True)
        typer.secho(local_mcp_line(application.state.mcp_host, url), fg=typer.colors.GREEN, err=True)
        if open_browser and ui:
            try:
                webbrowser.open(url)
            except Exception:  # noqa: BLE001 — a headless machine has no browser to open
                pass
        run_reactor_host(application, host=host, port=port)
    finally:
        kernels.stop()


@app.command("ls")
def list_notebooks(directory: Optional[Path] = _DIRECTORY) -> None:
    """The notebooks `server` would list, one path per line."""
    for summary in NotebookStore(directory).list():
        typer.echo(summary.path)


@app.command()
def about() -> None:
    """What Jupyter React is, and its version."""
    typer.echo(f"Jupyter React {__version__}")
    typer.echo("Jupyter notebooks in the browser: open, edit and run them, with an AI agent beside them.")
    typer.echo("Start with: jupyter-react server   (or: datalayer notebooks server)")
    typer.echo("https://github.com/datalayer/jupyter-ui")


# ── The Datalayer CLI plugin ──────────────────────────────────────────────

manifest = PluginManifest(
    name="notebooks",
    version=__version__,
    description="The `notebooks` command group: server, ls, about.",
    author="Datalayer",
    tags=["cli", "notebooks", "jupyter"],
)


class NotebooksCliExtension:
    """Registers the ``notebooks`` group into the host CLI."""

    def provide_cli(self, cli: "typer.Typer") -> None:
        cli.add_typer(app, name="notebooks")


def plugin() -> tuple[PluginManifest, NotebooksCliExtension]:
    """What the ``datalayer.cli`` entry point resolves to."""
    return manifest, NotebooksCliExtension()


def main() -> None:
    """The ``jupyter-react`` console script: the same group, on its own."""
    app()
