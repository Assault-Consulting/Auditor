// SPDX-FileCopyrightText: Assault Consulting
// SPDX-License-Identifier: Apache-2.0
//
// GENERATED FILE — do not edit.
//
// Produced by scripts/generate_api_client.py from the sidecar's OpenAPI
// schema. CI regenerates this and fails on any difference, so an edit here
// is reverted by the next run rather than merged.
//
// To change these types, change the response model in
// sidecar/auditor_sidecar/models.py and run:
//
//     python scripts/generate_api_client.py

/**
 * One thing worth a human's attention that changes no verdict.
 */
export interface AdvisoryItemModel {
  /** Stable key, e.g. mono_regression_in_boot. */
  code: string;
  /** Where, when the item has a location. */
  at_seq: number | null;
  /** Hex boot identifier, when scoped to one. */
  boot_id: string | null;
  /** The package's description of this item. */
  detail: string | null;
}

/**
 * The advisory channel, carried apart from the verdict on purpose.
 */
export interface AdvisoryModel {
  /** How many items. */
  count: number;
  /** The items themselves. */
  items: Array<AdvisoryItemModel>;
  /** Carried in the payload rather than left to the UI. A consumer that receives advisory items beside chain_ok will eventually treat them as part of it. */
  note?: string;
  /** The note's name among the package's fixed sentences (R19, `palimpsests.audit.report.NOTES`): what a catalog translates. */
  note_id?: string;
}

/**
 * One source that was consulted, and what came back.
 */
export interface AnchorAttemptModel {
  /** 'manual', 'file', 'keychain' or 'pkcs11'. */
  source_kind: string;
  /** Which one — a path, or free text. */
  source_detail: string;
  /** 'answered', 'absent' or 'error'. Three states, never two: absent is normal, error is a source that exists and could not be read, and merging them would hide a corrupt anchor file behind 'no anchor configured'. */
  outcome: string;
  /** Why, when the outcome is 'error'. */
  error: string | null;
}

/**
 * How often this boot anchored its head.
 *
 * The widest gap is the useful figure: it is how long the chain went
 * without an external witness, and therefore how wide an "existed by"
 * bracket would be for records inside it.
 */
export interface AnchorCadenceModel {
  /** Anchor records written during this boot. */
  count: number;
  /** Longest interval between anchors, in nanoseconds. */
  widest_gap_ns: number | null;
}

/**
 * An ordered list of places to look for a trusted head.
 *
 * Order is meaningful and is the user's: the first source that answers wins,
 * and the ones before it are reported as tried. That is why resolution is
 * availability-first — a source that errors does not stop the walk — and why
 * the provenance view has to show what was skipped rather than only what
 * answered.
 */
export interface AnchorProfile {
  /** Profile name, used as the verify parameter. */
  name: string;
  /** Tried in order; the first that answers is used. */
  sources: Array<AnchorSourceSpec>;
}

/**
 * The head that answered, and where it came from.
 */
export interface AnchorReadingModel {
  /** Which kind of source answered. */
  source_kind: string;
  /** Which particular one. */
  source_detail: string;
  /** When the source was read. */
  observed_at_ns: number | null;
  /** The hex head this check was made against. */
  head: string;
}

/**
 * One place a trusted head might live.
 *
 * The shell owns the concrete sources; the package owns what a head means
 * (L2). A spec is therefore plain data — no package type appears in a
 * request model.
 */
export interface AnchorSourceSpec {
  /** 'manual', 'file', 'keychain' or 'pkcs11'. */
  kind: string;
  /** For kind='manual': the 64-character hex head, as handed over. */
  head?: string | null;
  /** For kind='file': path to a FileAnchor head file. */
  path?: string | null;
  /** For kind='keychain': the account name the head is stored under. The service name is fixed by the application, so this is the only part an operator chooses. */
  account?: string | null;
  /** For kind='pkcs11': path to the PKCS#11 module the token speaks through (a .so, .dylib or .dll). */
  module_path?: string | null;
  /** For kind='pkcs11': the label of the token holding the head. */
  token_label?: string | null;
  /** For kind='pkcs11': the label of the data object on the token. Omitted means the package's own default, 'pala-anchor-head'. */
  object_label?: string | null;
  /** For kind='pkcs11': the keychain account holding the token's user PIN. Required, and a keychain account rather than the PIN itself: profiles are returned in full by GET /anchors/profiles, so a PIN carried here would be readable by anyone holding the session token. Required because a head the package itself writes is invisible to a session without one, and would read as absent while present. */
  pin_account?: string | null;
  /** Free text shown beside this source in the provenance view. */
  detail?: string;
}

/**
 * Where this installation keeps its anchor profiles.
 */
export interface AnchorStore {
  /** The profiles file, or null when kept in memory only. */
  path: string | null;
  /** Why the file could not be read, or null. While set, the file is left as it is and every change to a profile is refused. */
  problem: string | null;
}

/**
 * Where one boot begins and ends, on both axes.
 *
 * Rendered as an axis break rather than a seam (§C-03). `monotonic_ns`
 * resets across a boot, so no duration spans one — and nothing in this
 * payload computes one that does.
 */
export interface BootBoundary {
  /** Hex boot identifier. */
  boot_id: string;
  /** First record of this boot. */
  first_seq: number;
  /** Last record of this boot. */
  last_seq: number;
  /** Wall clock at its first record. */
  first_wall_ns: number;
  /** Wall clock at its last record. */
  last_wall_ns: number;
}

/**
 * One boot, with the statistics the package computes for it.
 *
 * A boot is the unit that matters for reading time: `monotonic_ns` resets
 * across a boundary, so no duration spans one.
 */
export interface BootView {
  /** Hex boot identifier. */
  boot_id: string;
  /** First record in this boot. */
  first_seq: number;
  /** Last record in this boot. */
  last_seq: number;
  /** Records written during it. */
  record_count: number;
  /** Every wall-clock trust level seen inside this boot. More than one means the clock changed status mid-boot, which qualifies every wall-time claim in it — so the set is carried rather than reduced to the latest. */
  time_trust_values: Array<NamedValue>;
  /** Where this boot recovered a truncated tail, when it did. Null is the ordinary case rather than a missing value. */
  recovery_seq: number | null;
  /** Monotonic span of this boot, computed by the package. */
  uptime_ns: number | null;
  anchors: AnchorCadenceModel;
  spans: SpanStatsModel;
}

/**
 * Question one, first half: do these records link to each other?
 *
 * Always answerable. It needs no key and no anchor — only the bytes in
 * front of it — which is why it is the one question a chain can never
 * decline to answer.
 *
 * **It is a header walk.** Whether each record still *is* the bytes its
 * header claims is a separate question, answered by
 * :class:`ContainerCheck`. A consumer that renders `chain_ok` alone will
 * show a sound file when a body has been swapped.
 */
