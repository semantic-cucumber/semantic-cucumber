import { describe, expect, it } from "vitest";
import {
  SERVER_PAGE_MARK,
  withPageMark,
} from "../../../src/report/shell/served/served-page";
import type { ProjectGlance } from "../../../src/model/judgements/project/project-glance";
import {
  projectAddresses,
  renderProjectHome,
  type ProjectHomePage,
} from "../../../src/report/pages/project/project-home-page";
import { openPage } from "./page-reading";
import { ScreenGuard } from "./screen-guard";

// The guard of a project's home as it loads, on runs, gauges, trends and histories of every kind.
process.env.TZ = "UTC";

const NOT_TEXT = [
  /\.(href|reportHref|kind|key|tier|hue|index)$/,
  /\.values\.\d+$/,
  /^forget\.failed$/,
  /^runs\.stacks\.\d+\.stack$/,
];
const at = (hoursAgo: number) => new Date(Date.now() - hoursAgo * 3600_000);
const run = (more: object = {}) => ({
  passed: 18,
  failed: 2,
  total: 20,
  executions: 20,
  variants: 0,
  durationMs: 94_400,
  at: at(3),
  failing: ["Pay twice"],
  ...more,
});
const gauges = [
  { key: "cases", percent: 72, covered: 18, total: 25 },
  { key: "routes", percent: 45 },
  { key: "quality", percent: 90 },
  { key: "semantic", percent: 81, covered: 17, total: 21 },
];
const trends = {
  gauges: {
    cases: {
      values: [60, 67, 72],
      change: 5,
      joins: [{ index: 1, services: ["catalog", "stock"] }],
    },
    routes: { values: [50, 45], change: -5, from: "2026-10-25" },
    semantic: { values: [81, 81], change: 0 },
  },
  scenarios: 3,
  scenariosFrom: "2026-10-24",
};
const panel = { tracks: [{ name: "main" }], metrics: ["cases"], releases: [] };
const page = (more: Partial<ProjectHomePage> = {}): ProjectHomePage => ({
  hasRun: true,
  project: "orders",
  projectPath: "/work/orders",
  canRun: true,
  locale: "en",
  projects: [
    {
      id: "orders",
      name: "orders",
      path: "/work/orders",
      current: true,
      live: true,
    },
  ],
  addresses: {
    ...projectAddresses("orders"),
    runLog: "/projects/orders/run-log/",
    backfill: "/projects/orders/backfill",
  },
  glance: {
    run: run({ executions: 26, variants: 2 }),
    gauges,
    scenarios: 20,
  } as unknown as ProjectGlance,
  ...more,
});
const pages: Record<string, ProjectHomePage> = {
  "no project": { hasRun: false, locale: "en" },
  "never run": page({ hasRun: false }),
  "a run with everything": page({
    partialRun: { played: 3, total: 20, at: at(1), alone: false },
    history: {
      trends,
      panel,
      recorded: {
        runs: 5,
        since: new Date(Date.now() - 5 * 86400_000).toISOString(),
      },
    } as unknown as ProjectHomePage["history"],
    environmentDown: "npm run env:down",
  }),
  "a partial run alone, a front": page({
    glance: {
      run: run({ total: 3, passed: 3, failed: 0, executions: 3 }),
      gauges: [{ key: "actions", percent: 60, covered: 6, total: 10 }],
      scenarios: 3,
    } as unknown as ProjectGlance,
    partialRun: { played: 3, total: 20, at: at(3), alone: true },
    history: {
      recorded: { runs: 1, since: new Date().toISOString() },
    } as unknown as ProjectHomePage["history"],
  }),
  "the runs of several branches on two stacks": page({
    branchRuns: {
      shownStack: "mysql",
      stacks: [
        {
          stack: "mysql",
          leading: [
            { track: "feat/new", current: true },
            { track: "main", current: false, run: { at: at(30), tally: { passed: 207, failingTheRun: 5, failingByStatus: [{ status: 'failed' as const, count: 5 }], total: 212 }, href: "/projects/orders/execution/main/mysql", byTheCi: "nightly" } },
            { track: "dev", current: false },
          ],
          others: [{ track: "feat/refund", current: false, run: { at: at(50), tally: { passed: 212, failingTheRun: 0, failingByStatus: [], total: 212 }, href: "/projects/orders/execution/feat-refund/mysql" } }],
        },
        { stack: "postgres", leading: [{ track: "main", current: false, run: { at: at(2), tally: { passed: 190, failingTheRun: 0, failingByStatus: [], total: 212 }, href: "/projects/orders/execution/main/postgres" } }], others: [] },
      ],
    },
  }),
  "a run unread, unknown to the registry, cannot run": page({
    glance: { gauges, scenarios: 20 } as unknown as ProjectGlance,
    projects: [],
    canRun: false,
  }),
};

