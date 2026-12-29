import { describe, expect, it } from "vitest";
import type { ProjectGlance } from "../../../../src/model/judgements/project/project-glance";
import { projectHomeViewOf as projectHomeViewOfInKeys, type ProjectHomeView } from "../../../../src/report/pages/project/project-home-view";
import { inEnglish } from "../run-report/back/home/in-english";

/** The view as an English reader reads its texts. */
const projectHomeViewOf = (...view: Parameters<typeof projectHomeViewOfInKeys>): ProjectHomeView => inEnglish(projectHomeViewOfInKeys(...view)) as ProjectHomeView;
import { projectAddresses, type ProjectHomePage } from "../../../../src/report/pages/project/project-home-page";

const dates = {
  moment: (at: Date) => `moment ${at.toISOString()}`,
  day: (at: Date) => `day ${at.toISOString().slice(0, 10)}`,
  ago: (at: Date) => `ago ${at.toISOString()}`,
  exact: (at: Date) => `exact ${at.toISOString()}`,
  now: new Date("2026-10-30T12:00:00Z"),
};
const at = (iso: string) => new Date(iso);
const run = (
  more: Partial<NonNullable<ProjectGlance["run"]>> = {},
): NonNullable<ProjectGlance["run"]> => ({
  passed: 18,
  failingTheRun: 2, failingByStatus: [{ status: 'failed' as const, count: 1 }, { status: 'undefined' as const, count: 1 }],
  total: 20,
  executions: 20,
  variants: 0,
  durationMs: 94_400,
  at: at("2026-10-30T09:00:00Z"),
  failing: ["Pay twice", "Refund"],
  ...more,
});
const backGauges: ProjectGlance["gauges"] = [
  { key: "cases", percent: 80, covered: 20, total: 25 },
  { key: "routes", percent: 49, covered: 9, total: 20 },
  { key: "quality", percent: 50 },
  { key: "semantic", percent: 79, covered: 17, total: 21 },
];
const registry = [
  {
    id: "orders",
    name: "orders",
    path: "/work/orders",
    current: true,
    live: true,
  },
  {
    id: "tools",
    name: "tools",
    path: "/work/tools",
    current: false,
    live: true,
  },
];
const panel = {
  tracks: [{ name: "main" }],
  metrics: ["cases", "semantic"],
  points: [],
} as unknown as NonNullable<NonNullable<ProjectHomePage["history"]>["panel"]>;
const page = (more: Partial<ProjectHomePage> = {}): ProjectHomePage => ({
  hasRun: true,
  project: "orders",
  projectPath: "/work/orders",
  canRun: true,
  locale: "en",
  projects: registry,
  addresses: {
    ...projectAddresses("orders"),
    backfill: "/projects/orders/backfill",
  },
  glance: { run: run(), gauges: backGauges, scenarios: 20 } as ProjectGlance,
  ...more,
});
const view = (more: Partial<ProjectHomePage> = {}) =>
  projectHomeViewOf(page(more), "en", dates);

describe("the head of a project home", () => {
  it("names the project, its mark and folder, and offers its history and to forget it", () => {
    const { header, forget } = view({ history: { panel } });
    expect({ header, forget }).toEqual({
      header: {
        name: "orders",
        mark: { letters: "OR", hue: 60 },
        where: "/work/orders",
        history: "History",
        forget: "Forget this project",
      },
      forget: {
        question:
          "Forget orders? This takes it out of the list of projects, without changing the project's folder. The project will appear again if you run its integration tests again.",
        yes: "Forget",
        no: "Cancel",
        failed: "The server could not forget this project.",
      },
    });
  });

  it("offers nothing to forget for a project the registry does not know, names no folder for one kept in the store, and has no head without a project", () => {
    expect({
      unknown: view({ projects: [] }).header,
      unknownForget: view({ projects: [] }).forget,
      stored: view({
        project: "ledger",
        projectPath: "store:ledger",
        projects: [],
      }).header,
      noPath: projectHomeViewOf(
        { hasRun: false, project: "orders" },
        "en",
        dates,
      ).header,
      none: projectHomeViewOf({ hasRun: false }, "en", dates).header,
    }).toEqual({
      unknown: {
        name: "orders",
        mark: { letters: "OR", hue: 60 },
        where: "/work/orders",
        history: null,
        forget: null,
      },
      unknownForget: null,
      stored: {
        name: "ledger",
        mark: { letters: "LE", hue: 274 },
        where: null,
        history: null,
        forget: null,
      },
      noPath: {
        name: "orders",
        mark: { letters: "OR", hue: 325 },
        where: null,
        history: null,
        forget: null,
      },
      none: null,
    });
  });
});

