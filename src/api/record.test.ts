// SPDX-FileCopyrightText: Assault Consulting
// SPDX-License-Identifier: Apache-2.0

/**
 * What a record card says about a record it was actually given.
 *
 * The subject is the three ambiguous-null cases `RecordView` carries:
 * an unnamed type, a kind that either does not exist or exists unnamed, and
 * a body that is absent, opaque, cleartext or undecoded. Each pair of nulls
 * means something different, and collapsing any of them is the failure
 * worth a test.
 */

import { describe as group, expect, it } from "vitest";

import {
  payloadOf,
  CONTINUATION_NOTE,
  derivedFromTelemetryNote,
  OUTCOME_CANCELLED_NOTE,
  OUTCOME_OK_NOTE,
  OUTCOME_UNOBSERVED_NOTE,
  PARSED_FROM_WIRE_NOTE,
  recordCard,
  REPORTED_BY_CLIENT_NOTE,
  reportsRefusedNote,
  shredNote,
  writerCloseNote,
  writerOpenNote,
} from "./record";
import type { RecordView } from "./generated/types";

function view(over: Partial<RecordView> = {}): RecordView {
  return {
    seq: 12,
    index: 12,
    record_type: 4,
    type_name: "EVENT",
    kind: null,
    kind_name: null,
    boot_id: "b00t",
    span_id: null,
    parent_span_id: null,
    prev_hash: "ab" + "00".repeat(31),
    record_hash: "cd" + "00".repeat(31),
    prev_seq: 11,
    wall_clock_ns: 1_700_000_000_000_000_000,
    monotonic_ns: 42,
    assurance_tier: { value: 2, name: "B" },
    time_trust: { value: 1, name: "UNSYNCED" },
    body_len: 0,
    body_tlv_types: null,
    key_id: null,
    acknowledged: null,
    shredded_by: null,
    detail: null,
    recurrence_count: null,
    acknowledged_by: null,
    acknowledges: null,
    ack_latency_ns: null,
    operator_id: null,
    disposition: null,
    source: null,
    ...over,
  };
}

// --- the type name: named, or F7's own sentence for unnamed --------------

group("what a record's type is", () => {
  it("carries the package's name when this build has one", () => {
    const card = recordCard(view({ type_name: "SAFETY" }));
    expect(card.typeLabel).toEqual({ named: true, name: "SAFETY" });
    expect(card.note).toBeNull();
  });

  it("uses F7's exact sentence for a type this build cannot name", () => {
    // Not "unknown type", not "unrecognised": the spec's own wording, so a
    // reader searching for this sentence finds the same one everywhere it
    // appears.
    const card = recordCard(view({ type_name: null }));
    expect(card.typeLabel).toEqual({ named: false });
    expect(card.note).toBe("chain-checked, not interpretable by this verifier version");
  });
});

// --- the kind: absent, unnamed, or named — three states, not two ---------

group("what a record's kind is", () => {
  it("reports no kind at all for a type that never carries one", () => {
    // GENESIS, BOOT and ANCHOR: kind is null by design, not a gap.
    const card = recordCard(view({ kind: null, kind_name: null }));
    expect(card.kindLabel).toEqual({ has: false });
  });

  it("keeps the raw number when a kind exists but this build cannot name it", () => {
    // The actual gap — distinct from "no kind at all" even though both
    // leave kind_name null.
    const card = recordCard(view({ kind: 77, kind_name: null }));
    expect(card.kindLabel).toEqual({ has: true, named: false, raw: 77 });
  });

  it("carries the package's name when this build has one", () => {
    const card = recordCard(view({ kind: 3, kind_name: "INCIDENT_CANDIDATE" }));
    expect(card.kindLabel).toEqual({ has: true, named: true, name: "INCIDENT_CANDIDATE" });
  });
});

// --- the body: none, opaque, cleartext or undecoded — never guessed at ---

