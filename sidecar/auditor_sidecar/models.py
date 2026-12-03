# SPDX-FileCopyrightText: Assault Consulting
# SPDX-License-Identifier: Apache-2.0

"""Response models.

Every endpoint declares one. That is not ceremony: the OpenAPI schema is
generated from these classes, and the frontend's TypeScript types are
generated from that schema, so an endpoint returning a bare ``dict`` produces
an untyped hole on the other side of the bridge — exactly where a missing
field would be least visible.

Field descriptions live here too, because they become the documentation the
generated client carries.
"""

from __future__ import annotations

from pydantic import BaseModel, Field, field_validator, model_validator
from typing import Any, Literal


class HealthResponse(BaseModel):
    """Liveness, and the identity of the verifier behind this service.

    The verifier identity is part of the liveness answer rather than a
    separate endpoint because a verification result is only meaningful
    alongside the verifier that produced it. A shell that knows the service is
    up but not what it is linked against knows less than it needs.
    """

    status: str = Field(description="'ok' when the service is serving.")
    version: str = Field(description="Version of this sidecar.")
    package: str = Field(
        description="The verifier package and version, e.g. 'palimpsests 0.8.0'."
    )
    spec: str = Field(
        description="The wire format the linked verifier implements, "
        "e.g. 'PALA-1 format_version 1'."
    )
    authenticated: bool = Field(
        description=(
            "Whether the session token gate is enforced. False means the "
            "sidecar was started without a token and any local process can "
            "reach it — a development affordance, never a supported "
            "configuration."
        )
    )


class NamedValue(BaseModel):
    """A header enum value, with the package's name for it.

    Both halves travel. The name is what a person reads; the number is what
    survives a name table changing and what can be checked against the
    specification. `name` is null when this verifier build has no name for
    the value — which is a real answer, and better than a label invented to
    fill the gap.
    """

    value: int = Field(description="The raw header value.")
    name: str | None = Field(
        description="The package's name, or null if this build does not know it."
    )


class ChainSubject(BaseModel):
    """What the container *is*, stated before any verdict about it.

    Separate from the verification result on purpose: a reader of a report
    must be able to confirm they are holding the same artifact the check ran
    against, independently of whether that check passed.
    """

    filename: str = Field(description="The file's name, for display only.")
    path: str = Field(description="Absolute path as opened.")
    bytes: int = Field(description="File size on disk, in bytes.")
    sha256: str = Field(
        description=(
            "SHA-256 of the file as opened. Identifies the artifact; a report "
            "naming only a filename identifies nothing."
        )
    )
    records: int = Field(description="Number of records the reader found.")
    first_seq: int | None = Field(description="Lowest sequence number present.")
    last_seq: int | None = Field(description="Highest sequence number present.")
    boots: int = Field(description="Distinct boot identifiers present.")
    spans: int = Field(description="Distinct spans present.")
    assurance_tiers: list[NamedValue] = Field(
        description=(
            "Every assurance tier the chain's records carry, not just the "
            "latest. More than one means the platform guarantee changed "
            "mid-chain, and the verdict wording cannot then be a single "
            "sentence — so the set is reported rather than reduced."
        )
    )
    time_trust_values: list[NamedValue] = Field(
        description=(
            "Every wall-clock trust level the chain's records carry. More "
            "than one means the writer's clock changed status mid-chain, "
            "which qualifies every wall-time claim in the file."
        )
    )


class SessionResponse(BaseModel):
    """A session over one open container."""

    session_id: str = Field(description="Opaque handle for subsequent calls.")
    subject: ChainSubject = Field(description="What this session is about.")
    verifier: dict[str, str] = Field(
        description=(
            "The verifier package and wire format behind this session. Carried "
            "on the session rather than fetched separately, because a result is "
            "only meaningful alongside the verifier that produced it."
        )
    )


class SessionRequest(BaseModel):
    """Open a container."""

    path: str = Field(description="Absolute path to a .pala container.")


class ChainResult(BaseModel):
    """Question one, first half: do these records link to each other?

    Always answerable. It needs no key and no anchor — only the bytes in
    front of it — which is why it is the one question a chain can never
    decline to answer.

    **It is a header walk.** Whether each record still *is* the bytes its
    header claims is a separate question, answered by
    :class:`ContainerCheck`. A consumer that renders `chain_ok` alone will
    show a sound file when a body has been swapped.
    """

    chain_ok: bool = Field(
        description=(
            "Whether every record header links to its predecessor. Headers "
            "only — see ContainerCheck.body_digest_mismatches for whether "
            "the bodies still match their digests."
        )
    )
    count: int = Field(description="Records the verifier walked.")
    head: str = Field(description="Hex digest of the last record in the chain.")
    breaks: list[int] = Field(
        description="Sequence numbers where prev_hash does not name the predecessor."
    )
    gaps: list[int] = Field(
        description=(
            "Skipped sequence numbers. A gap is a break whether or not the "
            "hashes on either side happen to link."
        )
    )
    violations: list[list] = Field(
        description=(
            "(seq, reason) pairs for normative MUSTs the record broke. Kept "
            "as pairs: a seq without its reason is a number nobody can act on."
        )
    )
    violation_codes: list[list] = Field(
        default_factory=list,
        description=(
            "(seq, code) pairs, parallel to `violations` (U24, palimpsests "
            "0.14). The CODE is what a consumer branches on — an open "
            "vocabulary (as of 0.14: prefix_absent, genesis_not_first, "
            "genesis_prev_hash_nonzero, header_len_mismatch, malformed_tlv, "
            "time_trust_undefined, time_unknown_with_wall_clock, "
            "empty_body_digest_nonzero, nonempty_body_digest_zero, "
            "encrypted_body_too_short); the reason in `violations` is the "
            "verifier's sentence, never parsed."
        ),
    )
    uninterpretable: list[int] = Field(
        description=(
            "Records with an unknown format version or record type. "
            "Chain-checked and reported, never rejected — the verifier not "
            "understanding a record is not the same as the record being wrong."
        )
    )


class ContainerCheck(BaseModel):
    """Whether each record is the bytes its own header claims.

    A different question from the one `ChainResult` answers. The chain is
    about how records link to each other; this is about whether a record's
    body still hashes to the `body_digest` its header carries.

    `AuditReader.verify()` does not perform this comparison — that is by
    design, and it is why verification needs no keys. The walk comes from the
    package's report builder, so the shell never decides what a body digest
    means.
    """

    well_formed: bool = Field(
        description="Whether the container parsed end to end as PALA-1."
    )
    malformed: str | None = Field(
        description="The parser's sentence, when it could not finish."
    )
    bytes_parsed: int = Field(description="Bytes the parser consumed.")
    bytes_total: int = Field(description="Bytes in the file.")
    body_digest_mismatches: list[int] = Field(
        description=(
            "Sequence numbers whose body does not hash to the digest their "
            "header carries. NON-EMPTY MEANS THE HEADER CHAIN CAN STILL BE "
            "INTACT — a swapped body leaves every link verifying, so a "
            "consumer that renders chain_ok alone would show a sound file. "
            "The answer to 'is what I hold internally consistent?' requires "
            "this list to be empty as well."
        )
    )


class Completeness(BaseModel):
    """Question two: is what I hold all of it?

    The only question that can go unasked, and the answer must say so.
    """

    complete_to_anchor: bool | None = Field(
        description=(
            "True, False, or null. Null means NO ANCHOR ANSWERED — either none "
            "was configured, or every source in the profile was absent — so "
            "the question was never asked. It is not a pass and must never be "
            "rendered as one."
        )
    )
    anchor_lag: int | None = Field(
        description="Records present beyond the anchored head, when there are any."
    )
    anchor_reason: str | None = Field(
        description="The verifier's sentence explaining an incomplete answer."
    )


