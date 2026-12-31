# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""The host of ``jupyter-react server``: the notebooks API and the interface, one origin.

A Reactor host, as Datalayer Decks', Docs' and Cells' are: one platform with
the notebooks plugin, the API under ``/notebooks``, ``/config`` for the
interface, and the interface at ``/``. The interface is the Rsbuild app in
``app/``, built into ``share/datalayer/reactor/apps/jupyter-react`` (carried by
the wheel, or left in the checkout by ``npm run build`` in ``app/``).
"""

from __future__ import annotations

import ipaddress
import os
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from reactor import PluginManifest, PluginPlatform, create_reactor_host, find_ui, mount_reactor_ui

from .__version__ import __version__
from .api import build_examples_router, build_notebooks_router
from .mcp import include_mcp_server
from .sandbox import JupyterConnection
from .storage import NotebookStore

#: This interface's directory, under ``share/datalayer/reactor/apps``.
APP_NAME = "jupyter-react"

NOTEBOOKS_PLUGIN_MANIFEST = PluginManifest(
    name="notebooks",
    version=__version__,
    display_name="Notebooks",
    description="Lists, reads and writes the Jupyter notebooks of the served directory.",
)


class NotebooksPlugin:
    """The server side of the notebooks plugin: a router over the served directory."""

    def __init__(self, store: NotebookStore) -> None:
        self.store = store

    def provide_routes(self) -> list[dict]:
        return [{"path": "/notebooks", "method": "GET", "summary": "List the notebooks."}]


#: What only this host's own page may reach: the kernels' token, the notebooks and the examples.
GUARDED = ("/config", "/notebooks", "/examples")


def is_loopback(host: str) -> bool:
    """Whether ``host`` is an interface only this machine reaches."""
    if host.lower() == "localhost":
        return True
    try:
        return ipaddress.ip_address(host.strip("[]")).is_loopback
    except ValueError:
        return False


def refusal(path: str, host_header: str | None, origin: str | None) -> str | None:
    """Why a request to ``path`` is refused, if it is.

    The Reactor's API allows every origin, which is right for reading plugins
    and wrong here: ``/config`` carries the token of a server that runs code
    as the person who started the host, and ``/notebooks`` writes the code
    they will run. So both answer a loopback ``Host`` only (not a rebound DNS
    name), and a page of this host's own origin only.
    """
    if not any(path == guarded or path.startswith(f"{guarded}/") for guarded in GUARDED):
        return None
    hostname = urlsplit(f"//{host_header}").hostname if host_header else None
    if not hostname or not is_loopback(hostname):
        return "The notebooks answer this machine only."
    if origin is not None and urlsplit(origin).netloc != host_header:
        return "The notebooks answer this host's own page only."
    return None


def ui_directory() -> Path | None:
    """The built interface, from the wheel or the checkout; ``None`` when it was not built."""
    return find_ui(__file__, APP_NAME)


def create_app(
    *,
    with_ui: bool = True,
    notebooks_dir: str | os.PathLike[str] | None = None,
    jupyter: JupyterConnection | None = None,
    ai_inference_url: str | None = None,
    files_root: str | os.PathLike[str] | None = None,
) -> FastAPI:
    """One platform with the notebooks plugin, the API under ``/notebooks``, the UI at ``/``.

    ``jupyter`` is where the cells run (see :mod:`jupyter_react.sandbox`);
    without it the interface opens notebooks and says it has no kernel.
    ``ai_inference_url`` is where the interface's agent reaches its model
    (``$DATALAYER_AI_INFERENCE_URL`` when unset; Datalayer's own beyond that).
    Both are answered at ``GET /config``, which the interface reads first.
    ``files_root`` is the folder the agent's MCP server works in
    (:mod:`jupyter_react.mcp`, at ``/mcp``): ``server`` gives the folder it
    serves. Without it, no MCP server.
    """
    # A product host: an extension group of its own, so the other Reactor
    # extensions installed in the environment do not start here.
    platform = PluginPlatform(extension_group="datalayer.jupyter_react.extensions")
    store = NotebookStore(notebooks_dir)
    platform.register_plugin(NOTEBOOKS_PLUGIN_MANIFEST, NotebooksPlugin(store))
    app = create_reactor_host(platform, title="Jupyter React", discover=False)
    app.state.notebooks_store = store

    @app.middleware("http")
    async def own_page_only(request: Request, call_next: Any) -> Any:
        why = refusal(request.url.path, request.headers.get("host"), request.headers.get("origin"))
        if why:
            return JSONResponse({"detail": why}, status_code=403)
        return await call_next(request)

    config: dict[str, Any] = {
        "directory": str(store.directory),
        "jupyter": jupyter.to_config() if jupyter else None,
        "ai_inference_url": ai_inference_url or os.environ.get("DATALAYER_AI_INFERENCE_URL") or None,
        # The agent's MCP server, at `/mcp`: the file tools of `files_root`.
        "mcp_server": include_mcp_server(app, Path(files_root)) if files_root is not None else None,
    }

    @app.get("/config", tags=["notebooks"])
    def host_config() -> dict[str, Any]:
        """What this host was started with, for the interface."""
        return config

    ui = ui_directory() if with_ui else None
    app.include_router(build_notebooks_router(store, ui / "index.html" if ui else None))
    app.include_router(build_examples_router(store))
    # Last: this adds a catch-all, and every route above must win.
    if ui is not None:
        mount_reactor_ui(app, ui)
    return app
