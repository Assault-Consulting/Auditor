// SPDX-FileCopyrightText: Assault Consulting
// SPDX-License-Identifier: Apache-2.0

/**
 * One record, read rather than judged — the first slice of F9's inspector.
 *
 * Deliberately not all of F7. `RecordView` now carries the record's own
 * hash and the seq to jump to for its predecessor (C-06c, U10 released
 * 0.11.0) — this slice renders both. What is still missing is the raw
 * hex view with field highlighting from the package's field map (U4),
 * C-06d's own unstarted design. Rendering one against fields the sidecar
 * does not return would be inventing them on this side of the seam,
 * which is exactly what ADR-0001 rules out.
 *
 * `prevSeq` is a seq, not an index, precisely so the jump reuses the same
 * `select(seq)` every other jump in this app already uses — the search
 * bar, the origin card's `since_seq`, a records-list row. Confirmed by
 * reading the package's own link check (`IncrementalVerifier.step`)
 * before trusting it: prev_hash names the record immediately before this
 * one IN THE FILE, not the one at seq - 1 — a seq gap (rotation, a
 * segment boundary) is a wholly separate, independent fact from the hash
 * link. `prevSeq` is already resolved on that basis by the sidecar; nothing
 * here re-derives it.
 *
 * C-07c: the oversight loop in full. A candidate carries whether it is
 * acknowledged and by which ack; an ack carries which candidate it
 * verifiably acknowledges, its pseudonymous operator and its
 * disposition — all the package's own resolution and decode, read
 * through. The one figure this side computes is `ackLatency`, and it is
 * the writer's clock twice, subtracted: Recorded, never proved, and
 * withheld across a boot (see `AckLatency`).
 *
 * C-12: `source`, the evidence mark on tool calls and results (EVT_SOURCE,
 * inference profile r5). Carried with the profile's own sentences rather
 * than ours: what a reader may *claim* changes with it, and that is the
 * profile's statement to make, not this shell's.
 *
 * C-14: `outcome`, how a TOOL_RESULT ended (EVT_OUTCOME, r3; r6 adds
 * `unobserved`). The same discipline as C-12: the value is the package's,
 * and what it does and does not let a reader claim is the profile's
 * sentence, not ours — above all that `ok` is a return, never a confirmed
 * effect (note 5).
 *
 * C-07b: `detail` (EVT_DETAIL, U12) and `recurrenceCount` (how many
 * SAFETY records share this record's detail text, F8's own framing) —
 * both released 0.11.0, both wired through now.
 */

import { t, tn, verbatim } from "../i18n";
import { ownEntry } from "./own";
import type { NamedValue, RecordView } from "./generated/types";

/**
 * Whether this build has a name for the record's type.
 *
 * Not a boolean alongside the raw number, because a screen has to say the
 * same thing whichever way this comes out: an unnamed type is not an error
 * in the file, it is a gap in the verifier reading it (F7's own words:
 * "chain-checked, not interpretable by this verifier version").
 */
export type TypeLabel = { named: true; name: string } | { named: false };

function typeLabelOf(view: RecordView): TypeLabel {
  return view.type_name === null ? { named: false } : { named: true, name: view.type_name };
}

/**
 * Whether this record carries a kind, and whether this build can name it.
 *
 * Three states, not two, because `kind === null` and `kind_name === null`
 * mean different things a reader needs told apart. GENESIS, BOOT and ANCHOR
 * carry no kind at all — `kind` itself is null, by design, not a gap. A kind
 * number present with no name is the actual gap: a value this build has
 * never seen. Collapsing the two would make an ordinary GENESIS record read
 * as something the verifier failed to understand.
 */
export type KindLabel =
  | { has: false }
  | { has: true; named: true; name: string }
  | { has: true; named: false; raw: number };

function kindLabelOf(view: RecordView): KindLabel {
  if (view.kind === null) return { has: false };
  if (view.kind_name === null) return { has: true, named: false, raw: view.kind };
  return { has: true, named: true, name: view.kind_name };
}

/**
 * What the body is, in the four states `RecordView` can actually support.
 *
 * `cleartext` lists which TLV types are present, never their content —
 * decoding the values themselves is the hex-view half of C-06 this slice
 * does not build. `opaque` is `key_id`'s doing: a body is opaque because it
 * is encrypted, never because this reader declined to look at it (L4 — the
 * shell never guesses at what it cannot see).
 */
