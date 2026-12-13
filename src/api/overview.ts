// SPDX-FileCopyrightText: Assault Consulting
// SPDX-License-Identifier: Apache-2.0

/**
 * The Overview tab's view model: what needs attention, the chain in
 * numbers, and its boots as one strip.
 *
 * Pure, like every view model here. The Overview only *orders* facts that
 * other panels already state; it never adds a verdict of its own. In
 * particular it never says "all clear": an empty attention list is shown
 * as "nothing in this list", which is a statement about the list, not
 * about the chain.
 */

import { t, tn } from "../i18n";
import type { AdvisoryItemModel } from "./generated/types";
import type { BootRow, SpanRow } from "./browse";
import type { DiagnosisCard } from "./diagnosis";
import type { SafetyGroup } from "./safety";
import type { Panel } from "./verdict";

/** Where a click on an attention line takes the reader. */
export type AttentionGo =
  | { to: "record"; seq: number }
  | { to: "tab"; tab: "safety" | "time" | "overview" }
  | { to: "anchors" };

export interface AttentionItem {
  /**
   * `broken` only for a failed question — the one thing on this screen
   * that is a finding about the chain's integrity. Everything else is
   * `notice` (a person should look) or `info` (a qualification).
   */
  tone: "broken" | "notice" | "info";
  title: string;
  detail: string | null;
  go: AttentionGo | null;
  /** The button's words, when there is somewhere to go. */
  action: string | null;
}

export interface AttentionInput {
  panels: Panel[];
  failure: DiagnosisCard | null;
  safety: SafetyGroup[] | null;
  advisory: AdvisoryItemModel[] | null;
  boots: BootRow[] | null;
  /** True when the check ran against the "none" profile. */
  noAnchor: boolean;
}

/** At most this many unacknowledged incidents are listed one by one. */
export const UNACKED_LISTED = 3;

export function attention(input: AttentionInput): AttentionItem[] {
  const out: AttentionItem[] = [];

  if (input.failure !== null) {
    const f = input.failure;
    out.push({
      tone: "broken",
      title: f.atSeq !== null ? t("overview.broken_at", { title: f.title, seq: f.atSeq }) : f.title,
      detail: f.whereToLook[0] ?? null,
      go: f.atSeq !== null ? { to: "record", seq: f.atSeq } : null,
      action: f.atSeq !== null ? t("overview.go_to_record", { seq: f.atSeq }) : null,
    });
  }

  if (input.safety !== null) {
    const unacked = input.safety.flatMap((g) => g.records.filter((r) => r.acknowledged === false));
    for (const r of unacked.slice(0, UNACKED_LISTED)) {
      out.push({
        tone: "notice",
        title: t("overview.unacked", { seq: r.seq }),
        detail: [r.detail === null ? null : `«${r.detail}»`, t("overview.in_boot", { boot: r.bootId.slice(0, 8) })]
          .filter((x) => x !== null)
          .join(" · "),
        go: { to: "record", seq: r.seq },
        action: t("overview.open_record"),
      });
    }
    if (unacked.length > UNACKED_LISTED) {
      out.push({
        tone: "notice",
        title: tn("overview.unacked_more", unacked.length - UNACKED_LISTED),
        detail: null,
        go: { to: "tab", tab: "safety" },
        action: t("overview.open_safety"),
      });
    }
  }

  const q2 = input.panels.find((p) => p.index === "02");
  if (input.noAnchor && q2 !== undefined && q2.standing === "not-checked") {
    out.push({
      tone: "info",
      title: t("overview.no_anchor"),
      detail: t("overview.no_anchor_detail"),
      go: { to: "anchors" },
      action: t("overview.choose_anchor"),
    });
  }

  if (input.advisory !== null && input.advisory.length > 0) {
    const first = input.advisory.find((a) => a.at_seq !== null);
    out.push({
      tone: "info",
      title: tn("overview.advisory", input.advisory.length),
      detail: t("overview.advisory_detail"),
      go: first?.at_seq != null ? { to: "record", seq: first.at_seq } : { to: "tab", tab: "overview" },
      action: first?.at_seq != null ? t("overview.go_to_record", { seq: first.at_seq }) : null,
    });
  }

  if (input.boots !== null) {
    const stepped = input.boots.filter((b) => b.clock_changed).length;
    if (stepped > 0) {
      out.push({
        tone: "info",
        title: tn("overview.clock_changed", stepped),
        detail: t("overview.clock_changed_detail"),
        go: { to: "tab", tab: "time" },
        action: t("overview.open_time"),
      });
    }
  }

  return out;
}

export interface SummaryRow {
  label: string;
  value: string;
}

export function summary(input: {
  records: number;
  boots: BootRow[] | null;
  spans: SpanRow[] | null;
  safety: SafetyGroup[] | null;
}): SummaryRow[] {
  const rows: SummaryRow[] = [{ label: t("overview.sum.records"), value: String(input.records) }];
  if (input.boots !== null) rows.push({ label: t("overview.sum.boots"), value: String(input.boots.length) });
  if (input.spans !== null) {
    const open = input.spans.filter((s) => s.extent === "unclosed").length;
    rows.push({
      label: t("overview.sum.spans"),
      value: open === 0 ? t("overview.sum.spans_all_closed", { n: input.spans.length })
        : t("overview.sum.spans_open", { n: input.spans.length, open }),
    });
  }
  if (input.safety !== null) {
    const all = input.safety.flatMap((g) => g.records);
    const asked = all.filter((r) => r.acknowledged !== null);
    const acked = asked.filter((r) => r.acknowledged === true).length;
    rows.push({ label: t("overview.sum.safety"), value: String(all.length) });
    if (asked.length > 0) {
      rows.push({
        label: t("overview.sum.incidents"),
        value: t("overview.sum.incidents_value", { n: asked.length, acked }),
      });
    }
  }
  return rows;
}

export interface BootBand {
  bootId: string;
  first: number;
  last: number;
  /** Relative width: the boot's record count. */
  weight: number;
  safety: number;
  unacked: number;
}

/** One band per boot, in chain order, with its SAFETY counts. */
export function bootBands(boots: BootRow[], safety: SafetyGroup[] | null): BootBand[] {
  const records = safety === null ? [] : safety.flatMap((g) => g.records);
  return boots.map((b) => {
    const mine = records.filter((r) => r.seq >= b.first_seq && r.seq <= b.last_seq);
    return {
      bootId: b.boot_id,
      first: b.first_seq,
      last: b.last_seq,
      weight: Math.max(1, b.record_count),
      safety: mine.length,
      unacked: mine.filter((r) => r.acknowledged === false).length,
    };
  });
}
