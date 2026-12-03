# End-to-end run (T-E2E)

This runs the built application as a person would. It walks the user
guide's main path (`specs/walkthrough.mjs`):

1. start, and wait for the sidecar;
2. open a chain;
3. verify without an anchor;
4. make an anchor profile and verify against it;
5. go to a record;
6. build and save a report;
7. switch to Ukrainian;
8. close the chain.

The run writes a journal, `out/journal.md`, one row per step:

- the step;
- what was expected;
- what the window showed;
- a verdict;
- a screenshot (`out/shots/NN.png`).

On GitHub Actions (`.github/workflows/e2e.yml`, Windows and Linux) the
journal goes into the run's summary, and the journal, the screenshots and
the saved files go into the artifact.

## How it reaches the window

- **WebdriverIO and tauri-driver.** WebdriverIO drives the webview through
  `tauri-driver`, which stands in front of the platform's own driver: Edge
  WebDriver on Windows, WebKitWebDriver on Linux.
- **The file dialogs.** WebDriver cannot reach the operating system's file
  dialogs. So the application is built with the `e2e` cargo feature, and
  each dialog takes its answer from the environment
  (`src-tauri/src/e2e.rs`):
  - `AUDITOR_E2E_PICK_<NAME>` for a pick;
  - `AUDITOR_E2E_SAVE_DIR` for a save.

  No build that ships has the feature. A test in `e2e.rs` holds a build
  without it to ignoring these variables.
- **The sidecar** is the real one, started by the application with the
  Python named in `AUDITOR_SIDECAR_PYTHON`.
- **What the run writes:**
  - the chain and its head file come from the package's own writer
    (`fixtures.py`);
  - anchor profiles and the witness log are written under `out/`, never to
    the user's.

## Run it locally (Linux)

```sh
sudo apt install webkit2gtk-driver xvfb          # plus Tauri's build deps
cargo install tauri-driver --locked
pnpm tauri build --debug --no-bundle --features e2e --config src-tauri/tauri.e2e.json
python e2e/fixtures.py e2e/out/fixtures           # with the sidecar's venv
cd e2e && npm install
AUDITOR_SIDECAR_PYTHON=/path/to/venv/bin/python \
  xvfb-run -a -s "-screen 0 1400x1000x24" npx wdio run ./wdio.conf.mjs
```

On Windows the same works without Xvfb. `NATIVE_DRIVER` names the
`msedgedriver.exe` that matches the installed Edge.

## Not covered yet

- **macOS.** WKWebView has no driver of its own. The way in is the embedded
  provider, `tauri-plugin-wdio-webdriver`, registered in the `e2e` build
  only.
- **The dialogs themselves**, and how the window looks to a person. For
  those, a person or an agent walks the installer once before a release.
