# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""The agent's MCP server ``server`` puts on the host: the file tools of its folder, at ``/mcp``."""

from __future__ import annotations

import asyncio
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from mcp.server.mcpserver.exceptions import ToolError

from jupyter_react.host import create_app


def _app(root: Path, tmp_path: Path):
    return create_app(with_ui=False, notebooks_dir=tmp_path / "folder", files_root=root)


def _call(app, name: str, arguments: dict):
    server = app.state.mcp_host.build().server
    return asyncio.run(server.call_tool(name, arguments))


@pytest.fixture
def root(tmp_path: Path) -> Path:
    folder = tmp_path / "folder"
    folder.mkdir()
    (tmp_path / "secret.txt").write_text("not yours", encoding="utf-8")
    return folder


def test_config_names_the_server_and_its_tools(root: Path, tmp_path: Path) -> None:
    client = TestClient(_app(root, tmp_path), base_url="http://127.0.0.1:8796")
    assert client.get("/config").json()["mcp_server"] == {
        "url": "/mcp",
        "name": "jupyter-react",
        "toolsets": ["files"],
        "tools": ["list_files", "read_file", "write_file"],
    }


def test_without_a_folder_there_is_no_server(tmp_path: Path) -> None:
    app = create_app(with_ui=False, notebooks_dir=tmp_path / "folder")
    assert TestClient(app, base_url="http://127.0.0.1:8796").get("/config").json()["mcp_server"] is None


def test_the_tools_are_registered_with_the_products_note(root: Path, tmp_path: Path) -> None:
    built = _app(root, tmp_path).state.mcp_host.build()
    assert set(built.tool_names) == {"list_files", "read_file", "write_file"}
    [write] = [spec for spec in built.tools if spec.name == "write_file"]
    assert write.documentation.startswith("Write a text file (UTF-8)")
    assert len(write.documentation) > len("Write a text file (UTF-8): created, with its folders, or replaced whole.") + 40


def test_write_then_read_round_trips_inside_the_folder(root: Path, tmp_path: Path) -> None:
    app = _app(root, tmp_path)
    wrote = _call(app, "write_file", {"path": "notes/plan.md", "content": "Step one"})
    assert not wrote.is_error
    assert (root / "notes" / "plan.md").read_text(encoding="utf-8") == "Step one"
    read = _call(app, "read_file", {"path": "notes/plan.md"})
    assert read.structured_content["content"] == "Step one"
    listed = _call(app, "list_files", {})
    assert [entry["path"] for entry in listed.structured_content["entries"]] == ["notes"]


def test_a_path_outside_the_folder_is_refused(root: Path, tmp_path: Path) -> None:
    app = _app(root, tmp_path)
    with pytest.raises(ToolError, match="outside the folder"):
        _call(app, "read_file", {"path": "../secret.txt"})
    with pytest.raises(ToolError, match="outside the folder"):
        _call(app, "write_file", {"path": str(tmp_path / "secret.txt"), "content": "mine"})
    assert (tmp_path / "secret.txt").read_text(encoding="utf-8") == "not yours"


def test_the_endpoint_answers_this_machines_own_page_only(root: Path, tmp_path: Path) -> None:
    with TestClient(_app(root, tmp_path), base_url="http://127.0.0.1:8796") as client:
        assert client.get("/mcp/toolsets").json()["tools"] == ["list_files", "read_file", "write_file"]
        foreign = client.post("/mcp", headers={"Origin": "https://elsewhere.example"}, json={})
        assert foreign.status_code == 403
    with TestClient(_app(root, tmp_path), base_url="http://rebound.example:8797") as client:
        assert client.get("/mcp/toolsets").status_code == 403
