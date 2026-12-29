import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { describe, expect, it } from "vitest";
import {
  backfillStatusOf,
  runEndOf,
  runFailureOf,
  runStoppingOf,
  runWordsOf,
  scenarioLineOf,
  type RunWords,
} from "../../../../../src/report/pages/project/console/run-console-view";

const translate = createTranslator(CATALOGS.en, "en");
const words: RunWords = {
  running: "Running…",
  finished: "Finished",
  failed: "Failed",
  unreachable: "The server did not answer",
  refused: "Refused",
  noStep: "(no step)",
  copy: "Copy",
  copied: "Copied",
  tailOf: "Last lines of {log}",
  node: "Node",
  command: "Command",
  log: "Log",
  nodeFromServer: "the server's",
  nodeFromTerminal: "this terminal's",
  nodeMissing: "none on the PATH",
  stop: "Stop",
  forceStop: "Force",
  stopping: "Stopping…",
  stoppingForced: "Stopping now…",
  stopped: "Stopped",
  backfillRunning: "Rebuilding… {done} / {total} commits",
  backfillFailed: "Failed: {reason}",
  backfillFailedSilently: "Failed silently",
};

describe("the words of the script of a project home", () => {
  it("says each word the script needs, its parameters kept between braces", () => {
    expect(runWordsOf(translate)).toEqual({
      running: "Running…",
      finished: "Execution finished",
      failed: "Execution failed",
      unreachable: "The server did not answer: the run did not start.",
      refused: "The server refused to start the run. Open this page again with semantic-cucumber report.",
      noStep: "(no step)",
      copy: "Copy",
      copied: "Copied",
      tailOf: "Last lines of {log}",
      node: "Node",
      command: "Command",
      log: "Log",
      nodeFromServer:
        "the server's — a run started from the page takes the environment of the terminal the server was started from",
      nodeFromTerminal: "this terminal's",
      nodeMissing: "none on the PATH",
      stop: "Stop the run",
      forceStop: "Force the stop",
      stopping: "Stopping — tearing the environment down…",
      stoppingForced: "Stopping now, without tearing down…",
      stopped: "Run stopped",
      backfillRunning: "Rebuilding the past from git… {done} / {total} commits",
      backfillFailed: "The rebuilding failed: {reason}",
      backfillFailedSilently:
        "The rebuilding failed: semantic-cucumber history backfill, played in the project, says why.",
    });
  });
});

describe("a scenario in the console of a run", () => {
  it("says its status, its name without its prefix, its steps, and what a copy keeps", () => {
    expect([
      scenarioLineOf(
        {
          name: "[orders]:   An order is placed",
          status: "passed",
          steps: [
            { text: "Given a cart", status: "passed" },
            { text: "Then it is paid", status: "failed" },
            { text: "And mailed", status: "skipped" },
          ],
        },
        words,
      ),
      scenarioLineOf(
        { name: "A refund [late]: twice", status: "failed", steps: [] },
        words,
      ),
      scenarioLineOf({ name: "[x] not a prefix", status: "undefined" }, words),
    ]).toEqual([
      {
        glyph: "✓",
        tone: "st-passed",
        name: "An order is placed",
        steps: [
          { glyph: "✓", tone: "st-passed", text: "Given a cart" },
          { glyph: "✗", tone: "st-failed", text: "Then it is paid" },
          { glyph: "·", tone: "st-other", text: "And mailed" },
        ],
        noStep: null,
        copied: "✓ An order is placed\n",
      },
      {
        glyph: "✗",
        tone: "st-failed",
        name: "A refund [late]: twice",
        steps: [],
        noStep: "(no step)",
        copied: "✗ A refund [late]: twice\n",
      },
      {
        glyph: "·",
        tone: "st-other",
        name: "[x] not a prefix",
        steps: [],
        noStep: "(no step)",
        copied: "· [x] not a prefix\n",
      },
    ]);
  });
});

describe("a stop asked", () => {
  it("says the stop going on, gently or forced, and whether it can still be forced", () => {
    expect([runStoppingOf(false, words), runStoppingOf(true, words)]).toEqual([
      { status: "Stopping…", stop: "Force", stopShown: true },
      { status: "Stopping now…", stop: "Force", stopShown: false },
    ]);
  });
});

