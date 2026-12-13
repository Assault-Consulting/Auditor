<!--
SPDX-FileCopyrightText: Assault Consulting
SPDX-License-Identifier: Apache-2.0
-->

# Changelog

All notable changes to this project are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- The window layout. Auditor is now laid out as a program's window, not one
  long page (10 screens of scrolling at 1280×820 before, 101 buttons in
  one column):
  - a menu bar (File, Check, Evidence, View, Help), WAI-ARIA menubar
    keys; an action that cannot run is greyed with the reason;
  - a toolbar: open, the file line, the anchor profile, Anchors…, Verify
    (the primary button), Close the chain; anchor profiles open in a
    drawer;
  - sections on the left, one at a time: Overview, Records, SAFETY, Time
    and boots, Record health, Evidence, Witness log, with counts and a
    badge for incidents nobody acknowledged;
  - a status bar with the sidecar's state and the language;
  - Help → About holds the masthead's words and "What is wired".
- Overview (`api/overview.ts`): the three answers as tiles, then **Needs
  attention** — a failed check, unacknowledged incidents, question two
  unchecked for want of an anchor, advisory items, boots whose clock
  changed — each with a button that goes there; the chain in numbers; the
  boots as one strip with SAFETY counts. An empty list says it is empty,
  never that the log is in order.
- Time and boots, for logs of several months (`api/period.ts`): the whole
  chain as one strip, a column per UTC day, ◆ over SAFETY days, long empty
  stretches named; drag to pick a range (or ← →, Enter, Shift+Enter). Under
  it, the boots on the writer's clock on a real time scale, hatched where
  the writer was down.
- Records: search and the quick jumps sit above the list and the record;
  a record opened from any section is brought into the list beside it.

- End-to-end run of the built application (T-E2E): WebdriverIO through
  tauri-driver, on Windows and Linux in CI (`.github/workflows/e2e.yml`,
  `e2e/`). It walks the user guide's main path in one session:
  - start, open a chain, verify without and with an anchor;
  - go to a record, save a report with its digest;
  - switch to Ukrainian, close.

  Every step leaves a row in a journal (step, expected, seen, verdict) and a
  screenshot, written to the run's summary and its artifact. The file dialogs
  answer from the environment only in a debug build with the `e2e` cargo
  feature, which no shipped build has.

### Fixed

- A sidecar installed on or after 4 December 2026 answered every request
  with 500. `opentelemetry-api` 1.46.0, released that day, made the
  arguments of `get_logger()` keyword-only; FastAPI 0.165.1, which
  requires it, calls it with positional ones. Nothing in Auditor changed.
  The sidecar now requires `opentelemetry-api<1.46` until a FastAPI
  release calls it by keyword. An environment installed before that day
  is not affected.
- A window that was killed or crashed left its sidecar running. The shell
  now holds a pipe to the sidecar's stdin, and the sidecar exits when it
  closes (`AUDITOR_SIDECAR_LIFELINE`).
- A sidecar moved off port 8771 by a busy port could not be reached: the
  webview's CSP allowed 8771 alone. It now names every port the shell may
  pick, 8771–8790, and a test holds the two together.

Both were found by the end-to-end run.

- Palimpsests 0.16 (pin `>=0.16,<0.17`), with R18 and R19, which it answers:
  - **R18.** A signed statement's head is taken by the package from the
    reader, at the statement's own `last_seq`. A statement about records
    this chain does not have is `chain_too_short`, no longer
    `head_mismatch`. The sidecar no longer reads the statement's payload.
  - **R19.** The package's fixed sentences are shown in the chosen
    language, by name:
    - the advisory note;
    - the health note and the health bases;
    - the report's clock note.

    The English catalog is held to the package's text by test. A report
    written by 0.15.0 carries no names and is shown as written.
  - **Profile r10.** A tool event's card shows its payload digest in the
    form it was written: unkeyed, keyed under a segment key, or none. It
    says what each form lets a holder of the chain do, and names a body
    that breaks §12.2 in the package's word.
- Record health: SAFETY against the origin in force (E-03). The chain is
  cut wherever the package's `origin_state_at()` changes: a model loaded or
  unloaded, a new config or model digest, a new role. Each stretch shows:
  - its range;
  - the origin as declared;
  - what changed;
  - its SAFETY records by kind, with a rate per 1,000 records.

  Stretches with none are listed too. It is side by side, never explained.