describe("the glance of a project home", () => {
  it("says the last complete run, its executions through ways, its failures, its growth since a day, and the partial run since", () => {
    expect(
      view({
        glance: {
          run: run({ executions: 26, variants: 2 }),
          gauges: [],
          scenarios: 20,
        } as ProjectGlance,
        partialRun: {
          played: 1,
          total: 20,
          at: at("2026-10-30T11:00:00Z"),
          alone: false,
        },
        history: {
          trends: {
            gauges: {},
            scenarios: 3,
            scenariosFrom: "2026-10-24T00:00:00Z",
          },
        },
      }).glance,
    ).toEqual({
      kind: "run",
      sentence:
        "Last complete run moment 2026-10-30T09:00:00.000Z: 18 of 20 scenarios green; the scenarios took 1 min 34.",
      executions: "26 executions, 2 of them through another way.",
      failed: "1 failing, 1 undefined.",
      grown: "+3 scenarios since day 2026-10-24.",
      partial: {
        said: "A more recent partial run: 1 scenario of 20, moment 2026-10-30T11:00:00.000Z",
        open: "open its report",
        href: "/projects/orders/partial",
      },
      gauges: [],
    });
  });

  it("says of a more recent run Cucumber stopped that it was interrupted, and how many scenarios it started", () => {
    const glance = view({
      glance: { run: run(), gauges: [], scenarios: 20 } as ProjectGlance,
      partialRun: { played: 20, total: 20, interrupted: { started: 7, total: 20 }, at: at("2026-10-30T11:00:00Z"), alone: false },
    }).glance;

    expect(glance?.kind === "run" ? glance.partial?.said : glance).toBe("A more recent interrupted run, moment 2026-10-30T11:00:00.000Z, started 7 of 20 scenarios");
  });

  it("says a run Cucumber stopped, alone, as interrupted, on the glance and on the tile", () => {
    const alone = { played: 20, total: 20, interrupted: { started: 7, total: 20 }, at: at("2026-10-30T09:00:00Z"), alone: true };
    const glance = view({ glance: { run: run({ passed: 6, total: 20 }), gauges: [], scenarios: 20 } as ProjectGlance, partialRun: alone }).glance;

    expect(glance?.kind === "run" ? glance.sentence : glance).toBe("Interrupted run moment 2026-10-30T09:00:00.000Z. 7 of 20 scenarios started, 6 of them green. They took 1 min 34.");
    expect(view({ partialRun: alone }).reportTile?.run).toBe("Interrupted run · 7 of 20 scenarios started");
  });

  it("says a partial run alone, executions on stacks, a fall in scenarios, and nothing failing", () => {
    expect(
      view({
        glance: {
          run: run({ passed: 3, failingTheRun: 0, failingByStatus: [], total: 3, executions: 6 }),
          gauges: [],
          scenarios: 3,
        } as ProjectGlance,
        partialRun: {
          played: 3,
          total: 20,
          at: at("2026-10-30T09:00:00Z"),
          alone: true,
        },
        history: { trends: { gauges: {}, scenarios: -1 } },
      }).glance,
    ).toEqual({
      kind: "run",
      sentence:
        "Partial run moment 2026-10-30T09:00:00.000Z: 3 of the 3 scenarios played green; they took 1 min 34.",
      executions: "6 executions.",
      failed: null,
      grown: "−1 scenario since last week.",
      partial: null,
      gauges: [],
    });
  });

  it("says why a run kept is not shown: a later version wrote it, or it is damaged", () => {
    expect([true, false].map((newer) => view({ glance: undefined, unread: { newer } }).glance)).toEqual([
      { kind: "none", said: expect.stringContaining("Update semantic-cucumber") },
      { kind: "none", said: expect.stringContaining("Run the scenarios again") },
    ]);
  });

  it("offers no partial run without its address, says nothing of a run it cannot read, says when there was none, and has none without a project", () => {
    const noPartialAddress = view({
      partialRun: {
        played: 2,
        total: 20,
        at: at("2026-10-30T11:00:00Z"),
        alone: false,
      },
      addresses: {
        ...projectAddresses("orders"),
        partial: undefined,
      } as unknown as ProjectHomePage["addresses"],
    }).glance;
    expect({
      noPartialAddress:
        noPartialAddress?.kind === "run"
          ? noPartialAddress.partial
          : "not a run",
      unread: view({
        glance: { gauges: backGauges, scenarios: 20 } as ProjectGlance,
      }).glance,
      never: view({ hasRun: false }).glance,
      noProject: projectHomeViewOf({ hasRun: true }, "en", dates)
        .glance,
    }).toEqual({
      noPartialAddress: null,
      unread: null,
      never: {
        kind: "none",
        said: "No run has been made on this test suite yet.",
      },
      noProject: null,
    });
  });
});

