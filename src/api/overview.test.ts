// SPDX-FileCopyrightText: Assault Consulting
// SPDX-License-Identifier: Apache-2.0

import { describe as group, expect, it } from "vitest";

import { attention, bootBands, summary, UNACKED_LISTED, type AttentionInput } from "./overview";
import type { BootRow, SpanRow } from "./browse";
import type { DiagnosisCard } from "./diagnosis";
import type { SafetyGroup } from "./safety";
import type { Panel } from "./verdict";

const panel = (index: Panel["index"], standing: Panel["standing"]): Panel => ({
  index,
  question: "q",
  standing,
  answer: "",
  basis: "",
});

const rec = (seq: number, acknowledged: boolean | null, detail: string | null = null) =>
  ({ seq, acknowledged, detail, bootId: "8291332fdeadbeef" }) as unknown as SafetyGroup["records"][number];

const group1 = (records: SafetyGroup["records"]): SafetyGroup =>
  ({ kindLabel: { has: true, named: true, name: "INCIDENT_CANDIDATE" }, records }) as unknown as SafetyGroup;

const boot = (id: string, first: number, last: number, clock_changed = false): BootRow => ({
  boot_id: id,
  first_seq: first,
  last_seq: last,
  record_count: last - first + 1,
  clock_changed,
  clocks: [],
  recovered_at: null,
  notes: [],
});

const base: AttentionInput = {
  panels: [panel("01", "answered-yes"), panel("02", "answered-yes"), panel("03", "unavailable")],
  failure: null,
  safety: [],
  advisory: [],
  boots: [],
  noAnchor: false,
};

group("attention", () => {
  it("lists nothing when there is nothing to list", () => {
    expect(attention(base)).toEqual([]);
  });

  it("puts a failed check first and points at its record", () => {
    const failure = { title: "Body digest", whereToLook: ["the record"], atSeq: 105 } as DiagnosisCard;
    const items = attention({ ...base, failure, safety: [group1([rec(7, false)])] });
    expect(items[0]).toMatchObject({ tone: "broken", go: { to: "record", seq: 105 } });
    expect(items[0]!.title).toContain("105");
    expect(items[1]).toMatchObject({ tone: "notice", go: { to: "record", seq: 7 } });
  });

  it("names unacknowledged incidents only, and folds the rest into one line", () => {
    const records = [rec(1, true), rec(2, null), ...[10, 11, 12, 13, 14].map((s) => rec(s, false, "loop"))];
    const items = attention({ ...base, safety: [group1(records)] });
    expect(items).toHaveLength(UNACKED_LISTED + 1);
    expect(items.slice(0, UNACKED_LISTED).map((i) => i.go)).toEqual([
      { to: "record", seq: 10 },
      { to: "record", seq: 11 },
      { to: "record", seq: 12 },
    ]);
    expect(items[0]!.detail).toContain("«loop»");
    expect(items[0]!.detail).toContain("8291332f");
    expect(items[UNACKED_LISTED]!.go).toEqual({ to: "tab", tab: "safety" });
  });

  it("asks for an anchor only when question two went unchecked for want of one", () => {
    const unchecked = [panel("01", "answered-yes"), panel("02", "not-checked"), panel("03", "unavailable")];
    expect(attention({ ...base, panels: unchecked, noAnchor: true })[0]!.go).toEqual({ to: "anchors" });
    expect(attention({ ...base, panels: unchecked, noAnchor: false })).toEqual([]);
    expect(attention({ ...base, noAnchor: true })).toEqual([]);
  });

  it("points at the first advisory item that has a place", () => {
    const advisory = [
      { code: "a", at_seq: null, boot_id: null, detail: null },
      { code: "b", at_seq: 42, boot_id: null, detail: null },
    ];
    expect(attention({ ...base, advisory })[0]).toMatchObject({ tone: "info", go: { to: "record", seq: 42 } });
  });

  it("names boots whose clock changed, and sends the reader to the time tab", () => {
    const items = attention({ ...base, boots: [boot("a", 0, 9, true), boot("b", 10, 19)] });
    expect(items).toHaveLength(1);
    expect(items[0]!.go).toEqual({ to: "tab", tab: "time" });
  });
});

group("summary", () => {
  it("counts what it was given and leaves out what it was not", () => {
    expect(summary({ records: 5, boots: null, spans: null, safety: null })).toHaveLength(1);
    const spans = [{ extent: "closed" }, { extent: "unclosed" }] as SpanRow[];
    const rows = summary({
      records: 234,
      boots: [boot("a", 0, 1)],
      spans,
      safety: [group1([rec(1, true), rec(2, false), rec(3, null)])],
    });
    const values = rows.map((r) => r.value);
    expect(values[0]).toBe("234");
    expect(values[1]).toBe("1");
    expect(values[2]).toContain("1");
    expect(values[3]).toBe("3");
    expect(values[4]).toContain("2");
  });
});

group("bootBands", () => {
  it("gives each boot its own SAFETY counts by seq range", () => {
    const bands = bootBands(
      [boot("a", 0, 77), boot("b", 78, 173)],
      [group1([rec(19, true), rec(170, false), rec(171, null)])],
    );
    expect(bands.map((b) => [b.safety, b.unacked])).toEqual([
      [1, 0],
      [2, 1],
    ]);
    expect(bands[1]!.weight).toBe(96);
  });
});
