# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""`jupyter-react server`: the notebooks API, the host's config, the kernels' server, the CLI plugin."""

import json
import urllib.error
import urllib.request

import pytest
from fastapi.testclient import TestClient

from jupyter_react.cli import app as cli_app
from jupyter_react.cli import plugin
from jupyter_react.host import create_app
from jupyter_react.sandbox import JupyterConnection, LocalJupyterServer
from jupyter_react.storage import NotebookStore


def _notebook(*sources: str, heading: str | None = None) -> dict:
    cells = []
    if heading:
        cells.append({"cell_type": "markdown", "metadata": {}, "source": [f"# {heading}\n", "text"]})
    cells += [
        {"cell_type": "code", "execution_count": None, "metadata": {}, "outputs": [], "source": source}
        for source in sources
    ]
    return {"cells": cells, "metadata": {}, "nbformat": 4, "nbformat_minor": 5}


@pytest.fixture
def served(tmp_path):
    (tmp_path / "intro.ipynb").write_text(json.dumps(_notebook("1 + 1", heading="Introduction")))
    (tmp_path / "analysis").mkdir()
    (tmp_path / "analysis" / "sales.ipynb").write_text(json.dumps(_notebook("a = 1", "a")))
    (tmp_path / ".hidden").mkdir()
    (tmp_path / ".hidden" / "secret.ipynb").write_text(json.dumps(_notebook()))
    (tmp_path / "analysis" / ".ipynb_checkpoints").mkdir()
    (tmp_path / "analysis" / ".ipynb_checkpoints" / "sales-checkpoint.ipynb").write_text("{}")
    (tmp_path / "notes.txt").write_text("not a notebook")
    return tmp_path


def test_lists_the_notebooks_of_the_directory_and_none_hidden(served):
    client = TestClient(create_app(with_ui=False, notebooks_dir=served), base_url="http://127.0.0.1:8796")
    body = client.get("/notebooks").json()
    assert body["directory"] == str(served.resolve())
    listed = {n["path"]: n for n in body["notebooks"]}
    assert sorted(listed) == ["analysis/sales.ipynb", "intro.ipynb"]
    assert listed["intro.ipynb"]["title"] == "Introduction"
    assert listed["intro.ipynb"]["cells"] == 2
    assert listed["analysis/sales.ipynb"]["folder"] == "analysis"
    assert listed["analysis/sales.ipynb"]["title"] is None


def test_reads_writes_and_creates_a_notebook(served):
    client = TestClient(create_app(with_ui=False, notebooks_dir=served), base_url="http://127.0.0.1:8796")
    read = client.get("/notebooks/analysis/sales.ipynb").json()
    assert [c["source"] for c in read["content"]["cells"]] == ["a = 1", "a"]

    content = read["content"]
    content["cells"].append({"cell_type": "markdown", "metadata": {}, "source": "done"})
    saved = client.put("/notebooks/analysis/sales.ipynb", json={"content": content})
    assert saved.status_code == 200 and saved.json()["cells"] == 3
    on_disk = json.loads((served / "analysis" / "sales.ipynb").read_text())
    assert on_disk["cells"][-1]["source"] == "done"

    created = client.post("/notebooks", json={"path": "new/untitled.ipynb"})
    assert created.status_code == 201
    assert json.loads((served / "new" / "untitled.ipynb").read_text())["nbformat"] == 4
    assert client.post("/notebooks", json={"path": "new/untitled.ipynb"}).status_code == 409


@pytest.mark.parametrize(
    "path",
    ["../outside.ipynb", "analysis/../../outside.ipynb", ".hidden/secret.ipynb", "notes.txt", "%2Fetc%2Fpasswd.ipynb"],
)
def test_refuses_paths_that_are_not_notebooks_inside(served, path):
    client = TestClient(create_app(with_ui=False, notebooks_dir=served), base_url="http://127.0.0.1:8796")
    assert client.get(f"/notebooks/{path}").status_code in (400, 404)
    assert client.put(f"/notebooks/{path}", json={"content": _notebook()}).status_code in (400, 404, 405)
    assert not (served.parent / "outside.ipynb").exists()


def test_refuses_to_write_what_is_not_a_notebook(served):
    client = TestClient(create_app(with_ui=False, notebooks_dir=served), base_url="http://127.0.0.1:8796")
    assert client.put("/notebooks/intro.ipynb", json={"content": {"cells": "no"}}).status_code == 422
    assert json.loads((served / "intro.ipynb").read_text())["cells"][0]["cell_type"] == "markdown"


def test_config_says_where_the_kernels_are(served):
    connection = JupyterConnection(url="http://127.0.0.1:1", token="t")
    client = TestClient(create_app(with_ui=False, notebooks_dir=served, jupyter=connection, ai_inference_url="https://inference.example"), base_url="http://127.0.0.1:8796")
    assert client.get("/config").json() == {
        "directory": str(served.resolve()),
        "jupyter": {"url": "http://127.0.0.1:1", "token": "t"},
        "ai_inference_url": "https://inference.example",
        "mcp_server": None,
    }


