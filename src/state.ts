// SPDX-FileCopyrightText: Assault Consulting
// SPDX-License-Identifier: Apache-2.0

/**
 * The application's live state: what the shell reports, which chain is open,
 * which profiles exist, and the rail for the open chain.
 *
 * Split out of App.tsx when that file reached 738 lines, and the seam is not
 * arbitrary: everything here *has* to run inside React, and everything in
 * `api/bootScreen.ts` is a pure function of what these return.
 *
 * That line is what makes the other half testable — and the two pieces of
 * this application that have gone wrong most often, the wired-status panel
 * and the footnote, were on the untestable side of it purely because of
 * where they sat in a file.
 */

import { useEffect, useRef, useState } from "react";

import { chainBoots, chainSpans, chainTimeline, getOrigin, getRecord, checkSegmentSet, getRecordBytes, getRecordHealth, getRecords, getSafety, getWitness, listProfiles } from "./api/chain";
import { type BootRow, type SpanRow, bootRows, spanRows } from "./api/browse";
import { type ChainState, closeOpen, openPath, openedOf, verifyOpen } from "./api/chainState";
import { type RecordFilters, filtersKey } from "./api/filters";
import { type Chronoscope, chronoscope } from "./api/chronoscope";
import type { AnchorProfile } from "./api/generated/types";
import { isSegmentManifest, onChainFilesDropped, pickChainFile, pickSegmentManifest } from "./api/openFile";
import { type HexView, hexView } from "./api/hexView";
import { type RecordHealth, recordHealth } from "./api/health";
import type { SegmentSetView, WatchSnapshot, WatchState, WitnessCheckView } from "./api/generated/types";
import { t } from "./i18n";
import { type EventLine, PANEL_EVENTS, eventLine, startWatch, stopWatch, watchEvents, watchSnapshot } from "./api/watch";
import { type OriginCard, originCard } from "./api/origin";
import { type RecordCard, recordCard } from "./api/record";
import { nextOffset, recordsPage, type RecordsPage } from "./api/records";
import { safetyGroups, type SafetyGroup } from "./api/safety";
import { type Health, NoShellError, getHealth, getSession } from "./api/session";

/** What the shell reports, once it has answered — or why it has not. */
export type Probe =
  | { kind: "starting" }
  // The session travels with the probe rather than being fetched again when
  // a chain is opened. Asking the shell twice would be two chances to get a
  // different answer, and the token is per launch — there is only one right
  // one.
  | { kind: "ready"; health: Health; session: Awaited<ReturnType<typeof getSession>> }
  | { kind: "no-shell" }
  | { kind: "failed"; detail: string };

export function useProbe(): Probe {
  const [probe, setProbe] = useState<Probe>({ kind: "starting" });

  useEffect(() => {
    let cancelled = false;

    // The shell spawns the sidecar before the window exists, but uvicorn takes
    // a moment to bind. Poll rather than fail on the first refused connection:
    // a boot screen that gives up after 40 ms would report a working install
    // as broken.
    const deadline = Date.now() + 15_000;

    async function attempt(): Promise<void> {
      try {
        const session = await getSession();
        const health = await getHealth(session);
        if (!cancelled) setProbe({ kind: "ready", health, session });
      } catch (err) {
        if (cancelled) return;
        if (err instanceof NoShellError) {
          setProbe({ kind: "no-shell" });
          return;
        }
        if (Date.now() < deadline) {
          window.setTimeout(() => void attempt(), 300);
          return;
        }
        setProbe({
          kind: "failed",
          detail: err instanceof Error ? err.message : String(err),
        });
      }
    }

    void attempt();
    return () => {
      cancelled = true;
    };
  }, []);

  return probe;
}

/**
 * What happened when the user last reached for a file.
 *
 * Separate from {@link ChainState}, which is about the chain itself. A
 * cancelled dialog is an event in the choosing, not a state of any chain,
 * and folding the two together would make "cancelled" compete with "open"
 * for the same slot.
 */
