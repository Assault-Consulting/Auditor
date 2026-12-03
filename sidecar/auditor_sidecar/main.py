# SPDX-FileCopyrightText: Assault Consulting
# SPDX-License-Identifier: Apache-2.0

"""Sidecar FastAPI entrypoint.

Serves on ``127.0.0.1:8771``. This process reads arbitrary file paths on
request, which makes it the most sensitive surface in the application, so two
things are true of it from the first commit rather than from a later hardening
pass:

* it binds loopback only — never ``0.0.0.0``;
* every route except the liveness probe requires a **per-launch bearer token**
  that the desktop shell generates and hands to the frontend over IPC. Without
  it, any other local process could ask this service to read any file the user
  can read.

``/health`` is deliberately exempt: the shell polls it to decide when the
sidecar is up, and a liveness probe that can fail for two different reasons is
a liveness probe that cannot be trusted. It discloses only versions.
"""

from __future__ import annotations

import json
import os
import secrets
import shutil
import sys
import tempfile
import threading
import uvicorn
from . import __version__
from .anchors import NO_ANCHOR, AnchorProfiles, ProfileNotFound
from .anchors import default_path as default_profiles_path
from .keychain import KeychainUnavailable
from .keychain import available as keychain_available
from .keychain import write as keychain_write
from .models import (
    AnchorProfile,
    AnchorStore,
    BootView,
    ChainSubject,
    ConsistencyCheckRequest,
    ConsistencyCheckView,
    ConsistencyProofView,
    HealthResponse,
    KeychainSeedRequest,
    KeychainStatus,
    NearestRecord,
    OriginState,
    RecordBytesView,
    RecordHealthView,
    RecordPage,
    RecordView,
    ReportResponse,
    SegmentSetRequest,
    SegmentSetView,
    SessionRequest,
    SessionResponse,
    SpanView,
    StatementCheckRequest,
    StatementCheckView,
    Timeline,
    VerificationResponse,
    WatchEvents,
    WatchRequest,
    WatchSnapshot,
    WatchStarted,
    WitnessCheckView,
    WitnessMark,
)
from .pala_seam import (
    LiveWatch,
    NotAChain,
    UnknownAnchorKind,
    check_segment_set,
    verifier_identity,
)
from .sessions import SessionNotFound, SessionStore, SubjectChanged
from .witness import FORMAT as WITNESS_FORMAT
from .witness import WitnessLog, WitnessRefused
from .witness import default_path as default_witness_path
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from pathlib import Path
from starlette.background import BackgroundTask

#: Not 8765. A fixed, distinctive default avoids colliding with another local
#: service on a developer machine, which would otherwise present as the shell
#: talking to something that is not this sidecar. The shell overrides it when
#: the port is taken.
DEFAULT_PORT = 8771

PORT_ENV = "AUDITOR_SIDECAR_PORT"
TOKEN_ENV = "AUDITOR_SIDECAR_TOKEN"

#: Origins the webview can legitimately present.
#:
#: CORS is NOT the security boundary here and must never be mistaken for one:
#: it is enforced by browsers, and any local process with curl ignores it
#: entirely. The boundary is the bearer token. What this list does is narrower
#: and still worth having — it stops an ordinary web page open in the user's
#: browser from probing the unauthenticated /health endpoint and learning that
#: this application is installed and which verifier it links against.
#:
#: Hence exact origins, no wildcard, and no credentials: the token travels in
#: an Authorization header, never in a cookie, so allow_credentials stays off.
#: See docs/adr/0002-the-bearer-token-is-the-boundary.md.
#: Files watched at once (F15). Each holds its verified records in memory.
MAX_WATCHES = 4

ALLOWED_ORIGINS = (
    "tauri://localhost",       # macOS and Linux webview
    "http://tauri.localhost",  # Windows webview
    "http://localhost:1420",   # vite dev server
    "http://127.0.0.1:1420",
)


def resolve_port() -> int:
    """The port to serve on, from the environment or the default."""
    # Stripped before the emptiness check, so an env var set to whitespace
    # behaves the same as one set to "" and the same as one never set. Three
    # spellings of "unset" that behave differently is a bug waiting for a
    # launcher script with a stray space in it.
    raw = os.environ.get(PORT_ENV, "").strip()
    if not raw:
        return DEFAULT_PORT
    try:
        port = int(raw)
    except ValueError:
        raise SystemExit(f"{PORT_ENV} is not a number: {raw!r}") from None
    if not 1 <= port <= 65535:
        raise SystemExit(f"{PORT_ENV} out of range: {port}")
    return port

#: Routes reachable without a token. Keep this list at exactly one entry
#: unless there is a reason of the same weight as the liveness argument above.
PUBLIC_PATHS = frozenset({"/health"})


def new_token() -> str:
    """Generate a per-launch session token. Used by the shell and by tests."""
    return secrets.token_urlsafe(32)