export type BodyState =
  | { state: "none" }
  | { state: "opaque" }
  | { state: "cleartext"; tlvTypes: number[] }
  | { state: "undecoded" };

function bodyStateOf(view: RecordView): BodyState {
  if (view.body_len === 0) return { state: "none" };
  if (view.key_id !== null) return { state: "opaque" };
  if (view.body_tlv_types !== null) return { state: "cleartext", tlvTypes: view.body_tlv_types };
  return { state: "undecoded" };
}

/** A wall-clock nanosecond field, rendered as an ISO instant. */
function isoOf(ns: number): string {
  return new Date(ns / 1_000_000).toISOString();
}

/** The envelope, resolved into what a card actually prints. */
export interface RecordCard {
  seq: number;
  /** Position within this file. See `RecordView.index`'s own docstring. */
  index: number;
  recordType: number;
  typeLabel: TypeLabel;
  kindLabel: KindLabel;
  bootId: string;
  spanId: string | null;
  parentSpanId: string | null;
  /**
   * The record's OWN CLAIM about its predecessor's hash, or null for a
   * record declaring it has none (GENESIS). Unverified here: whether it
   * actually matches the predecessor's own hash is what `prevSeq` lets a
   * reader check for themselves — jump there and compare `recordHash`
   * against this value — rather than something this view asserts.
   */
  prevHash: string | null;
  /**
   * This record's own hash — always present (U10). The value a reader
   * jumping here via another record's `prevSeq` would compare against.
   */
  recordHash: string;
  /**
   * The seq to jump to for the record `prevHash` names, or null when
   * there is none in this file — GENESIS's own declared zero predecessor,
   * or a segment's first record naming a predecessor outside this
   * container. Never seq - 1; see this module's own docstring for why.
   * Null is exactly when `prevHash` should render as a fact rather than
   * a link: there is nowhere here to send a reader who clicks it.
   */
  prevSeq: number | null;
  assuranceTier: NamedValue;
  timeTrust: NamedValue;
  wallClockIso: string;
  monotonicNs: number;
  body: BodyState;
  /**
   * For an INCIDENT_CANDIDATE: whether a hash-verified OVERSIGHT_ACK
   * names it (U13). Null for every other kind — "not acknowledged" and
   * "not the kind of record that gets acknowledged" are different
   * facts, and collapsing them to false would claim something about a
   * record that never made the claim. Which ack is `acknowledgedBy`.
   */
  acknowledged: boolean | null;
  /** The ack that acknowledges this candidate, by seq; null otherwise. */
  acknowledgedBy: number | null;
  /**
   * On an ack: the candidate it verifiably acknowledges. Null for an ack
   * whose reference does not verify — it must not look like it
   * acknowledges anything.
   */
  acknowledges: number | null;
  /** How long after the candidate its ack was written, by the writer's clock. */
  ackLatency: AckLatency | null;
  /** On an ack: the operator id the writer recorded, hex. Pseudonymous. */
  operatorId: string | null;
  /** On an ack: the recorded disposition, named by the package when it can. */
  disposition: NamedValue | null;
  /** On a tool call or result: how the serving layer learned of it. */
  source: SourceMark | null;
  /** On a tool result: how it ended, as the writer recorded it (C-14). */
  outcome: OutcomeMark | null;
  /**
   * On a SEGMENT_CONTINUATION: what the writer declared at the cut, as the
   * package decoded it (C-13). Null on every other record, and on a kind-11
   * record that is not well formed — the advisory lane says so.
   */
  continuation: ContinuationCard | null;
  /** On a REPORTS_REFUSED (r9): the route and its counts, worded; null elsewhere. */
  reportsRefused: ReportsRefusedCard | null;
  /** On a TOOL_CALL / TOOL_RESULT: its payload digest and what it can tell (r10). */
  payload: PayloadCard | null;
  /**
   * On the writer's own WRITER_OPEN / WRITER_CLOSE (profile r8): what the
   * record is. Null on every other record.
   */
  lifecycle: string | null;
  /**
   * Seq of the KEY_SHRED that shreds this record, resolved in the chain
   * and key_id-matched (U15), or null when it is not currently
   * shredded. Not "not shreddable" — a KEY_SHRED's own target_seqs can
   * name any record.
   */
  shredded: number | null;
  /** On a KEY_SHRED: its erasure note as declared (R4, 0.15); null elsewhere. */
  shredNote: ShredNoteCard | null;
  /**
   * EVT_DETAIL, decoded for any record type that carries one — EVENT and
   * SAFETY bodies (U12). Null when the record carries no detail at all,
   * never an empty string.
   */
  detail: string | null;
  /**
   * How many SAFETY records in this container carry this exact detail
   * text, this one included (F8, C-07b). Scoped to SAFETY the way
   * `acknowledged` is scoped to INCIDENT_CANDIDATE: null for a
   * non-SAFETY record and for a SAFETY record with no detail — never 0.
   */
  recurrenceCount: number | null;
  /**
   * F7's own sentence for an unnamed type, or null for an ordinary record.
   * Set once here rather than re-derived per render, and carried verbatim —
   * the same discipline `browse.ts` keeps for §F7's other fixed wordings.
   */
  note: string | null;
}

