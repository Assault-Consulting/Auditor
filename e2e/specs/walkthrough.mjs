// SPDX-FileCopyrightText: Assault Consulting
// SPDX-License-Identifier: Apache-2.0

/**
 * The user guide's main path, in the built application: start, open a
 * chain, verify without and with an anchor, read a record, save a report,
 * change the language, close. One session, in order, as a person would.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { begin, step } from "../journal.mjs";

const saved = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../out/saved");
const body = () => browser.execute(() => document.body.innerText);
const click = async (text) => {
  const b = await $(`button=${text}`);
  await b.waitForClickable({ timeout: 30_000 });
  await b.click();
};
// A section of the window, by its name in the left-hand list (the count
// beside a name is not part of it).
const tab = async (name) => {
  const b = await $(`//nav[contains(@class,'tabs')]//button[span[1][normalize-space()='${name}']]`);
  await b.waitForClickable({ timeout: 30_000 });
  await b.click();
};
const waitText = async (re, timeout = 30_000) => {
  await browser.waitUntil(async () => re.test(await body()), { timeout, timeoutMsg: `no ${re}` });
  return (await body()).match(re)?.[0] ?? "";
};

describe("Palimpsests Auditor — the guide's main path", () => {
  before(async () => {
    begin("Auditor end-to-end walkthrough");
    // The session can begin before the window has loaded the application:
    // on Windows the first document is about:blank, whose storage is
    // closed. Wait for the application's own page first.
    await browser.waitUntil(
      () =>
        browser.execute(
          () => document.readyState === "complete" && location.href !== "about:blank" && !!document.querySelector("#root *"),
        ),
      { timeout: 60_000, timeoutMsg: "the application's page did not load" },
    );
    // English, whatever the runner's system language is.
    await browser.execute(() => {
      localStorage.setItem("auditor.locale", "en");
      location.reload();
    });
  });

  it("starts and its sidecar answers", async () => {
    await step(
      "start the application",
      "no chain open, and the witness log answers (the sidecar is up)",
      async () => {
        await waitText(/Open a chain to check it/, 90_000);
        await tab("Witness log");
        const seen = await waitText(/The witness log has no entries yet\./, 90_000);
        await tab("Overview");
        return seen;
      },
      (seen) => seen.length > 0,
    );
  });

  it("opens a chain without checking it", async () => {
    await step(
      "Open a chain… (demo.pala)",
      "16 records, 2 boots — not checked yet",
      async () => {
        await click("Open a chain…");
        return waitText(/demo\.pala — [^\n]*/);
      },
      (seen) => /16 records, 2 boots\. Not checked yet\./.test(seen),
    );
  });

  it("answers the three questions without an anchor", async () => {
    await step(
      "Verify, against no anchor",
      "question two: not checked — no anchor was supplied",
      async () => {
        await click("Verify");
        return waitText(/Not checked — no anchor was supplied\./);
      },
      (seen) => seen.length > 0,
    );
    await step(
      "read question one",
      "the records link and match their digests",
      () => waitText(/16 records, each linked to the one before it[^\n]*/),
      (seen) => seen.length > 0,
    );
  });

  it("makes an anchor profile and verifies against it", async () => {
    await step(
      "Anchors… → New profile… → name 'desk', a head file",
      "the profile is saved and chosen",
      async () => {
        await click("Anchors…");
        await click("New profile…");
        await (await $("//label[span[text()='Name']]/input")).setValue("desk");
        await click("Choose…");
        await click("Save the profile");
        const seen = await waitText(/Saved the profile desk[^\n]*/);
        await click("Anchors…");
        return seen;
      },
      (seen) => seen.includes("desk"),
    );
    await step(
      "Verify, against 'desk'",
      "question two: complete to the head held by the file",
      async () => {
        await click("Verify");
        return waitText(/Complete to the head held by file[^\n]*/);
      },
      (seen) => seen.length > 0,
    );
  });

  it("lists what needs attention, and goes there", async () => {
    await step(
      "Overview → Needs attention → Open the record",
      "the incident not acknowledged is listed, and opens in Records",
      async () => {
        const line = await waitText(/Incident not acknowledged · #\d+/);
        await click("Open the record");
        await waitText(/INCIDENT_CANDIDATE[^\n]*/);
        return line;
      },
      (seen) => /#\d+/.test(seen),
    );
  });

  it("shows the boots on the writer's clock", async () => {
    await step(
      "Time and boots",
      "the boots placed on the writer's clock",
      async () => {
        await tab("Time and boots");
        return waitText(/Boots on the writer's clock[^\n]*/);
      },
      (seen) => seen.length > 0,
    );
  });

  it("goes to a record and reads it", async () => {
    await step(
      "search #4",
      "the selected record is #4, an INCIDENT_CANDIDATE",
      async () => {
        await tab("Records");
        const search = await $(".search-bar input");
        await search.setValue("#4");
        await browser.keys("Enter");
        return waitText(/INCIDENT_CANDIDATE[^\n]*/);
      },
      (seen) => /INCIDENT_CANDIDATE/.test(seen),
    );
  });

  it("builds a report and saves it with its digest", async () => {
    await step(
      "Build report → Save JSON…",
      "a JSON file and its .sha256 beside it",
      async () => {
        await tab("Evidence");
        await click("Build report");
        await click("Save JSON…");
        await waitText(/Saved to [^\n]*/);
        const json = readdirSync(saved).find((f) => f.endsWith(".json"));
        if (json === undefined) return "no JSON file in the save directory";
        const digest = path.join(saved, `${json}.sha256`);
        return `${json}; ${existsSync(digest) ? readFileSync(digest, "utf8").trim() : "no .sha256 beside it"}`;
      },
      (seen) => /\.json/.test(seen) && /[0-9a-f]{64}/.test(seen),
    );
  });

  it("speaks Ukrainian when asked", async () => {
    await step(
      "Language → Українська",
      "the buttons read in Ukrainian",
      async () => {
        const select = await $("//label[span[text()='Language']]/select");
        await select.selectByAttribute("value", "uk");
        await (await $("button=Перевірити")).waitForExist({ timeout: 10_000 });
        return "button Перевірити";
      },
      (seen) => seen.includes("Перевірити"),
    );
  });

  it("closes the chain", async () => {
    await step(
      "Закрити ланцюжок",
      "the empty screen",
      async () => {
        await click("Закрити ланцюжок");
        return waitText(/Жоден ланцюжок не відкрито[^\n]*/);
      },
      (seen) => seen.length > 0,
    );
  });
});
