# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""The MCP server ``jupyter-react server`` gives the agent beside its page.

A reactor MCP server (``reactor_mcp_server``), at ``/mcp`` of the host's own
origin: the file tools of the folder it serves
(:class:`~reactor_mcp_server.FilesExtension`: list, read and write, nothing
outside that folder), and :class:`JupyterReactFilesNote`, Jupyter React's word on
them. The page reads where it is from ``/config`` and its agent calls the
tools as its own.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

from reactor import PluginManifest
from reactor_mcp_server import (
    FilesExtension,
    McpExtension,
    describe_local_mcp_server,
    files_tool_note,
    include_local_mcp_server,
)

from .__version__ import __version__

#: The name the MCP server says it has.
MCP_SERVER_NAME = "jupyter-react"


class JupyterReactFilesNote(McpExtension):
    """What the files of the folder are to Jupyter React: an extension of the file tools, no tool of its own."""

    def manifest(self) -> PluginManifest:
        return PluginManifest(
            name="jupyter-react-files",
            version=__version__,
            display_name="Jupyter React files",
            description="What the file tools are for beside Jupyter React.",
        )

    def toolsets(self) -> tuple[()]:
        return ()

    def tool_extensions(self):  # noqa: ANN201 — reactor_mcp_server's pairs
        return (
            files_tool_note("write_file", "A notebook is a file here too, and the page holds the open one: change the open notebook with the notebook tools, so the page shows it. This writes the person's other files, such as data, scripts or notes beside the notebooks."),
            files_tool_note("read_file", "The open notebook is read with the notebook tools; this reads the person's other files, such as data or scripts beside the notebooks."),
        )


def include_mcp_server(app: Any, root: Path) -> dict[str, Any]:
    """Serve the agent's MCP server on ``app`` for the files under ``root``; what ``/config`` says of it."""
    host = include_local_mcp_server(app, [FilesExtension(root), JupyterReactFilesNote()], name=MCP_SERVER_NAME)
    return describe_local_mcp_server(host)
