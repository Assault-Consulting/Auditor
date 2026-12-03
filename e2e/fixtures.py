# SPDX-FileCopyrightText: Assault Consulting
# SPDX-License-Identifier: Apache-2.0

"""The chain and the anchor the end-to-end run opens.

Written with the package's own writer, the way a user's chain is written:
two boots, a model load, two incident candidates and an operator
acknowledgement of one, anchors, and a head kept in a file. The head file is
taken after the writer closes, so question two answers "complete".

    python e2e/fixtures.py <directory>
"""

import sys
from pathlib import Path

from palimpsests.audit.anchors import FileAnchorStore
from palimpsests.audit.pala_writer import PalaWriter
from palimpsests.audit.reader import AuditReader


def main(out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    chain = out / "demo.pala"
    chain.unlink(missing_ok=True)

    w = PalaWriter(chain)
    w.genesis()
    w.boot()
    w.model_load(b"\x11" * 32, b"\x22" * 32, role="engine.native")
    sid = w.session_start("s-1")
    seq, h = w.incident_candidate(category=1, severity=2, detail="frame magic", return_seq=True)
    w.incident_candidate(category=1, severity=2, detail="frame magic")
    w.oversight_ack(seq, h, 0, b"\x07" * 16)
    w.session_end(sid)
    w.anchor()
    w.close()

    w = PalaWriter.open_existing(chain)
    w.boot()
    w.incident_candidate(category=2, severity=3, detail="second boot")
    w.anchor()
    w.close()

    head = AuditReader.open(chain).head()
    head = head if isinstance(head, bytes) else bytes.fromhex(head)
    FileAnchorStore(out / "demo.head").store_head(head, meta={"chain": "demo.pala"})
    print(f"{chain} — {AuditReader.open(chain).record_count} records; head {head.hex()[:16]}…")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