// F7's fixed wording (FUNCTIONALITY.md) — fixed per language, in the catalogs.
const unrecognisedNote = (): string => t("f7.unrecognised");

/**
 * The time between a candidate and its ack, as far as it can honestly be
 * said.
 *
 * - `measured`: both records are in one boot, so one clock wrote both.
 *   Still a Recorded figure — the writer's clock, subtracted — and the
 *   text says "by the writer's clock" rather than presenting a duration
 *   as fact. Negative when that clock went backwards; shown as it is,
 *   because clamping would erase the only evidence.
 * - `cross-boot`: acknowledged, but a restart sits between the two. The
 *   acknowledgement is a chain fact; the subtraction is withheld, the same
 *   reason the Chronoscope removes its ruler inside a wall gap.
 */
export type AckLatency =
  | { kind: "measured"; ns: number; text: string }
  | { kind: "cross-boot"; text: string };

/**
 * The inference profile's own words for each evidence mark (§3, r5,
 * "Source marking"), carried verbatim. Quoting rather than paraphrasing
 * is the point: the profile defines what a reader may claim from each,
 * and a shell that reworded it would be making a second, weaker claim.
 */
export const REPORTED_BY_CLIENT_NOTE = verbatim(
  "the client's assertion, faithfully recorded — the chain proves the report happened, what it digested, and when, never that the tool actually ran",
);
export const PARSED_FROM_WIRE_NOTE = verbatim("the serving layer's own observation of a loop it mediated");
/**
 * T19, profile r7: the pair was written from an exported telemetry span.
 * What matters to a reader is the time: written when the export arrived,
 * not when the call was made.
 */
export const derivedFromTelemetryNote = (): string => t("record.source.telemetry.note");

/**
 * How the serving layer learned of a tool call or result.
 *
 * `reported`, `wire` and (profile r7) `telemetry` are the values the
 * profile defines; `unknown` is a value this build cannot interpret,
 * shown with its number and F7's sentence rather than guessed into either
 * — guessing `wire` would upgrade a claim, guessing `reported` would
 * downgrade an observation, and neither is this shell's to decide.
 */
export type SourceMark =
  | { kind: "reported"; value: number; label: string; note: string }
  | { kind: "wire"; value: number; label: string; note: string }
  | { kind: "telemetry"; value: number; label: string; note: string }
  | { kind: "unknown"; value: number; label: string; note: string };

function sourceOf(view: RecordView): SourceMark | null {
  const s = view.source;
  if (s === null) return null;
  if (s.name === "reported-by-client") {
    return { kind: "reported", value: s.value, label: t("record.source.reported"), note: REPORTED_BY_CLIENT_NOTE };
  }
  if (s.name === "parsed-from-wire") {
    return { kind: "wire", value: s.value, label: t("record.source.wire"), note: PARSED_FROM_WIRE_NOTE };
  }
  if (s.name === "derived-from-telemetry") {
    return { kind: "telemetry", value: s.value, label: t("record.source.telemetry"), note: derivedFromTelemetryNote() };
  }
  return { kind: "unknown", value: s.value, label: t("record.source.unknown", { value: s.value }), note: unrecognisedNote() };
}

/**
 * T18. The writer's own two records, said for what they are. Its detail
 * (name and version) is shown as the record's detail, so not repeated here.
 */
export const writerOpenNote = (): string => t("record.writer_open");
export const writerCloseNote = (): string => t("record.writer_close");