export interface ChainResult {
  /** Whether every record header links to its predecessor. Headers only — see ContainerCheck.body_digest_mismatches for whether the bodies still match their digests. */
  chain_ok: boolean;
  /** Records the verifier walked. */
  count: number;
  /** Hex digest of the last record in the chain. */
  head: string;
  /** Sequence numbers where prev_hash does not name the predecessor. */
  breaks: Array<number>;
  /** Skipped sequence numbers. A gap is a break whether or not the hashes on either side happen to link. */
  gaps: Array<number>;
  /** (seq, reason) pairs for normative MUSTs the record broke. Kept as pairs: a seq without its reason is a number nobody can act on. */
  violations: Array<Array<unknown>>;
  /** (seq, code) pairs, parallel to `violations` (U24, palimpsests 0.14). The CODE is what a consumer branches on — an open vocabulary (as of 0.14: prefix_absent, genesis_not_first, genesis_prev_hash_nonzero, header_len_mismatch, malformed_tlv, time_trust_undefined, time_unknown_with_wall_clock, empty_body_digest_nonzero, nonempty_body_digest_zero, encrypted_body_too_short); the reason in `violations` is the verifier's sentence, never parsed. */
  violation_codes?: Array<Array<unknown>>;
  /** Records with an unknown format version or record type. Chain-checked and reported, never rejected — the verifier not understanding a record is not the same as the record being wrong. */
  uninterpretable: Array<number>;
}

/**
 * What the container *is*, stated before any verdict about it.
 *
 * Separate from the verification result on purpose: a reader of a report
 * must be able to confirm they are holding the same artifact the check ran
 * against, independently of whether that check passed.
 */
export interface ChainSubject {
  /** The file's name, for display only. */
  filename: string;
  /** Absolute path as opened. */
  path: string;
  /** File size on disk, in bytes. */
  bytes: number;
  /** SHA-256 of the file as opened. Identifies the artifact; a report naming only a filename identifies nothing. */
  sha256: string;
  /** Number of records the reader found. */
  records: number;
  /** Lowest sequence number present. */
  first_seq: number | null;
  /** Highest sequence number present. */
  last_seq: number | null;
  /** Distinct boot identifiers present. */
  boots: number;
  /** Distinct spans present. */
  spans: number;
  /** Every assurance tier the chain's records carry, not just the latest. More than one means the platform guarantee changed mid-chain, and the verdict wording cannot then be a single sentence — so the set is reported rather than reduced. */
  assurance_tiers: Array<NamedValue>;
  /** Every wall-clock trust level the chain's records carry. More than one means the writer's clock changed status mid-chain, which qualifies every wall-time claim in the file. */
  time_trust_values: Array<NamedValue>;
}

/**
 * Question two: is what I hold all of it?
 *
 * The only question that can go unasked, and the answer must say so.
 */
export interface Completeness {
  /** True, False, or null. Null means NO ANCHOR ANSWERED — either none was configured, or every source in the profile was absent — so the question was never asked. It is not a pass and must never be rendered as one. */
  complete_to_anchor: boolean | null;
  /** Records present beyond the anchored head, when there are any. */
  anchor_lag: number | null;
  /** The verifier's sentence explaining an incomplete answer. */
  anchor_reason: string | null;
}

export interface ConsistencyCheckRequest {
  /** A `pala-consistency-proof/1` document, local. */
  path: string;
}

/**
 * A proof someone holds, against this chain. Three answers, apart.
 */
export interface ConsistencyCheckView {
  format: string;
  /** The proof's shorter count. */
  first: number;
  /** The proof's longer count. */
  second: number;
  /** Its path connects its own two roots — says nothing of where they came from. */
  path_verifies: boolean;
  /** This chain's root over its first `first` records is the proof's `first_root`: the prefix it names is intact here. Null when this chain holds fewer records. */
  first_root_matches: boolean | null;
  /** The same at `second`; null when this chain holds fewer records. */
  second_root_matches: boolean | null;
  records_here: number;
}

/**
 * A prefix-consistency proof, as the package made it (E-07, channel 3).
 */
export interface ConsistencyProofView {
  /** `pala-consistency-proof/1`, the package's `to_json()`: counts, the two derived roots, the RFC 6962 path. Derived and unsigned; it re-verifies from the spec alone. */
  proof: Record<string, unknown>;
  /** The path connects the two roots (`verify()`). */
  verifies: boolean;
  /** Records in this chain now. */
  records_here: number;
}

/**
 * Whether each record is the bytes its own header claims.
 *
 * A different question from the one `ChainResult` answers. The chain is
 * about how records link to each other; this is about whether a record's
 * body still hashes to the `body_digest` its header carries.
 *
 * `AuditReader.verify()` does not perform this comparison — that is by
 * design, and it is why verification needs no keys. The walk comes from the
 * package's report builder, so the shell never decides what a body digest
 * means.
 */
export interface ContainerCheck {
  /** Whether the container parsed end to end as PALA-1. */
  well_formed: boolean;
  /** The parser's sentence, when it could not finish. */
  malformed: string | null;
  /** Bytes the parser consumed. */
  bytes_parsed: number;
  /** Bytes in the file. */
  bytes_total: number;
  /** Sequence numbers whose body does not hash to the digest their header carries. NON-EMPTY MEANS THE HEADER CHAIN CAN STILL BE INTACT — a swapped body leaves every link verifying, so a consumer that renders chain_ok alone would show a sound file. The answer to 'is what I hold internally consistent?' requires this list to be empty as well. */
  body_digest_mismatches: Array<number>;
}

/**
 * What a SEGMENT_CONTINUATION declares (inference profile r6, §3.2).
 */
export interface ContinuationModel {
  /** SEG_INDEX; the GENESIS segment is 0. */
  segment_index: number;
  /** SEG_PREDECESSOR_HEAD, hex — the head the previous segment ended at. */
  predecessor_head: string;
  /** SEG_RETENTION_S — the declared retention floor in seconds; 0 is none. */
  retention_s: number;
  /** SEG_PRIOR_ROOT, hex — the derived root of every record before this one, as the writer declared it. */
  prior_root: string;
}

/**
 * What the failure looks like, rather than that there was one.
 *
 * The pattern is the machine-readable part and a consumer may key visuals
 * off it. The narrative is the package's own sentence, carried verbatim:
 * a shell may show a localised sentence beside it, never instead of it, or
 * the report stops saying what the verifier said.
 */