def test_the_store_lists_the_current_directory_by_default(served, monkeypatch):
    monkeypatch.chdir(served)
    assert [n.path for n in NotebookStore().list()] == ["analysis/sales.ipynb", "intro.ipynb"]


def test_the_datalayer_cli_gets_the_notebooks_group():
    manifest, extension = plugin()
    assert manifest.name == "notebooks"
    registered = []

    class Cli:
        def add_typer(self, typer_app, name):
            registered.append((typer_app, name))

    extension.provide_cli(Cli())
    assert registered == [(cli_app, "notebooks")]


def test_the_kernels_server_starts_in_the_directory_and_stops(served):
    server = LocalJupyterServer(served)
    with server as connection:
        request = urllib.request.Request(
            f"{connection.url}/api/contents/analysis", headers={"Authorization": f"token {connection.token}"}
        )
        with urllib.request.urlopen(request, timeout=10) as response:
            names = [item["name"] for item in json.loads(response.read())["content"]]
        assert "sales.ipynb" in names
        refused = urllib.request.Request(f"{connection.url}/api/contents")
        with pytest.raises(urllib.error.HTTPError):
            urllib.request.urlopen(refused, timeout=10)
    assert server.connection is None


@pytest.mark.parametrize(
    ("headers", "status"),
    [
        ({}, 200),
        ({"Origin": "http://127.0.0.1:8796"}, 200),
        ({"Origin": "https://elsewhere.example"}, 403),
        ({"Host": "rebound.example:8796"}, 403),
    ],
)
def test_the_token_and_the_notebooks_answer_this_hosts_own_page_only(served, headers, status):
    client = TestClient(create_app(with_ui=False, notebooks_dir=served), base_url="http://127.0.0.1:8796")
    assert client.get("/config", headers=headers).status_code == status
    assert client.get("/notebooks", headers=headers).status_code == status


def test_server_refuses_an_interface_other_machines_reach(served):
    from typer.testing import CliRunner

    from jupyter_react.cli import app as cli

    result = CliRunner().invoke(cli, ["server", str(served), "--host", "0.0.0.0", "--no-ui", "--no-open"])
    assert result.exit_code == 1


def test_a_notebook_whose_cells_are_not_a_list_is_listed_all_the_same(served):
    (served / "odd.ipynb").write_text('{"cells": null}')
    client = TestClient(create_app(with_ui=False, notebooks_dir=served), base_url="http://127.0.0.1:8796")
    listed = client.get("/notebooks")
    assert listed.status_code == 200
    odd = next(entry for entry in listed.json()["notebooks"] if entry["path"] == "odd.ipynb")
    assert odd["title"] is None and odd["cells"] is None


def test_saves_at_once_each_write_a_file_of_their_own(served):
    from concurrent.futures import ThreadPoolExecutor

    store = NotebookStore(served)
    path = store.list()[0].path
    content = store.get(path)["content"]
    with ThreadPoolExecutor(max_workers=8) as pool:
        list(pool.map(lambda _: store.put(path, content), range(40)))
    assert store.get(path)["content"] == content
    assert not [left for left in served.rglob(".*.tmp")]


def test_examples_are_listed_and_opened_as_a_copy_in_the_directory(served):
    client = TestClient(create_app(with_ui=False, notebooks_dir=served), base_url="http://127.0.0.1:8796")
    examples = client.get("/notebooks").json()["examples"]
    assert [entry["path"] for entry in examples] == ["data-analysis.ipynb", "getting-started.ipynb", "rich-outputs.ipynb"]
    assert all(entry["title"] and entry["cells"] for entry in examples)
    first = client.post("/notebooks", json={"example": "getting-started.ipynb"})
    again = client.post("/notebooks", json={"example": "getting-started.ipynb"})
    assert (first.status_code, first.json()["path"]) == (201, "getting-started.ipynb")
    assert (again.status_code, again.json()["path"]) == (201, "getting-started-2.ipynb")
    assert (served / "getting-started.ipynb").is_file()
    assert client.post("/notebooks", json={"example": "../storage.py"}).status_code == 404
    # Only a listed name is an example, in any platform's spelling of a path.
    for name in ("..\\private.ipynb", "C:\\private\\secret.ipynb", "../examples/getting-started.ipynb"):
        assert client.post("/notebooks", json={"example": name}).status_code == 404
    assert client.post("/notebooks", json={}).status_code == 422