export type Choice =
  | { kind: "idle" }
  | { kind: "cancelled" }
  | { kind: "no-shell" }
  /** More than one file was dropped, and only the first was opened. */
  | { kind: "extra-dropped"; total: number };

/**
 * The date rail for an open chain, or null until one is open.
 *
 * Fetched with `align: "day"` because a rail labels rows with dates, and a
 * uniform bucket of roughly a day straddles midnight — a record just after
 * one would be shown under the previous date.
 *
 * A failure here leaves the rail absent rather than blocking anything: the
 * verdict, the records and the diagnosis are all independent of it, and a
 * screen that refused to open a chain because its density chart failed
 * would be trading the whole tool for one panel.
 */
export function useRail(probe: Probe, chain: ChainState): Chronoscope | null {
  const [rail, setRail] = useState<Chronoscope | null>(null);
  const opened = openedOf(chain);

  useEffect(() => {
    if (probe.kind !== "ready" || opened === null) {
      setRail(null);
      return;
    }
    let cancelled = false;
    void chainTimeline(probe.session, opened.session_id, {
      axis: "wall",
      align: "day",
      // Generous: the ceiling is a refusal, not a truncation, so the number
      // only has to be larger than any chain a desk will open. A rail that
      // silently dropped its last week would look like a chain that ended
      // early.
      buckets: 2000,
    })
      .then((timeline) => {
        if (!cancelled) setRail(chronoscope(timeline));
      })
      .catch(() => {
        if (!cancelled) setRail(null);
      });
    return () => {
      cancelled = true;
    };
  }, [probe, opened]);

  return rail;
}

/**
 * A list that has been asked for, or has not, or could not be got.
 *
 * Three states rather than an array, because an empty array answers two
 * different questions the same way: "this container has none" and "the
 * request failed". That is the distinction the anchor sources keep as
 * absent-versus-error and the verdict keeps as false-versus-null, and a
 * browse list has no more right to collapse it than they do.
 *
 * The failure carries the sidecar's own sentence, so a screen can say what
 * went wrong rather than that something did.
 */
export type Listing<T> =
  | { kind: "unasked" }
  | { kind: "loaded"; rows: T[] }
  | { kind: "failed"; detail: string };

/**
 * The boots and spans of the open chain, or empty until one is open.
 *
 * Fetched together and held together because they are read together — the
 * boot list and the span list are one screen — but requested separately so
 * a sidecar that can answer one and not the other still answers one.
 *
 * A failure leaves the lists empty rather than blocking anything else, for
 * the same reason the rail does: the verdict, the diagnosis and the records
 * are all independent of this, and a screen that refused to open a chain
 * because its span list failed would trade the whole tool for one panel.
 */
export function useBrowse(
  probe: Probe,
  chain: ChainState,
): { boots: Listing<BootRow>; spans: Listing<SpanRow> } {
  const [boots, setBoots] = useState<Listing<BootRow>>({ kind: "unasked" });
  const [spans, setSpans] = useState<Listing<SpanRow>>({ kind: "unasked" });
  const opened = openedOf(chain);

  useEffect(() => {
    if (probe.kind !== "ready" || opened === null) {
      setBoots({ kind: "unasked" });
      setSpans({ kind: "unasked" });
      return;
    }
    let cancelled = false;
    const detailOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

    void chainBoots(probe.session, opened.session_id)
      .then((list) => {
        if (!cancelled) setBoots({ kind: "loaded", rows: bootRows(list) });
      })
      .catch((e: unknown) => {
        if (!cancelled) setBoots({ kind: "failed", detail: detailOf(e) });
      });
    void chainSpans(probe.session, opened.session_id)
      .then((list) => {
        if (!cancelled) setSpans({ kind: "loaded", rows: spanRows(list) });
      })
      .catch((e: unknown) => {
        if (!cancelled) setSpans({ kind: "failed", detail: detailOf(e) });
      });
    return () => {
      cancelled = true;
    };
  }, [probe, opened]);

  return { boots, spans };
}

