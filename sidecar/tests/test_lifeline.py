# SPDX-FileCopyrightText: Assault Consulting
# SPDX-License-Identifier: Apache-2.0

"""The sidecar ends when the shell that started it does.

The shell holds the write end of a pipe to the sidecar's stdin, and the
operating system closes it when the shell ends, however the shell ends.
Found by the end-to-end run: a window killed by its driver left the sidecar
on port 8771, and the next start found the port taken.
"""

from __future__ import annotations

import os
import socket
import subprocess
import sys
import time


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def _start(lifeline: bool) -> subprocess.Popen:
    env = dict(os.environ, AUDITOR_SIDECAR_PORT=str(_free_port()), AUDITOR_SIDECAR_TOKEN="t")
    if lifeline:
        env["AUDITOR_SIDECAR_LIFELINE"] = "1"
    else:
        env.pop("AUDITOR_SIDECAR_LIFELINE", None)
    return subprocess.Popen(
        [sys.executable, "-m", "auditor_sidecar.main"],
        stdin=subprocess.PIPE,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        env=env,
    )


def test_the_sidecar_exits_when_its_lifeline_closes() -> None:
    proc = _start(lifeline=True)
    try:
        time.sleep(1.5)
        assert proc.poll() is None, "the sidecar ended before its shell did"
        proc.stdin.close()  # what the OS does when the shell ends
        proc.wait(timeout=10)
        assert proc.returncode == 0
    finally:
        if proc.poll() is None:
            proc.kill()


def test_a_sidecar_started_by_hand_ignores_its_stdin() -> None:
    proc = _start(lifeline=False)
    try:
        proc.stdin.close()
        time.sleep(2)
        assert proc.poll() is None
    finally:
        proc.kill()
        proc.wait()