describe("the end of a run", () => {
  it("says how it ended and whether its report can be read", () => {
    expect([
      runEndOf({ success: true }, words),
      runEndOf({ success: false }, words),
      runEndOf({ success: false, reported: true }, words),
      runEndOf({ stopped: "gentle" }, words),
      runEndOf({ stopped: "forced", reported: true }, words),
      runEndOf({}, words),
    ]).toEqual([
      { status: "Finished", forcedShown: false, reportShown: true },
      { status: "Failed", forcedShown: false, reportShown: false },
      { status: "Failed", forcedShown: false, reportShown: true },
      { status: "Stopped", forcedShown: false, reportShown: false },
      { status: "Stopped", forcedShown: true, reportShown: true },
      { status: "Failed", forcedShown: false, reportShown: false },
    ]);
  });
});

describe("a run stopped before its scenarios", () => {
  it("says its reason, diagnosis, facts, the end of its log and where the whole log is", () => {
    expect(
      runFailureOf(
        {
          reason: "The environment did not answer.",
          diagnosis: {
            cause: "Node too old.",
            action: "restart the server.",
            command: "nvm use",
          },
          facts: {
            node: "v22.14.0",
            nodeFrom: "server",
            command: "npm run start",
            log: "reports/env-start.log",
          },
          tail: ["first", "second"],
          logName: "env start.log",
        },
        "/projects/orders/run-log/",
        words,
      ),
    ).toEqual({
      reason: "The environment did not answer.",
      diagnosis: {
        cause: "Node too old.",
        action: "restart the server.",
        command: "nvm use",
      },
      facts: [
        { label: "Node", value: "v22.14.0, the server's" },
        { label: "Command", value: "npm run start" },
        { label: "Log", value: "reports/env-start.log" },
      ],
      tail: {
        title: "Last lines of reports/env-start.log",
        text: "first\nsecond",
        shown: true,
      },
      logHref: "/projects/orders/run-log/env%20start.log",
    });
  });

  it("says what it can of a failure that tells little", () => {
    expect([
      runFailureOf(
        {
          diagnosis: { cause: "c", action: "a" },
          facts: { nodeFrom: "terminal" },
          tail: [],
          logName: "x.log",
        },
        null,
        words,
      ),
      runFailureOf(
        { reason: "r", facts: { node: "v24.1.0" }, tail: ["only"] },
        "/logs/",
        words,
      ),
      runFailureOf({}, "/logs/", words),
    ]).toEqual([
      {
        reason: "",
        diagnosis: { cause: "c", action: "a", command: null },
        facts: [
          { label: "Node", value: "none on the PATH (this terminal's)" },
          { label: "Command", value: "" },
        ],
        tail: { title: "Last lines of ", text: "", shown: false },
        logHref: null,
      },
      {
        reason: "r",
        diagnosis: null,
        facts: [
          { label: "Node", value: "v24.1.0, this terminal's" },
          { label: "Command", value: "" },
        ],
        tail: { title: "Last lines of ", text: "only", shown: true },
        logHref: null,
      },
      {
        reason: "",
        diagnosis: null,
        facts: [
          { label: "Node", value: "none on the PATH (this terminal's)" },
          { label: "Command", value: "" },
        ],
        tail: { title: "Last lines of ", text: "", shown: false },
        logHref: null,
      },
    ]);
  });
});

describe("the rebuilding of the past", () => {
  it("says the rebuilding going on, done, failed or idle", () => {
    expect([
      backfillStatusOf({ state: "running", done: 3, total: 10 }, words),
      backfillStatusOf({ state: "running", done: 0 }, words),
      backfillStatusOf({ state: "done" }, words),
      backfillStatusOf({ state: "failed", reason: "no git" }, words),
      backfillStatusOf({ state: "failed" }, words),
      backfillStatusOf({ state: "idle" }, words),
    ]).toEqual([
      { kind: "running", text: "Rebuilding… 3 / 10 commits" },
      { kind: "running", text: "Rebuilding… 0 / ? commits" },
      { kind: "done" },
      { kind: "failed", text: "Failed: no git" },
      { kind: "failed", text: "Failed silently" },
      { kind: "idle" },
    ]);
  });
});