- Anchor profiles from the window (E-08). **Anchors…**, next to **Verify**,
  makes, edits and deletes the profiles that question two is checked
  against:
  - the sources are a head file, this machine's secret store, a head typed
    in, or a hardware token, asked in the order the user sets;
  - a head can be put into the secret store from the same panel;
  - profiles are kept in `anchor-profiles.json` in the OS data directory
    (`AUDITOR_ANCHOR_PROFILES` overrides it), so they survive a restart.
    Writes are atomic. A file that cannot be read is never written over:
    the store holds only "none", refuses changes, and
    `GET /anchors/store` says why;
  - a profile keeps where to look, never a secret.
  Before this, profiles lived in memory and could only be made through the
  API, so question two could never be checked from the window.

- Segment sets (§22.1). **Open a segment set…** — or a `segments.json`
  dropped on the window — checks a rotated chain as the set its
  `pala-segments/1` manifest describes, with the package's
  `verify_segment_set` (`POST /segment-set`): consistent and complete as
  two answers, each segment with what was found of it (holds, does not
  hold, head or seam disagreeing, listed but not here, the writer's live
  segment), and an **Open** beside each one present, to browse it as a
  chain. A segment gone makes the set incomplete, never inconsistent, and
  nothing it held is claimed.

- F6 — the Chronoscope as a way in. A day on the rail lists that day's
  records; Shift with a second day, the days between; a ◆ lists that day's
  SAFETY records; a boot on the strip lists its records and opens the
  first. Every click goes through the search bar's own chips (`from:`,
  `to:`, `type:SAFETY`, `boot:`), which land in the bar to be read or
  edited, and the list is brought into view. Buttons, not drag: keyboard
  and screen reader reach every one.

- E-03 — record health (F12), on 0.14.1. `GET /session/{id}/record-health`
  copies the package's step catalog and per-boot statistics (uptime by the
  monotonic clock, anchor count and gaps, spans) and the wall gaps between
  boots, and counts SAFETY records by kind, by boot and by identical detail.
  The **Record health** panel words each under its time basis — proved,
  monotonic, recorded — with an anchor-cadence line saying how closely an
  external witness of each anchor would date a record. No threshold is
  drawn and nothing is called anomalous; advisory, never the verdict. The
  drift series waits for 0.15 (R10) and says so.

- F-01 — a Windows installer. The `installers` workflow freezes the sidecar
  with PyInstaller into one executable, starts it and drives it through
  opening, verifying, the report, the bytes view and the witness log on a
  sound chain and an altered one, then builds an NSIS installer
  (current-user, unsigned) with the binary bundled through Tauri's
  `externalBin`, and uploads it with its SHA-256. The shell starts the
  bundled sidecar when it sits beside the executable and no interpreter is
  named (`AUDITOR_SIDECAR_PYTHON` still wins), with no console window on
  Windows. Not a merge gate: it makes a file.

- E-05 — the local witness log. Every check Auditor runs — the first
  `/verify` of an open file against an anchor profile — appends one entry to
  a log of its own in the per-user data directory: the file's name, SHA-256
  and size, the head, the package's facts (never a verdict word), the anchor
  and its answer, the machine's clock. Each entry carries the SHA-256 of the
  one before, so an entry changed, removed or inserted later stops linking.
  The format is `auditor-witness/1`, not PALA-1 (ADR-0003), specified in
  `docs/WITNESS-LOG.md` and checkable with `scripts/check_witness_log.py`,
  which imports nothing from this repository. `GET /witness` and a **Witness
  log** panel show whether it links, its head and last entries, and — always,
  beside them — what it does not show: the world, a cut tail, a log rewritten
  by whoever controls the machine. A log that does not link is not appended
  to; the check still shows its verdict, with a sentence saying it was not
  written.

- D-02 — printing the package's HTML report. **Print…** in the Report block
  opens the page in a window of its own and asks the operating system to
  print it; the system's dialog saves it as PDF. The page is loaded from a
  `data:` URL (tauri feature `webview-data-url`): an opaque origin with the
  application's CSP written into it, in a window no capability names, so it
  reaches nothing — as in the sandboxed frame. A page over 1.4 MB is refused
  with a sentence pointing at **Save HTML…**, since WebView2 does not open a
  larger `data:` URL.