/**
 * One thing that was asked for, or was not, or could not be got —
 * {@link Listing}'s three states without the array `Listing` assumes. A
 * record card is one thing, not a list of one, and `rows: [card]` would
 * have said otherwise to whoever read this next.
 */
export type Fetch<T> =
  | { kind: "unasked" }
  | { kind: "found"; value: T }
  | { kind: "failed"; detail: string };

/**
 * The record last asked for by sequence number, and a way to ask for
 * another.
 *
 * F9 renders the origin card "on any selected record" — this is that
 * selection. There is no seq-jump UI yet (F10, C-09); `select` is the whole
 * of the mechanism today, and a caller supplies the number however it has
 * one until a search bar exists to supply it.
 *
 * Opening a different chain drops whatever was selected in the last one: a
 * card left on screen after its container closed would go on naming a seq
 * that container's replacement may not have, or worse, one it has and means
 * something else.
 */
export function useRecord(
  probe: Probe,
  chain: ChainState,
): { record: Fetch<RecordCard>; select: (seq: number) => void } {
  const [record, setRecord] = useState<Fetch<RecordCard>>({ kind: "unasked" });
  const opened = openedOf(chain);

  useEffect(() => {
    setRecord({ kind: "unasked" });
  }, [opened?.session_id]);

  const select = (seq: number) => {
    if (probe.kind !== "ready" || opened === null) return;
    void getRecord(probe.session, opened.session_id, seq)
      .then((view) => setRecord({ kind: "found", value: recordCard(view) }))
      .catch((e: unknown) => {
        setRecord({
          kind: "failed",
          detail: e instanceof Error ? e.message : String(e),
        });
      });
  };

  return { record, select };
}

/**
 * What was declared active for the record `useRecord` currently has
 * open — F9's origin card, "rendered … on any selected record."
 *
 * Keyed off the selected record's own `seq` rather than driven by a
 * second `select` call: origin changes along the chain (the endpoint
 * requires `seq` explicitly for exactly that reason), so this hook exists
 * to keep the two fetches in lockstep with the same selection, not to add
 * a second one the caller has to drive.
 */
