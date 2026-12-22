# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

"""Where the cells of ``jupyter-react server`` run: a local Jupyter server.

This module is the one place the served interface gets its kernels from. It
starts ``jupyter server`` as a child process, rooted in the served directory
(so code in a cell reads the files beside the notebook), bound to the loopback
interface, on a free port, behind a token made for this run. The interface
reads the address and the token from ``GET /config`` and connects to it with
``useJupyter``; the notebook's content does not go through it, it goes through
the notebooks API.

A host that already has a code sandbox to hand passes its address and token
as a :class:`JupyterConnection` to ``create_app`` instead of starting this.
"""

from __future__ import annotations

import os
import secrets
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Any

#: The origins allowed to reach the kernels: pages served from this machine.
LOCAL_ORIGINS = r"^https?://(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$"


@dataclass(frozen=True)
class JupyterConnection:
    """Where a Jupyter server is, and the token it accepts."""

    url: str
    token: str

    def to_config(self) -> dict[str, Any]:
        return {"url": self.url, "token": self.token}


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
        probe.bind(("127.0.0.1", 0))
        return int(probe.getsockname()[1])


class LocalJupyterServer:
    """A ``jupyter server`` child process, started and stopped with the host."""

    def __init__(self, root_dir: str | os.PathLike[str], *, startup_timeout: float = 60.0) -> None:
        self.root_dir = Path(root_dir).resolve()
        self.startup_timeout = startup_timeout
        self._process: subprocess.Popen[bytes] | None = None
        self._log: Any = None
        self.connection: JupyterConnection | None = None

    def start(self) -> JupyterConnection:
        port = _free_port()
        token = secrets.token_hex(24)
        url = f"http://127.0.0.1:{port}"
        # The token travels in the environment, not on the command line, where
        # any user of the machine could read it from the process list.
        env = {**os.environ, "JUPYTER_TOKEN": token}
        self._log = tempfile.TemporaryFile(prefix="jupyter-react-kernels-")
        self._process = subprocess.Popen(
            [
                sys.executable,
                "-m",
                "jupyter_server",
                "--no-browser",
                "--ServerApp.ip=127.0.0.1",
                f"--ServerApp.port={port}",
                "--ServerApp.port_retries=0",
                f"--ServerApp.root_dir={self.root_dir}",
                f"--ServerApp.allow_origin_pat={LOCAL_ORIGINS}",
                # JupyterLab's client sends its requests with credentials: a
                # cross-origin answer has to say they are allowed.
                "--ServerApp.allow_credentials=True",
            ],
            env=env,
            stdout=subprocess.DEVNULL,
            # To a file, not a pipe: nobody reads a pipe while the server
            # runs, and a full one would stall its logging, then its answers.
            stderr=self._log,
            preexec_fn=_die_with_parent if sys.platform == "linux" else None,
        )
        deadline = time.monotonic() + self.startup_timeout
        while time.monotonic() < deadline:
            if self._process.poll() is not None:
                self._log.seek(0)
                error = self._log.read().decode(errors="replace")
                self._process = None
                self._close_log()
                raise RuntimeError(f"The Jupyter server for the kernels exited at start:\n{error[-2000:]}")
            if _answers(url, token):
                self.connection = JupyterConnection(url=url, token=token)
                return self.connection
            time.sleep(0.25)
        self.stop()
        raise RuntimeError(f"The Jupyter server for the kernels did not answer within {self.startup_timeout:.0f}s.")

    def stop(self) -> None:
        process, self._process = self._process, None
        self.connection = None
        try:
            if process is None or process.poll() is not None:
                return
            process.terminate()
            try:
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(timeout=5)
        finally:
            self._close_log()

    def _close_log(self) -> None:
        log, self._log = self._log, None
        if log is not None:
            log.close()

    def __enter__(self) -> JupyterConnection:
        return self.start()

    def __exit__(self, *_: object) -> None:
        self.stop()


def _die_with_parent() -> None:
    """In the child, on Linux: be stopped when the host's process dies, however it dies."""
    import ctypes
    import signal

    PR_SET_PDEATHSIG = 1
    ctypes.CDLL("libc.so.6", use_errno=True).prctl(PR_SET_PDEATHSIG, signal.SIGTERM)


def _answers(url: str, token: str) -> bool:
    request = urllib.request.Request(f"{url}/api/status", headers={"Authorization": f"token {token}"})
    try:
        with urllib.request.urlopen(request, timeout=2) as response:  # noqa: S310 — our own loopback server
            return response.status == 200
    except (urllib.error.URLError, OSError):
        return False