export interface DiagnosisModel {
  /** The package's pattern, an open vocabulary (a newer verifier may add one; a consumer renders an unknown one with the narrative). As of 0.15: empty_container, not_a_container, truncated_tail, declared_continuation, continuation_contradicts_manifest, prefix_absent, seq_gap, chain_break, record_violation, unanchored_tail, replaced_or_rolled_back. */
  pattern: string;
  /** Where, when the pattern has a location. */
  at_seq: number | null;
  /** Which question the diagnosis is about (`Diagnosis.question`, 0.15): the panel its sentence belongs under. Null for a pattern the package does not place — shown, unguided. */
  question?: "consistency" | "completeness" | null;
  /** What the verifier expected to find. */
  expected: string | null;
  /** The verifier's own description, verbatim. */
  narrative: string;
  /** For record_violation: the violation's code (U24, palimpsests 0.14), the machine field to branch on — `expected` carries the reason as a sentence. Null for every other pattern. */
  code?: string | null;
}

export interface HTTPValidationError {
  detail?: Array<ValidationError>;
}

/**
 * Where one fixed-header field sits in a record's bytes — the package's
 * `HEADER_FIELDS` entry, copied (R8).
 */
export interface HeaderFieldSpan {
  /** The package's name for the field. */
  name: string;
  /** From the record's first byte. */
  offset: number;
  /** In bytes. */
  length: number;
}

/**
 * One boot's statistics, as the package computes them (U3).
 */
export interface HealthBoot {
  boot_id: string;
  first_seq: number;
  last_seq: number;
  records: number;
  /** By the writer's monotonic clock, within this boot only. */
  uptime_ns: number | null;
  /** Every trust level the boot's records carry. */
  time_trust: Array<NamedValue>;
  recovery_seq: number | null;
  /** ANCHOR records in this boot. */
  anchors: number;
  /** Monotonic distance between consecutive anchors in this boot, the package's. */
  anchor_gaps_ns: Array<number>;
  widest_anchor_gap_ns: number | null;
  spans_closed: number;
  spans_open: number;
  span_open_rate: number | null;
  span_median_ns: number | null;
  lifecycle: HealthLifecycle;
}

/**
 * A detail text that recurs among SAFETY records: a pattern, not an episode.
 */
export interface HealthDetail {
  detail: string;
  kind: string;
  count: number;
  first_seq: number;
}

/**
 * One boot's drift, as `drift_series` gives it (channel 5).
 */
export interface HealthDrift {
  boot_id: string;
  /** Wall against monotonic, parts per million; null with fewer than two points. */
  slope_ppm: number | null;
  /** How many records the slope was taken over. */
  points: number;
  /** Every trust level named in the boot. */
  time_trusts: Array<string>;
}

/**
 * SAFETY records of one kind, in total and per boot — counted in proved order.
 */
export interface HealthKind {
  kind: string;
  total: number;
  per_boot: Array<HealthKindBoot>;
}

export interface HealthKindBoot {
  boot_id: string;
  count: number;
}

/**
 * Whether the boot's writer marked its open and close (profile r8, 0.15).
 */
export interface HealthLifecycle {
  /** `closed`: WRITER_CLOSE is the boot's last record. `stopped`: the writer marked its open, a later boot follows, and no close came — the package's advisory `boot_ended_without_close`. `last_unclosed`: the last boot, open — still being written or stopped for good; the chain cannot tell which. `unmarked`: the writer does not mark its open and close (before profile r8, or turned off). */
  state: "closed" | "stopped" | "last_unclosed" | "unmarked";
  /** WRITER_OPEN's detail: the writer's name and version. */
  writer: string | null;
  open_seq: number | null;
  close_seq: number | null;
}

/**
 * One stretch of the chain under one origin in force (E-03).
 */
export interface HealthOrigin {
  /** 'active', 'unloaded' (a MODEL_UNLOAD ended one) or 'not_stated' (none declared yet). */
  state: string;
  first_seq: number;
  last_seq: number;
  /** Records in the stretch, by proved order. */
  records: number;
  /** The origin in force, as the writer declared it (L3: a claim). */
  origin: OriginModel | null;
  /** What differs from the stretch before, comparing the package's fields: 'model_digest', 'config_digest', 'role', 'loaded', 'unloaded', 'not_stated', 'declared_again'. Empty for the first stretch. */
  changed: Array<string>;
  safety_total: number;
  safety_by_kind: Array<HealthOriginCount>;
}

export interface HealthOriginCount {
  kind: string;
  count: number;
}

/**
 * Liveness, and the identity of the verifier behind this service.
 *
 * The verifier identity is part of the liveness answer rather than a
 * separate endpoint because a verification result is only meaningful
 * alongside the verifier that produced it. A shell that knows the service is
 * up but not what it is linked against knows less than it needs.
 */
export interface HealthResponse {
  /** 'ok' when the service is serving. */
  status: string;
  /** Version of this sidecar. */
  version: string;
  /** The verifier package and version, e.g. 'palimpsests 0.8.0'. */
  package: string;
  /** The wire format the linked verifier implements, e.g. 'PALA-1 format_version 1'. */
  spec: string;
  /** Whether the session token gate is enforced. False means the sidecar was started without a token and any local process can reach it — a development affordance, never a supported configuration. */
  authenticated: boolean;
}

/**
 * A discontinuity of the writer's clock, as the package classes it (U2).
 */
export interface HealthStep {
  seq: number;
  boot_id: string;
  /** `step`, `regression` or `slew` — the package's class. */
  kind: string;
  /** How far the wall clock moved against the monotonic one. */
  delta_ns: number;
}

/**
 * The writer's wall clock from one boot's last record to the next boot's first.
 */
export interface HealthWallGap {
  after_boot_id: string;
  before_boot_id: string;
  /** Negative when the clock reads earlier after the restart. */
  duration_ns: number;
}

/**
 * Store a head in the secret store under an account name.
 */
export interface KeychainSeedRequest {
  /** Account name to store it under. */
  account: string;
  /** The 64-character hex head. */
  head: string;
}

/**
 * Whether this machine has a usable secret store at all.
 */
export interface KeychainStatus {
  /** False means there is nowhere on this machine to keep an anchor — a headless box with no Secret Service, a session without credentials, or the keyring extra not installed. Distinct from 'your anchor was not found', and a UI that conflates the two sends the operator to look for a value that could never have been read. */
  available: boolean;
  /** What to do about it, when there is something to do. */
  detail: string;
}

/**
 * The segments manifest a verdict consulted (U17, palimpsests 0.13).
 *
 * A segment whose first record declares a continuation is diagnosed
 * against `<stem>.segments.json` beside it. That second file is part of
 * what the verdict is about, so it is named and fingerprinted here, and
 * the session refuses to answer once either file has changed.
 */
