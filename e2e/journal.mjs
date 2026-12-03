// SPDX-FileCopyrightText: Assault Consulting
// SPDX-License-Identifier: Apache-2.0

/**
 * The test journal: one row per step.
 *
 * Each row records the step number and what was done, what was expected,
 * what the window showed, and a verdict. Each step also saves a screenshot.
 * The journal is out/journal.md. On GitHub Actions it is also appended to
 * the run's summary, where it can be read without downloading anything.
 */

import { appendFileSync, existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "out");
const file = path.join(out, "journal.md");
let n = 0;

function write(line) {
  appendFileSync(file, `${line}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n`);
}

export function begin(title) {
  const head = [
    `## ${title}`,
    "",
    `${new Date().toISOString()} · ${process.platform} · ${process.env.GITHUB_SHA?.slice(0, 7) ?? "local"}`,
    "",
    "| # | Step | Expected | Seen | Verdict | Shot |",
    "|---|---|---|---|---|---|",
  ];
  if (!existsSync(file)) writeFileSync(file, "");
  head.forEach(write);
}

const cell = (s) => String(s).replace(/\|/g, "\\|").replace(/\s+/g, " ").slice(0, 240);

/**
 * Run one step: `act` does it and returns what the window showed. `expect`
 * says what should be seen, and `check` judges the seen text. The row is
 * written whatever happens, so a failing run still leaves its journal.
 */
export async function step(title, expected, act, check) {
  n += 1;
  const shot = `shots/${String(n).padStart(2, "0")}.png`;
  let seen = "";
  let verdict = "fail";
  let error;
  try {
    seen = (await act()) ?? "";
    verdict = check(seen) ? "pass" : "fail";
  } catch (e) {
    error = e;
    seen = `error: ${e.message}`;
  }
  try {
    await browser.saveScreenshot(path.join(out, shot));
  } catch {
    // a window that is gone has no picture
  }
  write(`| ${n} | ${cell(title)} | ${cell(expected)} | ${cell(seen)} | ${verdict === "pass" ? "✅ pass" : "❌ fail"} | ${shot} |`);
  if (error) throw error;
  if (verdict !== "pass") throw new Error(`step ${n} — ${title}: expected ${expected}; saw ${seen}`);
}