function lifecycleOf(view: RecordView): string | null {
  if (view.kind_name === "WRITER_OPEN") return writerOpenNote();
  if (view.kind_name === "WRITER_CLOSE") return writerCloseNote();
  return null;
}

/**
 * The inference profile's own sentences for a tool result's outcome,
 * §3.1 and note 5. `ok` above all: a reader counting successes from the
 * chain would otherwise count returns, and the profile says in so many
 * words that a reader cannot treat `ok` as "the tool did not fail".
 * `error` and `timeout` get no gloss because the profile gives none — a
 * sentence of ours there would be a second, unauthorised definition.
 */
export const OUTCOME_OK_NOTE = verbatim(
  "a result payload came back and re-entered generation — a return, not a confirmed effect; a reader cannot treat it as \"the tool did not fail\"",
);
export const OUTCOME_UNOBSERVED_NOTE = verbatim(
  "the result returned and re-entered generation; whether it was a success is not stated — the recording vantage could not observe failure",
);
export const OUTCOME_CANCELLED_NOTE = verbatim(
  "abandonment: session closed, loop preempted, or a guard refusing further dispatches",
);

export interface OutcomeMark {
  /** The package's name, or null for a value this build cannot interpret. */
  name: string | null;
  value: number;
  label: string;
  /** The profile's sentence, where it gives one. */
  note: string | null;
  /** False for `ok`, the baseline; true for everything a list should flag. */
  flagged: boolean;
}

const OUTCOME_NOTES: Record<string, string | null> = {
  ok: OUTCOME_OK_NOTE,
  error: null,
  timeout: null,
  cancelled: OUTCOME_CANCELLED_NOTE,
  unobserved: OUTCOME_UNOBSERVED_NOTE,
};

export function outcomeOf(view: RecordView): OutcomeMark | null {
  const o = view.outcome ?? null;
  if (o === null) return null;
  const note = o.name === null ? undefined : ownEntry(OUTCOME_NOTES, o.name);
  if (o.name !== null && note !== undefined) {
    return { name: o.name, value: o.value, label: o.name, note, flagged: o.name !== "ok" };
  }
  // A value this build cannot name keeps its number, says so, and is
  // flagged — guessing it into "ok" would turn an unknown into a return.
  return { name: null, value: o.value, label: t("record.outcome.unknown", { value: o.value }), note: unrecognisedNote(), flagged: true };
}

/**
 * The inference profile's own framing of a continuation (§3.2, r6), kept
 * with the fields so the card can never show them as findings.
 */
export const CONTINUATION_NOTE = verbatim(
  "declared by the writer at the cut — not evidence that the earlier records exist, or that they were the ones it names",
);

export interface ContinuationCard {
  segmentIndex: number;
  predecessorHead: string;
  /** The retention floor in words; "none declared" for zero. */
  retention: string;
  priorRoot: string;
  note: string;
}

function retentionText(seconds: number): string {
  if (seconds === 0) return t("record.retention.none");
  const days = seconds / 86_400;
  if (Number.isInteger(days)) return tn("record.retention.days", days, { seconds });
  return t("record.retention.seconds", { seconds });
}

export function continuationOf(view: RecordView): ContinuationCard | null {
  const c = view.continuation ?? null;
  if (c === null) return null;
  return {
    segmentIndex: c.segment_index,
    predecessorHead: c.predecessor_head,
    retention: retentionText(c.retention_s),
    priorRoot: c.prior_root,
    note: CONTINUATION_NOTE,
  };
}

/** Profile §8: the note is the writer's declaration, never the erasure's proof. */
export const shredNote = (): string => t("record.shred.note");

export interface ShredNoteCard {
  /** The package's name for the reason, or its number when this build has none. */
  reason: string;
  targets: number[];
  /** SHRED_DETAIL — a ticket or request reference; null when none. */
  reference: string | null;
  keyId: number | null;
  note: string;
}

export function shredNoteOf(view: RecordView): ShredNoteCard | null {
  const s = view.shred ?? null;
  if (s === null) return null;
  return {
    reason: s.reason.name ?? `reason ${s.reason.value}`,
    targets: s.target_seqs,
    reference: s.detail,
    keyId: s.key_id,
    note: shredNote(),
  };
}