- C-06d — the raw view of a record. `GET /session/{id}/record/{seq}/bytes`
  returns the record's bytes as the package read them (`record_bytes_at`,
  never re-encoded) with the package's maps: the fixed header's fields
  (`HEADER_FIELDS`, R8) and the header's and body's TLV spans. The record
  card's **bytes** lays them out sixteen to a row with every field and TLV
  value named, a byte no span covers shown unnamed, and a list of the spans
  beside it. Nothing is named over a header the package does not accept; a
  body with no layout (encrypted, among others) is shown as stored and says
  so; a body past 4 KiB is cut and says how much was drawn. Checked against
  the published vectors' own `header_hex` / `body_hex`, byte for byte.

- T3 — the export says what its own summary says. After the save, the
  Export block shows the package's `consistent` from the export's summary
  line, with the reasons when it is false — the container does not parse to
  its end, record bodies (named) do not match their digests, the header chain
  does not link — and says when the summary does not say. The shell reads
  these fields out of the summary it already checks for; the save is never
  refused for them, since an export of a failing file is what someone
  examining it needs.

- D-06 — the package's record export (`pala-jsonl/1`, palimpsests 0.14.1),
  streamed. The Export block takes an optional range and a save dialog; the
  shell reads `GET /session/{id}/export` itself and writes it to the chosen
  file as it arrives, with its SHA-256 beside it, so a 770 MB export of a
  1M-record chain never sits in memory or in the webview (measured: the
  shell at 26 MB). A stream that ends before its summary line leaves no file.
  The block says what an export is before one is made: derived, never
  authoritative, completeness not checked.

- D-03 — the wording audit, kept as a test. `src/wording.test.ts` collects
  every string the screen can show from the TypeScript syntax tree and fails
  on any word that attributes intent (L4), and on any certifying word —
  verified, valid, compliant, proves, intact — outside an allowance list
  that gives each one's reason.

- D-01b — the package's HTML report. `/report` carries `html_text`, the
  package's `render_html` of the same report (channel 2 since palimpsests
  0.14), checked to be one self-contained page with no script, link or URL.
  The Report block can show it in a frame sandboxed with no permissions,
  and save it as `<chain>.report.html` with its SHA-256 beside it (D-07).
  For an empty container on report /1 the page is withheld with a sentence
  saying why: the package's HTML prints "sound as far as checked" there, a
  defect fixed upstream for 0.15.

- C-17(b) — violation codes (palimpsests 0.14, U24). `/verify` carries
  `chain.violation_codes`, `(seq, code)` pairs parallel to `violations`, and
  `diagnosis.code` for `record_violation`; the diagnosis card shows the code
  as a **Code** row beside the reason. Guidance for the `empty_container`
  diagnosis (U26).

- D-07 — saving Auditor's own artifacts, with the digest beside them. A new
  shell command, `save_artifact`, runs the save dialog and writes the file in
  the shell process, to the path the user chose in that dialog: the webview
  sends only a suggested name and the text, never a path, and gains no
  filesystem permission (`capabilities/default.json` is unchanged). Beside
  the file goes `<name>.sha256` in `sha256sum`'s format, hashed from the file
  as read back, so a recipient checks the pair with `sha256sum -c`. The
  Report block gains **Save JSON…**, writing the package's report text as
  `<chain>.report.json`; a cancelled dialog is not shown as a failure.

- D-04 — the report is deterministic: the same file and the same anchor
  give the same bytes, `checked_at` apart (§15, §19). Checked through
  `/report` on separate sessions, on the package's own text with its one
  `checked_at` object cut out, byte for byte; with and without an anchor; a
  different anchor must change the bytes; a renamed copy elsewhere differs
  in `subject.filename` alone; and the report carries no part of the
  reader's path. Cross-platform identity is not claimed — compared within
  one run on each OS.

- D-01 (JSON) — the package's verification report, shown and never
  rebuilt. `GET /session/{id}/report?profile=` returns what `build_report`
  produced — `pala-verification-report/1` as the package returned it and its
  own `to_json_bytes()` text — built once per profile, since a second build
  would carry a second `checked_at`, a different attestation of the same
  check. The verdict is the package's `derive_verdict`, copied and never
  re-derived, shown with the package's own sentence for it; a verdict this
  build cannot name is shown as it came. The Report block says what a report
  is — an attestation of a check, not a certification — and the JSON can be
  copied; saving it is D-07. The HTML rendering waits on R5:
  `report_html.render_html` is not in the declared consumer surface. R6
  asks about the report's `existence.note` for tier A.