class DiagnosisModel(BaseModel):
    """What the failure looks like, rather than that there was one.

    The pattern is the machine-readable part and a consumer may key visuals
    off it. The narrative is the package's own sentence, carried verbatim:
    a shell may show a localised sentence beside it, never instead of it, or
    the report stops saying what the verifier said.
    """

    pattern: str = Field(
        description=(
            "The package's pattern, an open vocabulary (a newer verifier may "
            "add one; a consumer renders an unknown one with the narrative). "
            "As of 0.15: empty_container, not_a_container, truncated_tail, "
            "declared_continuation, continuation_contradicts_manifest, "
            "prefix_absent, seq_gap, chain_break, record_violation, "
            "unanchored_tail, replaced_or_rolled_back."
        )
    )
    at_seq: int | None = Field(description="Where, when the pattern has a location.")
    question: Literal["consistency", "completeness"] | None = Field(
        default=None,
        description=(
            "Which question the diagnosis is about (`Diagnosis.question`, 0.15): "
            "the panel its sentence belongs under. Null for a pattern the "
            "package does not place — shown, unguided."
        ),
    )
    expected: str | None = Field(description="What the verifier expected to find.")
    narrative: str = Field(description="The verifier's own description, verbatim.")
    code: str | None = Field(
        default=None,
        description=(
            "For record_violation: the violation's code (U24, palimpsests "
            "0.14), the machine field to branch on — `expected` carries the "
            "reason as a sentence. Null for every other pattern."
        ),
    )


class AdvisoryItemModel(BaseModel):
    """One thing worth a human's attention that changes no verdict."""

    code: str = Field(description="Stable key, e.g. mono_regression_in_boot.")
    at_seq: int | None = Field(description="Where, when the item has a location.")
    boot_id: str | None = Field(description="Hex boot identifier, when scoped to one.")
    detail: str | None = Field(description="The package's description of this item.")


class AdvisoryModel(BaseModel):
    """The advisory channel, carried apart from the verdict on purpose."""

    count: int = Field(description="How many items.")
    items: list[AdvisoryItemModel] = Field(description="The items themselves.")
    note: str = Field(
        default="advisory items do not affect the verdict",
        description=(
            "Carried in the payload rather than left to the UI. A consumer "
            "that receives advisory items beside chain_ok will eventually "
            "treat them as part of it."
        ),
    )
    note_id: str = Field(
        default="advisory",
        description=(
            "The note's name among the package's fixed sentences (R19, "
            "`palimpsests.audit.report.NOTES`): what a catalog translates."
        ),
    )


#: The fields each known anchor kind cannot work without. Unknown kinds are
#: not listed and not refused by the model: they reach the seam, which
#: refuses them by name (UnknownAnchorKind) — one refusal, in one place.
_REQUIRED_BY_KIND: dict[str, tuple[str, ...]] = {
    "manual": ("head",),
    "file": ("path",),
    "keychain": ("account",),
    "pkcs11": ("module_path", "token_label", "pin_account"),
}


class AnchorSourceSpec(BaseModel):
    """One place a trusted head might live.

    The shell owns the concrete sources; the package owns what a head means
    (L2). A spec is therefore plain data — no package type appears in a
    request model.
    """

    kind: str = Field(description="'manual', 'file', 'keychain' or 'pkcs11'.")
    head: str | None = Field(
        default=None,
        description="For kind='manual': the 64-character hex head, as handed over.",
    )
    path: str | None = Field(
        default=None,
        description="For kind='file': path to a FileAnchor head file.",
    )
    account: str | None = Field(
        default=None,
        description=(
            "For kind='keychain': the account name the head is stored under. "
            "The service name is fixed by the application, so this is the "
            "only part an operator chooses."
        ),
    )
    module_path: str | None = Field(
        default=None,
        description=(
            "For kind='pkcs11': path to the PKCS#11 module the token speaks "
            "through (a .so, .dylib or .dll)."
        ),
    )
    token_label: str | None = Field(
        default=None,
        description="For kind='pkcs11': the label of the token holding the head.",
    )
    object_label: str | None = Field(
        default=None,
        description=(
            "For kind='pkcs11': the label of the data object on the token. "
            "Omitted means the package's own default, 'pala-anchor-head'."
        ),
    )
    pin_account: str | None = Field(
        default=None,
        description=(
            "For kind='pkcs11': the keychain account holding the token's user "
            "PIN. Required, and a keychain account rather than the PIN itself: "
            "profiles are returned in full by GET /anchors/profiles, so a PIN "
            "carried here would be readable by anyone holding the session "
            "token. Required because a head the package itself writes is "
            "invisible to a session without one, and would read as absent "
            "while present."
        ),
    )
    detail: str = Field(
        default="",
        description="Free text shown beside this source in the provenance view.",
    )

    @model_validator(mode="after")
    def _has_what_its_kind_needs(self) -> AnchorSourceSpec:
        """Refused at entry, not at use.

        Before this, a manual source with no head was accepted into a
        profile and only failed when a verification reached it — as a
        KeyError, which the route reported as a 500. Same reasoning as the
        head validator below: a mistake belongs to the request that made it.
        """
        missing = [
            f for f in _REQUIRED_BY_KIND.get(self.kind, ()) if not getattr(self, f)
        ]
        if missing:
            raise ValueError(
                f"a {self.kind!r} source needs {', '.join(missing)}"
            )
        return self

    @field_validator("head")
    @classmethod
    def _head_is_a_head(cls, v: str | None) -> str | None:
        """Validated at entry, not at use.

        A head pasted with a typo must be refused where it is pasted. Carried
        further, it becomes an anchor that names no record in the chain — which
        the verifier reports as `replaced_or_rolled_back`, the single most
        alarming diagnosis this tool can produce. Sending someone to
        investigate a replaced log because they mistyped a character is a
        failure of this application, not of theirs.
        """
        if v is None:
            return v
        cleaned = v.strip().lower()
        if len(cleaned) != 64 or any(c not in "0123456789abcdef" for c in cleaned):
            raise ValueError("a head is 64 hexadecimal characters")
        return cleaned


class AnchorStore(BaseModel):
    """Where this installation keeps its anchor profiles."""

    path: str | None = Field(description="The profiles file, or null when kept in memory only.")
    problem: str | None = Field(
        description=(
            "Why the file could not be read, or null. While set, the file is "
            "left as it is and every change to a profile is refused."
        )
    )


class AnchorProfile(BaseModel):
    """An ordered list of places to look for a trusted head.

    Order is meaningful and is the user's: the first source that answers wins,
    and the ones before it are reported as tried. That is why resolution is
    availability-first — a source that errors does not stop the walk — and why
    the provenance view has to show what was skipped rather than only what
    answered.
    """

    name: str = Field(description="Profile name, used as the verify parameter.")
    sources: list[AnchorSourceSpec] = Field(
        description="Tried in order; the first that answers is used."
    )


class AnchorAttemptModel(BaseModel):
    """One source that was consulted, and what came back."""

    source_kind: str = Field(description="'manual', 'file', 'keychain' or 'pkcs11'.")
    source_detail: str = Field(description="Which one — a path, or free text.")
    outcome: str = Field(
        description=(
            "'answered', 'absent' or 'error'. Three states, never two: absent "
            "is normal, error is a source that exists and could not be read, "
            "and merging them would hide a corrupt anchor file behind 'no "
            "anchor configured'."
        )
    )
    error: str | None = Field(description="Why, when the outcome is 'error'.")


class AnchorReadingModel(BaseModel):
    """The head that answered, and where it came from."""

    source_kind: str = Field(description="Which kind of source answered.")
    source_detail: str = Field(description="Which particular one.")
    observed_at_ns: int | None = Field(description="When the source was read.")
    head: str = Field(description="The hex head this check was made against.")