export interface ManifestReadingModel {
  /** The manifest looked for; null when there was no path to derive it from (the file is not named <stem>.<digits>). */
  path: string | null;
  /** matches / contradicts / declared_only — as the diagnosis used it. */
  status: string;
  /** Hex SHA-256 of the bytes the package read and judged; null when no file was read. */
  sha256: string | null;
  /** The package's reason, when the status is not plain. Verbatim. */
  detail: string | null;
}

/**
 * A header enum value, with the package's name for it.
 *
 * Both halves travel. The name is what a person reads; the number is what
 * survives a name table changing and what can be checked against the
 * specification. `name` is null when this verifier build has no name for
 * the value — which is a real answer, and better than a label invented to
 * fill the gap.
 */
export interface NamedValue {
  /** The raw header value. */
  value: number;
  /** The package's name, or null if this build does not know it. */
  name: string | null;
}

/**
 * The record nearest an instant, by the writer's clock (C-09c).
 *
 * Every field that qualifies the answer travels with it. "Nearest to
 * 22:41" is decided by `wall_clock_ns`, a Recorded claim, so the answer is
 * a statement about the writer's clock, never about when something
 * happened.
 */
export interface NearestRecord {
  /** The record found. */
  seq: number;
  /** Its writer's clock reading. */
  wall_clock_ns: number;
  /** The instant asked about, as received. */
  asked_ns: number;
  /** wall_clock_ns − asked_ns. Signed: negative means the record's clock reads before the instant asked about. */
  delta_ns: number;
  /** Always 'recorded'. Carried rather than implied, so no consumer can present this as a proved position in the history. */
  basis: string;
  /** The writer's own status for its clock at that record. */
  time_trust: NamedValue;
  /** Whether the writer's clock is non-decreasing along proved order across the file. FALSE MEANS 'NEAREST' IS A STATEMENT ABOUT THE CLOCK ONLY: records far apart in the chain can sit next to each other in wall time, and a UI must say so. */
  wall_follows_seq: boolean;
  /** Whether the package's step catalogue reports a clock step in this record's boot — a stepped boot measures two clocks. */
  boot_clock_stepped: boolean;
  /** How many OTHER records sit at exactly the same distance. Ties resolve to the lowest seq; the count makes that choice visible rather than silent. */
  equally_near: number;
}

/**
 * What was running when a record was written.
 *
 * Every field is a **Recorded** claim: the writer declared it, and nothing
 * in the chain proves the process was actually running that model. The
 * digests let a reader compare against an artifact they hold; they do not
 * establish what produced the records.
 */
export interface OriginModel {
  /** The declared role, e.g. 'engine.native'. */
  role: string;
  /** Hex digest of the model as the writer declared it. */
  model_digest: string;
  /** Hex digest of the configuration as the writer declared it. */
  config_digest: string;
  /** The record that declared this origin. A reader can jump to it and see the declaration rather than take this on trust — the same reason every other claim here names its source. */
  since_seq: number;
  /** Free text the writer attached, when it attached any. */
  detail: string | null;
}

/**
 * What F9 needs said about a record's origin — three states, not
 * the two `AuditReader.origin_at()` alone can tell apart.
 *
 * `origin_at()` returns null for two different facts: nothing has
 * been declared yet, and something was declared and then explicitly
 * unloaded (a MODEL_UNLOAD record) — both leave its running state at
 * null. `unloaded_at()` (U11, released 0.11.0) is the package's own
 * way to tell them apart, additive to `origin_at()` rather than a
 * change to it.
 */
export interface OriginState {
  /** One of: active, unloaded, not_stated. 'active' means a model is declared running — see `origin` below. 'unloaded' means one was declared and then explicitly ended by a MODEL_UNLOAD. 'not_stated' means nothing has been declared at or before this record at all. */
  state: string;
  /** The declared origin, present only when state is 'active'. */
  origin: OriginModel | null;
}

/**
 * A tool event's payload digest in the form it was written (profile r10 §12).
 *
 * `plain` is the unkeyed SHA-256 of the canonical arguments or result: a
 * guessed value can be tested against it by anyone holding the chain.
 * `keyed` is an HMAC under a key derived for this one record from a segment
 * key kept outside the chain: without that key it confirms nothing. `none`
 * means the event carries no digest, which the profile allows.
 */
export interface PayloadDigestModel {
  /** 'plain', 'keyed' or 'none', as the package reads it. */
  form: string;
  /** The 32 bytes, hex; null for 'none' or a wrong length. */
  digest: string | null;
  /** For 'keyed': the segment key's id. */
  key_id: number | null;
  /** What breaks §12.2, as the package names it (both_forms, keyed_without_key_id, key_id_without_keyed, zero_key_id, bad_length); null when nothing does. */
  problem: string | null;
}

/**
 * One record as the file holds it, with the package's maps of it (C-06d).
 *
 * The bytes are the package's `record_bytes_at`, never re-encoded. Every
 * span is the package's; a byte no span covers is shown, unnamed.
 */
export interface RecordBytesView {
  /** Sequence number. */
  seq: number;
  /** Position within this file, zero-based. */
  index: number;
  /** Where the record starts in the file, in bytes. */
  offset: number;
  /** The fixed header and its TLVs as stored, lowercase hex. */
  header_hex: string;
  /** The body as stored — ciphertext for an encrypted one — up to body_shown bytes, lowercase hex. The body starts where the header ends. */
  body_hex: string;
  /** The stored body's whole length in bytes. */
  body_len: number;
  /** How many of the body's bytes body_hex carries. Less than body_len means the rest was not sent, never that it is absent. */
  body_shown: number;
  /** The fixed header's fields. Null when the package does not accept this header — an unknown format version among the cases — since the map would then name a layout this record may not have. */
  header_fields: Array<HeaderFieldSpan> | null;
  /** The header's TLVs, in order; null exactly when header_fields is. */
  header_tlvs: Array<TlvSpan> | null;
  /** The body's TLVs, in order. Null when the package gives no TLV layout for this body: a header it rejects, an encrypted body, an empty or a malformed one. Offsets may lie past body_shown. */
  body_tlvs: Array<TlvSpan> | null;
}

/**
 * Record health (E-03, F12): the record as an artefact, never its content.
 *
 * Every figure is the package's detection, copied, or a count of it. No
 * threshold is applied and nothing is called anomalous; advisory, and it
 * never touches the verdict.
 */