def test_an_example_is_read_as_it_ships_and_nothing_is_written(served):
    client = TestClient(create_app(with_ui=False, notebooks_dir=served), base_url="http://127.0.0.1:8796")
    before = sorted(path.name for path in served.iterdir())
    read = client.get("/examples/getting-started.ipynb")
    assert read.status_code == 200
    body = read.json()
    assert body["path"] == "getting-started.ipynb" and body["title"]
    assert isinstance(body["content"]["cells"], list) and len(body["content"]["cells"]) == body["cells"]
    assert sorted(path.name for path in served.iterdir()) == before
    for name in ("nope.ipynb", "..%5Cprivate.ipynb", "C:%5Csecret.ipynb"):
        assert client.get(f"/examples/{name}").status_code == 404
    # The examples answer this machine's own page only, as the notebooks do.
    assert client.get("/examples/getting-started.ipynb", headers={"origin": "http://evil.test"}).status_code == 403


def test_a_new_notebook_starts_as_an_example_under_the_path_asked_for(served):
    client = TestClient(create_app(with_ui=False, notebooks_dir=served), base_url="http://127.0.0.1:8796")
    made = client.post("/notebooks", json={"path": "mine/start.ipynb", "example": "getting-started.ipynb"})
    assert made.status_code == 201 and made.json()["path"] == "mine/start.ipynb"
    example = next(e for e in client.get("/notebooks").json()["examples"] if e["path"] == "getting-started.ipynb")
    assert made.json()["cells"] == example["cells"]
    # A notebook already there is not replaced; an unknown example is refused, and writes nothing.
    assert client.post("/notebooks", json={"path": "mine/start.ipynb", "example": "rich-outputs.ipynb"}).status_code == 409
    assert client.post("/notebooks", json={"path": "other.ipynb", "example": "nope.ipynb"}).status_code == 404
    assert not (served / "other.ipynb").exists()
    assert client.post("/notebooks", json={}).status_code == 422


def test_examples_opened_at_once_each_get_a_copy_of_their_own(served):
    from concurrent.futures import ThreadPoolExecutor

    from jupyter_react.storage import NotebookStore

    storage = NotebookStore(served)
    with ThreadPoolExecutor(max_workers=8) as pool:
        copies = list(pool.map(lambda _: storage.create_from_example("rich-outputs.ipynb")["path"], range(8)))
    assert len(set(copies)) == 8
    assert sorted(path.name for path in served.glob("rich-outputs*.ipynb")) == sorted(copies)
    assert not list(served.glob(".*.tmp"))


def test_waiting_for_jupyter_prints_one_plain_line_off_a_terminal(tmp_path):
    import io

    from rich.console import Console

    from jupyter_react.cli import waiting_for_jupyter

    out = io.StringIO()
    ran = []
    with waiting_for_jupyter(tmp_path, console=Console(file=out, force_terminal=False)):
        ran.append(True)
    assert ran == [True]
    assert out.getvalue() == f"Starting Jupyter in {tmp_path}…\n"


def test_waiting_for_jupyter_animates_on_a_terminal_and_clears_once_ready(tmp_path):
    import io

    from rich.console import Console

    from jupyter_react.cli import waiting_for_jupyter

    out = io.StringIO()
    console = Console(file=out, force_terminal=True, width=200)
    with waiting_for_jupyter(tmp_path, console=console):
        assert console._live_stack, "the spinner runs while Jupyter starts"
    assert not console._live_stack
    assert f"Starting Jupyter in {tmp_path}…" in out.getvalue()


def test_server_says_jupyter_is_starting_then_where_it_serves(served, monkeypatch):
    from typer.testing import CliRunner

    import reactor.host

    from jupyter_react.cli import app as cli

    monkeypatch.setattr(LocalJupyterServer, "start", lambda self: JupyterConnection(url="http://127.0.0.1:1", token="t"))
    monkeypatch.setattr(LocalJupyterServer, "stop", lambda self: None)
    monkeypatch.setattr(reactor.host, "run_reactor_host", lambda *args, **kwargs: None)
    result = CliRunner().invoke(cli, ["server", str(served), "--no-ui", "--no-open"])
    assert result.exit_code == 0, result.output
    starting = result.output.index(f"Starting Jupyter in {served.resolve()}…")
    assert result.output.index("Jupyter React on http://127.0.0.1:8796/") > starting
    # Then the agent's MCP server, with the file tools of the served directory.
    assert result.output.index(
        "The agent's MCP server: http://127.0.0.1:8796/mcp (tools: list_files, read_file, write_file)"
    ) > starting


def test_server_stops_with_the_reason_when_jupyter_does_not_come_up(served, monkeypatch):
    from typer.testing import CliRunner

    from jupyter_react.cli import app as cli

    def late(self):
        raise RuntimeError("The Jupyter server for the kernels did not answer within 60s.")

    monkeypatch.setattr(LocalJupyterServer, "start", late)
    result = CliRunner().invoke(cli, ["server", str(served), "--no-ui", "--no-open"])
    assert result.exit_code == 1
    assert "did not answer within 60s" in result.output