class ManifestReadingModel(BaseModel):
    """The segments manifest a verdict consulted (U17, palimpsests 0.13).

    A segment whose first record declares a continuation is diagnosed
    against `<stem>.segments.json` beside it. That second file is part of
    what the verdict is about, so it is named and fingerprinted here, and
    the session refuses to answer once either file has changed.
    """

    path: str | None = Field(
        description=(
            "The manifest looked for; null when there was no path to derive "
            "it from (the file is not named <stem>.<digits>)."
        )
    )
    status: str = Field(
        description=(
            "matches / contradicts / declared_only — as the diagnosis used it."
        )
    )
    sha256: str | None = Field(
        description=(
            "Hex SHA-256 of the bytes the package read and judged; null when "
            "no file was read."
        )
    )
    detail: str | None = Field(
        description="The package's reason, when the status is not plain. Verbatim."
    )


class WitnessMark(BaseModel):
    """This check's place in the local witness log, or why it has none (E-05).

    Exactly one of ``hash`` and ``error`` is set. An unwritten entry is said,
    never silent: a check shown with no word about the log would read as
    witnessed.
    """

    n: int | None = Field(description="The entry's number, from zero.")
    hash: str | None = Field(description="The entry's SHA-256, hex.")
    error: str | None = Field(description="Why no entry was written.")


class WitnessEntryView(BaseModel):
    """One entry of the witness log as stored (`auditor-witness/1`)."""

    model_config = {"extra": "allow"}

    n: int
    hash: str
    checked_at_wall_ns: int | None = Field(
        default=None, description="This machine's clock when the check ran. A claim."
    )
    subject: dict[str, object] | None = Field(
        default=None, description="The file: name, SHA-256, size."
    )
    head: str | None = Field(default=None, description="The chain head the check saw.")
    profile: str | None = Field(default=None, description="The anchor profile it ran against.")
    anchor: dict[str, object] | None = Field(
        default=None, description="The anchor that answered, as the package gave it."
    )
    complete_to_anchor: bool | None = Field(
        default=None, description="Question two's answer, as the package gave it."
    )


class WitnessCheckView(BaseModel):
    """The log's own linkage, and what it does and does not show (E-05)."""

    path: str = Field(
        description="Where the log is on this machine. Local, for this screen (T6)."
    )
    format: str = Field(description="`auditor-witness/1`.")
    entries: int = Field(description="How many entries link, from the first.")
    head: str | None = Field(
        description="The last entry's hash when every entry links, else null."
    )
    broken_at: int | None = Field(
        description="The first line, one-based, that does not link; null when all do."
    )
    reason: str | None = Field(description="What is wrong at that line, naming no cause.")
    tail: list[WitnessEntryView] = Field(
        description="The last entries as stored, newest last — shown, not vouched for."
    )


class VerificationResponse(BaseModel):
    """The verifier's answer, passed through rather than summarised.

    There is deliberately no single "valid" field. The three questions have
    three separate answers, one of which can be "not asked", and any field
    that collapsed them would be the shell deciding what a verdict means.
    """

    session_id: str = Field(description="The session this answer is about.")
    subject_sha256: str = Field(
        description=(
            "Digest of the file this answer describes. Repeated here so a "
            "verification result cannot be separated from its subject."
        )
    )
    verifier: dict[str, str] = Field(description="Package and wire format behind it.")
    chain: ChainResult
    container: ContainerCheck = Field(
        description=(
            "The body-digest walk. Required rather than optional: a response "
            "that could omit it would let a consumer answer question one "
            "from the header chain alone."
        )
    )
    consistent: bool = Field(
        description=(
            "Question one in the package's one answer (`is_consistent()`, "
            "0.15): the header chain links, the container walks to its end, "
            "and every body matches its digest — `consistency.ok` in "
            "`pala verify --json`, `consistent` in the export and the bundle. "
            "True for a file with no records, which is not a log found intact."
        )
    )
    completeness: Completeness
    anchor: AnchorReadingModel | None = Field(
        description=(
            "The source that answered, or null when none did. A completeness "
            "answer is worth exactly as much as the anchor behind it, so the "
            "two are never separated."
        )
    )
    anchor_attempts: list[AnchorAttemptModel] = Field(
        description=(
            "Every source consulted, in order, including those that were "
            "absent or failed. The answering source alone would let a UI "
            "present it as 'the' anchor while silently skipping a source the "
            "operator believed was authoritative."
        )
    )
    diagnosis: DiagnosisModel | None = Field(
        description="Present only when something failed."
    )
    manifest: ManifestReadingModel | None = Field(
        default=None,
        description=(
            "The second file this verdict rests on, when there is one: the "
            "segments manifest a continuation diagnosis was decided against. "
            "Null when the verdict consulted no manifest."
        ),
    )
    advisory: AdvisoryModel
    witness: WitnessMark | None = Field(
        default=None,
        description=(
            "Where this check went in the local witness log (E-05): its entry, "
            "or why none was written. Null only for a response built without "
            "a log."
        ),
    )


class ReportResponse(BaseModel):
    """The package's verification report, passed through whole (D-01).

    Auditor does not build reports (ADR-0001): `build_report` does, and its
    verdict comes from `derive_verdict`, the package's one verdict rule. This
    response carries the report as the package returned it, and the exact
    JSON text the package serialised, so a copy is the package's bytes.
    """

    session_id: str = Field(description="The session this report is about.")
    subject_sha256: str = Field(
        description=(
            "Digest of the file as opened. Repeated beside the report so the "
            "two cannot be separated."
        )
    )
    format: str = Field(
        description=(
            "The report's own format id, e.g. 'pala-verification-report/2' (palimpsests 0.15)."
        )
    )
    verdict: str = Field(
        description=(
            "The report's verdict as the package derived it (`derive_verdict`): "
            "'sound', 'partial', 'empty' (report /2) or 'violation'. Copied "
            "from the report, never "
            "re-derived here."
        )
    )
    report: dict[str, Any] = Field(
        description="The report object, exactly as `build_report` returned it."
    )
    json_text: str = Field(
        description=(
            "The report as the package serialised it (`to_json_bytes`), "
            "UTF-8. What a copy or an export carries."
        )
    )
    html_text: str = Field(
        description=(
            "The same report as the package renders it (`render_html`, "
            "channel 2 since palimpsests 0.14): one self-contained HTML page "
            "— no script, no link, no outbound URL. Built from the same "
            "report object, never by this application."
        )
    )


class AnchorCadenceModel(BaseModel):
    """How often this boot anchored its head.

    The widest gap is the useful figure: it is how long the chain went
    without an external witness, and therefore how wide an "existed by"
    bracket would be for records inside it.
    """

    count: int = Field(description="Anchor records written during this boot.")
    widest_gap_ns: int | None = Field(
        description="Longest interval between anchors, in nanoseconds."
    )


class SpanStatsModel(BaseModel):
    """Spans opened during this boot, and how many were left open."""

    closed: int = Field(description="Spans that have an end record.")
    open: int = Field(
        description=(
            "Spans opened and never closed. Evidence of an interrupted "
            "operation, not a defect in the log."
        )
    )
    open_rate: float | None = Field(
        description="Open spans as a fraction, or null when there were no spans."
    )
    median_duration_ns: int | None = Field(
        description="Median closed-span duration, or null when none closed."
    )


