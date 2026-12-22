# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""The notebooks of one directory: the ``.ipynb`` files ``jupyter-react server`` was started in.

A notebook's id is its path relative to that directory, with ``/`` between
the folders (``analysis/sales.ipynb``). Nothing is copied or indexed: the
directory is read when the list is asked for, and a write goes to the file
itself, so what the interface shows is what is on disk.
"""

from __future__ import annotations

import json
import os
import tempfile
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath
from typing import Any

#: Folders never listed: hidden ones, Jupyter's checkpoints, installed packages.
_SKIPPED_FOLDERS = {"node_modules", "__pycache__", "site-packages", ".ipynb_checkpoints"}

#: The most notebooks one listing returns, so a home directory does not hang the page.
MAX_LISTED = 2000

#: A notebook above this size is listed without its title and cell count, which need it parsed.
_SUMMARY_LIMIT = 2 * 1024 * 1024


class NotebookNotFound(KeyError):
    """No notebook at that path."""


class InvalidNotebookPath(ValueError):
    """A path that could reach outside the directory, or is not a notebook."""


class NotebookExists(FileExistsError):
    """A notebook is already at that path."""


def _empty_notebook() -> dict[str, Any]:
    """A notebook with one empty code cell, on the Python 3 kernel."""
    return {
        "cells": [
            {"cell_type": "code", "execution_count": None, "id": "first", "metadata": {}, "outputs": [], "source": ""}
        ],
        "metadata": {
            "kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
            "language_info": {"name": "python"},
        },
        "nbformat": 4,
        "nbformat_minor": 5,
    }


def _source_text(source: Any) -> str:
    return "".join(source) if isinstance(source, list) else str(source or "")


def _title_of(content: dict[str, Any]) -> str | None:
    """The first Markdown heading of the notebook, if it opens with one."""
    for cell in content.get("cells", [])[:5]:
        if cell.get("cell_type") != "markdown":
            continue
        for line in _source_text(cell.get("source")).splitlines():
            stripped = line.strip()
            if stripped.startswith("#"):
                return stripped.lstrip("#").strip() or None
    return None


@dataclass(frozen=True)
class NotebookSummary:
    """One notebook in the list."""

    path: str
    name: str
    folder: str
    size: int
    modified: str
    title: str | None
    cells: int | None

    def to_dict(self) -> dict[str, Any]:
        return {
            "path": self.path,
            "name": self.name,
            "folder": self.folder,
            "size": self.size,
            "modified": self.modified,
            "title": self.title,
            "cells": self.cells,
        }


def _modified(path: Path) -> str:
    return datetime.fromtimestamp(path.stat().st_mtime, tz=timezone.utc).isoformat()


#: The notebooks the package ships, offered beside the directory's own.
EXAMPLES_DIRECTORY = Path(__file__).parent / "examples"


def _example_source(example: str) -> Path:
    """The file of an example the package lists, by its name.

    Only a name the package lists: a path, in any platform's spelling
    (``..\\x.ipynb``, ``C:\\x.ipynb``), is no example.
    """
    listed = {path.name: path for path in EXAMPLES_DIRECTORY.glob("*.ipynb") if path.is_file()}
    source = listed.get(example)
    if source is None:
        raise NotebookNotFound(example)
    return source


class NotebookStore:
    """The ``.ipynb`` files under one directory."""

    def __init__(self, directory: str | os.PathLike[str] | None = None) -> None:
        self.directory = Path(directory or Path.cwd()).expanduser().resolve()

    def _path(self, notebook: str) -> Path:
        """The file a notebook id names, refused if it is not a notebook inside the directory.

        This is the only defence between a URL and the filesystem: an absolute
        path, a ``..`` segment and a hidden folder are refused rather than
        resolved, and the resolved path must still be inside.
        """
        relative = PurePosixPath(notebook)
        if (
            not notebook
            or notebook.startswith("/")
            or relative.is_absolute()
            or relative.suffix != ".ipynb"
            or any(part in ("", ".", "..") or part.startswith(".") for part in relative.parts)
        ):
            raise InvalidNotebookPath(notebook)
        candidate = (self.directory / Path(*relative.parts)).resolve()
        if self.directory not in candidate.parents:
            raise InvalidNotebookPath(notebook)
        return candidate

    def _summary(self, path: Path, within: Path | None = None) -> NotebookSummary:
        relative = path.relative_to(within or self.directory).as_posix()
        size = path.stat().st_size
        title: str | None = None
        cells: int | None = None
        if size <= _SUMMARY_LIMIT:
            try:
                content = json.loads(path.read_text(encoding="utf-8"))
                title = _title_of(content)
                cells = len(content.get("cells", []))
            except (OSError, ValueError, AttributeError, TypeError):
                pass  # listed all the same: the name is enough to open it and see
        folder = str(PurePosixPath(relative).parent)
        return NotebookSummary(
            path=relative,
            name=path.name,
            folder="" if folder == "." else folder,
            size=size,
            modified=_modified(path),
            title=title,
            cells=cells,
        )

    def list(self) -> list[NotebookSummary]:
        found: list[NotebookSummary] = []
        for root, folders, files in os.walk(self.directory):
            folders[:] = sorted(f for f in folders if not f.startswith(".") and f not in _SKIPPED_FOLDERS)
            for name in sorted(files):
                if name.endswith(".ipynb") and not name.startswith("."):
                    found.append(self._summary(Path(root) / name))
                    if len(found) >= MAX_LISTED:
                        return sorted(found, key=lambda summary: summary.path)
        return sorted(found, key=lambda summary: summary.path)

    def get(self, notebook: str) -> dict[str, Any]:
        path = self._path(notebook)
        if not path.is_file():
            raise NotebookNotFound(notebook)
        content = json.loads(path.read_text(encoding="utf-8"))
        return {**self._summary(path).to_dict(), "content": content}

    def put(self, notebook: str, content: dict[str, Any]) -> dict[str, Any]:
        """Write a notebook, beside and renamed over, so a crash never leaves half of one."""
        if not isinstance(content.get("cells"), list) or not isinstance(content.get("nbformat"), int):
            raise ValueError("A notebook needs a `cells` list and an `nbformat` number.")
        path = self._path(notebook)
        path.parent.mkdir(parents=True, exist_ok=True)
        # A file of its own for each write, hidden (so never listed) and in the
        # notebook's folder (so the rename is atomic): two saves of one
        # notebook at once each rename their own.
        handle, name = tempfile.mkstemp(prefix=f".{path.name}.", suffix=".tmp", dir=path.parent)
        temporary = Path(name)
        try:
            with os.fdopen(handle, "w", encoding="utf-8") as file:
                file.write(json.dumps(content, indent=1, ensure_ascii=False) + "\n")
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)
        return self._summary(path).to_dict()

    def create(self, notebook: str) -> dict[str, Any]:
        """A new notebook with one empty code cell; refused if one is there."""
        path = self._path(notebook)
        if path.exists():
            raise NotebookExists(notebook)
        return self.put(notebook, _empty_notebook())

    def examples(self) -> list[NotebookSummary]:
        """The notebooks the package ships, by name."""
        return [self._summary(path, EXAMPLES_DIRECTORY) for path in sorted(EXAMPLES_DIRECTORY.glob("*.ipynb"))]

    def example(self, example: str) -> dict[str, Any]:
        """An example as it ships, to read: its summary and its content. Nothing is written."""
        source = _example_source(example)
        content = json.loads(source.read_text(encoding="utf-8"))
        return {**self._summary(source, EXAMPLES_DIRECTORY).to_dict(), "content": content}

    def create_from_example(self, example: str, notebook: str | None = None) -> dict[str, Any]:
        """A copy of an example in the directory.

        Under the path asked for, refused if a notebook is there; with no
        path, under the first name that is free. An example is opened as a
        copy: the kernel works in the directory, and what is saved is the
        person's own file, never the package's.
        """
        source = _example_source(example)
        content = json.loads(source.read_text(encoding="utf-8"))
        if notebook is not None:
            # A new notebook that starts as the example: the name is the person's.
            if self._path(notebook).exists():
                raise NotebookExists(notebook)
            return self.put(notebook, content)
        stem = source.stem
        self.directory.mkdir(parents=True, exist_ok=True)
        # Written beside, then linked under the first free name: a link never
        # replaces a file, so two opens at once each get a copy of their own.
        handle, written = tempfile.mkstemp(prefix=f".{stem}.", suffix=".tmp", dir=self.directory)
        temporary = Path(written)
        try:
            with os.fdopen(handle, "w", encoding="utf-8") as file:
                file.write(json.dumps(content, indent=1, ensure_ascii=False) + "\n")
            for number in range(1, 1000):
                name = f"{stem}.ipynb" if number == 1 else f"{stem}-{number}.ipynb"
                path = self._path(name)
                try:
                    os.link(temporary, path)
                except FileExistsError:
                    continue
                return self._summary(path).to_dict()
        finally:
            temporary.unlink(missing_ok=True)
        raise NotebookExists(example)
