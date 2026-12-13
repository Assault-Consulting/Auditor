// SPDX-FileCopyrightText: Assault Consulting
// SPDX-License-Identifier: Apache-2.0

/**
 * The whole-period strip above the Chronoscope: one column per UTC day,
 * however many months the chain spans, with a brush to pick a range.
 *
 * Built from the rail's own days (chronoscope.ts), so the strip and the day
 * list can never disagree about which day a record fell on. Heights scale
 * against the busiest day of the whole chain, as the rail's bars do, and an
 * empty day has no height at all — a visible minimum would make a quiet day
 * read as a busy one.
 */

import { tn } from "../i18n";
import type { DayRow, Segment } from "./chronoscope";

export interface PeriodBar {
  date: string;
  /** 0..1 against the busiest day. Exactly 0 for a day with no records. */
  height: number;
  count: number;
  safety: number;
  empty: boolean;
  stepped: boolean;
}

export interface MonthMark {
  /** Index of the month's first day in the strip. */
  at: number;
  /** "2026-09": the renderer names it in the reader's language. */
  month: string;
}

export interface QuietStretch {
  from: number;
  to: number;
  label: string;
}

export interface Period {
  bars: PeriodBar[];
  months: MonthMark[];
  /** Runs of empty days long enough to name on the strip. */
  quiet: QuietStretch[];
}

/** An empty run shorter than this is left to the bars to show. */
export const QUIET_NAMED_FROM = 3;

export function period(days: DayRow[]): Period {
  const busiest = days.reduce((m, d) => Math.max(m, d.count), 0);
  const bars = days.map((d) => ({
    date: d.date,
    height: busiest === 0 || d.empty ? 0 : d.count / busiest,
    count: d.count,
    safety: d.safety,
    empty: d.empty,
    stepped: d.stepped,
  }));
  const months: MonthMark[] = [];
  days.forEach((d, i) => {
    const month = d.date.slice(0, 7);
    if (i === 0 || month !== days[i - 1]!.date.slice(0, 7)) months.push({ at: i, month });
  });
  const quiet: QuietStretch[] = [];
  let start = -1;
  days.forEach((d, i) => {
    if (d.empty && start === -1) start = i;
    const ends = start !== -1 && (!d.empty || i === days.length - 1);
    if (ends) {
      const to = d.empty ? i : i - 1;
      const n = to - start + 1;
      if (n >= QUIET_NAMED_FROM) quiet.push({ from: start, to, label: tn("period.quiet", n) });
      start = -1;
    }
  });
  return { bars, months, quiet };
}

/** Indexes of the first and last selected day, or null when none is. */
export function selectedSpan(
  bars: PeriodBar[],
  range: { from: string | null; to: string | null } | null,
): { from: number; to: number } | null {
  if (range === null || bars.length === 0) return null;
  const first = bars[0]!.date;
  const last = bars[bars.length - 1]!.date;
  const from = range.from ?? first;
  const to = range.to ?? last;
  const lo = bars.findIndex((b) => b.date >= from);
  let hi = -1;
  for (let i = bars.length - 1; i >= 0; i--) {
    if (bars[i]!.date <= to) {
      hi = i;
      break;
    }
  }
  if (lo === -1 || hi === -1 || hi < lo) return null;
  return { from: lo, to: hi };
}

/** The day under a pointer at `x` across a strip `width` wide. */
export function dayAt(x: number, width: number, days: number): number {
  if (days <= 0 || width <= 0) return 0;
  return Math.min(days - 1, Math.max(0, Math.floor((x / width) * days)));
}

const DAY_NS = 86_400_000_000_000;

export interface FinePiece {
  kind: "boot" | "gap";
  /** Percent of the window, clipped to it. */
  left: number;
  width: number;
  bootId: string | null;
  firstSeq: number | null;
  lastSeq: number | null;
  /** A gap whose clock went backwards has no width to draw; it is marked. */
  backwards: boolean;
}

export interface FineStrip {
  from_ns: number;
  to_ns: number;
  pieces: FinePiece[];
  /** Day boundaries inside the window, when there are few enough to label. */
  ticks: { left: number; date: string }[];
}

/** At most this many days get a labelled tick on the fine strip. */
export const TICKED_UP_TO = 31;

/**
 * Boots and the gaps between them, placed on a real time scale across the
 * chosen days — the Chronoscope's fine strip, measured rather than listed.
 * Positions are the writer's clock: the strip is Recorded, like the rail.
 */
export function fineStrip(
  days: DayRow[],
  segments: Segment[],
  span: { from: number; to: number } | null,
): FineStrip | null {
  if (days.length === 0) return null;
  const a = span?.from ?? 0;
  const b = span?.to ?? days.length - 1;
  const from_ns = days[a]!.start_ns;
  const to_ns = days[b]!.start_ns + DAY_NS;
  const width = to_ns - from_ns;
  const pieces: FinePiece[] = [];
  for (const s of segments) {
    const backwards = s.kind === "gap" && s.to_ns < s.from_ns;
    const lo = Math.min(s.from_ns, s.to_ns);
    const hi = Math.max(s.from_ns, s.to_ns);
    if (hi < from_ns || lo > to_ns) continue;
    const l = Math.max(lo, from_ns);
    const r = Math.min(hi, to_ns);
    pieces.push({
      kind: s.kind,
      left: ((l - from_ns) / width) * 100,
      width: backwards ? 0 : ((r - l) / width) * 100,
      bootId: s.kind === "boot" ? s.boot_id : null,
      firstSeq: s.kind === "boot" ? s.first_seq : null,
      lastSeq: s.kind === "boot" ? s.last_seq : null,
      backwards,
    });
  }
  const ticks =
    b - a + 1 <= TICKED_UP_TO
      ? days.slice(a, b + 1).map((d) => ({ left: ((d.start_ns - from_ns) / width) * 100, date: d.date }))
      : [];
  return { from_ns, to_ns, pieces, ticks };
}