- C-16(a) — the seam imports only the declared consumer surface
  (`CONSUMER-SURFACE.md` r2). Everything it used from `pala.codec` and
  `pala_writer` now comes from `reader`: `FORMAT_VERSION`, `RT_SAFETY`,
  `KIND_INCIDENT_CANDIDATE`, and `NO_SPAN` / `NO_PREDECESSOR` in place of the
  raw `ZERO16` / `ZERO32` sentinels (the same bytes); `boot_statistics` and
  `step_catalog` come from `reader` too. `check_no_wire_parsing.sh` refuses
  a `palimpsests` import from any module other than `reader`, `anchors`,
  `anchors_pkcs11`, `names` and `report` (channel 2), and
  `tests/test_consumer_surface.py` checks every imported name against the
  installed package's `__all__`, so a name the package stops declaring
  fails on the pin bump rather than in use. The canary against Palimpsests
  `main` (C-16(b)) is prepared as `.github/workflows/canary.yml` and lands
  by upload.

- C-15 — test fixtures onto the published vectors (r2 decision 5).
  `test_conformance_vectors.py` now checks, through `open_chain`: the core
  envelope; the four core demos the vectors carry as plain bytes — a
  truncated tail, a stale anchor, a flipped body bit, a missing GENESIS —
  built by concatenating published bytes, never by writing a header; the
  inference profile's `semantics` block (r2–r6), field by field against
  `RecordView`, with every stated field either checked or listed with its
  reason so a richer vector cannot pass by silence; and the published
  ciphertext, the first real encrypted body under test here — opaque on
  the card, counted by a text search as unsearched. The profile-semantics
  test, skipped since U9 for want of a body-semantics read path, runs: that
  path has existed since C-07b. Three demos need a header written and stay
  with the writer-built mutation suite. Found: the package decodes `detail`
  on EVENT and SAFETY only, so the vectors' KEY_SHRED detail is not shown
  (R4, `docs/UPSTREAM-REQUESTS-0.14.md`).