export interface RecordHealthView {
  boots: Array<HealthBoot>;
  steps: Array<HealthStep>;
  wall_gaps: Array<HealthWallGap>;
  /** Per boot, in chain order: the package's `drift_series`, copied. */
  drift: Array<HealthDrift>;
  /** The clock the drift figures are measured on. */
  drift_note: string;
  /** That clock by name among the package's HEALTH_BASES (R19). */
  drift_basis_id: string;
  safety_total: number;
  safety_by_kind: Array<HealthKind>;
  /** Details seen more than once, most frequent first, at most twenty. */
  recurring_details: Array<HealthDetail>;
  /** SAFETY records against the origin in force, one entry per stretch of the chain between origin changes, in chain order — a count, never an interpretation. */
  origins: Array<HealthOrigin>;
}

/**
 * A window onto the records.
 *
 * Paginated because a chain has no bound: a container from a busy
 * deployment can hold millions of records, and an endpoint that serialised
 * all of them would fail in the situation where the tool is most needed.
 */
export interface RecordPage {
  records: Array<RecordView>;
  /** First sequence number this window could include. */
  offset: number;
  /** Most records this window would return. */
  limit: number;
  /** Records that MATCHED THE FILTERS, not records in the file. With no filters the two are the same, which is why this field could quietly say the wrong thing once filters existed: a total counting everything would print '3 of 40000' above three rows that are the only three there are. */
  total: number;
  /** Whether records remain past this window. Stated rather than left to be inferred from len(records) == limit, which is ambiguous when a window ends exactly on the last record. */
  has_more: boolean;
  /** With a text filter: how many records passed every other filter but have an encrypted body, so their detail could not be searched. Null when no text was asked for. A non-zero value means 'no match' is not the whole answer. */
  unsearched?: number | null;
}

/**
 * One record, as structure rather than as content.
 *
 * Header fields and the shape of the body. What is *inside* a record is a
 * separate view with its own decisions about keys and redaction.
 */
export interface RecordView {
  /** Sequence number. */
  seq: number;
  /** Position of this record within THIS FILE, zero-based. Distinct from seq, which a rotated or segmented chain does not start at zero and does not number contiguously across a gap — index always does, because it counts what this file actually holds. */
  index: number;
  /** Raw record type. */
  record_type: number;
  /** The package's name for the type, or null if unknown to this build. */
  type_name: string | null;
  /** Raw kind, for types that carry one. */
  kind: number | null;
  /** The package's name for the kind. Null where the record type has no kind at all — GENESIS, BOOT and ANCHOR do not — which is not the same as a kind this build cannot name. */
  kind_name: string | null;
  /** Hex boot identifier. */
  boot_id: string;
  /** Hex span identifier, or null when the record is in no span. PALA-1 spells that as sixteen zero bytes; this field reports null rather than a span named 00000000… */
  span_id: string | null;
  /** The enclosing span, when there is one. */
  parent_span_id: string | null;
  /** Hex hash of the predecessor's header, or null for a record declaring it has none. PALA-1 spells 'no predecessor' as thirty-two zero bytes — the GENESIS convention (§4.2: 'no predecessor' and 'predecessor removed' must be distinguishable, which is the entire reason GENESIS is a type) — so this field reports null rather than a hash of all zeros, the same choice span_id already makes for 'no span'. This is the record's OWN CLAIM about its predecessor, unverified here: whether it actually matches the predecessor's hash is a chain-link fact, not a structural one, and belongs to /verify, not to this view. */
  prev_hash: string | null;
  /** This record's own hex hash (U10, palimpsests 0.11.0) — the SHA-256 the package computes over the header bytes. Always present, even for a record whose header did not otherwise decode: the hash is over the raw bytes, which the chain check hashes regardless of whether this view could read their fields. */
  record_hash: string;
  /** The seq of the record prev_hash names, or null when there is none in this file. NOT seq - 1: the hash chain links by position in this container (the record immediately before this one), never by seq value, and a seq gap is a wholly independent fact — a rotated or segmented chain can have both at once. Null at the first record in this file, whether that is GENESIS's own declared zero predecessor or a segment's first record naming a predecessor outside this container: either way, nothing here to jump to. */
  prev_seq: number | null;
  /** The writer's wall clock. A Recorded claim, qualified by time_trust. */
  wall_clock_ns: number;
  /** Monotonic clock. Comparable only within one boot. */
  monotonic_ns: number;
  assurance_tier: NamedValue;
  time_trust: NamedValue;
  /** Body length in bytes. */
  body_len: number;
  /** TLV types present in the body, or null when this view has none to show — a record type with no body, an encrypted body, or one this build cannot parse. Distinct from [], which would mean a decoded body containing nothing. */
  body_tlv_types: Array<number> | null;
  /** Encryption key identifier, or null when the body is not encrypted. */
  key_id: number | null;
  /** For an INCIDENT_CANDIDATE: whether a hash-verified OVERSIGHT_ACK names it (U13, released 0.11.0). Null for every other kind — 'not acknowledged' and 'not the kind of record that gets acknowledged' are different facts, and collapsing them to false would claim something about a record that never made the claim. Which ack is `acknowledged_by`. */
  acknowledged: boolean | null;
  /** For an INCIDENT_CANDIDATE: the seq of the OVERSIGHT_ACK that acknowledges it, from the package's hash-verified resolution (acknowledged_candidates(), 0.12.0). Null when not acknowledged, and for every other kind. An ack whose reference does not verify never appears here; the advisory channel names it instead. */
  acknowledged_by: number | null;
  /** For an OVERSIGHT_ACK: the seq of the candidate it verifiably acknowledges — the same resolution read backwards. Null for an ack whose reference does not verify, which must not look like it acknowledges anything, and for every other kind. */
  acknowledges: number | null;
  /** For an acknowledged INCIDENT_CANDIDATE: wall_clock(ack) − wall_clock(candidate), a RECORDED figure — two claims of the writer's clock subtracted, never proved. Computed only when both records are in the same boot: across a restart the clock may have been set, and a number would span a period nobody observed. acknowledged_by non-null with this null means exactly that — a cross-boot pair. Can be negative, when the writer's clock went backwards; shown as it is rather than clamped. */
  ack_latency_ns: number | null;
  /** For an OVERSIGHT_ACK: the operator id the writer recorded, hex. Pseudonymous by design (16 bytes the writer chose); this application never resolves it to a person. Null for every record that carries none. */
  operator_id: string | null;
  /** For an OVERSIGHT_ACK: the disposition the writer recorded, with the package's name for it (e.g. DISMISSED). Null for every record that carries none. */
  disposition: NamedValue | null;
  /** On a TOOL_CALL or TOOL_RESULT: how the serving layer learned of it (EVT_SOURCE, inference profile r5), with the package's name — 'parsed-from-wire', the runtime's own observation of a loop it mediated, or 'reported-by-client', the client's assertion faithfully recorded. The chain proves a reported call was reported, what it digested and when — NEVER THAT THE TOOL ACTUALLY RAN. An evidence-quality mark, never a trust upgrade. Null on every other record, where the mark has no meaning; name null for a value this build cannot interpret. */
  source: NamedValue | null;
  /** On a TOOL_RESULT: the outcome the writer recorded (EVT_OUTCOME), with the package's name — 'ok', 'error', 'timeout', 'cancelled', or 'unobserved' (r6: the result returned and the recording vantage could not observe whether it failed). 'ok' IS A RETURN, NOT A CONFIRMED EFFECT (profile note 5), and a reader cannot treat it as 'the tool did not fail'. Null on every other record, and on a result missing the tag; name null for a value this build cannot interpret. */
  outcome?: NamedValue | null;
  /** Seq of the KEY_SHRED that shreds this record, resolved in the chain and key_id-matched (U15, released 0.11.0), or null when it is not currently shredded. A KEY_SHRED's own target_seqs can name any record, so no kind is excluded structurally — null here means 'not shredded', not 'not shreddable'. */
  shredded_by: number | null;
  /** EVT_DETAIL, decoded generically for any record type that carries one — EVENT and SAFETY bodies, the same scope `kind` already has (U12, released 0.11.0). Null when the record carries no detail at all, never an empty string. */
  detail: string | null;
  /** On a SEGMENT_CONTINUATION (kind 11): what the writer declared at the cut, as the package decodes it. Null on every other record, and on a kind-11 record that is not well formed (the advisory channel reports that). A declaration, never evidence that the records it describes exist. */
  continuation?: ContinuationModel | null;
  /** On a KEY_SHRED: its erasure note as the package decodes it (`decode_shred`). A declaration; whether its targets exist and carried the key is `shredded_by` and the advisories. Null elsewhere. */
  shred?: ShredNoteModel | null;
  /** On a TOOL_CALL or TOOL_RESULT: its payload digest as the package decodes it (`decode_payload_digest`, provisional until 1.0). Null elsewhere. */
  payload_digest?: PayloadDigestModel | null;
  /** On a REPORTS_REFUSED (kind 14, profile r9): the route and its four counts as the package decodes them. Null on every other record and on one that is not well formed. */
  reports_refused?: ReportsRefusedModel | null;
  /** How many SAFETY records in this container carry this exact detail text, this one included (F8: 'detail text and a recurrence count for identical details'). Scoped to SAFETY the way `acknowledged` is scoped to INCIDENT_CANDIDATE: null for a non-SAFETY record (not applicable) and for a SAFETY record with no detail (nothing to count) — never 0, since a detail that exists recurs at least once, itself. */
  recurrence_count: number | null;
}