class BootView(BaseModel):
    """One boot, with the statistics the package computes for it.

    A boot is the unit that matters for reading time: `monotonic_ns` resets
    across a boundary, so no duration spans one.
    """

    boot_id: str = Field(description="Hex boot identifier.")
    first_seq: int = Field(description="First record in this boot.")
    last_seq: int = Field(description="Last record in this boot.")
    record_count: int = Field(description="Records written during it.")
    time_trust_values: list[NamedValue] = Field(
        description=(
            "Every wall-clock trust level seen inside this boot. More than "
            "one means the clock changed status mid-boot, which qualifies "
            "every wall-time claim in it — so the set is carried rather than "
            "reduced to the latest."
        )
    )
    recovery_seq: int | None = Field(
        description=(
            "Where this boot recovered a truncated tail, when it did. Null "
            "is the ordinary case rather than a missing value."
        )
    )
    uptime_ns: int | None = Field(
        description="Monotonic span of this boot, computed by the package."
    )
    anchors: AnchorCadenceModel
    spans: SpanStatsModel


class SpanView(BaseModel):
    """One span, and the records it covers."""

    span_id: str = Field(description="Hex span identifier.")
    parent_span_id: str | None = Field(
        description="The enclosing span, or null at the top level."
    )
    start_seq: int | None = Field(
        description="The SPAN_START record, or null when it is not in this file."
    )
    end_seq: int | None = Field(
        description=(
            "The SPAN_END record, or NULL FOR A SPAN NEVER CLOSED. Null is "
            "first-class evidence — an interrupted operation looks exactly "
            "like this — and must never be filled in with the last record "
            "seen."
        )
    )
    record_count: int = Field(description="Records carrying this span id.")
    record_seqs: list[int] = Field(description="Their sequence numbers.")


class ContinuationModel(BaseModel):
    """What a SEGMENT_CONTINUATION declares (inference profile r6, §3.2)."""

    segment_index: int = Field(description="SEG_INDEX; the GENESIS segment is 0.")
    predecessor_head: str = Field(
        description="SEG_PREDECESSOR_HEAD, hex — the head the previous segment ended at."
    )
    retention_s: int = Field(
        description="SEG_RETENTION_S — the declared retention floor in seconds; 0 is none."
    )
    prior_root: str = Field(
        description=(
            "SEG_PRIOR_ROOT, hex — the derived root of every record before "
            "this one, as the writer declared it."
        )
    )


class ShredNoteModel(BaseModel):
    """A KEY_SHRED's erasure note as the writer declared it (profile §8)."""

    key_id: int | None = Field(
        description="The destroyed key, from the header; null: not declared."
    )
    reason: NamedValue = Field(
        description="SHRED_REASON — its value, and the package's name (null: unknown)."
    )
    target_seqs: list[int] = Field(description="SHRED_TARGET_SEQS as written; empty when absent.")
    detail: str | None = Field(description="SHRED_DETAIL — a ticket or request reference.")


class PayloadDigestModel(BaseModel):
    """A tool event's payload digest in the form it was written (profile r10 §12).

    `plain` is the unkeyed SHA-256 of the canonical arguments or result: a
    guessed value can be tested against it by anyone holding the chain.
    `keyed` is an HMAC under a key derived for this one record from a segment
    key kept outside the chain: without that key it confirms nothing. `none`
    means the event carries no digest, which the profile allows.
    """

    form: str = Field(description="'plain', 'keyed' or 'none', as the package reads it.")
    digest: str | None = Field(description="The 32 bytes, hex; null for 'none' or a wrong length.")
    key_id: int | None = Field(description="For 'keyed': the segment key's id.")
    problem: str | None = Field(
        description=(
            "What breaks §12.2, as the package names it (both_forms, "
            "keyed_without_key_id, key_id_without_keyed, zero_key_id, bad_length); "
            "null when nothing does."
        )
    )


class ReportsRefusedModel(BaseModel):
    """What a REPORTS_REFUSED counted (inference profile r9, §3.4).

    The counts stood as written, since the serving layer started. A count of
    requests to a reporting route — never of tool events, and never who sent
    them: the serving layer did not learn that.
    """

    route: str = Field(description="EVT_ROUTE — the reporting route.")
    refused_empty: int = Field(description="Refused for an absent or empty credential.")
    refused_wrong: int = Field(
        description="Refused for a credential that is not the serving layer's."
    )
    accepted: int = Field(description="Accepted on the same route.")
    rejected: int = Field(
        description="Read and rejected: answered with an error other than the credential's."
    )