describe("a gauge of the glance", () => {
  it("names each gauge, its fraction and tier, whether it opens the history, and its trend", () => {
    const trends = {
      gauges: {
        cases: {
          values: [60, 70, 80],
          change: 5,
          joins: [
            { index: 1, services: ["catalog", "stock"] },
            { index: 2, services: ["billing"] },
          ],
        },
        routes: { values: [50, 49], change: -1, from: "2026-10-25T00:00:00Z" },
        quality: { values: [50, 50], change: 0 },
        semantic: { values: [79, 79], change: 0, from: "2026-10-21T00:00:00Z" },
      },
    };
    const glance = view({ history: { trends, panel } }).glance;
    expect(glance?.kind === "run" ? glance.gauges : "not a run").toEqual([
      {
        key: "cases",
        label: "Case coverage",
        percent: 80,
        fraction: "20/25",
        tier: "high",
        opensHistory: true,
        trend: {
          values: [60, 70, 80],
          marks: [
            { index: 1, label: "catalog and stock join the curve" },
            { index: 2, label: "billing joins the curve" },
          ],
          said: "+5 pts in 2 weeks",
          down: false,
        },
      },
      {
        key: "routes",
        label: "Covered routes",
        percent: 49,
        fraction: "9/20",
        tier: "low",
        opensHistory: false,
        trend: {
          values: [50, 49],
          marks: [],
          said: "−1 pt since day 2026-10-25",
          down: true,
        },
      },
      {
        key: "semantic",
        label: "Semantic scenarios",
        percent: 79,
        fraction: "17/21",
        tier: "mid",
        opensHistory: true,
        trend: {
          values: [79, 79],
          marks: [],
          said: "Unchanged since day 2026-10-21",
          down: false,
        },
      },
    ]);
  });

  it("keeps the quality without the scenarios read whole, and draws no trend for a front measure", () => {
    const gauges = [
      { key: "quality", percent: 100 },
      { key: "actions", percent: 0, covered: 0, total: 4 },
      { key: "rights", percent: 33 },
    ] as ProjectGlance["gauges"];
    const glance = view({
      glance: { run: run(), gauges, scenarios: 20 } as ProjectGlance,
      history: {
        trends: { gauges: { quality: { values: [90, 100], change: 10 } } },
      },
    }).glance;
    expect(glance?.kind === "run" ? glance.gauges : "not a run").toEqual([
      {
        key: "quality",
        label: "Semantic rating",
        percent: 100,
        fraction: null,
        tier: "high",
        opensHistory: false,
        trend: {
          values: [90, 100],
          marks: [],
          said: "+10 pts in 2 weeks",
          down: false,
        },
      },
      {
        key: "actions",
        label: "Observed actions touched",
        percent: 0,
        fraction: "0/4",
        tier: "low",
        opensHistory: false,
        trend: null,
      },
      {
        key: "rights",
        label: "Rights tested",
        percent: 33,
        fraction: null,
        tier: "low",
        opensHistory: false,
        trend: null,
      },
    ]);
  });
});