export function useOrigin(
  probe: Probe,
  chain: ChainState,
  seq: number | null,
): Fetch<OriginCard> {
  const [origin, setOrigin] = useState<Fetch<OriginCard>>({ kind: "unasked" });
  const opened = openedOf(chain);

  useEffect(() => {
    if (probe.kind !== "ready" || opened === null || seq === null) {
      setOrigin({ kind: "unasked" });
      return;
    }
    let cancelled = false;
    void getOrigin(probe.session, opened.session_id, seq)
      .then((model) => {
        if (!cancelled) setOrigin({ kind: "found", value: originCard(model) });
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setOrigin({
            kind: "failed",
            detail: e instanceof Error ? e.message : String(e),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [probe, opened, seq]);

  return origin;
}

/**
 * The local witness log — E-05. Asked again whenever `after` changes: the
 * caller passes the latest check's entry hash, so a new entry shows as soon
 * as it is written.
 */
export function useWitness(probe: Probe, after: string | null): Fetch<WitnessCheckView> {
  const [witness, setWitness] = useState<Fetch<WitnessCheckView>>({ kind: "unasked" });

  useEffect(() => {
    if (probe.kind !== "ready") {
      setWitness({ kind: "unasked" });
      return;
    }
    let cancelled = false;
    void getWitness(probe.session)
      .then((value) => {
        if (!cancelled) setWitness({ kind: "found", value });
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setWitness({ kind: "failed", detail: e instanceof Error ? e.message : String(e) });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [probe, after]);

  return witness;
}

/** Record health — E-03. One answer per file, asked once it is open. */
export function useRecordHealth(probe: Probe, chain: ChainState): Fetch<RecordHealth> {
  const [value, setValue] = useState<Fetch<RecordHealth>>({ kind: "unasked" });
  const opened = openedOf(chain);

  useEffect(() => {
    if (probe.kind !== "ready" || opened === null) {
      setValue({ kind: "unasked" });
      return;
    }
    let cancelled = false;
    void getRecordHealth(probe.session, opened.session_id)
      .then((h) => {
        if (!cancelled) setValue({ kind: "found", value: recordHealth(h) });
      })
      .catch((e: unknown) => {
        if (!cancelled) setValue({ kind: "failed", detail: e instanceof Error ? e.message : String(e) });
      });
    return () => {
      cancelled = true;
    };
  }, [probe, opened]);

  return value;
}

/**
 * The raw view of the selected record — C-06d. Asked for only while `shown`:
 * the bytes answer a question a reader asks on purpose, and a record
 * selected for its card should not fetch them as a side effect.
 */
export function useRecordBytes(
  probe: Probe,
  chain: ChainState,
  seq: number | null,
  shown: boolean,
): Fetch<HexView> {
  const [bytes, setBytes] = useState<Fetch<HexView>>({ kind: "unasked" });
  const opened = openedOf(chain);

  useEffect(() => {
    if (!shown || probe.kind !== "ready" || opened === null || seq === null) {
      setBytes({ kind: "unasked" });
      return;
    }
    let cancelled = false;
    void getRecordBytes(probe.session, opened.session_id, seq)
      .then((model) => {
        if (!cancelled) setBytes({ kind: "found", value: hexView(model) });
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setBytes({ kind: "failed", detail: e instanceof Error ? e.message : String(e) });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [probe, opened, seq, shown]);

  return bytes;
}

/**
 * The records list, paged — C-11.
 *
 * "Next page" asks for one past the last row's own seq, never
 * `offset + limit` — see `nextOffset` in `api/records.ts` for why the two
 * are not the same number. "Previous page" has no backward equivalent to
 * derive: the endpoint's `offset` is forward-only ("seq >= offset"), so
 * going back means remembering where this page came from, and the history
 * stack here is exactly that memory, nothing more.
 */
export function useRecords(
  probe: Probe,
  chain: ChainState,
  limit: number,
  filters: RecordFilters = {},
): {
  page: Fetch<RecordsPage>;
  next: () => void;
  prev: () => void;
  canGoBack: boolean;
  reveal: (seq: number) => void;
} {
  const [page, setPage] = useState<Fetch<RecordsPage>>({ kind: "unasked" });
  const [offset, setOffset] = useState(0);
  const [history, setHistory] = useState<number[]>([]);
  const opened = openedOf(chain);
  // Keyed by value, not identity: a caller building a fresh object each
  // render must not refetch each render. A change of question resets the
  // cursor, because an offset is a threshold inside one question's
  // matches and means nothing inside another's (C-09b).
  const key = filtersKey(filters);

  useEffect(() => {
    setOffset(0);
    setHistory([]);
  }, [opened?.session_id, key]);

  useEffect(() => {
    if (probe.kind !== "ready" || opened === null) {
      setPage({ kind: "unasked" });
      return;
    }
    let cancelled = false;
    void getRecords(probe.session, opened.session_id, { offset, limit, ...filters })
      .then((result) => {
        if (!cancelled) setPage({ kind: "found", value: recordsPage(result) });
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setPage({
            kind: "failed",
            detail: e instanceof Error ? e.message : String(e),
          });
        }
      });
    return () => {
      cancelled = true;
    };
    // `filters` is tracked through `key`, deliberately: see above.
  }, [probe, opened, offset, limit, key]);

  const next = () => {
    if (page.kind !== "found") return;
    const at = nextOffset(page.value);
    if (at === null) return;
    setHistory((h) => [...h, offset]);
    setOffset(at);
  };

  const prev = () => {
    setHistory((h) => {
      const previous = h.at(-1);
      if (previous === undefined) return h;
      setOffset(previous);
      return h.slice(0, -1);
    });
  };

  // A record chosen elsewhere (the Overview, SAFETY, a search) is brought
  // into the list, with a few rows before it for context. The page shown
  // before is kept in the history, so "previous" returns to it.
  const reveal = (seq: number) => {
    if (page.kind === "found" && page.value.rows.some((r) => r.seq === seq)) return;
    const at = Math.max(0, seq - REVEAL_CONTEXT);
    if (at === offset) return;
    setHistory((h) => [...h, offset]);
    setOffset(at);
  };

  return { page, next, prev, canGoBack: history.length > 0, reveal };
}

/** Rows shown above a record revealed in the list. */
const REVEAL_CONTEXT = 5;

/**
 * The SAFETY list, grouped by kind — F8.
 *
 * Fetched once per session, the same reason boots and spans are: the
 * question does not vary by caller, unlike a record window keyed by
 * offset and limit. Grouping happens here rather than being resolved
 * again on every render — `safetyGroups` is a pure function of what the
 * sidecar returned, so there is nothing to recompute.
 */
export function useSafety(probe: Probe, chain: ChainState): Fetch<SafetyGroup[]> {
  const [safety, setSafety] = useState<Fetch<SafetyGroup[]>>({ kind: "unasked" });
  const opened = openedOf(chain);

  useEffect(() => {
    if (probe.kind !== "ready" || opened === null) {
      setSafety({ kind: "unasked" });
      return;
    }
    let cancelled = false;
    void getSafety(probe.session, opened.session_id)
      .then((page) => {
        if (!cancelled) setSafety({ kind: "found", value: safetyGroups(page.records) });
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setSafety({
            kind: "failed",
            detail: e instanceof Error ? e.message : String(e),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [probe, opened]);

  return safety;
}

/**
 * The anchor profiles this sidecar knows.
 *
 * Fetched once the shell is ready rather than on every verify: the list
 * changes only when someone edits it, and re-fetching per check would put a
 * network round trip in front of an action whose whole point is to be
 * repeatable.
 */
export function useProfiles(probe: Probe): [AnchorProfile[], () => void] {
  const [profiles, setProfiles] = useState<AnchorProfile[]>([]);
  // E-08: bumped after the window saves or deletes a profile, so the list
  // is read again once rather than on every verify.
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    if (probe.kind !== "ready") return;
    let cancelled = false;
    void listProfiles(probe.session)
      .then((list) => {
        if (!cancelled) setProfiles(list);
      })
      .catch(() => {
        // A sidecar that cannot list profiles can still verify against
        // "none", so this failure narrows the choice rather than blocking
        // the action.
      });
    return () => {
      cancelled = true;
    };
  }, [probe, generation]);

  return [profiles, () => setGeneration((g) => g + 1)];
}

export function useChain(
  probe: Probe,
  onManifest?: (path: string) => void,
): [
  ChainState,
  Choice,
  () => void,
  (profile: string, sources: AnchorProfile["sources"]) => void,
  (path: string) => void,
  () => void,
] {
  const [chain, setChain] = useState<ChainState>({ kind: "empty" });
  const [choice, setChoice] = useState<Choice>({ kind: "idle" });

  // The current chain state is read inside callbacks that outlive the render
  // they were created in — the drop listener is registered once. Holding it
  // in a ref as well keeps `openPath` from closing over a stale value and
  // failing to close the session that is actually open.
  const latest = useRef<ChainState>({ kind: "empty" });
  const manifestHandler = useRef(onManifest);
  manifestHandler.current = onManifest;

  const apply = (next: ChainState) => {
    latest.current = next;
    setChain(next);
  };

  const open = (path: string) => {
    if (probe.kind !== "ready") {
      setChoice({ kind: "no-shell" });
      return;
    }
    setChoice({ kind: "idle" });
    void openPath(probe.session, latest.current, path, apply);
  };

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;

    // Only the first dropped path is opened, and the rest are reported
    // rather than dropped in silence. §22 has not decided what several files
    // mean — a segment sequence, or a mistake — so the screen says what it
    // did instead of pretending one file arrived.
    void onChainFilesDropped((paths) => {
      // A segment set's manifest among the dropped files means the set
      // (§22.1): it names its segments itself, so the rest need no guessing.
      const manifest = paths.find(isSegmentManifest);
      if (manifest !== undefined && manifestHandler.current !== undefined) {
        manifestHandler.current(manifest);
        return;
      }
      const first = paths[0];
      if (first === undefined) return;
      open(first);
      if (paths.length > 1) setChoice({ kind: "extra-dropped", total: paths.length });
    })
      .then((off) => {
        // The component may have unmounted while the listener was being
        // registered. Without this the unlisten function is lost and the
        // handler keeps firing into state that no longer exists.
        if (cancelled) off();
        else unlisten = off;
      })
      .catch(() => {
        /* no shell: drag and drop is simply unavailable, not broken */
      });

    return () => {
      cancelled = true;
      unlisten?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [probe.kind]);

  const pick = () => {
    void pickChainFile()
      .then((path) => {
        // null is a cancelled dialog: an ordinary outcome, and not a state of
        // any chain. Whatever was open stays open.
        if (path === null) setChoice({ kind: "cancelled" });
        else open(path);
      })
      .catch((err) => {
        if (err instanceof NoShellError) setChoice({ kind: "no-shell" });
      });
  };

  const verify = (profile: string, sources: AnchorProfile["sources"]) => {
    if (probe.kind !== "ready") return;
    void verifyOpen(probe.session, latest.current, profile, sources, apply);
  };

  const close = () => {
    setChoice({ kind: "idle" });
    if (probe.kind !== "ready") {
      apply({ kind: "empty" });
      return;
    }
    void closeOpen(probe.session, latest.current, apply);
  };

  return [chain, choice, pick, verify, open, close];
}

/** A segment set (§22.1): idle, being checked, the package's answer, or why not. */
export type SegmentSetState =
  | { kind: "idle" }
  | { kind: "checking"; path: string }
  | { kind: "found"; path: string; value: SegmentSetView }
  | { kind: "failed"; path: string | null; detail: string };

/**
 * A segment set, checked on request and on demand again — the sidecar keeps
 * nothing, so "check again" reads the files as they are now.
 */
export function useSegmentSet(probe: Probe): {
  set: SegmentSetState;
  pick: () => void;
  check: (path: string) => void;
  close: () => void;
} {
  const [set, setSet] = useState<SegmentSetState>({ kind: "idle" });
  const check = (path: string) => {
    if (probe.kind !== "ready") return;
    setSet({ kind: "checking", path });
    void checkSegmentSet(probe.session, path)
      .then((value) => setSet({ kind: "found", path, value }))
      .catch((e: unknown) =>
        setSet({ kind: "failed", path, detail: e instanceof Error ? e.message : String(e) }),
      );
  };
  const pick = () => {
    void pickSegmentManifest()
      .then((path) => {
        if (path !== null) check(path);
      })
      .catch(() => setSet({ kind: "failed", path: null, detail: t("state.no_shell") }));
  };
  return { set, pick, check, close: () => setSet({ kind: "idle" }) };
}

/** A watch (F15): idle, starting, live or ended, with its latest events. */
export type WatchView =
  | { kind: "idle" }
  | { kind: "starting"; path: string }
  | {
      kind: "on";
      id: string;
      path: string;
      state: WatchState | null;
      lines: EventLine[];
      dropped: number;
      snapshot: { kind: "none" } | { kind: "asking" } | { kind: "got"; value: WatchSnapshot } | { kind: "failed"; detail: string };
    }
  | { kind: "failed"; detail: string };

/**
 * Watch a file as it is written. Events are long-polled with a cursor; the
 * snapshot is asked for, never polled (it re-verifies everything held, R17).
 */
export function useWatch(probe: Probe): {
  watch: WatchView;
  pick: (profile: string) => void;
  snapshot: () => void;
  stop: () => void;
  close: () => void;
} {
  const [watch, setWatch] = useState<WatchView>({ kind: "idle" });
  const live = useRef<{ id: string; abort: AbortController } | null>(null);

  const poll = (id: string, after: number, abort: AbortController) => {
    if (probe.kind !== "ready") return;
    void watchEvents(probe.session, id, after, 20, abort.signal)
      .then((body) => {
        if (live.current?.id !== id) return;
        setWatch((w) => {
          if (w.kind !== "on" || w.id !== id) return w;
          const lines = [...w.lines, ...body.events.map(eventLine)].slice(-PANEL_EVENTS);
          return { ...w, state: body.state, lines, dropped: w.dropped + body.dropped };
        });
        if (body.state.state === "watching") poll(id, body.next, abort);
        else live.current = null;
      })
      .catch((e: unknown) => {
        if (abort.signal.aborted) return;
        setWatch({ kind: "failed", detail: e instanceof Error ? e.message : String(e) });
        live.current = null;
      });
  };

  const start = (path: string, profile: string) => {
    if (probe.kind !== "ready") return;
    setWatch({ kind: "starting", path });
    void startWatch(probe.session, path, profile)
      .then((started) => {
        const abort = new AbortController();
        live.current = { id: started.watch_id, abort };
        setWatch({
          kind: "on",
          id: started.watch_id,
          path: started.path,
          state: null,
          lines: [],
          dropped: 0,
          snapshot: { kind: "none" },
        });
        poll(started.watch_id, 0, abort);
      })
      .catch((e: unknown) => setWatch({ kind: "failed", detail: e instanceof Error ? e.message : String(e) }));
  };

  const pick = (profile: string) => {
    void pickChainFile()
      .then((path) => {
        if (path !== null) start(path, profile);
      })
      .catch(() => setWatch({ kind: "failed", detail: t("state.no_shell") }));
  };

  const snapshot = () => {
    if (probe.kind !== "ready" || watch.kind !== "on") return;
    const id = watch.id;
    setWatch((w) => (w.kind === "on" ? { ...w, snapshot: { kind: "asking" } } : w));
    void watchSnapshot(probe.session, id)
      .then((value) => setWatch((w) => (w.kind === "on" && w.id === id ? { ...w, snapshot: { kind: "got", value } } : w)))
      .catch((e: unknown) =>
        setWatch((w) =>
          w.kind === "on" && w.id === id
            ? { ...w, snapshot: { kind: "failed", detail: e instanceof Error ? e.message : String(e) } }
            : w,
        ),
      );
  };

  // Stopped: the watch's events are fetched once more, so the panel shows
  // where it ended; then the sidecar forgets it on close.
  const stop = () => {
    if (probe.kind !== "ready" || watch.kind !== "on") return;
    live.current?.abort.abort();
    live.current = null;
    const id = watch.id;
    void stopWatch(probe.session, id).then(() =>
      setWatch((w) =>
        w.kind === "on" && w.id === id && w.state !== null
          ? { ...w, state: { ...w.state, state: "stopped", reason: null } }
          : w,
      ),
    );
  };

  const close = () => {
    if (watch.kind === "on" && live.current !== null && probe.kind === "ready") {
      live.current.abort.abort();
      void stopWatch(probe.session, watch.id);
    }
    live.current = null;
    setWatch({ kind: "idle" });
  };

  // A watch does not outlive the window that shows it.
  useEffect(
    () => () => {
      live.current?.abort.abort();
    },
    [],
  );

  return { watch, pick, snapshot, stop, close };
}