group("what a record's body is", () => {
  it("is none for a record type with no body", () => {
    const card = recordCard(view({ body_len: 0, key_id: null, body_tlv_types: null }));
    expect(card.body).toEqual({ state: "none" });
  });

  it("is opaque whenever key_id says the body is encrypted", () => {
    // key_id decides this, never the presence of body_tlv_types: an
    // encrypted body has none to show, but the reason is the key, not the
    // absence.
    const card = recordCard(view({ body_len: 40, key_id: 3, body_tlv_types: null }));
    expect(card.body).toEqual({ state: "opaque" });
  });

  it("lists the TLV types present in a cleartext body", () => {
    const card = recordCard(
      view({ body_len: 12, key_id: null, body_tlv_types: [1, 4] }),
    );
    expect(card.body).toEqual({ state: "cleartext", tlvTypes: [1, 4] });
  });

  it("is cleartext-and-empty for a decoded body containing nothing, not none", () => {
    // [] and null mean different things on RecordView, and the card must
    // not fold a decoded-empty body into "no body" — the record does carry
    // one, it is just empty.
    const card = recordCard(view({ body_len: 4, key_id: null, body_tlv_types: [] }));
    expect(card.body).toEqual({ state: "cleartext", tlvTypes: [] });
  });

  it("is undecoded for a present, unencrypted body this build cannot parse", () => {
    const card = recordCard(view({ body_len: 8, key_id: null, body_tlv_types: null }));
    expect(card.body).toEqual({ state: "undecoded" });
  });
});

// --- the envelope fields pass through, formatted where they need it ------

group("the envelope", () => {
  it("carries seq, boot, span and lineage through unchanged", () => {
    const card = recordCard(
      view({ seq: 900, boot_id: "abc123", span_id: "s-1", parent_span_id: "s-0" }),
    );
    expect(card.seq).toBe(900);
    expect(card.bootId).toBe("abc123");
    expect(card.spanId).toBe("s-1");
    expect(card.parentSpanId).toBe("s-0");
  });

  it("renders wall_clock_ns as an ISO instant", () => {
    const card = recordCard(view({ wall_clock_ns: 0 }));
    expect(card.wallClockIso).toBe("1970-01-01T00:00:00.000Z");
  });

  it("carries index separately from seq", () => {
    // A rotated chain's index and seq diverge (C-06b); the card must not
    // conflate them by carrying only one.
    const card = recordCard(view({ seq: 900, index: 3 }));
    expect(card.seq).toBe(900);
    expect(card.index).toBe(3);
  });

  it("carries prev_hash through as the record's own unverified claim", () => {
    const hash = "ab" + "00".repeat(31);
    const card = recordCard(view({ prev_hash: hash }));
    expect(card.prevHash).toBe(hash);
  });

  it("carries a null prev_hash through for a GENESIS-declared record", () => {
    // The sidecar has already resolved ZERO32 to null (§_hash_or_none);
    // the card must not reinterpret it, only pass it on.
    const card = recordCard(view({ prev_hash: null }));
    expect(card.prevHash).toBeNull();
  });

  it("carries the record's own hash through (C-06c, U10)", () => {
    const hash = "ef" + "11".repeat(31);
    const card = recordCard(view({ record_hash: hash }));
    expect(card.recordHash).toBe(hash);
  });

  it("carries prev_seq through as the seq to jump to, not seq - 1", () => {
    // The sidecar has already resolved the predecessor by file position
    // (see this module's own docstring); the card must not reinterpret
    // it, only pass it on — least of all by recomputing seq - 1 itself.
    const card = recordCard(view({ seq: 900, prev_seq: 3 }));
    expect(card.prevSeq).toBe(3);
  });

  it("carries a null prev_seq through when there is nowhere to jump", () => {
    const card = recordCard(view({ prev_seq: null }));
    expect(card.prevSeq).toBeNull();
  });

  it("carries acknowledged=true through for an acked candidate (C-07c, U13)", () => {
    const card = recordCard(view({ acknowledged: true }));
    expect(card.acknowledged).toBe(true);
  });

  it("carries acknowledged=false through for an unacked candidate", () => {
    const card = recordCard(view({ acknowledged: false }));
    expect(card.acknowledged).toBe(false);
  });

  it("carries a null acknowledged through for a record that is not a candidate", () => {
    // Not false — "not acknowledged" and "not the kind of record that
    // gets acknowledged" are different facts.
    const card = recordCard(view({ acknowledged: null }));
    expect(card.acknowledged).toBeNull();
  });

  it("carries shredded_by through as the shredding record's seq (C-07c, U15)", () => {
    const card = recordCard(view({ shredded_by: 42 }));
    expect(card.shredded).toBe(42);
  });

  it("carries a null shredded through for a record that is not shredded", () => {
    const card = recordCard(view({ shredded_by: null }));
    expect(card.shredded).toBeNull();
  });

  it("carries detail through as the record's own text (C-07b, U12)", () => {
    const card = recordCard(view({ detail: "guard escalation x3" }));
    expect(card.detail).toBe("guard escalation x3");
  });

  it("carries a null detail through for a record with none", () => {
    const card = recordCard(view({ detail: null }));
    expect(card.detail).toBeNull();
  });

  it("carries recurrenceCount through for a SAFETY record with a detail", () => {
    const card = recordCard(view({ detail: "sensor timeout", recurrence_count: 2 }));
    expect(card.recurrenceCount).toBe(2);
  });

  it("carries a null recurrenceCount through for a non-SAFETY record or one with no detail", () => {
    // Not 0 — the sidecar's own distinction: nothing to count is a
    // different fact from "this detail never recurs".
    const card = recordCard(view({ recurrence_count: null }));
    expect(card.recurrenceCount).toBeNull();
  });
});