/** The home a project's page shows, in the view of its page. */
function homeViewIn(document: Document): unknown {
  return (
    JSON.parse(
      document.getElementById("projectHomeView")?.textContent ?? "null",
    ) as { home: unknown }
  ).home;
}

describe("the guard of a project's home: the page shows the view, all of it, and nothing else", () => {
  it("holds on each page as it loads", async () => {
    const guard = new ScreenGuard({ notText: NOT_TEXT, outside: "#history" });
    for (const [label, shown] of Object.entries(pages)) {
      const { document, close } = await openPage(renderProjectHome(shown));
      guard.inspect(
        label,
        document.getElementById("desk")!,
        homeViewIn(document),
      );
      await close();
    }

    expect(guard.verdict()).toEqual({ misses: [], strays: [], unshown: [] });
  }, 60_000);

  it("holds through a run followed by its script, its failure, its stop and the past rebuilt", async () => {
    const guard = new ScreenGuard({
      notText: [
        ...NOT_TEXT,
        /\.(tone|logHref|shown|forcedShown|reportShown|stopShown)$/,
        /^live\.text\.\d+$/,
        /^live\.lines\.\d+\.copied$/,
      ],
    });
    const streams: FakeStream[] = [];
    class FakeStream {
      onmessage: ((event: { data: string }) => void) | undefined;
      onerror: (() => void) | undefined;
      readyState = 1;
      readonly listeners = new Map<string, (event: { data: string }) => void>();
      constructor() {
        streams.push(this);
      }
      addEventListener(
        name: string,
        listener: (event: { data: string }) => void,
      ): void {
        this.listeners.set(name, listener);
      }
      close(): void {
        this.readyState = 2;
      }
      write(line: string): void {
        this.onmessage?.({ data: JSON.stringify({ line }) });
      }
      emit(name: string, data: unknown): void {
        this.listeners.get(name)?.({ data: JSON.stringify(data) });
      }
    }
    const backfill = [
      { state: "running", done: 2, total: 9 },
      { state: "failed", reason: "no git" },
    ];
    const { document, close } = await openPage(
      withPageMark(
        renderProjectHome(
          page({
            history: {
              recorded: { runs: 1, since: new Date().toISOString() },
            } as unknown as ProjectHomePage["history"],
          }),
        ),
        SERVER_PAGE_MARK,
      ),
      "http://localhost/projects/orders/home",
    );
    const window = document.defaultView as unknown as Record<string, unknown>;
    Object.assign(window, {
      EventSource: FakeStream,
      fetch: async (address: string) =>
        address.includes("backfill")
          ? {
              ok: true,
              status: 200,
              json: async () => backfill.shift() ?? { state: "idle" },
            }
          : address.endsWith("/run")
            ? { ok: true, status: 200 }
            : new Promise(() => undefined),
    });
    const desk = document.getElementById("desk") as HTMLElement & {
      shownView?: unknown;
    };
    const turns = async () => {
      for (let turn = 0; turn < 5; turn++)
        await new Promise((done) => setTimeout(done));
    };
    const inspect = (label: string) =>
      guard.inspect(label, desk, desk.shownView);
    const failure = {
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
        log: "reports/env.log",
      },
      tail: ["first", "second"],
      logName: "env.log",
    };

    inspect("loaded");
    (document.getElementById("runTile") as HTMLElement).click();
    await turns();
    const stream = streams.at(-1)!;
    inspect("a run started");
    stream.write(`@@PLAN@@${JSON.stringify({ phases: ["up", "scenarios", "down"], expected: { up: 120_000, scenarios: 50_000, down: 10_000 } })}`);
    stream.write(`@@PHASE@@${JSON.stringify({ phase: "up" })}`);
    inspect("the bar started");
    stream.write("Raising the environment…\n");
    stream.write(
      `@@SCN@@${JSON.stringify({ name: "[orders]: An order is placed", status: "passed", steps: [{ text: "Given a cart", status: "passed" }] })}`,
    );
    stream.write(
      `@@SCN@@${JSON.stringify({ name: "A refund", status: "failed", steps: [] })}`,
    );
    for (const head of Array.from(
      document.querySelectorAll<HTMLElement>(".scn-h"),
    ))
      head.click();
    inspect("scenarios played");
    (document.getElementById("consoleCopy") as HTMLElement).click();
    await turns();
    inspect("console copied");
    stream.write(`@@FAIL@@${JSON.stringify(failure)}`);
    inspect("a failure");
    stream.emit("stopping", { forced: false });
    inspect("stopping");
    stream.emit("done", { success: false, stopped: "forced" });
    inspect("stopped");
    (document.querySelector(".backfill-go") as HTMLElement).click();
    await turns();
    inspect("rebuilding");
    await new Promise((done) => setTimeout(done, 1100));
    await turns();
    inspect("rebuilding failed");
    await close();

    expect(guard.verdict()).toEqual({ misses: [], strays: [], unshown: [] });
  }, 60_000);
});