def build_app(
    token: str | None = None,
    witness_path: Path | None = None,
    profiles_path: Path | None = None,
) -> FastAPI:
    """Construct the application.

    A factory rather than a module-level singleton so tests can build an
    instance with a known token, and so the token is read once at construction
    instead of at import — an import-time read is untestable and silently
    fixes the value for the life of the process.
    """
    if token is None:
        token = os.environ.get(TOKEN_ENV) or None

    app = FastAPI(
        title="palimpsests-auditor-sidecar",
        version=__version__,
        docs_url="/docs",
    )
    app.state.token = token
    # One store per application instance, not a module global: tests build
    # several apps in one process, and a shared store would let one test's
    # open container appear in another's session list.
    app.state.sessions = SessionStore()
    app.state.anchors = AnchorProfiles(profiles_path or default_profiles_path())
    # E-05. The path is read here, once, like the token: the environment's
    # override in tests, else this OS's data directory.
    app.state.witness = WitnessLog(witness_path or default_witness_path())
    # F15. Live watches, by id; stopped with the app.
    app.state.watches = {}

    @app.middleware("http")
    async def require_token(request: Request, call_next):
        # Returned, not raised. An HTTPException raised inside middleware is
        # not seen by the application's exception handlers — it propagates and
        # surfaces as a 500, which would report an authentication refusal as a
        # server fault. The response is constructed here instead.
        expected = request.app.state.token
        if expected and request.url.path not in PUBLIC_PATHS:
            presented = request.headers.get("authorization", "")
            if not secrets.compare_digest(presented, f"Bearer {expected}"):
                return JSONResponse(
                    status_code=401,
                    content={"detail": "bad or missing session token"},
                )
        return await call_next(request)

    # Added AFTER the token middleware, and therefore running OUTSIDE it:
    # Starlette builds the stack in reverse order of registration. A CORS
    # preflight carries no Authorization header, so if the token check ran
    # first every preflight would be refused and every real request would
    # fail for a reason the browser reports as a CORS error rather than a
    # 401 — an hour of debugging the wrong layer.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(ALLOWED_ORIGINS),
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

    @app.get("/health", response_model=HealthResponse)
    def health() -> HealthResponse:
        """Liveness probe, and the identity triple the UI displays.

        The verifier version is reported because a verification result is only
        meaningful alongside the verifier that produced it.
        """
        identity = verifier_identity()
        return HealthResponse(
            status="ok",
            version=__version__,
            package=identity["package"],
            spec=identity["spec"],
            authenticated=request_token_required(app),
        )

    @app.post("/session", response_model=SessionResponse, status_code=201)
    def open_session(req: SessionRequest) -> SessionResponse:
        """Open a container and return what it is.

        Deliberately says nothing about whether the chain verifies. Identity
        and structure are established first, and separately: a reader of a
        report must be able to confirm they hold the same artifact the check
        ran against, whether or not that check passed.
        """
        try:
            session = app.state.sessions.open(Path(req.path))
        except NotAChain as exc:
            # 422, not 404 or 500. The path resolved; it cannot be read as a
            # file at all (a directory, no permission). A 404 would say the
            # file is missing and a 500 would say this service is broken —
            # both send the operator to the wrong place. A file with no
            # records is not this case: it opens, and the package names it
            # (C-17b).
            raise HTTPException(status_code=422, detail=str(exc)) from None

        return SessionResponse(
            session_id=session.session_id,
            subject=ChainSubject(**session.subject()),
            verifier=verifier_identity(),
        )

    @app.get("/session/{session_id}", response_model=SessionResponse)
    def get_session(session_id: str) -> SessionResponse:
        session = _session_or_404(app, session_id)
        session.assert_unchanged()
        return SessionResponse(
            session_id=session.session_id,
            subject=ChainSubject(**session.subject()),
            verifier=verifier_identity(),
        )

    @app.get("/anchors/profiles", response_model=list[AnchorProfile])
    def list_profiles() -> list[AnchorProfile]:
        """Every profile this sidecar knows, including the empty one."""
        return [
            AnchorProfile(name=name, sources=sources)
            for name, sources in sorted(app.state.anchors.all().items())
        ]

    @app.put("/anchors/profiles/{name}", response_model=AnchorProfile)
    def put_profile(name: str, profile: AnchorProfile) -> AnchorProfile:
        """Define or replace a profile.

        The body's `name` is ignored in favour of the path, so a profile
        cannot be defined under one name and answer to another.
        """
        specs = [s.model_dump(exclude_none=True) for s in profile.sources]
        try:
            app.state.anchors.put(name, specs)
        except ValueError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from None
        return AnchorProfile(name=name, sources=profile.sources)

    @app.delete("/anchors/profiles/{name}", status_code=204)
    def delete_profile(name: str) -> None:
        try:
            app.state.anchors.delete(name)
        except ValueError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from None
        except ProfileNotFound:
            raise HTTPException(status_code=404, detail="no such profile") from None

    @app.get("/anchors/store", response_model=AnchorStore)
    def anchor_store() -> AnchorStore:
        """Where profiles are kept, and why they cannot be changed if they cannot.

        Asked by the window's profile editor, so a file that could not be
        read is said once, with its path, rather than as a refusal on every
        save.
        """
        store = app.state.anchors
        return AnchorStore(path=str(store.path) if store.path else None, problem=store.problem)

    @app.get("/anchors/keychain", response_model=KeychainStatus)
    def keychain_status() -> KeychainStatus:
        """Whether this machine can keep an anchor at all.

        Asked before the operator configures a keychain profile, so the UI
        can say "this machine has nowhere to keep one" rather than letting
        them configure a source that will report absent forever.
        """
        if keychain_available():
            return KeychainStatus(
                available=True, detail="a secret store is available on this machine"
            )
        return KeychainStatus(
            available=False,
            detail=(
                "no usable secret store: install the keyring extra, or use a "
                "file or manual anchor on this machine"
            ),
        )

    @app.put("/anchors/keychain", status_code=204)
    def seed_keychain(req: KeychainSeedRequest) -> None:
        """Store a head in the secret store.

        This writes, and the read-only rule still holds: the target is
        Auditor's own anchor store, never an audited container. The rule is
        about not touching evidence, not about never writing a byte.

        It exists so an operator can seed an anchor from the application
        rather than from a shell one-liner they have to get exactly right —
        and a head seeded with a typo persists, so getting it right matters
        more here than anywhere else.
        """
        try:
            keychain_write(req.account, req.head)
        except KeychainUnavailable as exc:
            # 503, not 500: the service is fine, the machine has nowhere to
            # put this. The operator can act on that; a 500 would send them
            # to our logs.
            raise HTTPException(status_code=503, detail=str(exc)) from None

    @app.get("/session/{session_id}/boots", response_model=list[BootView])
    def session_boots(session_id: str) -> list[BootView]:
        """The boots in this container, with their statistics.

        Browsing is separate from verifying, and answers no question about
        soundness. A chain that fails verification is still browsed — half
        the job is inspecting evidence that did not pass.
        """
        session = _session_or_404(app, session_id)
        _assert_still_the_subject(session)
        return [BootView(**boot) for boot in session.boots()]

    @app.get("/session/{session_id}/spans", response_model=list[SpanView])
    def session_spans(session_id: str) -> list[SpanView]:
        """The spans in this container, including the ones never closed."""
        session = _session_or_404(app, session_id)
        _assert_still_the_subject(session)
        return [SpanView(**span) for span in session.spans()]

    @app.get("/session/{session_id}/records", response_model=RecordPage)
    def session_records(
        session_id: str,
        offset: int = Query(
            default=0,
            ge=0,
            description="First sequence number to include.",
        ),
        limit: int = Query(
            default=200,
            ge=1,
            le=1000,
            description=(
                "Most records to return. Bounded at 1000 because the caller "
                "choosing the page size must not be able to ask for a "
                "response the sidecar cannot build."
            ),
        ),
        record_type: int | None = Query(
            default=None,
            description=(
                "Keep only records of this raw type. Filtering by a type "
                "that appears nowhere yields an empty window rather than an "
                "error — that is the truthful answer to the question asked."
            ),
        ),
        boot_id: str | None = Query(
            default=None, description="Keep only records from this boot."
        ),
        span_id: str | None = Query(
            default=None, description="Keep only records carrying this span."
        ),
        type_name: str | None = Query(
            default=None,
            description=(
                "Keep only records whose type the package names this, e.g. "
                "'SAFETY'. Matched against the name the package resolves, "
                "exactly — no name-to-number table exists on this side."
            ),
        ),
        kind_name: str | None = Query(
            default=None,
            description=(
                "Keep only records whose kind the package names this, e.g. "
                "'INCIDENT_CANDIDATE'. A kind this build cannot name is never "
                "matched by a name."
            ),
        ),
        tier: str | None = Query(
            default=None,
            description=(
                "Keep only records whose assurance tier the package names "
                "this: 'A', 'B' or 'B+'. There is no 'C' — tier C is asserted "
                "post-hoc by a witness record, never by a header."
            ),
        ),
        source_name: str | None = Query(
            default=None,
            description=(
                "Keep only tool calls and results whose evidence mark the "
                "package names this: 'reported-by-client', "
                "'parsed-from-wire' or (profile r7) 'derived-from-telemetry'. "
                "No other record carries the mark, so "
                "none matches."
            ),
        ),
        outcome_name: str | None = Query(
            default=None,
            description=(
                "Keep only tool results whose outcome the package names "
                "this: 'ok', 'error', 'timeout', 'cancelled' or "
                "'unobserved'. No other record carries an outcome, so none "
                "matches. 'ok' is a return, not a confirmed effect."
            ),
        ),
        record_hash: str | None = Query(
            default=None,
            description=(
                "Keep only the record whose own hash is this (hex, exact). "
                "How the anchor button finds the record a verified anchor "
                "names; a head that names nothing here is an empty answer."
            ),
        ),
        wall_from_ns: int | None = Query(
            default=None,
            description=(
                "Keep only records whose writer's clock reads at or after "
                "this instant. A RECORDED bound: it filters on the writer's "
                "claim, not on proved order."
            ),
        ),
        wall_to_ns: int | None = Query(
            default=None,
            description=(
                "Keep only records whose writer's clock reads before this "
                "instant (exclusive)."
            ),
        ),
        text: str | None = Query(
            default=None,
            min_length=1,
            max_length=200,
            description=(
                "Keep only records whose detail contains this text: a "
                "literal substring, case-insensitive, no pattern language. "
                "Records with an encrypted body cannot be searched and are "
                "counted in `unsearched`, never silently left out."
            ),
        ),
    ) -> RecordPage:
        """A window onto the records, as structure rather than content.

        `total` counts the records that matched the filters, not the records
        in the file. A total that counted everything would print "3 of 40000"
        above three rows that are the only three there are.
        """
        session = _session_or_404(app, session_id)
        _assert_still_the_subject(session)
        return RecordPage(
            **session.records(
                offset=offset,
                limit=limit,
                record_type=record_type,
                boot_id=boot_id,
                span_id=span_id,
                type_name=type_name,
                kind_name=kind_name,
                tier=tier,
                source_name=source_name,
                outcome_name=outcome_name,
                record_hash=record_hash,
                wall_from_ns=wall_from_ns,
                wall_to_ns=wall_to_ns,
                text=text,
            )
        )

    @app.get("/session/{session_id}/nearest", response_model=NearestRecord)
    def session_nearest(
        session_id: str,
        wall_ns: int = Query(
            description=(
                "The instant to look near, in nanoseconds since the epoch, "
                "UTC. Required: there is no default instant a caller could "
                "have meant."
            ),
        ),
    ) -> NearestRecord:
        """The record nearest an instant by the writer's clock (C-09c).

        Always answered with the qualifiers attached — `basis`,
        `time_trust`, `wall_follows_seq`, `boot_clock_stepped`,
        `equally_near` — because the answer is a statement about a
        Recorded clock and must not travel without saying so.
        """
        session = _session_or_404(app, session_id)
        _assert_still_the_subject(session)
        found = session.nearest(wall_ns)
        if found is None:
            # A file with no records — empty, or one the package calls
            # not_a_container — opens (C-17b), and has no record to be
            # nearest to.
            raise HTTPException(status_code=404, detail="this container holds no records")
        return NearestRecord(**found)

    @app.get("/session/{session_id}/safety", response_model=RecordPage)
    def session_safety(session_id: str) -> RecordPage:
        """Every SAFETY record — F8's first-class list, not a filter.

        No caller-adjustable `limit`, unlike `/records`. This answer is
        cached for the life of the session the same way boots and spans
        are — one question, one answer — and a caller-visible limit would
        have needed a cache keyed by it, the exact class of bug the
        `Session` docstring documents avoiding elsewhere: a second caller
        asking with a different limit would silently receive the first
        caller's cached answer at the first caller's limit.

        `ChainHandle.safety` still bounds the response internally, purely
        defensively, at a size no caller chooses.

        The same `RecordPage` shape `/records` returns, reused rather than
        given one of its own: `total` counts every SAFETY record that
        exists, which can exceed the internal cap on an unusually large
        chain, and `has_more` says so rather than leaving it to be
        inferred from a length that matches the cap by coincidence.

        Detail text and its recurrence count are on in full (C-07b,
        U12). So is the oversight loop (C-07c): which ack acknowledged
        a candidate, the candidate an ack verifiably acknowledges, the
        ack's operator and disposition, and — within one boot only — the
        latency between them by the writer's clock.
        """
        session = _session_or_404(app, session_id)
        _assert_still_the_subject(session)
        return RecordPage(**session.safety())

    @app.get("/session/{session_id}/record/{seq}", response_model=RecordView)
    def session_record(session_id: str, seq: int) -> RecordView:
        """One record by sequence number.

        404 when the file holds no such record. A segment covering records
        400–900 legitimately has no record 12, and saying so is different
        from saying the session is unknown — which the caller can tell apart
        because that 404 names the session instead.
        """
        session = _session_or_404(app, session_id)
        _assert_still_the_subject(session)
        record = session.record(seq)
        if record is None:
            raise HTTPException(
                status_code=404, detail=f"this container holds no record {seq}"
            )
        return RecordView(**record)

    @app.get("/session/{session_id}/record-health", response_model=RecordHealthView)
    def session_record_health(session_id: str) -> RecordHealthView:
        """Record health (E-03, F12): clock steps, boot and anchor cadence,
        spans, the gaps between boots, SAFETY by kind and boot, recurring
        details. The package's detection, counted here; advisory."""
        session = _session_or_404(app, session_id)
        _assert_still_the_subject(session)
        return RecordHealthView(**session.record_health())

    @app.get("/session/{session_id}/record/{seq}/bytes", response_model=RecordBytesView)
    def session_record_bytes(session_id: str, seq: int) -> RecordBytesView:
        """One record's bytes as the file holds them, and where the package
        says each field and TLV sits (C-06d).

        404 when the file holds no such record, as for `/record/{seq}`.
        """
        session = _session_or_404(app, session_id)
        _assert_still_the_subject(session)
        view = session.record_bytes(seq)
        if view is None:
            raise HTTPException(
                status_code=404, detail=f"this container holds no record {seq}"
            )
        return RecordBytesView(**view)

    @app.get("/session/{session_id}/origin", response_model=OriginState)
    def session_origin(
        session_id: str,
        seq: int = Query(
            description=(
                "The record to ask about. Required rather than defaulted: "
                "origin changes along a chain, so an unasked-for default "
                "would answer a different question than the caller meant."
            ),
        ),
    ) -> OriginState:
        """What was running when a record was written — three states.

        **`state` carries the distinction a bare null could not.**
        `origin_at()` alone returns null for two different facts:
        nothing has been declared yet ("not_stated"), and something was
        declared and then explicitly ended by a MODEL_UNLOAD
        ("unloaded") — both left its running state at null before U11
        (released 0.11.0) added `unloaded_at()` to tell them apart. A UI
        must render each as its own sentence, never as one empty card
        that reads as "nothing was running" regardless of which is true.

        Always 200. The question is always answered; `state` says which
        answer it is, `origin` carries the declared fields only when
        `state` is `"active"`.
        """
        session = _session_or_404(app, session_id)
        _assert_still_the_subject(session)
        return OriginState(**session.origin(seq))

    @app.get("/session/{session_id}/timeline", response_model=Timeline)
    def session_timeline(
        session_id: str,
        axis: str = Query(
            default="seq",
            description=(
                "'seq' for proved order, 'wall' for the writer's clock. "
                "Defaults to seq because that is the axis the chain "
                "establishes; wall time is a claim and is opt-in (L3)."
            ),
        ),
        buckets: int = Query(
            default=120,
            ge=1,
            le=2000,
            description=(
                "How many intervals to divide the range into. Bounded for "
                "the same reason the record page is: the caller choosing the "
                "resolution must not be able to ask for a response the "
                "sidecar cannot build."
            ),
        ),
        align: str | None = Query(
            default=None,
            description=(
                "Omit for uniform buckets. 'day' makes each bucket one UTC "
                "calendar day, which is what a date rail needs: a uniform "
                "bucket of roughly a day straddles midnight, so a record "
                "just after it would be labelled with the previous date. "
                "Needs axis='wall' — sequence numbers have no calendar."
            ),
        ),
    ) -> Timeline:
        """Record density along one axis, with the boot breaks beside it."""
        session = _session_or_404(app, session_id)
        _assert_still_the_subject(session)
        try:
            return Timeline(
                **session.timeline(axis=axis, buckets=buckets, align=align)
            )
        except ValueError as exc:
            # 422 for all three of the seam's refusals — an unknown axis, an
            # unknown alignment, and a bucket count too small for the span —
            # because each of them has the same alternative and it is worse.
            # Substituting a default would answer a different question than
            # the caller asked and return it labelled as theirs: uniform
            # buckets marked as calendar days, or a rail silently missing its
            # last stretch, which looks exactly like a chain that ended early.
            raise HTTPException(status_code=422, detail=str(exc)) from None

    @app.get("/session/{session_id}/verify", response_model=VerificationResponse)
    def verify_session(
        session_id: str,
        profile: str = Query(
            default=NO_ANCHOR,
            description=(
                "Anchor profile to check completeness against. The default "
                "asks question one only and leaves question two not checked."
            ),
        ),
    ) -> VerificationResponse:
        """The verifier's answer about this session's container.

        Re-checks the file digest first. A verdict about bytes that have since
        changed is worse than no verdict, because it looks like one.

        Note what this endpoint does NOT return: a single "valid" field. The
        three questions have three separate answers, one of which can be "not
        asked", and collapsing them here would be the shell deciding what a
        verdict means — which is the one thing ADR-0001 exists to prevent.
        """
        session = _session_or_404(app, session_id)
        _assert_still_the_subject(session)

        try:
            sources = app.state.anchors.get(profile)
        except ProfileNotFound:
            # 404 on the profile, not a fallback to no anchor. Falling back
            # would answer a question the caller did not ask and label it as
            # theirs — and "not checked" looks identical whether it was
            # requested or substituted.
            raise HTTPException(
                status_code=404, detail=f"no anchor profile named {profile!r}"
            ) from None

        fresh = profile not in session.verifications
        try:
            result = session.verify(profile, sources)
        except UnknownAnchorKind as exc:
            raise HTTPException(
                status_code=422, detail=f"unknown anchor source kind: {exc}"
            ) from None
        if fresh:
            # One entry per check, and a check is computed once per session
            # and profile; asking again shows the same answer and the same
            # entry. A log that cannot be written does not hide the verdict —
            # the verdict is the package's — but the response says so.
            try:
                entry = app.state.witness.append(
                    {**session.witness_fields(profile), "verifier": verifier_identity(),
                     "tool": f"palimpsests-auditor-sidecar {__version__}"}
                )
                session.witnessed[profile] = {"n": entry["n"], "hash": entry["hash"], "error": None}
            except (WitnessRefused, OSError) as exc:
                session.witnessed[profile] = {"n": None, "hash": None, "error": str(exc)}

        return VerificationResponse(
            session_id=session.session_id,
            subject_sha256=session.sha256,
            verifier=verifier_identity(),
            witness=WitnessMark(**session.witnessed[profile]),
            **result,
        )

    @app.post("/segment-set", response_model=SegmentSetView)
    def segment_set(request: SegmentSetRequest) -> SegmentSetView:
        """A segmented chain, verified as a set (§22.1, U18).

        Stateless: the manifest and every segment are read for this answer
        and nothing is kept, so asking again reads the files as they are
        now. A segment is browsed by opening it as its own session.

        422 when the file is not a `pala-segments/1` manifest or cannot be
        read, with the reason; everything else — absent, altered or
        mismatched segments — is an answer.
        """
        path = Path(request.path)
        try:
            view = check_segment_set(path)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=f"not a segment set: {exc}") from None
        except OSError as exc:
            raise HTTPException(
                status_code=422, detail=f"the manifest could not be read: {exc.strerror or exc}"
            ) from None
        return SegmentSetView(**view)

    @app.get("/witness", response_model=WitnessCheckView)
    def witness_log(
        limit: int = Query(default=20, ge=0, le=200, description="Entries to show, newest last."),
    ) -> WitnessCheckView:
        """The local witness log: whether it links, and its last entries (E-05).

        The check walks the whole log, every time it is asked; nothing is
        remembered between calls, because the file is the user's and can
        change between them.
        """
        log = app.state.witness
        c = log.check()
        return WitnessCheckView(
            path=str(log.path),
            format=WITNESS_FORMAT,
            entries=c.entries,
            head=c.head,
            broken_at=c.broken_at,
            reason=c.reason,
            tail=log.tail(limit),
        )

    @app.get("/session/{session_id}/report", response_model=ReportResponse)
    def report_session(
        session_id: str,
        profile: str = Query(
            default=NO_ANCHOR,
            description=(
                "Anchor profile the report's check is made against, as for "
                "/verify. The default leaves completeness not checked, and "
                "the report's verdict says so ('partial', or 'empty' for a "
                "file with no records)."
            ),
        ),
        health: bool = Query(
            default=False,
            description=(
                "Ask the package for the report's `health` section (E-04, "
                "palimpsests 0.15): boots, the widest gap between anchors, "
                "wall-clock steps and drift, open spans — advisory, read by no "
                "verdict. Without it the key is null: not asked for, never "
                "'healthy'."
            ),
        ),
    ) -> ReportResponse:
        """The package's verification report for this session (D-01).

        Built by `build_report`, never here; built once per profile, because
        a second build would carry a second `checked_at` — a different
        attestation of the same check. The same refusals as /verify: 409 if
        the file changed, 404 for an unknown profile, 422 for an anchor kind
        this build does not implement.
        """
        session = _session_or_404(app, session_id)
        _assert_still_the_subject(session)
        try:
            sources = app.state.anchors.get(profile)
        except ProfileNotFound:
            raise HTTPException(
                status_code=404, detail=f"no anchor profile named {profile!r}"
            ) from None
        try:
            built = session.report(profile, sources, health=health)
        except UnknownAnchorKind as exc:
            raise HTTPException(
                status_code=422, detail=f"unknown anchor source kind: {exc}"
            ) from None
        return ReportResponse(
            session_id=session.session_id,
            subject_sha256=session.sha256,
            format=built["report"]["format"],
            verdict=built["report"]["verdict"],
            report=built["report"],
            json_text=built["json"],
            html_text=built["html"],
        )

    @app.get(
        "/session/{session_id}/export",
        response_class=StreamingResponse,
        responses={
            200: {
                "content": {"application/x-ndjson": {}},
                "description": (
                    "`pala-jsonl/1`: one line per record, then one summary "
                    "line. Derived, never authoritative."
                ),
            }
        },
    )
    def export_session(
        session_id: str,
        from_seq: int | None = Query(
            default=None,
            ge=0,
            description=(
                "First seq to export, inclusive. The summary line still "
                "describes the whole container."
            ),
        ),
        to_seq: int | None = Query(
            default=None,
            ge=0,
            description="Last seq to export, inclusive.",
        ),
    ) -> StreamingResponse:
        """The package's record export for this session, streamed (D-06).

        `export_jsonl` writes it (channel 2 since 0.14.1); this route only
        carries the lines out as they are written, so a 1M-record chain is
        never held whole in memory. The desktop shell reads this stream
        straight into the file the user chose — the webview never holds it.

        The export reads no anchor, and its summary says so
        (`completeness_checked: false`): `consistent: true` is about the
        records present, never about records missing from the end.

        409 if the file changed since the session opened; 422 for a range
        whose start is after its end — an empty range would be an answer to
        a question nobody meant to ask.
        """
        session = _session_or_404(app, session_id)
        _assert_still_the_subject(session)
        if from_seq is not None and to_seq is not None and from_seq > to_seq:
            raise HTTPException(
                status_code=422,
                detail=f"the range starts at {from_seq}, after its end at {to_seq}",
            )
        return StreamingResponse(
            session.export(from_seq, to_seq), media_type="application/x-ndjson"
        )

    @app.get(
        "/session/{session_id}/bundle",
        response_class=FileResponse,
        responses={
            200: {
                "content": {"application/x-tar": {}},
                "description": (
                    "`pala-bundle/1`, as the package assembled it. What the "
                    "package said about it travels in `X-Bundle-*` headers: "
                    "Records, Proven, Head, Chain-Ok, Consistent, From-Seq, "
                    "To-Seq. Content-Length is the tar's size, so a transfer "
                    "cut short is detectable."
                ),
            }
        },
    )
    def bundle_session(
        session_id: str,
        from_seq: int | None = Query(default=None, ge=0, description="First seq, inclusive."),
        to_seq: int | None = Query(default=None, ge=0, description="Last seq, inclusive."),
        profile: str = Query(
            default=NO_ANCHOR,
            description="Anchor profile whose head the bundle carries, as for /verify.",
        ),
    ) -> FileResponse:
        """An evidence bundle for a selection of this session's records (E-01).

        `assemble_bundle` (channel 4) writes the tar into a directory of the
        sidecar's own; it is sent, then removed. The desktop shell streams it
        into the file the user chose, as it does the export — the webview
        never holds it.

        **Bounded.** A bundle carries each record and its proof path, so it
        outgrows its source (R12): at most 100,000 records per bundle; 422
        for more, for a range outside the chain or backwards, and for a file
        with no records. 409 if the file changed, 404 for an unknown profile.
        """
        session = _session_or_404(app, session_id)
        _assert_still_the_subject(session)
        try:
            sources = app.state.anchors.get(profile)
        except ProfileNotFound:
            raise HTTPException(
                status_code=404, detail=f"no anchor profile named {profile!r}"
            ) from None
        workdir = Path(tempfile.mkdtemp(prefix="auditor-bundle-"))
        out = workdir / "bundle.tar"
        try:
            result = session.chain.bundle(out, from_seq, to_seq, sources)
        except ValueError as exc:
            shutil.rmtree(workdir, ignore_errors=True)
            raise HTTPException(status_code=422, detail=str(exc)) from None
        except UnknownAnchorKind as exc:
            shutil.rmtree(workdir, ignore_errors=True)
            raise HTTPException(
                status_code=422, detail=f"unknown anchor source kind: {exc}"
            ) from None
        except BaseException:
            shutil.rmtree(workdir, ignore_errors=True)
            raise
        headers = {
            "X-Bundle-Format": str(result["format"]),
            "X-Bundle-Records": str(result["records"]),
            "X-Bundle-Proven": str(result["proven"]),
            "X-Bundle-Head": str(result["head"]),
            "X-Bundle-Chain-Ok": "true" if result["chain_ok"] else "false",
            "X-Bundle-Consistent": "true" if result["consistent"] else "false",
            "X-Bundle-From-Seq": str(result["from_seq"]),
            "X-Bundle-To-Seq": str(result["to_seq"]),
        }
        return FileResponse(
            out,
            media_type="application/x-tar",
            headers=headers,
            background=BackgroundTask(shutil.rmtree, workdir, ignore_errors=True),
        )

    @app.get("/session/{session_id}/consistency", response_model=ConsistencyProofView)
    def consistency_session(
        session_id: str,
        first: int = Query(ge=1, description="Records in the prefix: a count, not a seq."),
        second: int | None = Query(
            default=None, ge=1, description="Records in the longer chain; default: all present."
        ),
    ) -> ConsistencyProofView:
        """A prefix-consistency proof between two counts of this chain (E-07).

        The package's `consistency_proof` (channel 3): the first `first`
        records are a prefix of the first `second`, over the derived §4.3
        root of record hashes. Derived and unsigned: it proves two roots are
        consistent, never where a root came from. 422 for counts outside
        1 ≤ first ≤ second ≤ records; 409 if the file changed.
        """
        session = _session_or_404(app, session_id)
        _assert_still_the_subject(session)
        try:
            body = session.chain.consistency(first, second)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from None
        return ConsistencyProofView(**body)

    @app.post("/session/{session_id}/consistency/check", response_model=ConsistencyCheckView)
    def consistency_check(
        session_id: str, body: ConsistencyCheckRequest
    ) -> ConsistencyCheckView:
        """A proof someone holds, checked against this chain (E-07).

        The document is read from `path` — a file the desktop shell's dialog
        chose — and checked three ways, kept apart: whether its path connects
        its two roots, and whether this chain's own roots at its two counts
        are the roots it names. 422 when the file cannot be read or is not a
        `pala-consistency-proof/1`.
        """
        session = _session_or_404(app, session_id)
        _assert_still_the_subject(session)
        try:
            raw = Path(body.path).read_bytes()[: (1 << 20) + 1]
        except OSError as exc:
            raise HTTPException(
                status_code=422, detail=f"the proof could not be read: {exc.strerror or exc}"
            ) from None
        if len(raw) > 1 << 20:
            raise HTTPException(status_code=422, detail="not a consistency proof: over 1 MiB")
        try:
            doc = json.loads(raw)
            checked = session.chain.check_consistency(doc)
        except ValueError as exc:
            raise HTTPException(
                status_code=422, detail=f"not a consistency proof: {exc}"
            ) from None
        return ConsistencyCheckView(**checked)

    @app.post("/session/{session_id}/scitt/check", response_model=StatementCheckView)
    def scitt_check(session_id: str, body: StatementCheckRequest) -> StatementCheckView:
        """A SCITT Signed Statement about this chain, checked (E-06).

        The statement and the issuer's public key are read from the two
        files the desktop shell's dialogs chose, and handed to the package's
        `verify_statement` (channel 8) with this chain's head at the
        statement's `last_seq` and this session's reader. A statement the
        package refuses is an answer — `accepted` false, with its code and
        sentence — not an error. 422 when a file cannot be read, is too
        large to be one, or the key is not a public key; 409 if the chain
        changed.

        Displayed, never minted: Auditor signs and registers nothing. And it
        does not check receipts — that is the transparency service's protocol.
        """
        session = _session_or_404(app, session_id)
        _assert_still_the_subject(session)
        blobs: list[bytes] = []
        for what, path in (("statement", body.statement_path), ("key", body.key_path)):
            try:
                raw = Path(path).read_bytes()[: (1 << 20) + 1]
            except OSError as exc:
                raise HTTPException(
                    status_code=422, detail=f"the {what} could not be read: {exc.strerror or exc}"
                ) from None
            if len(raw) > 1 << 20:
                raise HTTPException(status_code=422, detail=f"the {what} is over 1 MiB")
            blobs.append(raw)
        try:
            checked = session.chain.check_statement(blobs[0], blobs[1])
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from None
        return StatementCheckView(**checked)

    # --- watch mode (F15) -------------------------------------------------

    @app.post("/watch", response_model=WatchStarted, status_code=201)
    def start_watch(body: WatchRequest) -> WatchStarted:
        """Watch a file as it is written (F15), through the package's
        `TailingReader` (channel 9, provisional in 0.15).

        Not a session: a session is pinned to the bytes it opened, and a
        watched file grows. The watch reports what happens at the tail and
        answers the batch questions over what it has verified, on request.
        At most `MAX_WATCHES` at once; 422 for a path that is not a file,
        404 for an unknown profile.
        """
        watches: dict[str, LiveWatch] = app.state.watches
        path = Path(body.path)
        if not path.is_file():
            raise HTTPException(status_code=422, detail=f"not a file: {body.path}")
        live = [w for w in watches.values() if w.state_locked()["state"] == "watching"]
        if len(live) >= MAX_WATCHES:
            raise HTTPException(
                status_code=422,
                detail=f"{MAX_WATCHES} files are already being watched; stop one first",
            )
        try:
            sources = app.state.anchors.get(body.profile)
        except ProfileNotFound:
            raise HTTPException(
                status_code=404, detail=f"no anchor profile named {body.profile!r}"
            ) from None
        try:
            watch = LiveWatch(path, sources, poll_interval=body.poll_interval)
        except UnknownAnchorKind as exc:
            raise HTTPException(
                status_code=422, detail=f"unknown anchor source kind: {exc}"
            ) from None
        watch_id = secrets.token_urlsafe(12)
        watches[watch_id] = watch
        return WatchStarted(watch_id=watch_id, path=str(path), profile=body.profile)

    def _watch_or_404(watch_id: str) -> LiveWatch:
        watch = app.state.watches.get(watch_id)
        if watch is None:
            raise HTTPException(status_code=404, detail="no such watch")
        return watch

    @app.get("/watch/{watch_id}/events", response_model=WatchEvents)
    def watch_events(
        watch_id: str,
        after: int = Query(default=0, ge=0, description="The cursor: events numbered from here."),
        wait: float = Query(
            default=0.0, ge=0.0, le=25.0, description="Seconds to wait for one when there is none."
        ),
    ) -> WatchEvents:
        """What happened at the tail since `after`, and the watch's state.

        Long-polled: with nothing new and the watch live, the answer waits up
        to `wait` seconds. Only the latest events are kept; `dropped` says how
        many a reader that fell behind did not see.
        """
        return WatchEvents(**_watch_or_404(watch_id).events_after(after, wait))

    @app.get("/watch/{watch_id}/snapshot", response_model=WatchSnapshot)
    def watch_snapshot(watch_id: str) -> WatchSnapshot:
        """The batch verification over the records verified so far.

        `TailingReader.snapshot()` — the package's batch path, so live and
        after the fact agree. It re-verifies every record held on each call
        (R17), so it is asked for, not polled. Only what that verification
        holds is returned: no container walk and no `is_consistent()` — a
        torn tail still being written is `pending`, not a finding. For those,
        stop and open the file.
        """
        return WatchSnapshot(**_watch_or_404(watch_id).snapshot())

    @app.delete("/watch/{watch_id}", status_code=204)
    def stop_watch(watch_id: str) -> None:
        """Stop watching and forget the watch. The file is never touched."""
        watch = _watch_or_404(watch_id)
        watch.stop()
        del app.state.watches[watch_id]

    @app.delete("/session/{session_id}", status_code=204)
    def close_session(session_id: str) -> None:
        try:
            app.state.sessions.close(session_id)
        except SessionNotFound:
            raise HTTPException(status_code=404, detail="no such session") from None

    return app