describe("rebuilding the past", () => {
  it("offers it while the history is short, saying how it starts", () => {
    expect({
      none: view().backfill,
      one: view({
        history: { recorded: { runs: 1, since: "2026-10-29T08:00:00Z" } },
      }).backfill,
      starts: view({
        history: { recorded: { runs: 6, since: "2026-10-01T12:00:00Z" } },
      }).backfill,
    }).toEqual({
      none: {
        said: "No history yet for this project.",
        how: "Rebuild the last 3 months from git: the analysis replayed on one commit a day, in a few minutes; nothing of your working tree is touched.",
        button: "Rebuild the past",
      },
      one: {
        said: "Only one run recorded, on day 2026-10-29: the curve starts with the next.",
        how: "Rebuild the last 3 months from git: the analysis replayed on one commit a day, in a few minutes; nothing of your working tree is touched.",
        button: "Rebuild the past",
      },
      starts: {
        said: "Its history starts on day 2026-10-01.",
        how: "Rebuild the last 3 months from git: the analysis replayed on one commit a day, in a few minutes; nothing of your working tree is touched.",
        button: "Rebuild the past",
      },
    });
  });

  it("offers it no more once the history is a month old or rebuilt, nor without a run or its address", () => {
    expect({
      old: view({
        history: { recorded: { runs: 40, since: "2026-09-30T11:00:00Z" } },
      }).backfill,
      rebuilt: view({ history: { rebuilt: true } }).backfill,
      noRun: view({ hasRun: false }).backfill,
      noAddress: view({ addresses: projectAddresses("orders") }).backfill,
    }).toEqual({
      old: null,
      rebuilt: null,
      noRun: null,
      noAddress: null,
    });
  });
});