class RecordView(BaseModel):
    """One record, as structure rather than as content.

    Header fields and the shape of the body. What is *inside* a record is a
    separate view with its own decisions about keys and redaction.
    """

    seq: int = Field(description="Sequence number.")
    index: int = Field(
        description=(
            "Position of this record within THIS FILE, zero-based. Distinct "
            "from seq, which a rotated or segmented chain does not start at "
            "zero and does not number contiguously across a gap — index "
            "always does, because it counts what this file actually holds."
        )
    )
    record_type: int = Field(description="Raw record type.")
    type_name: str | None = Field(
        description="The package's name for the type, or null if unknown to this build."
    )
    kind: int | None = Field(description="Raw kind, for types that carry one.")
    kind_name: str | None = Field(
        description=(
            "The package's name for the kind. Null where the record type "
            "has no kind at all — GENESIS, BOOT and ANCHOR do not — which "
            "is not the same as a kind this build cannot name."
        )
    )
    boot_id: str = Field(description="Hex boot identifier.")
    span_id: str | None = Field(
        description=(
            "Hex span identifier, or null when the record is in no span. "
            "PALA-1 spells that as sixteen zero bytes; this field reports "
            "null rather than a span named 00000000…"
        )
    )
    parent_span_id: str | None = Field(description="The enclosing span, when there is one.")
    prev_hash: str | None = Field(
        description=(
            "Hex hash of the predecessor's header, or null for a record "
            "declaring it has none. PALA-1 spells 'no predecessor' as "
            "thirty-two zero bytes — the GENESIS convention (§4.2: 'no "
            "predecessor' and 'predecessor removed' must be "
            "distinguishable, which is the entire reason GENESIS is a "
            "type) — so this field reports null rather than a hash of "
            "all zeros, the same choice span_id already makes for 'no "
            "span'. This is the record's OWN CLAIM about its predecessor, "
            "unverified here: whether it actually matches the "
            "predecessor's hash is a chain-link fact, not a structural "
            "one, and belongs to /verify, not to this view."
        )
    )
    record_hash: str = Field(
        description=(
            "This record's own hex hash (U10, palimpsests 0.11.0) — the "
            "SHA-256 the package computes over the header bytes. Always "
            "present, even for a record whose header did not otherwise "
            "decode: the hash is over the raw bytes, which the chain "
            "check hashes regardless of whether this view could read "
            "their fields."
        )
    )
    prev_seq: int | None = Field(
        description=(
            "The seq of the record prev_hash names, or null when there "
            "is none in this file. NOT seq - 1: the hash chain links by "
            "position in this container (the record immediately before "
            "this one), never by seq value, and a seq gap is a wholly "
            "independent fact — a rotated or segmented chain can have "
            "both at once. Null at the first record in this file, "
            "whether that is GENESIS's own declared zero predecessor or "
            "a segment's first record naming a predecessor outside this "
            "container: either way, nothing here to jump to."
        )
    )
    wall_clock_ns: int = Field(
        description="The writer's wall clock. A Recorded claim, qualified by time_trust."
    )
    monotonic_ns: int = Field(
        description="Monotonic clock. Comparable only within one boot."
    )
    assurance_tier: NamedValue
    time_trust: NamedValue
    body_len: int = Field(description="Body length in bytes.")
    body_tlv_types: list[int] | None = Field(
        description=(
            "TLV types present in the body, or null when this view has none "
            "to show — a record type with no body, an encrypted body, or one "
            "this build cannot parse. Distinct from [], which would mean a "
            "decoded body containing nothing."
        )
    )
    key_id: int | None = Field(
        description="Encryption key identifier, or null when the body is not encrypted."
    )
    acknowledged: bool | None = Field(
        description=(
            "For an INCIDENT_CANDIDATE: whether a hash-verified "
            "OVERSIGHT_ACK names it (U13, released 0.11.0). Null for "
            "every other kind — 'not acknowledged' and 'not the kind "
            "of record that gets acknowledged' are different facts, "
            "and collapsing them to false would claim something about "
            "a record that never made the claim. Which ack is "
            "`acknowledged_by`."
        )
    )
    acknowledged_by: int | None = Field(
        description=(
            "For an INCIDENT_CANDIDATE: the seq of the OVERSIGHT_ACK "
            "that acknowledges it, from the package's hash-verified "
            "resolution (acknowledged_candidates(), 0.12.0). Null when "
            "not acknowledged, and for every other kind. An ack whose "
            "reference does not verify never appears here; the "
            "advisory channel names it instead."
        )
    )
    acknowledges: int | None = Field(
        description=(
            "For an OVERSIGHT_ACK: the seq of the candidate it "
            "verifiably acknowledges — the same resolution read "
            "backwards. Null for an ack whose reference does not "
            "verify, which must not look like it acknowledges anything, "
            "and for every other kind."
        )
    )
    ack_latency_ns: int | None = Field(
        description=(
            "For an acknowledged INCIDENT_CANDIDATE: wall_clock(ack) − "
            "wall_clock(candidate), a RECORDED figure — two claims of "
            "the writer's clock subtracted, never proved. Computed only "
            "when both records are in the same boot: across a restart "
            "the clock may have been set, and a number would span a "
            "period nobody observed. acknowledged_by non-null with this "
            "null means exactly that — a cross-boot pair. Can be "
            "negative, when the writer's clock went backwards; shown as "
            "it is rather than clamped."
        )
    )
    operator_id: str | None = Field(
        description=(
            "For an OVERSIGHT_ACK: the operator id the writer recorded, "
            "hex. Pseudonymous by design (16 bytes the writer chose); "
            "this application never resolves it to a person. Null for "
            "every record that carries none."
        )
    )
    disposition: NamedValue | None = Field(
        description=(
            "For an OVERSIGHT_ACK: the disposition the writer recorded, "
            "with the package's name for it (e.g. DISMISSED). Null for "
            "every record that carries none."
        )
    )
    source: NamedValue | None = Field(
        description=(
            "On a TOOL_CALL or TOOL_RESULT: how the serving layer learned "
            "of it (EVT_SOURCE, inference profile r5), with the package's "
            "name — 'parsed-from-wire', the runtime's own observation of a "
            "loop it mediated, or 'reported-by-client', the client's "
            "assertion faithfully recorded. The chain proves a reported "
            "call was reported, what it digested and when — NEVER THAT THE "
            "TOOL ACTUALLY RAN. An evidence-quality mark, never a trust "
            "upgrade. Null on every other record, where the mark has no "
            "meaning; name null for a value this build cannot interpret."
        )
    )
    outcome: NamedValue | None = Field(
        default=None,
        description=(
            "On a TOOL_RESULT: the outcome the writer recorded (EVT_OUTCOME), "
            "with the package's name — 'ok', 'error', 'timeout', 'cancelled', "
            "or 'unobserved' (r6: the result returned and the recording "
            "vantage could not observe whether it failed). 'ok' IS A RETURN, "
            "NOT A CONFIRMED EFFECT (profile note 5), and a reader cannot "
            "treat it as 'the tool did not fail'. Null on every other record, "
            "and on a result missing the tag; name null for a value this "
            "build cannot interpret."
        ),
    )
    shredded_by: int | None = Field(
        description=(
            "Seq of the KEY_SHRED that shreds this record, resolved in "
            "the chain and key_id-matched (U15, released 0.11.0), or "
            "null when it is not currently shredded. A KEY_SHRED's own "
            "target_seqs can name any record, so no kind is excluded "
            "structurally — null here means 'not shredded', not 'not "
            "shreddable'."
        )
    )
    detail: str | None = Field(
        description=(
            "EVT_DETAIL, decoded generically for any record type that "
            "carries one — EVENT and SAFETY bodies, the same scope "
            "`kind` already has (U12, released 0.11.0). Null when the "
            "record carries no detail at all, never an empty string."
        )
    )
    continuation: ContinuationModel | None = Field(
        default=None,
        description=(
            "On a SEGMENT_CONTINUATION (kind 11): what the writer declared at "
            "the cut, as the package decodes it. Null on every other record, "
            "and on a kind-11 record that is not well formed (the advisory "
            "channel reports that). A declaration, never evidence that the "
            "records it describes exist."
        ),
    )
    shred: ShredNoteModel | None = Field(
        default=None,
        description=(
            "On a KEY_SHRED: its erasure note as the package decodes it "
            "(`decode_shred`). A declaration; whether its targets exist and "
            "carried the key is `shredded_by` and the advisories. Null elsewhere."
        ),
    )
    payload_digest: PayloadDigestModel | None = Field(
        default=None,
        description=(
            "On a TOOL_CALL or TOOL_RESULT: its payload digest as the package "
            "decodes it (`decode_payload_digest`, provisional until 1.0). Null elsewhere."
        ),
    )
    reports_refused: ReportsRefusedModel | None = Field(
        default=None,
        description=(
            "On a REPORTS_REFUSED (kind 14, profile r9): the route and its four "
            "counts as the package decodes them. Null on every other record "
            "and on one that is not well formed."
        ),
    )
    recurrence_count: int | None = Field(
        description=(
            "How many SAFETY records in this container carry this "
            "exact detail text, this one included (F8: 'detail text "
            "and a recurrence count for identical details'). Scoped "
            "to SAFETY the way `acknowledged` is scoped to "
            "INCIDENT_CANDIDATE: null for a non-SAFETY record (not "
            "applicable) and for a SAFETY record with no detail "
            "(nothing to count) — never 0, since a detail that exists "
            "recurs at least once, itself."
        )
    )


class HeaderFieldSpan(BaseModel):
    """Where one fixed-header field sits in a record's bytes — the package's
    `HEADER_FIELDS` entry, copied (R8)."""

    name: str = Field(description="The package's name for the field.")
    offset: int = Field(description="From the record's first byte.")
    length: int = Field(description="In bytes.")


class TlvSpan(BaseModel):
    """One TLV's value, where the package says it sits (U31)."""

    type: int = Field(description="The TLV's raw type number.")
    value_offset: int = Field(
        description=(
            "Where the VALUE starts, from the record's first byte. The bytes "
            "that introduce it are not given a span of their own: the package "
            "names the value, and nothing here works out the rest."
        )
    )
    length: int = Field(description="The value's length in bytes.")


class RecordBytesView(BaseModel):
    """One record as the file holds it, with the package's maps of it (C-06d).

    The bytes are the package's `record_bytes_at`, never re-encoded. Every
    span is the package's; a byte no span covers is shown, unnamed.
    """

    seq: int = Field(description="Sequence number.")
    index: int = Field(description="Position within this file, zero-based.")
    offset: int = Field(description="Where the record starts in the file, in bytes.")
    header_hex: str = Field(
        description="The fixed header and its TLVs as stored, lowercase hex."
    )
    body_hex: str = Field(
        description=(
            "The body as stored — ciphertext for an encrypted one — up to "
            "body_shown bytes, lowercase hex. The body starts where the "
            "header ends."
        )
    )
    body_len: int = Field(description="The stored body's whole length in bytes.")
    body_shown: int = Field(
        description=(
            "How many of the body's bytes body_hex carries. Less than "
            "body_len means the rest was not sent, never that it is absent."
        )
    )
    header_fields: list[HeaderFieldSpan] | None = Field(
        description=(
            "The fixed header's fields. Null when the package does not accept "
            "this header — an unknown format version among the cases — since "
            "the map would then name a layout this record may not have."
        )
    )
    header_tlvs: list[TlvSpan] | None = Field(
        description="The header's TLVs, in order; null exactly when header_fields is."
    )
    body_tlvs: list[TlvSpan] | None = Field(
        description=(
            "The body's TLVs, in order. Null when the package gives no TLV "
            "layout for this body: a header it rejects, an encrypted body, an "
            "empty or a malformed one. Offsets may lie past body_shown."
        )
    )