// --- the oversight loop in full (C-07c) -------------------------------------

group("which ack, read both ways", () => {
  it("carries the ack that acknowledges a candidate", () => {
    const card = recordCard(view({ acknowledged: true, acknowledged_by: 6, ack_latency_ns: 0 }));
    expect(card.acknowledgedBy).toBe(6);
  });

  it("carries the candidate an ack acknowledges, and its own fields", () => {
    const card = recordCard(
      view({
        acknowledges: 3,
        operator_id: "01".repeat(16),
        disposition: { value: 1, name: "DISMISSED" },
      }),
    );
    expect(card.acknowledges).toBe(3);
    expect(card.operatorId).toBe("01".repeat(16));
    expect(card.disposition?.name).toBe("DISMISSED");
  });
});

group("ack latency says whose clock, and when it cannot be said", () => {
  it("is absent for a candidate nobody acknowledged", () => {
    expect(recordCard(view({ acknowledged: false })).ackLatency).toBeNull();
  });

  it("names the writer's clock when it is measured", () => {
    const card = recordCard(
      view({ acknowledged: true, acknowledged_by: 6, ack_latency_ns: 125_000_000_000 }),
    );
    expect(card.ackLatency).toEqual({
      kind: "measured",
      ns: 125_000_000_000,
      text: "2 min 5 s later, by the writer's clock",
    });
  });

  it("says a cross-boot pair has no latency, rather than showing a number", () => {
    // acknowledged_by non-null with a null latency is the sidecar's way of
    // saying a restart sits between the two.
    const card = recordCard(view({ acknowledged: true, acknowledged_by: 9, ack_latency_ns: null }));
    expect(card.ackLatency?.kind).toBe("cross-boot");
    expect(card.ackLatency?.text).toContain("no latency is computed across a restart");
  });

  it("shows a backwards clock as it is, not clamped to zero", () => {
    const card = recordCard(
      view({ acknowledged: true, acknowledged_by: 6, ack_latency_ns: -5_000_000_000 }),
    );
    expect(card.ackLatency?.text).toBe("the writer's clock puts the ack 5 s before the candidate");
  });

  it("never presents the figure as proved", () => {
    const card = recordCard(
      view({ acknowledged: true, acknowledged_by: 6, ack_latency_ns: 3_600_000_000_000 }),
    );
    expect(card.ackLatency?.text).toContain("writer's clock");
    expect(card.ackLatency?.text.toLowerCase()).not.toContain("proved");
  });
});

// --- client-reported provenance (C-12) ---------------------------------------