describe("the tiles of a project home", () => {
  it("leads to the execution report of the last complete run, and runs again", () => {
    const { reportTile, runTile } = view();
    expect({ reportTile, runTile }).toEqual({
      reportTile: {
        kind: "execution",
        title: "See the execution report",
        run: "Last complete run · moment 2026-10-30T09:00:00.000Z",
        blurb:
          "What the scenarios actually did — statuses, measured effects, coverage.",
        go: "Open the report",
        href: "/projects/orders/execution",
      },
      runTile: {
        title: "Start a new run",
        blurb: "Set up the environment, run the scenarios, follow the console.",
        go: "Run them",
      },
    });
  });

  it("shows the runs of each branch in place of the one tile, and runs again below them", () => {
    const branchRuns = {
      shownStack: "mysql",
      stacks: [{ stack: "mysql", leading: [{ track: "main", current: true, run: { at: at("2026-10-30T09:00:00Z"), tally: { passed: 18, failingTheRun: 2, failingByStatus: [{ status: 'failed' as const, count: 2 }], total: 20 }, href: "/projects/orders/execution/main/mysql" } }], others: [] }],
    };

    const { reportTile, runs, runTile } = view({ branchRuns });

    expect(reportTile).toBeNull();
    expect(runs?.stacks[0]?.leading[0]).toMatchObject({ track: "main", current: "current branch", when: "ago 2026-10-30T09:00:00.000Z", verdict: "18/20", href: "/projects/orders/execution/main/mysql" });
    expect(runTile?.title).toBe("Start a new run");
  });

  it("keeps the one tile, and no section, without a run of a branch to show", () => {
    expect([view().runs, view().reportTile?.kind, view({ hasRun: false, branchRuns: { shownStack: "", stacks: [] } }).runs]).toEqual([null, "execution", null]);
  });

  it("says a partial run alone, nothing of a run it cannot read, leads to the analysis without a run, and offers no run when it cannot", () => {
    expect({
      partialAlone: view({
        partialRun: {
          played: 1,
          total: 20,
          at: at("2026-10-30T09:00:00Z"),
          alone: true,
        },
      }).reportTile?.run,
      unread: view({ glance: { gauges: [], scenarios: 0 } as ProjectGlance })
        .reportTile?.run,
      never: view({ hasRun: false }),
      cannotRun: view({ canRun: false }).runTile,
    }).toEqual({
      partialAlone: "Partial run · 1 scenario of 20",
      unread: null,
      never: {
        header: {
          name: "orders",
          mark: { letters: "OR", hue: 60 },
          where: "/work/orders",
          history: null,
          forget: "Forget this project",
        },
        forget: {
          question:
            "Forget orders? This takes it out of the list of projects, without changing the project's folder. The project will appear again if you run its integration tests again.",
          yes: "Forget",
          no: "Cancel",
          failed: "The server could not forget this project.",
        },
        glance: {
          kind: "none",
          said: "No run has been made on this test suite yet.",
        },
        backfill: null,
        reportTile: {
          kind: "analysis",
          title: "Read the analysis report",
          run: null,
          blurb:
            "The static reading of the corpus — actors, use cases, systems, coverage — without running anything.",
          go: "Open the analysis",
          href: "/projects/orders/analyse",
        },
        runs: null,
        runTile: {
          title: "Start a run",
          blurb:
            "Set up the environment, run the scenarios, follow the console.",
          go: "Run them",
        },
        runView: {
          status: "Running…",
          stop: "Stop the run",
          forced:
            "Stopped without tearing the environment down: it may still be up.",
          down: null,
          cause: "Likely cause",
          action: "What to do:",
          copy: "Copy",
          openLog: null,
          consoleCopy: "Copy",
          report: "See the report",
          reportHref: "/projects/orders/execution",
          relaunch: "Run again",
          back: "Back to home",
        },
      },
      cannotRun: null,
    });
  });
});

describe("the run view of a project home, as it loads", () => {
  it("says the run going on, how to stop it, take its environment down and read its log", () => {
    expect(
      view({
        environmentDown: "npm run env:down",
        addresses: {
          ...projectAddresses("orders"),
          runLog: "/projects/orders/run-log/",
        },
      }).runView,
    ).toEqual({
      status: "Running…",
      stop: "Stop the run",
      forced:
        "Stopped without tearing the environment down: it may still be up.",
      down: {
        said: "To tear it down:",
        command: "npm run env:down",
        copy: "Copy",
      },
      cause: "Likely cause",
      action: "What to do:",
      copy: "Copy",
      openLog: "Open the whole log",
      consoleCopy: "Copy",
      report: "See the report",
      reportHref: "/projects/orders/execution",
      relaunch: "Run again",
      back: "Back to home",
    });
  });

  it("offers no stop, no command and no log when the page has none", () => {
    expect(view({ canRun: false }).runView).toEqual({
      status: "Running…",
      stop: null,
      forced:
        "Stopped without tearing the environment down: it may still be up.",
      down: null,
      cause: "Likely cause",
      action: "What to do:",
      copy: "Copy",
      openLog: null,
      consoleCopy: "Copy",
      report: "See the report",
      reportHref: "/projects/orders/execution",
      relaunch: "Run again",
      back: "Back to home",
    });
  });
});