- C-09d — free text over `detail`, decided into the MVP (§22.3). A phrase
  in double quotes searches every record's detail as a literal,
  case-insensitive substring, ANDed with the chips (`kind:SAFETY "frame
  magic"`); no pattern language, so a query finds the same records on
  every desk. `/records?text=` (1–200 characters). A record with an
  encrypted body cannot be searched: `RecordPage.unsearched` counts those
  that passed every other filter, and the list says how many, so "no
  match" never stands for "could not look". Unquoted words are still
  refused, now with a reason that says to quote them. On 0.13 the search
  decodes every record, as the other body filters do; three requests for
  0.14 are in `docs/UPSTREAM-REQUESTS-0.14.md` (`detail` without a decode,
  for this; a record's bytes as read and its TLV layout, for C-06d).

- C-10b(b) — opening a large chain no longer decodes it. At 1M records a
  session opened in 21.6 s and 2.0 GB before the first answer; now the
  container opens in under a second at 272 MB, and the header index that
  describes it takes about five seconds more, built once per session and
  shared by every structural answer, under 610 MB. The emptiness check uses the
  package's `record_count`; `subject`, `records`, `record`, `timeline`
  and `nearest` read one header index built through `header_at()` and
  decode only the rows they return; SAFETY, acknowledgements, shreds and
  detail counts come from the package's bounded reads. Answers are
  unchanged — checked against the previous seam on every fixture and
  seven mutants of each (10,752 comparisons). Filters on a record's body
  (`kind:`, `source:`, `outcome:`, a record's own hash) still decode every
  record, and `verify` on a chain of tool loops still costs 35.6 s /
  2.4 GB inside the package's own `verify()`; both are findings for
  Palimpsests' U track.
  `tests/test_bounded_paths.py` fails if a browse path decodes the chain.

- C-14 — how a tool result ended, with what that does and does not mean.
  `RecordView.outcome` carries EVT_OUTCOME as the package names it (`ok`,
  `error`, `timeout`, `cancelled`, and r6's `unobserved`), null on every
  other record; `/records?outcome_name=` and the `outcome:` chip filter by
  it. The card gives the profile's own sentence where it has one: `ok` is
  a return, not a confirmed effect, and a reader cannot treat it as "the
  tool did not fail" (note 5); `unobserved` says the recording vantage
  could not see failure; `cancelled` names the three forms of
  abandonment. `error` and `timeout` get no gloss, because the profile
  gives none. The records list marks every outcome but `ok` — the
  baseline, as `parsed-from-wire` is for C-12's mark — and an outcome this
  build cannot name keeps its number and is never read as `ok`.

- C-13b — what palimpsests 0.13 says, rendered. Guidance for the three new
  diagnosis patterns: `declared_continuation` explains why question one
  still answers no for a segment on its own — the ordinary shape of a
  rotated chain — and points at the manifest and the declared retention
  floor; `continuation_contradicts_manifest` asks whether the manifest
  belongs to this chain; `not_a_container` never describes an interrupted
  write. Under the diagnosis, the segments manifest a verdict rested on is
  named with the digest of the bytes the verifier judged and the package's
  reason, verbatim. Wording for the five `continuation_*` advisory codes
  and for `tool_target_not_a_call`, emitted since 0.12 without words here;
  the two continuation mismatches join the notable weight, for the reason
  `reference_hash_mismatch` has it. (Five continuation codes, not the six
  the plan row named: the sixth missing wording was `tool_target_not_a_call`,
  which is not new.) A SEGMENT_CONTINUATION's card shows
  what it declares — segment, retention floor, predecessor head, prior
  root — under the profile's framing that a declaration is not evidence.
  The open screen says that rotated segments (`chain.pala.00001`) are
  listed under "All files" in the dialog.

- C-13a — what palimpsests 0.13 says about segments, through the seam.
  `GET /session/{id}/verify` carries `manifest` (path, status, the SHA-256
  of the bytes the package judged, its reason), null when the verdict
  consulted no second file; a session that verified against a segments
  manifest refuses to answer (409) once that manifest is edited, removed,
  or appears where it was absent — a verdict that read two files is about
  both. `RecordView.continuation` carries what a SEGMENT_CONTINUATION
  declares (segment index, predecessor head, retention floor, prior root),
  the package's own decode, null elsewhere. `/origin` answers from one
  `origin_state_at()` call. The diagnosis pattern is documented as an open
  vocabulary, with 0.13's three new patterns. Requires `palimpsests`
  `>=0.13.1,<0.14`; the guidance and wording that render the new patterns
  and codes are C-13b.

- C-10a — the three claims §19 bundled as one performance line, taken
  apart. "Verify runs off the UI thread; the window never blocks" was
  already true (every route is a plain `def`, which Starlette threadpools;
  the frontend already calls it via `fetch`) and now has a test proving
  it: `test_concurrency.py` monkeypatches a 0.3 s delay onto `verify` and
  confirms a concurrent `/health` call answers in well under it, rather
  than queuing behind the request already in flight. The Open button
  never read the `"opening"` state `ChainState` has carried since Phase
  1 — `chainLine` already rendered "Opening {path}…" as the footnote, but
  the button itself kept saying "Open a chain…" and stayed clickable,
  so a slow open looked identical to a stuck one and a second click could
  start a second concurrent one; fixed to match Verify's own
  disabled-and-relabelled pattern. "Record table virtualised" is
  documented rather than built again: C-11's ≤50-row pagination already
  bounds render cost independent of chain size, the same property
  virtualisation exists to provide, and a discrete page is arguably the
  better fit for a review tool than a continuously loading one — the
  reasoning is in `DEVELOPMENT-PLAN.md`. What's left unmet is measured,
  not assumed: a 100k-record/22.4 MB fixture verified in 4.9 s at 460 MB
  peak RSS (≈20.6× the file's size); a 224 MB/1,000,004-record fixture —
  past §19's own "100 MB / ~1M-record" mark — exceeded 3.9 GB of RAM and
  was killed by the OS mid-verify. The cause is `AuditReader.records()`'s
  `_decoded_records()`, an eager list comprehension masquerading as a
  generator (confirmed: fetching only the *first* record from a fresh
  1M-record reader took as long as fetching all of them) — entirely
  inside the package, tracked as U14 rather than worked around here.
- The SAFETY list (C-07a): a new `GET /session/{id}/safety` endpoint and
  the client, view-model (`api/safety.ts`) and UI over it — grouped by
  kind, sorted by seq, on fields `_record_view` already resolves
  (`INCIDENT_CANDIDATE`/`OVERSIGHT_ACK` `kind_name` needed no new
  decoding). Detail text and the r2 oversight loop's acknowledged/
  unacknowledged state are not here: both need a body TLV *value*
  decoded, which nothing on this side of the seam does yet, and
  acknowledgement specifically also needs a candidate's own hash to bind
  a reference correctly rather than match on `seq` alone — matching on
  `seq` alone could call a candidate acknowledged when the ack actually
  named a different one. Two new Track-U items track the gap: U12
  (`detail`) and U13 (r2 resolution, depends on U10). A real bug was
  caught building this: the route's first draft accepted a `limit` query
  parameter that `Session.safety()` never used, silently ignored;
  removed rather than wired through, since this answer is cached once
  per session with no key for a caller-chosen limit to live in.
- The records list (C-11): `/records` has paged and filtered since C-01;
  nothing client-side ever called it for more than one record until now.
  Paginated, clickable rows drive the same `select` the search bar and
  the origin card's jump already use. "Next page" asks for one past the
  last row's own seq, never `offset + limit` — the endpoint's `offset` is
  a seq threshold, not a row count, and a gap or a filter can make the
  two disagree; `nextOffset` in `api/records.ts` covers why. Found while
  scoping C-09's split: neither C-09b's filter chips nor C-10's
  virtualisation could mean anything without a list to narrow or
  virtualise, and no item had built one — `DEVELOPMENT-PLAN.md` now
  corrects C-10's dependency the same way C-08's was corrected earlier.
- Search bar, the seq-jump slice (C-09a): `#1447` syntax, replacing the
  interim numeric-only field C-06a stood in with. Two of F10's three
  quick buttons (first record, next warning); the third, anchor, needs a
  record's own hash not available yet (U10, C-06c). Anything else typed
  into the bar — a filter chip, free text, a time — is named plainly as
  not read yet rather than silently ignored. Filter chips, free text and
  time jump are not this PR: they presuppose a records-list view that
  does not exist anywhere in the app yet, a fact `DEVELOPMENT-PLAN.md`
  did not itemise until now, and free text is separately blocked on
  `FUNCTIONALITY.md` §22's own open question about its MVP status.
- Origin card (C-08): the `/origin` endpoint has answered since C-01; this
  adds the client, the view-model (`api/origin.ts`) and the UI. F9 asks
  for two different sentences on a null origin — "not stated in this
  file" and, after a MODEL_UNLOAD, "no model active" — and `origin_at()`
  cannot currently tell the sidecar which one applies, confirmed by
  reading the reader source directly. Both render the one sentence the
  data supports until that's fixed upstream (U11). `since_seq` is the
  first real jump target in the app: it re-selects the declaring record
  through the same `select` the record lookup uses.
- `RecordView.index` and `RecordView.prev_hash` (C-06b). Both were already
  on the reader's own objects — `DecodedRecord.index`, `Header.prev_hash` —
  and `_record_view` simply was not copying them through. `prev_hash`
  resolves PALA-1's thirty-two-zero-byte "no predecessor" convention to
  `null`, the same choice `span_id` already makes for "no span," confirmed
  against `palimpsests.audit.pala.incremental`'s own GENESIS check rather
  than assumed. The record card shows both; `prev_hash` as a fact, not yet
  a link — there is nothing here yet to compare it against (waits on U10).
- The record card (C-06a): `GET /session/{id}/record/{seq}` was already
  there from C-01; this adds the client, the view-model (`api/record.ts`)
  and the UI to actually look one up. Resolves the three ambiguous-null
  pairs `RecordView` carries — an unnamed type versus F7's fixed sentence
  for one, a kind that does not exist versus one this build cannot name,
  and a body that is absent, opaque, cleartext or undecoded — rather than
  collapsing any of them. An interim "open record #" field stands in for
  the seq-jump button until C-09 exists.
- Repository skeleton and the design contract the code is written against:
  `README.md`, `ARCHITECTURE.md`, `DEVELOPMENT-PLAN.md` and the governance
  set (`CONTRIBUTING.md`, `GOVERNANCE.md`, `SECURITY.md`,
  `docs/REVIEW.md`).
- `docs/adr/0001-the-shell-renders-verifier-output.md` — every PALA-1 fact
  this application renders comes from a verifier call in the `palimpsests`
  package; nothing here parses, decodes, hashes or interprets container
  bytes.
- `docs/adr/0002-the-bearer-token-is-the-boundary.md` — the per-launch
  bearer token is the sidecar's trust boundary; the CORS allowlist narrows
  browser access and is never relied on as protection.
- `scripts/check_no_wire_parsing.sh` — ADR-0001 made mechanical. Scans
  Python, Rust and TypeScript for wire-parsing primitives outside the seam
  module, reports how many files it examined, and fails the build on a hit.
- CI workflow: three-OS matrix, an `inventory` job that gates each check on
  the component it examines, and a single `ci-complete` fan-in context for
  branch protection.
- `scripts/coverage_gate.py` — statement ≥ 90 and branch ≥ 80 enforced
  together, which `--cov-fail-under` cannot do.
- Sidecar (A-04): the `palimpsests` seam, a loopback-only FastAPI service,
  a per-launch bearer token gate, and `/health`.
- Frontend and desktop shell (A-02, A-03): Vite, React, strict TypeScript,
  a Tauri 2 shell with a real Content Security Policy, and design tokens
  that encode the Proved / Recorded / Not checked distinction.
- `REUSE.toml` and `LICENSES/Apache-2.0.txt`; `reuse lint` runs in CI.

### Changed

- Usability and accessibility (`docs/UX-REVIEW.md`). The page uses the
  window: a masthead with the actions in it, the three questions across,
  the list and the selected record side by side with the record kept in
  view, the artifacts after; "What is wired" folded into the footer. The
  selected record is marked (`aria-current`); `/`, `j` / `k`, `n` and `b`
  search, step, find the next warning and go back; **← back** returns to the
  record read before; the search syntax is on screen; the export range is
  checked as typed; a long open or check counts its seconds. WCAG 2.2 AA:
  "not checked" now meets contrast (5.2:1, was 3.7:1), answers and errors
  reach a screen reader through live regions, targets are at least 24 px,
  the bytes view works from the keyboard, the page reflows at 480 px, and
  no text is under 12 px. axe-core reports no violations (was 83).

- T7 — C-16(b), the canary against Palimpsests `main`, is closed unbuilt.
  The C-16 contract test, the pin's upper bound and C-18's rule — pin only
  after the suite runs green on the candidate — catch the same breakage at
  the bump; `DEVELOPMENT-PLAN.md` says when to reopen it.

- T4 — the report names the sidecar's version. `tool` in the report's
  header reads `palimpsests-auditor-sidecar <version>`, the version the
  sidecar reports about itself, so two reports of one file made by different
  builds say so. Reports from one build stay byte-identical, `checked_at`
  apart.

- T5, T16 — documents re-read against 0.14.1. `docs/UPSTREAM-QUEUE.md`
  records Palimpsests' answers: Q1 (#368 — exit code 1 stays, its name
  changes from `TAMPERED` to `VIOLATION` in 0.15), U4-followup (closed; a
  contract test holds the field map and the decoder together) and U9
  (closed; the vectors ship). `FUNCTIONALITY.md` §6 and `docs/API.md` state
  question one's rule as built in T1 — `chain_ok`, the container well
  formed, no body digest mismatches — and that the diagnosis only decides
  which panel carries its narrative. §20.1 names exit code 1 `VIOLATION`,
  and the agreement test calls it `EXIT_VIOLATION`.

- T6 — `docs/API.md` says, in its own section, that local paths stay
  local: `/verify`'s `manifest.path` is the full path on this machine and is
  for this screen. If it is ever written into a bundle or an export, it is
  reduced to its file name there, as report /2 (palimpsests 0.15) does.

- C-19 — on palimpsests 0.14.1 (pin `>=0.14.1,<0.15`). The package's HTML
  report is shown for an empty container too: 0.14.1 says there that nothing
  was checked (R7), so the withheld page and its sentence are gone. The JSON
  block's gloss for `empty_container` stays until report /2 (0.15).

- `DEVELOPMENT-PLAN.md` is the short plan now: governance, Track U status,
  phases, open items, risks R1–R8 and the definition of done, with every
  item id kept. The long one — each item's full account and the
  measurements behind it — had grown to 83 KB and was re-sent with every
  change; it stays whole in git (`git show adcfbdf:DEVELOPMENT-PLAN.md`).

- C-17(b) — a file with no records opens, and the package says what it is.
  A file that is not a container (`not_a_container`) gets the package's
  verdict, `violation`, its diagnosis card, and question one saying it is not
  a chain. An empty file read without an anchor is `empty_container`: the
  check passed because there was nothing to check, and the Report block shows
  that sentence in place of the general one for `partial`. Read against an
  anchor, the same empty file is `replaced_or_rolled_back`, verdict
  `violation` — a log was written and is not here; refusing to open it would
  have hidden exactly that. Before, Auditor refused all of these at open in a
  sentence of its own.

- C-17(a) — on palimpsests 0.14.0 (pin `>=0.14.0,<0.15`). The body filters
  — `kind:`, `source:`, `outcome:` and the quoted text search — read a
  record's fields in place through `record_fields_at()` instead of
  decoding the chain, and decode only the rows they return; a record's own
  hash is read one record at a time. At 1M records a `kind:` query is
  13.7 s / 376 MB and a text search 12.9 s / 376 MB, against 21.9 s /
  2.04 GB before. The body-digest walk is the package's `container_check()`
  on the session's own reader, so verifying against an anchor no longer
  opens the file a second time. Answers are unchanged: the old walk is
  kept as an oracle and held against the new path over 1,032 comparisons,
  the published ciphertext included.

- **Branch protection is enabled.** A repository ruleset on `main`, active
  from 17 August 2026, blocks direct pushes and force pushes, requires one
  approval from someone other than the author, requires `ci-complete` and an
  up-to-date branch, dismisses stale approvals, and has an empty bypass list
  so it applies to maintainers. `GOVERNANCE.md` records the measurement
  window; `CONTRIBUTING.md` and `docs/REVIEW.md` no longer describe a
  bootstrap exception.

### Fixed

- Panel 01 answered "the file is not whole" about a whole chain read against
  an anchor it had outrun (`unanchored_tail`) or one that named nothing in it
  (`replaced_or_rolled_back`). The package gives one diagnosis for all three
  questions, and these two are about question two. Question one is now
  answered from the facts — `chain_ok`, a well-formed container and no body
  digest mismatch, the rule `pala verify --json` calls `consistency.ok` — and
  a diagnosis only decides which panel carries its sentence. A pattern this
  build does not know is shown as unguided beside the facts' answer.
- Panel 02 answered "Complete" for a file with no records read against the
  empty chain's head (thirty-two zero bytes). It now says nothing was checked.
  "1 records sit beyond" reads "1 record sits beyond".

- Three overclaims of our own, found by D-03. The `record_violation` guidance
  said "the chain around it is intact", which the card cannot know — whether
  the chain holds is question one's answer; and the `span_unclosed` note said
  "the record of it is intact" in a lane shown whatever the verdict. Both now
  say only what is known. The line before a check read "Not verified yet";
  it reads "Not checked yet", L7's word everywhere else. And a path that
  cannot be read at all (a directory, no permission) was announced as "not a
  PALA-1 container" — a claim about bytes nobody read, and since C-17(b) the
  only case left behind that line; it now says the path could not be read
  as a file, with the operating system's reason.
- Tables keyed by a name the package supplies — diagnosis guidance, advisory
  wording, outcome notes, verdict sentences — were looked up by plain
  property access or `in`, so a name such as `constructor` would have read as
  a known one (an advisory code as recognised, an outcome with a function for
  its note). One own-keys lookup (`api/own.ts`) for all of them.
- The open dialog could freeze the application. `pick_chain_file` was a
  synchronous Tauri command — run on the main thread — calling the dialog
  plugin's blocking API, which the plugin documents as freezing the
  application on the main thread. It is now `#[tauri::command(async)]`, as is
  the new `save_artifact`. Found while building D-07, by reading the plugin
  and Tauri sources; CI does not open a window, so the live desktop check is
  where it is confirmed.
- `GOVERNANCE.md`, `CONTRIBUTING.md` and `docs/REVIEW.md` had each stated
  that `main` was protected and that every change required a non-author
  approval, while none of it was in force. They were corrected to describe
  the actual posture, and are corrected again here now that it is.
- The ADR-0001 scan was examining **zero** Rust and TypeScript files while
  reporting success: `\|` is a literal pipe in ERE, and pathspecs of the
  form `src/**/*.rs` do not match `src/peek.rs`. Rebuilt on `git ls-files`,
  and it now reports the file count so an empty set is visible.
- The sidecar's token refusal returned 500 rather than 401. An
  `HTTPException` raised inside middleware does not reach the application's
  exception handlers.

### Notes

- The verification features are not implemented. Phase 1 opens a chain and
  answers the three questions; nothing before that produces a verification
  result.
- Pull requests #1 through #5 and the fifteen bootstrap commits predate the
  ruleset and were merged without a second approver. Pull request #6 is the
  first to require, and receive, a non-author approval. No review-coverage
  figure is reported for the earlier period.