/**
 * The package's verification report, passed through whole (D-01).
 *
 * Auditor does not build reports (ADR-0001): `build_report` does, and its
 * verdict comes from `derive_verdict`, the package's one verdict rule. This
 * response carries the report as the package returned it, and the exact
 * JSON text the package serialised, so a copy is the package's bytes.
 */
export interface ReportResponse {
  /** The session this report is about. */
  session_id: string;
  /** Digest of the file as opened. Repeated beside the report so the two cannot be separated. */
  subject_sha256: string;
  /** The report's own format id, e.g. 'pala-verification-report/2' (palimpsests 0.15). */
  format: string;
  /** The report's verdict as the package derived it (`derive_verdict`): 'sound', 'partial', 'empty' (report /2) or 'violation'. Copied from the report, never re-derived here. */
  verdict: string;
  /** The report object, exactly as `build_report` returned it. */
  report: Record<string, unknown>;
  /** The report as the package serialised it (`to_json_bytes`), UTF-8. What a copy or an export carries. */
  json_text: string;
  /** The same report as the package renders it (`render_html`, channel 2 since palimpsests 0.14): one self-contained HTML page — no script, no link, no outbound URL. Built from the same report object, never by this application. */
  html_text: string;
}

/**
 * What a REPORTS_REFUSED counted (inference profile r9, §3.4).
 *
 * The counts stood as written, since the serving layer started. A count of
 * requests to a reporting route — never of tool events, and never who sent
 * them: the serving layer did not learn that.
 */
export interface ReportsRefusedModel {
  /** EVT_ROUTE — the reporting route. */
  route: string;
  /** Refused for an absent or empty credential. */
  refused_empty: number;
  /** Refused for a credential that is not the serving layer's. */
  refused_wrong: number;
  /** Accepted on the same route. */
  accepted: number;
  /** Read and rejected: answered with an error other than the credential's. */
  rejected: number;
}

/**
 * One segment of a set, as the package checked it (U18).
 */
export interface SegmentCheckView {
  /** The name the manifest gives it, or a live tail's own. */
  file: string;
  /** Where it is on this machine, when present. Local, for this screen (T6). */
  path: string | null;
  /** False only for a rotating writer's live tail, found by its link. */
  listed: boolean;
  /** The file is on disk. */
  present: boolean;
  /** Its records and bodies hold from its declared start; null when absent. */
  verified: boolean | null;
  /** Its last record is the manifest's head; null when that cannot be checked. */
  head_matches: boolean | null;
  /** Its declared predecessor is the previous entry's head. */
  seam_ok: boolean;
  /** Why something did not hold, in the package's words. */
  detail: string | null;
  /** The manifest entry's first seq (R16, 0.15). Declared, never verified: for a segment that is gone, the only evidence left of it. */
  declared_first_seq?: number | null;
  /** The entry's last seq, declared. */
  declared_last_seq?: number | null;
  /** The entry's head, declared, hex. */
  declared_head?: string | null;
}

export interface SegmentSetRequest {
  /** A `pala-segments/1` manifest, e.g. `chain.segments.json`. */
  path: string;
}

/**
 * A segmented chain verified as one set (§22.1, U18).
 *
 * Two answers, as the package keeps them: consistent (everything present
 * holds and agrees with the manifest) and complete (that, with nothing
 * listed missing, starting at a GENESIS). Retention makes a set
 * incomplete, never inconsistent.
 */
export interface SegmentSetView {
  /** Local, for this screen (T6). */
  manifest_path: string;
  /** Over the manifest bytes the package read and judged. */
  manifest_sha256: string;
  consistent: boolean;
  complete: boolean;
  /** The last segment present that verified: its head. */
  head: string | null;
  /** Listed in the manifest, not on disk. */
  absent: Array<string>;
  segments: Array<SegmentCheckView>;
}

/**
 * Open a container.
 */
export interface SessionRequest {
  /** Absolute path to a .pala container. */
  path: string;
}