def _assert_still_the_subject(session) -> None:
    """409 when the file moved under an open session.

    Not 200-with-a-warning. The session's subject and the file on disk are no
    longer the same artifact, so there is no honest answer to give — only a
    refusal that names the reason. A verdict about bytes that have since
    changed is worse than none, because it looks like one.

    Browsing needs this as much as verifying does, which is why it is one
    function rather than a check copied into each route: a record list read
    from a file that has since changed describes bytes nobody is holding any
    more, and looks exactly like one that does not.
    """
    try:
        session.assert_unchanged()
    except SubjectChanged as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from None


def _session_or_404(app: FastAPI, session_id: str):
    try:
        return app.state.sessions.get(session_id)
    except SessionNotFound:
        raise HTTPException(status_code=404, detail="no such session") from None


def request_token_required(app: FastAPI) -> bool:
    """Whether this instance is enforcing the token gate."""
    return bool(app.state.token)


app = build_app()


#: Set by the desktop shell: stdin is a pipe whose other end the shell holds
#: open for as long as it lives (src-tauri/src/sidecar.rs).
LIFELINE_ENV = "AUDITOR_SIDECAR_LIFELINE"


def _watch_lifeline() -> None:
    """Exit when the shell that started this process is gone.

    The shell never writes to the pipe, so the read below returns only at
    end-of-file. That happens when the shell's end closes, however the shell
    ended. A crashed or killed window must not leave this service on its
    port, or the next start finds the port taken. Started only when the
    shell asks (`LIFELINE_ENV`); a sidecar started by hand keeps running.
    """
    try:
        sys.stdin.buffer.read()
    except (OSError, ValueError, AttributeError):
        pass
    os._exit(0)


def run() -> None:
    """Entrypoint for ``python -m auditor_sidecar.main`` and the bundled binary."""
    if os.environ.get(LIFELINE_ENV) == "1":
        threading.Thread(target=_watch_lifeline, name="lifeline", daemon=True).start()
    if not app.state.token:
        print(
            f"WARNING: {TOKEN_ENV} is unset — the session token gate is DISABLED. "
            "This is a development affordance, not a supported configuration: "
            "any local process can ask this service to read any file you can read."
        )
    uvicorn.run(app, host="127.0.0.1", port=resolve_port(), log_level="info")


if __name__ == "__main__":
    run()
