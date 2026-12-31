# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""The notebooks API: list the served directory's notebooks, read, write and create one; read an example.

Mounted under ``/notebooks`` (and the examples under ``/examples``) by ``jupyter-react server``. A notebook's address
in the interface is the same as its JSON's (``/notebooks/<path>``): a browser
navigating there gets the interface, which opens the notebook; a ``fetch``
gets the JSON.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, Field

from .storage import InvalidNotebookPath, NotebookExists, NotebookNotFound, NotebookStore


class NotebookContent(BaseModel):
    """What a client sends to replace a notebook: the nbformat document."""

    content: dict[str, Any] = Field(description="The notebook, as nbformat 4 JSON.")


class NewNotebook(BaseModel):
    """What a client sends to create a notebook."""

    path: str | None = Field(
        default=None, min_length=1, description="Where, relative to the served directory, ending in .ipynb."
    )
    example: str | None = Field(
        default=None, min_length=1, description="An example's name: the notebook starts as a copy of it; with no path, under a free name."
    )


_ONE_ADDRESS_TWO_ANSWERS = {"Vary": "Accept", "Cache-Control": "no-cache"}


def _wants_html(request: Request) -> bool:
    """A browser navigating (``text/html`` first), as opposed to a ``fetch`` for JSON."""
    accept = request.headers.get("accept", "")
    return accept.split(",", 1)[0].strip().lower().startswith("text/html")


def build_notebooks_router(store: NotebookStore, ui_index: Path | None = None) -> APIRouter:
    router = APIRouter(prefix="/notebooks", tags=["notebooks"])

    @router.get("")
    def list_notebooks() -> dict[str, Any]:
        return {
            "directory": str(store.directory),
            "notebooks": [n.to_dict() for n in store.list()],
            "examples": [n.to_dict() for n in store.examples()],
        }

    @router.get("/{notebook:path}", response_model=None)
    def get_notebook(notebook: str, request: Request, response: Response) -> dict[str, Any] | Response:
        response.headers["Vary"] = "Accept"
        if ui_index is not None and _wants_html(request):
            return FileResponse(ui_index, headers=_ONE_ADDRESS_TWO_ANSWERS)
        try:
            return store.get(notebook)
        except InvalidNotebookPath as error:
            raise HTTPException(status_code=400, detail=f"Not a notebook path: {error}") from error
        except NotebookNotFound as error:
            raise HTTPException(status_code=404, detail=f"No notebook {notebook}") from error
        except ValueError as error:
            raise HTTPException(status_code=422, detail=f"{notebook} is not readable JSON: {error}") from error

    @router.put("/{notebook:path}")
    def save_notebook(notebook: str, payload: NotebookContent) -> dict[str, Any]:
        try:
            return store.put(notebook, payload.content)
        except InvalidNotebookPath as error:
            raise HTTPException(status_code=400, detail=f"Not a notebook path: {error}") from error
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error

    @router.post("", status_code=201)
    def create_notebook(payload: NewNotebook) -> dict[str, Any]:
        if payload.path is None and payload.example is None:
            raise HTTPException(status_code=422, detail="Give a path, an example to copy, or both.")
        try:
            if payload.example is not None:
                return store.create_from_example(payload.example, payload.path)
            return store.create(payload.path)
        except NotebookNotFound as error:
            raise HTTPException(status_code=404, detail=f"No example {payload.example}") from error
        except InvalidNotebookPath as error:
            raise HTTPException(status_code=400, detail=f"Not a notebook path: {error}") from error
        except NotebookExists as error:
            raise HTTPException(status_code=409, detail=f"{payload.path or payload.example} already exists") from error

    return router


def build_examples_router(store: NotebookStore) -> APIRouter:
    """The examples the package ships, read as they are: an example opens read-only, and a copy is what is edited."""
    router = APIRouter(prefix="/examples", tags=["notebooks"])

    @router.get("/{example}")
    def get_example(example: str) -> dict[str, Any]:
        try:
            return store.example(example)
        except NotebookNotFound as error:
            raise HTTPException(status_code=404, detail=f"No example {example}") from error

    return router
