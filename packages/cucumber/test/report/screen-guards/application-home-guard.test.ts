import type { Locale } from '../../../src/i18n';
import { describe, expect, it } from "vitest";
import type { HistoryPanel } from "../../../src/workspace/history/trends/history-panel";
import type { HomeTrends } from "../../../src/workspace/history/trends/home-trends";
import {
  renderApplicationHome,
  type ApplicationService,
} from "../../../src/report/pages/application/home/application-home-page";
import { openPage } from "./page-reading";
import { textsIn } from "../texts-in-english";
import { ScreenGuard } from "./screen-guard";

// The guard of an application's home: its services in every tone, its gauges with and without curves.
process.env.TZ = "UTC";

const NOT_TEXT = [
  /\.(key|tier|hue|href|tone|opensHistory|down|index|bold)$/,
  /\.(values|trend)\.\d+$/,
];
const now = new Date("2026-10-31T12:00:00Z");
const run = (passed: number, total: number, hoursAgo = 3) => ({
  at: new Date(now.getTime() - hoursAgo * 3600_000),
  passed,
  failingTheRun: total - passed,
    failingByStatus: total - passed > 0 ? [{ status: 'failed' as const, count: total - passed }] : [],
  total,
  executions: total,
  variants: 0,
  durationMs: 1000,
  failing: [],
});
const project = (id: string, more: object = {}) => ({
  id,
  name: id,
  path: `/work/${id}`,
  current: false,
  live: true,
  application: "Shop",
  ...more,
});
const gauges = (cases: number, routes: number, quality: number) => [
  { key: "cases" as const, percent: cases, covered: cases, total: 100 },
  { key: "routes" as const, percent: routes },
  { key: "quality" as const, percent: quality },
];
const services: ApplicationService[] = [
  {
    project: project("orders"),
    glance: { run: run(38, 40), scenarios: 40, gauges: gauges(35, 55, 70) },
    move: {
      kind: "failing",
      passed: 38,
      total: 40,
      failingTheRun: 2, failingByStatus: [{ status: 'failed' as const, count: 2 }],
      at: new Date(now.getTime() - 3600_000),
      failing: ["Pay twice"],
    },
    trend: [60, 70, 65],
  },
  {
    project: project("catalog"),
    glance: { run: run(10, 10), scenarios: 10, gauges: gauges(40, 61, 79) },
    move: {
      kind: "fall",
      gauge: "cases",
      value: 40,
      change: -6,
      values: [46, 40],
      from: "2026-10-25",
    },
  },
  {
    project: project("shipping", {
      live: false,
      report: "/work/shipping/report.html",
    }),
    glance: { run: run(9, 10, 400), scenarios: 10, gauges: gauges(80, 50, 49) },
    move: {
      kind: "stale",
      at: new Date("2026-10-10T12:00:00Z"),
      passed: 9,
      total: 10,
    },
  },
  {
    project: project("stock"),
    glance: {
      run: run(12, 12),
      scenarios: 12,
      gauges: [{ key: "routes", percent: 90 }],
    },
    move: {
      kind: "rise",
      gauge: "cases",
      value: 70,
      change: 5,
      values: [65, 70],
    },
  },
  { project: project("shop-front", { id: "", live: false }) },
];
const trends = {
  gauges: {
    cases: {
      values: [50, 55, 58],
      change: 8,
      joins: [{ index: 1, services: ["stock", "orders"] }],
    },
    routes: { values: [62, 60], change: -2, from: "2026-10-20T00:00:00Z" },
    quality: { values: [70, 70], change: 0 },
  },
  scenarios: 4,
  scenariosFrom: "2026-10-18T00:00:00Z",
  joins: [
    { service: "stock", at: "2026-10-24T12:00:00Z" },
    { service: "orders", at: "2026-10-26T12:00:00Z" },
  ],
} as unknown as HomeTrends;
const history = {
  tracks: [{ name: "Shop", points: [] }],
  metrics: ["cases", "quality", "scenarios"],
  releases: [],
} as HistoryPanel;
const pages: Record<string, string> = {
  "every tone, curves and history": renderApplicationHome(
    "Shop",
    services.map((service) => service.project),
    services,
    "en",
    now,
    { trends, history },
  ),
  "one service joined, french": renderApplicationHome(
    "Shop",
    [],
    services.slice(0, 2),
    "fr",
    now,
    {
      trends: {
        ...trends,
        joins: trends.joins!.slice(0, 1),
        scenarios: -1,
        scenariosFrom: undefined,
      } as HomeTrends,
    },
  ),
  "no history, nothing failing": renderApplicationHome(
    "Shop",
    [],
    services.slice(1),
    "en",
    now,
  ),
};

describe("the guard of an application's home: the page shows the view, all of it, and nothing else", () => {
  it("holds on each page", async () => {
    const guard = new ScreenGuard({
      notText: NOT_TEXT,
      outside: "#exchanges, #history, .hub-offer, .hub-line, .rail",
    });
    for (const [label, html] of Object.entries(pages)) {
      const { document, close } = await openPage(
        html,
        "http://localhost/applications/Shop/",
      );
      guard.inspect(
        label,
        document.getElementById("desk")!,
        textsIn(
          (JSON.parse(document.getElementById("deskView")?.textContent ?? "null") as { home: unknown }).home,
          document.documentElement.lang as Locale,
        ),
      );
      await close();
    }

    expect(guard.verdict()).toEqual({ misses: [], strays: [], unshown: [] });
  }, 60_000);
});