group("the evidence mark on a tool call or result", () => {
  it("is absent on a record that cannot carry one", () => {
    expect(recordCard(view({ source: null })).source).toBeNull();
  });

  it("carries the profile's own sentence for a reported call, verbatim", () => {
    const card = recordCard(view({ source: { value: 1, name: "reported-by-client" } }));
    expect(card.source?.kind).toBe("reported");
    expect(card.source?.label).toBe("reported by client");
    expect(card.source?.note).toBe(REPORTED_BY_CLIENT_NOTE);
    // The boundary is the whole reason the mark exists.
    expect(card.source?.note).toContain("never that the tool actually ran");
  });

  it("names a wire-parsed call as the serve's observation, not as nothing", () => {
    const card = recordCard(view({ source: { value: 0, name: "parsed-from-wire" } }));
    expect(card.source?.kind).toBe("wire");
    expect(card.source?.note).toBe(PARSED_FROM_WIRE_NOTE);
  });

  it("says a telemetry-derived pair was written when the export arrived (T19, r7)", () => {
    const card = recordCard(view({ source: { value: 2, name: "derived-from-telemetry" } }));
    expect(card.source?.kind).toBe("telemetry");
    expect(card.source?.note).toBe(derivedFromTelemetryNote());
    expect(card.source?.note).toContain("not at the call");
  });

  it("shows a KEY_SHRED's note as declared, never as the erasure's proof (R4)", () => {
    const card = recordCard(
      view({
        type_name: "KEY_SHRED",
        shred: { key_id: 7, reason: { value: 1, name: null }, target_seqs: [3], detail: "erasure request E-17" },
      }),
    );
    expect(card.shredNote).toEqual({
      reason: "reason 1", targets: [3], reference: "erasure request E-17", keyId: 7, note: shredNote(),
    });
    expect(recordCard(view()).shredNote).toBeNull();
  });

  it("counts a REPORTS_REFUSED's requests, never tool events (r9)", () => {
    const card = recordCard(
      view({
        kind_name: "REPORTS_REFUSED",
        reports_refused: { route: "/v1/pala/hooks/claude", refused_empty: 4, refused_wrong: 0, accepted: 22, rejected: 0 },
      }),
    );
    expect(card.reportsRefused?.route).toBe("/v1/pala/hooks/claude");
    expect(card.reportsRefused?.counts).toBe(
      "4 refused with no credential, 0 refused with a wrong one, 0 read and rejected, 22 accepted",
    );
    expect(card.reportsRefused?.note).toBe(reportsRefusedNote());
    expect(recordCard(view()).reportsRefused).toBeNull();
  });

  it("says what the writer's own two records are (T18, r8)", () => {
    expect(recordCard(view({ kind_name: "WRITER_OPEN" })).lifecycle).toBe(writerOpenNote());
    const close = recordCard(view({ kind_name: "WRITER_CLOSE" })).lifecycle;
    expect(close).toBe(writerCloseNote());
    expect(close).toContain("anchor after the writer stops");
    expect(recordCard(view({ kind_name: "INCIDENT_CANDIDATE" })).lifecycle).toBeNull();
  });

  it("keeps an unknown value's number and guesses neither way", () => {
    // Guessing "wire" would upgrade a claim; guessing "reported" would
    // downgrade an observation.
    const card = recordCard(view({ source: { value: 7, name: null } }));
    expect(card.source?.kind).toBe("unknown");
    expect(card.source?.value).toBe(7);
    expect(card.source?.note).toBe("chain-checked, not interpretable by this verifier version");
  });

  it("never calls a reported call verified, observed or proved", () => {
    const card = recordCard(view({ source: { value: 1, name: "reported-by-client" } }));
    const text = `${card.source?.label} ${card.source?.note}`.toLowerCase();
    for (const claim of ["verified", "observed", "proved", "proven"]) {
      expect(text).not.toContain(claim);
    }
  });
});

group("a segment continuation (C-13, r6)", () => {
  const declared = {
    segment_index: 3,
    predecessor_head: "ef".repeat(32),
    retention_s: 15_552_000,
    prior_root: "12".repeat(32),
  };

  it("is null on a record that declares nothing", () => {
    expect(recordCard(view()).continuation).toBeNull();
    expect(recordCard(view({ continuation: null })).continuation).toBeNull();
  });

  it("carries the declaration as the package decoded it", () => {
    const c = recordCard(view({ kind: 11, kind_name: "SEGMENT_CONTINUATION", continuation: declared })).continuation;
    expect(c?.segmentIndex).toBe(3);
    expect(c?.predecessorHead).toBe(declared.predecessor_head);
    expect(c?.priorRoot).toBe(declared.prior_root);
  });

  it("says the retention floor in days, and says none when none was declared", () => {
    expect(recordCard(view({ continuation: declared })).continuation?.retention).toBe("180 days (15552000 s)");
    expect(recordCard(view({ continuation: { ...declared, retention_s: 0 } })).continuation?.retention).toBe(
      "none declared",
    );
    expect(recordCard(view({ continuation: { ...declared, retention_s: 90 } })).continuation?.retention).toBe(
      "90 s",
    );
  });

  it("is framed as a declaration, never as evidence", () => {
    const note = recordCard(view({ continuation: declared })).continuation?.note ?? "";
    expect(note).toBe(CONTINUATION_NOTE);
    expect(note).toContain("not evidence");
  });
});