/**
 * A session over one open container.
 */
export interface SessionResponse {
  /** Opaque handle for subsequent calls. */
  session_id: string;
  /** What this session is about. */
  subject: ChainSubject;
  /** The verifier package and wire format behind this session. Carried on the session rather than fetched separately, because a result is only meaningful alongside the verifier that produced it. */
  verifier: Record<string, string>;
}

/**
 * A KEY_SHRED's erasure note as the writer declared it (profile §8).
 */
export interface ShredNoteModel {
  /** The destroyed key, from the header; null: not declared. */
  key_id: number | null;
  /** SHRED_REASON — its value, and the package's name (null: unknown). */
  reason: NamedValue;
  /** SHRED_TARGET_SEQS as written; empty when absent. */
  target_seqs: Array<number>;
  /** SHRED_DETAIL — a ticket or request reference. */
  detail: string | null;
}

/**
 * Spans opened during this boot, and how many were left open.
 */
export interface SpanStatsModel {
  /** Spans that have an end record. */
  closed: number;
  /** Spans opened and never closed. Evidence of an interrupted operation, not a defect in the log. */
  open: number;
  /** Open spans as a fraction, or null when there were no spans. */
  open_rate: number | null;
  /** Median closed-span duration, or null when none closed. */
  median_duration_ns: number | null;
}

/**
 * One span, and the records it covers.
 */
export interface SpanView {
  /** Hex span identifier. */
  span_id: string;
  /** The enclosing span, or null at the top level. */
  parent_span_id: string | null;
  /** The SPAN_START record, or null when it is not in this file. */
  start_seq: number | null;
  /** The SPAN_END record, or NULL FOR A SPAN NEVER CLOSED. Null is first-class evidence — an interrupted operation looks exactly like this — and must never be filled in with the last record seen. */
  end_seq: number | null;
  /** Records carrying this span id. */
  record_count: number;
  /** Their sequence numbers. */
  record_seqs: Array<number>;
}

export interface StatementCheckRequest {
  /** A COSE_Sign1 Signed Statement, local. */
  statement_path: string;
  /** The issuer's public key, PEM or DER, local. */
  key_path: string;
}

/**
 * What the package's `verify_statement` said about a statement (E-06).
 */
export interface StatementCheckView {
  /** The package accepted it: signed under this key, in the one accepted encoding, committing to this chain's head at its last_seq. */
  accepted: boolean;
  /** When refused: the package's code (`STATEMENT_REFUSAL_CODES`) — the check that failed, never a cause. */
  code: string | null;
  /** When refused: the package's sentence. */
  detail: string | null;
  /** v2 or v3, by its signed content type. */
  version?: string | null;
  /** SHA-256 of the statement as signed — what to refer to it by. */
  statement_id?: string | null;
  /** The head it commits to, this chain's. */
  head?: string | null;
  /** The range it reports, from. */
  first_seq?: number | null;
  /** The range it reports, to. */
  last_seq?: number | null;
  /** v3: the derived root it carries. */
  root?: string | null;
  /** absent (v2), recomputed (v3, matched this chain), or carried, not recomputed. */
  root_status?: string | null;
  /** Where in this chain its head was taken; null when its last_seq is not here. */
  checked_at_seq: number | null;
  records_here: number;
}

/**
 * A step in the writer's clock, as the package detected it.
 */
export interface TimeStepModel {
  /** Where the step was detected. */
  seq: number;
  /** The package's name for the kind of step. */
  kind: string;
  /** How far the clock moved. */
  delta_ns: number;
  /** Which boot it happened in. */
  boot_id: string;
}

/**
 * Record density along one axis, and what breaks the ruler.
 *
 * **Two axes, and they are not interchangeable (L3).** `seq` is proved
 * order: the hash chain establishes it and nothing can reorder it. `wall`
 * is the writer's clock — a recorded claim, qualified by `time_trust`.
 */
export interface Timeline {
  /** 'seq' or 'wall'. */
  axis: string;
  /** Null for uniform buckets, 'day' when each bucket is one UTC calendar day. A CONSUMER RENDERING DATES MUST CHECK THIS: a date printed from a uniform bucket's start is a date the records inside it may not have happened on, because such a bucket straddles midnight. */
  align: string | null;
  /** 'proved' for the seq axis, 'recorded' for the wall axis. Carried as its own field rather than left to be derived from `axis`, so a consumer cannot label a wall chart 'proved' by reading the wrong one. */
  basis: string;
  /** Equal-width intervals covering the range, empty ones included. How many there are depends on `align`: without it the range is divided into at most the number requested; with 'day' each is one calendar day and the count is however many days the chain spans. */
  buckets: Array<TimelineBucket>;
  /** Where the first bucket begins. Equal to the lowest position on this axis for uniform buckets, and THE UTC MIDNIGHT AT OR BEFORE IT when align='day' — the first day is a whole day even when the chain starts in the middle of one. */
  start: number | null;
  /** Highest position on this axis. */
  end: number | null;
  /** Reported apart from the series, because they are axis breaks. */
  boot_boundaries: Array<BootBoundary>;
  /** The intervals between boots, where the ruler does not apply. */
  wall_gaps: Array<WallGap>;
  /** Whether wall_clock_ns is non-decreasing along proved order. FALSE MEANS THE WALL AXIS REORDERS RECORDS relative to the chain, and a UI showing that axis must say so. */
  wall_follows_seq: boolean;
  /** Every clock-trust level the records carry. The watermark for a wall-time view: it says whose clock this is, and how much the writer claimed for it. */
  time_trust_values: Array<NamedValue>;
  /** Clock steps the package detected, with where and how far. */
  steps: Array<TimeStepModel>;
}

/**
 * One interval of the axis, and what fell inside it.
 *
 * Present even when empty. An empty stretch is a fact about the chain —
 * the quiet week, the gap between boots — and a series that omitted empty
 * buckets would draw a dense chain out of a sparse one.
 */
export interface TimelineBucket {
  /** First position in this bucket, inclusive. */
  start: number;
  /** Last position in this bucket, inclusive. */
  end: number;
  /** Records in it. */
  count: number;
  /** How many of them are SAFETY records. */
  safety: number;
  /** How many of them are ANCHOR records. */
  anchor: number;
  /** Whether the writer's clock stepped inside this bucket. On the wall axis a stepped bucket is measuring two different clocks, so its width means nothing — a UI must mark it rather than draw it like the others. */
  stepped: boolean;
}

/**
 * One TLV's value, where the package says it sits (U31).
 */