/**
 * Profile r9, §3.4: what a REPORTS_REFUSED says, and what it does not. A
 * count of requests to a reporting route, never of tool events, and never
 * who sent them — the serving layer did not learn that.
 */
export const reportsRefusedNote = (): string => t("record.refused.note");

export interface ReportsRefusedCard {
  route: string;
  /** The four counts in words, in the profile's order. */
  counts: string;
  note: string;
}

export function reportsRefusedOf(view: RecordView): ReportsRefusedCard | null {
  const r = view.reports_refused ?? null;
  if (r === null) return null;
  return {
    route: r.route,
    counts: t("record.refused.counts", {
      empty: r.refused_empty,
      wrong: r.refused_wrong,
      rejected: r.rejected,
      accepted: r.accepted,
    }),
    note: reportsRefusedNote(),
  };
}

export interface PayloadCard {
  /** The form, worded: unkeyed, keyed under key N, none. */
  form: string;
  /** The 32 bytes, hex; null when there are none to show. */
  digest: string | null;
  /** What the form can and cannot tell whoever holds the chain. */
  note: string;
  /** What breaks the profile, as the package names it; null when nothing. */
  problem: string | null;
}

/**
 * A tool event's payload digest (profile r10 §12, `decode_payload_digest`).
 * What a plain and a keyed digest tell is the profile's own statement; the
 * note says it so that a reader does not take a digest for the value, nor a
 * keyed one for something a guess can be tested against.
 */
export function payloadOf(view: RecordView): PayloadCard | null {
  const p = view.payload_digest ?? null;
  if (p === null) return null;
  const known = p.form === "plain" || p.form === "keyed" || p.form === "none";
  return {
    form: known
      ? p.form === "keyed"
        ? t("record.payload.keyed", { key: p.key_id ?? "?" })
        : t(`record.payload.${p.form}`)
      : t("record.payload.unknown", { form: p.form }),
    digest: p.digest,
    note: known ? t(`record.payload.${p.form}.note`) : "",
    problem: p.problem === null ? null : t("record.payload.problem", { problem: p.problem }),
  };
}

function spanText(ns: number): string {
  const s = Math.round(Math.abs(ns) / 1e9);
  if (s < 60) return t("record.span.s", { s });
  const m = Math.floor(s / 60);
  if (m < 60) return t("record.span.min", { m, s: s % 60 });
  const h = Math.floor(m / 60);
  if (h < 48) return t("record.span.h", { h, m: m % 60 });
  return t("record.span.d", { d: Math.floor(h / 24), h: h % 24 });
}

export function ackLatencyOf(view: RecordView): AckLatency | null {
  if (view.acknowledged_by === null) return null;
  const ns = view.ack_latency_ns;
  if (ns === null) {
    return {
      kind: "cross-boot",
      text: t("record.ack.cross_boot"),
    };
  }
  return {
    kind: "measured",
    ns,
    text:
      ns >= 0
        ? t("record.ack.later", { span: spanText(ns) })
        : t("record.ack.before", { span: spanText(ns) }),
  };
}

export function recordCard(view: RecordView): RecordCard {
  return {
    seq: view.seq,
    index: view.index,
    recordType: view.record_type,
    typeLabel: typeLabelOf(view),
    kindLabel: kindLabelOf(view),
    bootId: view.boot_id,
    spanId: view.span_id,
    parentSpanId: view.parent_span_id,
    prevHash: view.prev_hash,
    recordHash: view.record_hash,
    prevSeq: view.prev_seq,
    assuranceTier: view.assurance_tier,
    timeTrust: view.time_trust,
    wallClockIso: isoOf(view.wall_clock_ns),
    monotonicNs: view.monotonic_ns,
    body: bodyStateOf(view),
    acknowledged: view.acknowledged,
    acknowledgedBy: view.acknowledged_by,
    acknowledges: view.acknowledges,
    ackLatency: ackLatencyOf(view),
    operatorId: view.operator_id,
    disposition: view.disposition,
    source: sourceOf(view),
    outcome: outcomeOf(view),
    continuation: continuationOf(view),
    reportsRefused: reportsRefusedOf(view),
    payload: payloadOf(view),
    lifecycle: lifecycleOf(view),
    shredded: view.shredded_by,
    shredNote: shredNoteOf(view),
    detail: view.detail,
    recurrenceCount: view.recurrence_count,
    note: view.type_name === null ? unrecognisedNote() : null,
  };
}