class HealthLifecycle(BaseModel):
    """Whether the boot's writer marked its open and close (profile r8, 0.15)."""

    state: Literal["closed", "stopped", "last_unclosed", "unmarked"] = Field(
        description=(
            "`closed`: WRITER_CLOSE is the boot's last record. `stopped`: the "
            "writer marked its open, a later boot follows, and no close came — "
            "the package's advisory `boot_ended_without_close`. `last_unclosed`: "
            "the last boot, open — still being written or stopped for good; the "
            "chain cannot tell which. `unmarked`: the writer does not mark its "
            "open and close (before profile r8, or turned off)."
        )
    )
    writer: str | None = Field(description="WRITER_OPEN's detail: the writer's name and version.")
    open_seq: int | None
    close_seq: int | None


class HealthBoot(BaseModel):
    """One boot's statistics, as the package computes them (U3)."""

    boot_id: str
    first_seq: int
    last_seq: int
    records: int
    uptime_ns: int | None = Field(
        description="By the writer's monotonic clock, within this boot only."
    )
    time_trust: list[NamedValue] = Field(description="Every trust level the boot's records carry.")
    recovery_seq: int | None
    anchors: int = Field(description="ANCHOR records in this boot.")
    anchor_gaps_ns: list[int] = Field(
        description="Monotonic distance between consecutive anchors in this boot, the package's."
    )
    widest_anchor_gap_ns: int | None
    spans_closed: int
    spans_open: int
    span_open_rate: float | None
    span_median_ns: int | None
    lifecycle: HealthLifecycle


class HealthStep(BaseModel):
    """A discontinuity of the writer's clock, as the package classes it (U2)."""

    seq: int
    boot_id: str
    kind: str = Field(description="`step`, `regression` or `slew` — the package's class.")
    delta_ns: int = Field(description="How far the wall clock moved against the monotonic one.")


class HealthWallGap(BaseModel):
    """The writer's wall clock from one boot's last record to the next boot's first."""

    after_boot_id: str
    before_boot_id: str
    duration_ns: int = Field(description="Negative when the clock reads earlier after the restart.")


class HealthKindBoot(BaseModel):
    boot_id: str
    count: int


class HealthKind(BaseModel):
    """SAFETY records of one kind, in total and per boot — counted in proved order."""

    kind: str
    total: int
    per_boot: list[HealthKindBoot]


class HealthDetail(BaseModel):
    """A detail text that recurs among SAFETY records: a pattern, not an episode."""

    detail: str
    kind: str
    count: int
    first_seq: int


class HealthDrift(BaseModel):
    """One boot's drift, as `drift_series` gives it (channel 5)."""

    boot_id: str
    slope_ppm: float | None = Field(
        description="Wall against monotonic, parts per million; null with fewer than two points."
    )
    points: int = Field(description="How many records the slope was taken over.")
    time_trusts: list[str] = Field(description="Every trust level named in the boot.")


class HealthOriginCount(BaseModel):
    kind: str
    count: int


class HealthOrigin(BaseModel):
    """One stretch of the chain under one origin in force (E-03)."""

    state: str = Field(
        description=(
            "'active', 'unloaded' (a MODEL_UNLOAD ended one) "
            "or 'not_stated' (none declared yet)."
        )
    )
    first_seq: int
    last_seq: int
    records: int = Field(description="Records in the stretch, by proved order.")
    origin: OriginModel | None = Field(
        description="The origin in force, as the writer declared it (L3: a claim)."
    )
    changed: list[str] = Field(
        description=(
            "What differs from the stretch before, comparing the package's fields: "
            "'model_digest', 'config_digest', 'role', 'loaded', 'unloaded', 'not_stated', "
            "'declared_again'. Empty for the first stretch."
        )
    )
    safety_total: int
    safety_by_kind: list[HealthOriginCount]


class RecordHealthView(BaseModel):
    """Record health (E-03, F12): the record as an artefact, never its content.

    Every figure is the package's detection, copied, or a count of it. No
    threshold is applied and nothing is called anomalous; advisory, and it
    never touches the verdict.
    """

    boots: list[HealthBoot]
    steps: list[HealthStep]
    wall_gaps: list[HealthWallGap]
    drift: list[HealthDrift] = Field(
        description="Per boot, in chain order: the package's `drift_series`, copied."
    )
    drift_note: str = Field(description="The clock the drift figures are measured on.")
    drift_basis_id: str = Field(
        description="That clock by name among the package's HEALTH_BASES (R19)."
    )
    safety_total: int
    safety_by_kind: list[HealthKind]
    recurring_details: list[HealthDetail] = Field(
        description="Details seen more than once, most frequent first, at most twenty."
    )
    origins: list[HealthOrigin] = Field(
        description=(
            "SAFETY records against the origin in force, one entry per stretch of the "
            "chain between origin changes, in chain order — a count, never an interpretation."
        )
    )


class SegmentCheckView(BaseModel):
    """One segment of a set, as the package checked it (U18)."""

    file: str = Field(description="The name the manifest gives it, or a live tail's own.")
    path: str | None = Field(
        description="Where it is on this machine, when present. Local, for this screen (T6)."
    )
    listed: bool = Field(
        description="False only for a rotating writer's live tail, found by its link."
    )
    present: bool = Field(description="The file is on disk.")
    verified: bool | None = Field(
        description="Its records and bodies hold from its declared start; null when absent."
    )
    head_matches: bool | None = Field(
        description="Its last record is the manifest's head; null when that cannot be checked."
    )
    seam_ok: bool = Field(description="Its declared predecessor is the previous entry's head.")
    detail: str | None = Field(description="Why something did not hold, in the package's words.")
    declared_first_seq: int | None = Field(
        default=None,
        description=(
            "The manifest entry's first seq (R16, 0.15). Declared, never verified: "
            "for a segment that is gone, the only evidence left of it."
        ),
    )
    declared_last_seq: int | None = Field(
        default=None, description="The entry's last seq, declared."
    )
    declared_head: str | None = Field(default=None, description="The entry's head, declared, hex.")


class SegmentSetView(BaseModel):
    """A segmented chain verified as one set (§22.1, U18).

    Two answers, as the package keeps them: consistent (everything present
    holds and agrees with the manifest) and complete (that, with nothing
    listed missing, starting at a GENESIS). Retention makes a set
    incomplete, never inconsistent.
    """

    manifest_path: str = Field(description="Local, for this screen (T6).")
    manifest_sha256: str = Field(description="Over the manifest bytes the package read and judged.")
    consistent: bool
    complete: bool
    head: str | None = Field(description="The last segment present that verified: its head.")
    absent: list[str] = Field(description="Listed in the manifest, not on disk.")
    segments: list[SegmentCheckView]


class SegmentSetRequest(BaseModel):
    path: str = Field(description="A `pala-segments/1` manifest, e.g. `chain.segments.json`.")