export interface TlvSpan {
  /** The TLV's raw type number. */
  type: number;
  /** Where the VALUE starts, from the record's first byte. The bytes that introduce it are not given a span of their own: the package names the value, and nothing here works out the rest. */
  value_offset: number;
  /** The value's length in bytes. */
  length: number;
}

export interface ValidationError {
  loc: Array<string | number>;
  msg: string;
  type: string;
  input?: unknown;
  ctx?: Record<string, unknown>;
}

/**
 * The verifier's answer, passed through rather than summarised.
 *
 * There is deliberately no single "valid" field. The three questions have
 * three separate answers, one of which can be "not asked", and any field
 * that collapsed them would be the shell deciding what a verdict means.
 */
export interface VerificationResponse {
  /** The session this answer is about. */
  session_id: string;
  /** Digest of the file this answer describes. Repeated here so a verification result cannot be separated from its subject. */
  subject_sha256: string;
  /** Package and wire format behind it. */
  verifier: Record<string, string>;
  chain: ChainResult;
  /** The body-digest walk. Required rather than optional: a response that could omit it would let a consumer answer question one from the header chain alone. */
  container: ContainerCheck;
  /** Question one in the package's one answer (`is_consistent()`, 0.15): the header chain links, the container walks to its end, and every body matches its digest — `consistency.ok` in `pala verify --json`, `consistent` in the export and the bundle. True for a file with no records, which is not a log found intact. */
  consistent: boolean;
  completeness: Completeness;
  /** The source that answered, or null when none did. A completeness answer is worth exactly as much as the anchor behind it, so the two are never separated. */
  anchor: AnchorReadingModel | null;
  /** Every source consulted, in order, including those that were absent or failed. The answering source alone would let a UI present it as 'the' anchor while silently skipping a source the operator believed was authoritative. */
  anchor_attempts: Array<AnchorAttemptModel>;
  /** Present only when something failed. */
  diagnosis: DiagnosisModel | null;
  /** The second file this verdict rests on, when there is one: the segments manifest a continuation diagnosis was decided against. Null when the verdict consulted no manifest. */
  manifest?: ManifestReadingModel | null;
  advisory: AdvisoryModel;
  /** Where this check went in the local witness log (E-05): its entry, or why none was written. Null only for a response built without a log. */
  witness?: WitnessMark | null;
}

/**
 * The wall-clock distance between one boot's end and the next one's start.
 *
 * Reported with both ends so a consumer can hatch the interval and **remove
 * the ruler inside it**: the clock is unverifiable while the system is
 * down, which is a statement about the gap rather than about the records
 * on either side.
 */
export interface WallGap {
  /** The boot that ended. */
  after_boot_id: string;
  /** The boot that started. */
  before_boot_id: string;
  /** Wall clock at the earlier boot's last record. */
  from_wall_ns: number;
  /** Wall clock at the later boot's first record. */
  to_wall_ns: number;
  /** to_wall_ns minus from_wall_ns. CAN BE NEGATIVE — that means the writer's clock moved backwards across the boundary, which the ruler cannot represent and a UI must not hide. */
  duration_ns: number;
}

/**
 * One thing that happened at the tail, as the package named it (channel 9).
 */
export interface WatchEvent {
  /** Cursor: events are numbered from 0 in the order they happened. */
  n: number;
  /** record, pending_tail, shrunk, recovered, anchor_seen or diagnosis (`TAIL_EVENT_KINDS`, provisional in 0.15). */
  kind: string;
  seq: number | null;
  /** The record's kind or type name, the package's. */
  record_kind: string | null;
  /** The package's sentence, or the record's own detail. */
  detail: string | null;
  /** When this desk saw it, Unix seconds — not a record's time. */
  at: number;
}

export interface WatchEvents {
  events: Array<WatchEvent>;
  /** The cursor to ask from next. */
  next: number;
  /** Events after `after` no longer kept: the reader fell behind. */
  dropped: number;
  state: WatchState;
}

export interface WatchRequest {
  /** The file to watch, local. */
  path: string;
  /** Anchor profile, as for /verify. */
  profile?: string;
  /** Seconds between looks at the file. */
  poll_interval?: number;
}

/**
 * The package's batch verification over the verified prefix (channel 9).
 */
export interface WatchSnapshot {
  chain: ChainResult;
  completeness: Completeness;
  anchor: AnchorReadingModel | null;
  anchor_attempts: Array<AnchorAttemptModel>;
  diagnosis: DiagnosisModel | null;
}

export interface WatchStarted {
  watch_id: string;
  path: string;
  profile: string;
}

export interface WatchState {
  state: "watching" | "stopped" | "limit" | "failed";
  /** Why it is not watching, in words; null while it is. */
  reason: string | null;
  path: string;
  /** Records verified so far. */
  records: number;
  last_seq: number | null;
  /** Records by kind or type name, most first. */
  by_kind: Record<string, number>;
  /** When the watch started, Unix seconds, this desk's clock. */
  since: number;
  /** Where the watch stops itself (memory: R17). */
  max_records: number;
}

/**
 * The log's own linkage, and what it does and does not show (E-05).
 */
export interface WitnessCheckView {
  /** Where the log is on this machine. Local, for this screen (T6). */
  path: string;
  /** `auditor-witness/1`. */
  format: string;
  /** How many entries link, from the first. */
  entries: number;
  /** The last entry's hash when every entry links, else null. */
  head: string | null;
  /** The first line, one-based, that does not link; null when all do. */
  broken_at: number | null;
  /** What is wrong at that line, naming no cause. */
  reason: string | null;
  /** The last entries as stored, newest last — shown, not vouched for. */
  tail: Array<WitnessEntryView>;
}

/**
 * One entry of the witness log as stored (`auditor-witness/1`).
 */
export interface WitnessEntryView {
  n: number;
  hash: string;
  /** This machine's clock when the check ran. A claim. */
  checked_at_wall_ns?: number | null;
  /** The file: name, SHA-256, size. */
  subject?: Record<string, unknown> | null;
  /** The chain head the check saw. */
  head?: string | null;
  /** The anchor profile it ran against. */
  profile?: string | null;
  /** The anchor that answered, as the package gave it. */
  anchor?: Record<string, unknown> | null;
  /** Question two's answer, as the package gave it. */
  complete_to_anchor?: boolean | null;
}

/**
 * This check's place in the local witness log, or why it has none (E-05).
 *
 * Exactly one of ``hash`` and ``error`` is set. An unwritten entry is said,
 * never silent: a check shown with no word about the log would read as
 * witnessed.
 */
export interface WitnessMark {
  /** The entry's number, from zero. */
  n: number | null;
  /** The entry's SHA-256, hex. */
  hash: string | null;
  /** Why no entry was written. */
  error: string | null;
}
