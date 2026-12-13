// SPDX-FileCopyrightText: Assault Consulting
// SPDX-License-Identifier: Apache-2.0

import { describe as group, expect, it } from "vitest";

import type { DayRow } from "./chronoscope";
import { dayAt, fineStrip, period, QUIET_NAMED_FROM, selectedSpan } from "./period";

const day = (date: string, count: number, safety = 0): DayRow => ({
  date,
  start_ns: 0,
  count,
  safety,
  anchor: 0,
  empty: count === 0,
  stepped: false,
});

function days(from: string, counts: number[]): DayRow[] {
  const start = Date.parse(`${from}T00:00:00Z`);
  return counts.map((c, i) => day(new Date(start + i * 86_400_000).toISOString().slice(0, 10), c));
}

group("period", () => {
  it("scales against the busiest day and gives an empty day no height", () => {
    const p = period(days("2026-09-01", [10, 0, 40, 20]));
    expect(p.bars.map((b) => b.height)).toEqual([0.25, 0, 1, 0.5]);
  });

  it("marks each month where it begins, across a year end", () => {
    const p = period(days("2026-11-29", new Array(40).fill(1)));
    expect(p.months.map((m) => m.month)).toEqual(["2026-11", "2026-12", "2027-01"]);
    expect(p.months[1]!.at).toBe(2);
  });

  it("names quiet stretches from the threshold up, the last day included", () => {
    const counts = [5, ...new Array(QUIET_NAMED_FROM - 1).fill(0), 5, ...new Array(14).fill(0)];
    const p = period(days("2026-10-01", counts));
    expect(p.quiet).toHaveLength(1);
    expect(p.quiet[0]).toMatchObject({ from: QUIET_NAMED_FROM + 1, to: counts.length - 1 });
  });
});

group("selectedSpan", () => {
  const bars = period(days("2026-12-01", new Array(13).fill(1))).bars;

  it("maps a chip range to indexes, an open end running to the edge", () => {
    expect(selectedSpan(bars, { from: "2026-12-07", to: "2026-12-09" })).toEqual({ from: 6, to: 8 });
    expect(selectedSpan(bars, { from: "2026-12-07", to: null })).toEqual({ from: 6, to: 12 });
    expect(selectedSpan(bars, null)).toBeNull();
  });

  it("is null for a range outside the chain", () => {
    expect(selectedSpan(bars, { from: "2027-01-01", to: "2027-01-02" })).toBeNull();
  });
});

group("dayAt", () => {
  it("clamps to the strip", () => {
    expect(dayAt(-5, 100, 10)).toBe(0);
    expect(dayAt(55, 100, 10)).toBe(5);
    expect(dayAt(100, 100, 10)).toBe(9);
  });
});

group("fineStrip", () => {
  const D = 86_400_000_000_000;
  const ds = days("2026-12-07", [5, 5, 0]).map((d, i) => ({ ...d, start_ns: i * D }));
  const boot = (id: string, from: number, to: number) =>
    ({ kind: "boot", boot_id: id, first_seq: 0, last_seq: 1, from_ns: from, to_ns: to, ruler: true }) as const;
  const gap = (from: number, to: number) =>
    ({ kind: "gap", after_boot_id: "a", before_boot_id: "b", from_ns: from, to_ns: to, duration_ns: to - from, ruler: false }) as const;

  it("places boots and gaps on the time scale of the whole chain", () => {
    const f = fineStrip(ds, [boot("a", 0, D / 2), gap(D / 2, D), boot("b", D, D + D / 2)], null)!;
    expect(f.pieces.map((p) => [p.kind, Math.round(p.left), Math.round(p.width)])).toEqual([
      ["boot", 0, 17],
      ["gap", 17, 17],
      ["boot", 33, 17],
    ]);
    expect(f.ticks.map((t) => t.date)).toEqual(["2026-12-07", "2026-12-08", "2026-12-09"]);
  });

  it("clips to the chosen days and drops what lies outside", () => {
    const f = fineStrip(ds, [boot("a", 0, D / 2), boot("b", D - D / 4, D + D / 2)], { from: 1, to: 1 })!;
    expect(f.pieces).toHaveLength(1);
    expect(f.pieces[0]).toMatchObject({ bootId: "b", left: 0, width: 50 });
  });

  it("marks a gap whose clock went backwards and gives it no width", () => {
    const f = fineStrip(ds, [gap(D, D / 2)], null)!;
    expect(f.pieces[0]).toMatchObject({ backwards: true, width: 0 });
  });
});