group("a tool result's outcome (C-14, r3/r6)", () => {
  const outcome = (value: number, name: string | null) =>
    recordCard(view({ kind: 9, kind_name: "TOOL_RESULT", outcome: { value, name } })).outcome;

  it("is null on a record that carries none", () => {
    expect(recordCard(view()).outcome).toBeNull();
    expect(recordCard(view({ outcome: null })).outcome).toBeNull();
  });

  it("ok is a return, never a confirmed effect, and is not flagged", () => {
    const ok = outcome(0, "ok");
    expect(ok?.note).toBe(OUTCOME_OK_NOTE);
    expect(ok?.note).toContain("not a confirmed effect");
    expect(ok?.note).toContain("cannot treat it as");
    expect(ok?.flagged).toBe(false);
  });

  it("unobserved says the vantage could not see failure, and is flagged", () => {
    const u = outcome(4, "unobserved");
    expect(u?.note).toBe(OUTCOME_UNOBSERVED_NOTE);
    expect(u?.note).toContain("not stated");
    expect(u?.flagged).toBe(true);
  });

  it("cancelled carries the profile's three forms of abandonment", () => {
    expect(outcome(3, "cancelled")?.note).toBe(OUTCOME_CANCELLED_NOTE);
  });

  it("error and timeout carry no gloss the profile does not give, and are flagged", () => {
    for (const [value, name] of [[1, "error"], [2, "timeout"]] as const) {
      const o = outcome(value, name);
      expect(o?.label).toBe(name);
      expect(o?.note).toBeNull();
      expect(o?.flagged).toBe(true);
    }
  });

  it("an outcome this build cannot name keeps its number and is never read as ok", () => {
    const u = outcome(7, null);
    expect(u?.name).toBeNull();
    expect(u?.label).toBe("outcome 7, unknown");
    expect(u?.flagged).toBe(true);
    expect(u?.note).not.toBe(OUTCOME_OK_NOTE);
  });

  it("never claims success in any note", () => {
    for (const note of [OUTCOME_OK_NOTE, OUTCOME_UNOBSERVED_NOTE, OUTCOME_CANCELLED_NOTE]) {
      expect(note.toLowerCase()).not.toMatch(/\bsucceeded\b|\bverified\b|\bconfirmed\b(?! effect)/);
    }
  });
});

group("an outcome named like an object property is not a known one", () => {
  it("keeps its number and says this build cannot name it", () => {
    for (const name of ["constructor", "toString", "__proto__"]) {
      const card = recordCard(view({ outcome: { value: 9, name } }));
      expect(card.outcome?.name).toBeNull();
      expect(card.outcome?.label).toBe("outcome 9, unknown");
      expect(card.outcome?.flagged).toBe(true);
      expect(typeof card.outcome?.note).toBe("string");
    }
  });
});

group("a tool event's payload digest (profile r10 §12)", () => {
  const D = "ab".repeat(32);
  it("says what an unkeyed digest lets a holder of the chain do", () => {
    const card = payloadOf(view({ payload_digest: { form: "plain", digest: D, key_id: null, problem: null } }))!;
    expect(card.form).toBe("unkeyed SHA-256");
    expect(card.digest).toBe(D);
    expect(card.note).toContain("test a guessed value");
    expect(card.problem).toBeNull();
  });

  it("names a keyed digest's segment key and says it confirms nothing without the record's key", () => {
    const card = payloadOf(view({ payload_digest: { form: "keyed", digest: D, key_id: 3, problem: null } }))!;
    expect(card.form).toBe("keyed, segment key 3");
    expect(card.note).toContain("confirms nothing");
  });

  it("says a body that breaks the profile in the package's word", () => {
    const card = payloadOf(view({ payload_digest: { form: "keyed", digest: D, key_id: null, problem: "keyed_without_key_id" } }))!;
    expect(card.problem).toContain("keyed_without_key_id");
  });

  it("shows a form it does not know as the package's word, with no note", () => {
    const card = payloadOf(view({ payload_digest: { form: "sealed", digest: null, key_id: null, problem: null } }))!;
    expect(card.form).toContain("sealed");
    expect(card.note).toBe("");
  });

  it("is absent on a record that is not a tool event", () => {
    expect(payloadOf(view({ payload_digest: null }))).toBeNull();
  });
});