class RecordPage(BaseModel):
    """A window onto the records.

    Paginated because a chain has no bound: a container from a busy
    deployment can hold millions of records, and an endpoint that serialised
    all of them would fail in the situation where the tool is most needed.
    """

    records: list[RecordView]
    offset: int = Field(description="First sequence number this window could include.")
    limit: int = Field(description="Most records this window would return.")
    total: int = Field(
        description=(
            "Records that MATCHED THE FILTERS, not records in the file. With "
            "no filters the two are the same, which is why this field could "
            "quietly say the wrong thing once filters existed: a total "
            "counting everything would print '3 of 40000' above three rows "
            "that are the only three there are."
        )
    )
    has_more: bool = Field(
        description=(
            "Whether records remain past this window. Stated rather than "
            "left to be inferred from len(records) == limit, which is "
            "ambiguous when a window ends exactly on the last record."
        )
    )
    unsearched: int | None = Field(
        default=None,
        description=(
            "With a text filter: how many records passed every other filter "
            "but have an encrypted body, so their detail could not be "
            "searched. Null when no text was asked for. A non-zero value "
            "means 'no match' is not the whole answer."
        ),
    )


class NearestRecord(BaseModel):
    """The record nearest an instant, by the writer's clock (C-09c).

    Every field that qualifies the answer travels with it. "Nearest to
    22:41" is decided by `wall_clock_ns`, a Recorded claim, so the answer is
    a statement about the writer's clock, never about when something
    happened.
    """

    seq: int = Field(description="The record found.")
    wall_clock_ns: int = Field(description="Its writer's clock reading.")
    asked_ns: int = Field(description="The instant asked about, as received.")
    delta_ns: int = Field(
        description=(
            "wall_clock_ns − asked_ns. Signed: negative means the record's "
            "clock reads before the instant asked about."
        )
    )
    basis: str = Field(
        description=(
            "Always 'recorded'. Carried rather than implied, so no consumer "
            "can present this as a proved position in the history."
        )
    )
    time_trust: NamedValue = Field(
        description="The writer's own status for its clock at that record."
    )
    wall_follows_seq: bool = Field(
        description=(
            "Whether the writer's clock is non-decreasing along proved order "
            "across the file. FALSE MEANS 'NEAREST' IS A STATEMENT ABOUT THE "
            "CLOCK ONLY: records far apart in the chain can sit next to each "
            "other in wall time, and a UI must say so."
        )
    )
    boot_clock_stepped: bool = Field(
        description=(
            "Whether the package's step catalogue reports a clock step in "
            "this record's boot — a stepped boot measures two clocks."
        )
    )
    equally_near: int = Field(
        description=(
            "How many OTHER records sit at exactly the same distance. Ties "
            "resolve to the lowest seq; the count makes that choice visible "
            "rather than silent."
        )
    )


class OriginModel(BaseModel):
    """What was running when a record was written.

    Every field is a **Recorded** claim: the writer declared it, and nothing
    in the chain proves the process was actually running that model. The
    digests let a reader compare against an artifact they hold; they do not
    establish what produced the records.
    """

    role: str = Field(description="The declared role, e.g. 'engine.native'.")
    model_digest: str = Field(
        description="Hex digest of the model as the writer declared it."
    )
    config_digest: str = Field(
        description="Hex digest of the configuration as the writer declared it."
    )
    since_seq: int = Field(
        description=(
            "The record that declared this origin. A reader can jump to it "
            "and see the declaration rather than take this on trust — the "
            "same reason every other claim here names its source."
        )
    )
    detail: str | None = Field(
        description="Free text the writer attached, when it attached any."
    )


class OriginState(BaseModel):
    """What F9 needs said about a record's origin — three states, not
    the two `AuditReader.origin_at()` alone can tell apart.

    `origin_at()` returns null for two different facts: nothing has
    been declared yet, and something was declared and then explicitly
    unloaded (a MODEL_UNLOAD record) — both leave its running state at
    null. `unloaded_at()` (U11, released 0.11.0) is the package's own
    way to tell them apart, additive to `origin_at()` rather than a
    change to it.
    """

    state: str = Field(
        description=(
            "One of: active, unloaded, not_stated. 'active' means a "
            "model is declared running — see `origin` below. 'unloaded' "
            "means one was declared and then explicitly ended by a "
            "MODEL_UNLOAD. 'not_stated' means nothing has been declared "
            "at or before this record at all."
        )
    )
    origin: OriginModel | None = Field(
        description="The declared origin, present only when state is 'active'."
    )


class TimelineBucket(BaseModel):
    """One interval of the axis, and what fell inside it.

    Present even when empty. An empty stretch is a fact about the chain —
    the quiet week, the gap between boots — and a series that omitted empty
    buckets would draw a dense chain out of a sparse one.
    """

    start: int = Field(description="First position in this bucket, inclusive.")
    end: int = Field(description="Last position in this bucket, inclusive.")
    count: int = Field(description="Records in it.")
    safety: int = Field(description="How many of them are SAFETY records.")
    anchor: int = Field(description="How many of them are ANCHOR records.")
    stepped: bool = Field(
        description=(
            "Whether the writer's clock stepped inside this bucket. On the "
            "wall axis a stepped bucket is measuring two different clocks, "
            "so its width means nothing — a UI must mark it rather than draw "
            "it like the others."
        )
    )


class BootBoundary(BaseModel):
    """Where one boot begins and ends, on both axes.

    Rendered as an axis break rather than a seam (§C-03). `monotonic_ns`
    resets across a boot, so no duration spans one — and nothing in this
    payload computes one that does.
    """

    boot_id: str = Field(description="Hex boot identifier.")
    first_seq: int = Field(description="First record of this boot.")
    last_seq: int = Field(description="Last record of this boot.")
    first_wall_ns: int = Field(description="Wall clock at its first record.")
    last_wall_ns: int = Field(description="Wall clock at its last record.")


class WallGap(BaseModel):
    """The wall-clock distance between one boot's end and the next one's start.

    Reported with both ends so a consumer can hatch the interval and **remove
    the ruler inside it**: the clock is unverifiable while the system is
    down, which is a statement about the gap rather than about the records
    on either side.
    """

    after_boot_id: str = Field(description="The boot that ended.")
    before_boot_id: str = Field(description="The boot that started.")
    from_wall_ns: int = Field(description="Wall clock at the earlier boot's last record.")
    to_wall_ns: int = Field(description="Wall clock at the later boot's first record.")
    duration_ns: int = Field(
        description=(
            "to_wall_ns minus from_wall_ns. CAN BE NEGATIVE — that means the "
            "writer's clock moved backwards across the boundary, which the "
            "ruler cannot represent and a UI must not hide."
        )
    )


class TimeStepModel(BaseModel):
    """A step in the writer's clock, as the package detected it."""

    seq: int = Field(description="Where the step was detected.")
    kind: str = Field(description="The package's name for the kind of step.")
    delta_ns: int = Field(description="How far the clock moved.")
    boot_id: str = Field(description="Which boot it happened in.")


