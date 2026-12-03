// SPDX-FileCopyrightText: Assault Consulting
// SPDX-License-Identifier: Apache-2.0

/**
 * End-to-end run of the built application (T-E2E), on Windows and Linux.
 *
 * `tauri-driver` stands between WebdriverIO and the platform's own driver:
 * Edge WebDriver on Windows, WebKitWebDriver on Linux. The application is a
 * debug build with the `e2e` feature, so its file dialogs take their answer
 * from the environment (src-tauri/src/e2e.rs). The sidecar is the real one,
 * started by the application with the Python named in AUDITOR_SIDECAR_PYTHON.
 *
 * Every step leaves a line in out/journal.md and a screenshot in out/shots/.
 * See journal.mjs.
 */

import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const exe = process.platform === "win32" ? ".exe" : "";
const application =
  process.env.AUDITOR_E2E_APP ?? path.resolve(here, `../src-tauri/target/debug/palimpsests-auditor${exe}`);
const out = path.resolve(here, "out");
const fixtures = path.join(out, "fixtures");
mkdirSync(path.join(out, "shots"), { recursive: true });
mkdirSync(path.join(out, "saved"), { recursive: true });

// What the application's dialogs answer in this run (e2e.rs).
process.env.AUDITOR_E2E_PICK_CHAIN_FILE = path.join(fixtures, "demo.pala");
process.env.AUDITOR_E2E_PICK_ANCHOR_FILE = path.join(fixtures, "demo.head");
process.env.AUDITOR_E2E_SAVE_DIR = path.join(out, "saved");
// Profiles and the witness log in the run's own directory, never the user's.
process.env.AUDITOR_ANCHOR_PROFILES = path.join(out, "anchor-profiles.json");
process.env.AUDITOR_WITNESS_LOG = path.join(out, "witness.jsonl");

let driver;

export const config = {
  runner: "local",
  specs: ["./specs/**/*.mjs"],
  maxInstances: 1,
  hostname: "127.0.0.1",
  port: 4444,
  // WebDriver classic, not BiDi: WebdriverIO 9 asks for BiDi by default, and
  // tauri-driver speaks classic only.
  capabilities: [{ maxInstances: 1, "tauri:options": { application }, "wdio:enforceWebDriverClassic": true }],
  logLevel: "warn",
  // A session the driver cannot create will not be created by asking four
  // times: fail on the first, so a broken attach costs a minute, not four.
  connectionRetryCount: 0,
  framework: "mocha",
  mochaOpts: { ui: "bdd", timeout: 120_000 },
  reporters: ["spec"],

  onPrepare: () => {
    const bin = process.env.TAURI_DRIVER ?? path.join(homedir(), ".cargo", "bin", `tauri-driver${exe}`);
    const args = process.env.NATIVE_DRIVER ? ["--native-driver", process.env.NATIVE_DRIVER] : [];
    driver = spawn(bin, args, { stdio: [null, process.stdout, process.stderr] });
  },
  onComplete: () => driver?.kill(),
};