class Timeline(BaseModel):
    """Record density along one axis, and what breaks the ruler.

    **Two axes, and they are not interchangeable (L3).** `seq` is proved
    order: the hash chain establishes it and nothing can reorder it. `wall`
    is the writer's clock — a recorded claim, qualified by `time_trust`.
    """

    axis: str = Field(description="'seq' or 'wall'.")
    align: str | None = Field(
        description=(
            "Null for uniform buckets, 'day' when each bucket is one UTC "
            "calendar day. A CONSUMER RENDERING DATES MUST CHECK THIS: a "
            "date printed from a uniform bucket's start is a date the "
            "records inside it may not have happened on, because such a "
            "bucket straddles midnight."
        )
    )
    basis: str = Field(
        description=(
            "'proved' for the seq axis, 'recorded' for the wall axis. "
            "Carried as its own field rather than left to be derived from "
            "`axis`, so a consumer cannot label a wall chart 'proved' by "
            "reading the wrong one."
        )
    )
    buckets: list[TimelineBucket] = Field(
        description=(
            "Equal-width intervals covering the range, empty ones included. "
            "How many there are depends on `align`: without it the range is "
            "divided into at most the number requested; with 'day' each is "
            "one calendar day and the count is however many days the chain "
            "spans."
        )
    )
    start: int | None = Field(
        description=(
            "Where the first bucket begins. Equal to the lowest position on "
            "this axis for uniform buckets, and THE UTC MIDNIGHT AT OR "
            "BEFORE IT when align='day' — the first day is a whole day even "
            "when the chain starts in the middle of one."
        )
    )
    end: int | None = Field(description="Highest position on this axis.")
    boot_boundaries: list[BootBoundary] = Field(
        description="Reported apart from the series, because they are axis breaks."
    )
    wall_gaps: list[WallGap] = Field(
        description="The intervals between boots, where the ruler does not apply."
    )
    wall_follows_seq: bool = Field(
        description=(
            "Whether wall_clock_ns is non-decreasing along proved order. "
            "FALSE MEANS THE WALL AXIS REORDERS RECORDS relative to the "
            "chain, and a UI showing that axis must say so."
        )
    )
    time_trust_values: list[NamedValue] = Field(
        description=(
            "Every clock-trust level the records carry. The watermark for a "
            "wall-time view: it says whose clock this is, and how much the "
            "writer claimed for it."
        )
    )
    steps: list[TimeStepModel] = Field(
        description="Clock steps the package detected, with where and how far."
    )


class KeychainStatus(BaseModel):
    """Whether this machine has a usable secret store at all."""

    available: bool = Field(
        description=(
            "False means there is nowhere on this machine to keep an anchor — "
            "a headless box with no Secret Service, a session without "
            "credentials, or the keyring extra not installed. Distinct from "
            "'your anchor was not found', and a UI that conflates the two "
            "sends the operator to look for a value that could never have "
            "been read."
        )
    )
    detail: str = Field(
        description="What to do about it, when there is something to do."
    )


class KeychainSeedRequest(BaseModel):
    """Store a head in the secret store under an account name."""

    account: str = Field(description="Account name to store it under.")
    head: str = Field(description="The 64-character hex head.")

    @field_validator("head")
    @classmethod
    def _head_is_a_head(cls, v: str) -> str:
        """Same validation as an anchor spec, for the same reason.

        A head seeded with a typo is worse than one pasted with a typo: it
        persists, and every later check reads it back and reports a chain
        that names no record — the most alarming diagnosis this tool
        produces, caused by us.
        """
        cleaned = v.strip().lower()
        if len(cleaned) != 64 or any(c not in "0123456789abcdef" for c in cleaned):
            raise ValueError("a head is 64 hexadecimal characters")
        return cleaned


class ConsistencyProofView(BaseModel):
    """A prefix-consistency proof, as the package made it (E-07, channel 3)."""

    proof: dict[str, Any] = Field(
        description=(
            "`pala-consistency-proof/1`, the package's `to_json()`: counts, the "
            "two derived roots, the RFC 6962 path. Derived and unsigned; it "
            "re-verifies from the spec alone."
        )
    )
    verifies: bool = Field(description="The path connects the two roots (`verify()`).")
    records_here: int = Field(description="Records in this chain now.")


class ConsistencyCheckRequest(BaseModel):
    path: str = Field(description="A `pala-consistency-proof/1` document, local.")


class ConsistencyCheckView(BaseModel):
    """A proof someone holds, against this chain. Three answers, apart."""

    format: str
    first: int = Field(description="The proof's shorter count.")
    second: int = Field(description="The proof's longer count.")
    path_verifies: bool = Field(
        description="Its path connects its own two roots — says nothing of where they came from."
    )
    first_root_matches: bool | None = Field(
        description=(
            "This chain's root over its first `first` records is the proof's "
            "`first_root`: the prefix it names is intact here. Null when this "
            "chain holds fewer records."
        )
    )
    second_root_matches: bool | None = Field(
        description="The same at `second`; null when this chain holds fewer records."
    )
    records_here: int


class WatchRequest(BaseModel):
    path: str = Field(description="The file to watch, local.")
    profile: str = Field(default="none", description="Anchor profile, as for /verify.")
    poll_interval: float = Field(
        default=0.5, ge=0.1, le=10.0, description="Seconds between looks at the file."
    )


class WatchStarted(BaseModel):
    watch_id: str
    path: str
    profile: str


class WatchEvent(BaseModel):
    """One thing that happened at the tail, as the package named it (channel 9)."""

    n: int = Field(description="Cursor: events are numbered from 0 in the order they happened.")
    kind: str = Field(
        description=(
            "record, pending_tail, shrunk, recovered, anchor_seen or diagnosis "
            "(`TAIL_EVENT_KINDS`, provisional in 0.15)."
        )
    )
    seq: int | None
    record_kind: str | None = Field(description="The record's kind or type name, the package's.")
    detail: str | None = Field(description="The package's sentence, or the record's own detail.")
    at: float = Field(description="When this desk saw it, Unix seconds — not a record's time.")


class WatchState(BaseModel):
    state: Literal["watching", "stopped", "limit", "failed"]
    reason: str | None = Field(description="Why it is not watching, in words; null while it is.")
    path: str
    records: int = Field(description="Records verified so far.")
    last_seq: int | None
    by_kind: dict[str, int] = Field(description="Records by kind or type name, most first.")
    since: float = Field(description="When the watch started, Unix seconds, this desk's clock.")
    max_records: int = Field(description="Where the watch stops itself (memory: R17).")


class WatchEvents(BaseModel):
    events: list[WatchEvent]
    next: int = Field(description="The cursor to ask from next.")
    dropped: int = Field(description="Events after `after` no longer kept: the reader fell behind.")
    state: WatchState


class WatchSnapshot(BaseModel):
    """The package's batch verification over the verified prefix (channel 9)."""

    chain: ChainResult
    completeness: Completeness
    anchor: AnchorReadingModel | None
    anchor_attempts: list[AnchorAttemptModel]
    diagnosis: DiagnosisModel | None


class StatementCheckRequest(BaseModel):
    statement_path: str = Field(description="A COSE_Sign1 Signed Statement, local.")
    key_path: str = Field(description="The issuer's public key, PEM or DER, local.")


class StatementCheckView(BaseModel):
    """What the package's `verify_statement` said about a statement (E-06)."""

    accepted: bool = Field(
        description=(
            "The package accepted it: signed under this key, in the one accepted "
            "encoding, committing to this chain's head at its last_seq."
        )
    )
    code: str | None = Field(
        description="When refused: the package's code (`STATEMENT_REFUSAL_CODES`) — the "
        "check that failed, never a cause."
    )
    detail: str | None = Field(description="When refused: the package's sentence.")
    version: str | None = Field(default=None, description="v2 or v3, by its signed content type.")
    statement_id: str | None = Field(
        default=None, description="SHA-256 of the statement as signed — what to refer to it by."
    )
    head: str | None = Field(default=None, description="The head it commits to, this chain's.")
    first_seq: int | None = Field(default=None, description="The range it reports, from.")
    last_seq: int | None = Field(default=None, description="The range it reports, to.")
    root: str | None = Field(default=None, description="v3: the derived root it carries.")
    root_status: str | None = Field(
        default=None,
        description="absent (v2), recomputed (v3, matched this chain), or carried, not recomputed.",
    )
    checked_at_seq: int | None = Field(
        description="Where in this chain its head was taken; null when its last_seq is not here."
    )
    records_here: int
