import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { describe, expect, it } from "vitest";
import type { HistoryPanel } from "../../../../../src/workspace/history/trends/history-panel";
import type { HomeTrends } from "../../../../../src/workspace/history/trends/home-trends";
import type { ApplicationGlance } from "../../../../../src/model/judgements/application/application-glance";
import type { ApplicationService } from "../../../../../src/report/pages/application/home/application-home-page";
import { applicationHomeViewOf as applicationHomeViewOfInKeys, type ApplicationHomeView } from "../../../../../src/report/pages/application/home/application-home-view";
import { translatorOf } from "../../../../../src/report/shell/start/page-context";
import { sentencePartsOf } from "../../../../../src/report/pages/server-home/tile-sentence";
import { textsInEnglish } from "../../../texts-in-english";

const translateKey = createTranslator(CATALOGS.en, "en");
const translate = translatorOf(translateKey as (key: string, params?: Readonly<Record<string, unknown>>) => string, 'en');

/** The view as an English reader reads its texts, its sentences in parts as the page writes them. */
const applicationHomeViewOf = (...view: Parameters<typeof applicationHomeViewOfInKeys>): ApplicationHomeView => {
  const keyed = applicationHomeViewOfInKeys(...view);
  const read = textsInEnglish({ ...keyed, say: null, note: null, services: { ...keyed.services, rows: keyed.services.rows.map((row) => ({ ...row, said: null })) } }) as ApplicationHomeView;
  return {
    ...read,
    say: sentencePartsOf(keyed.say, translate),
    note: translate(keyed.note),
    services: { ...read.services, rows: read.services.rows.map((row, index) => ({ ...row, said: sentencePartsOf(keyed.services.rows[index]!.said, translate) })) },
  } as unknown as ApplicationHomeView;
};
const dates = {
  moment: (at: Date) => `at ${at.toISOString().slice(0, 16)}`,
  day: (at: Date) => `day ${at.toISOString().slice(5, 10)}`,
};

const glance: ApplicationGlance = {
  services: 3,
  scenarios: 52,
  failing: ["orders"],
  gauges: [
    { key: "cases", percent: 81, covered: 81, total: 100 },
    { key: "routes", percent: 45 },
    { key: "actions", percent: 60, covered: 3, total: 5 },
  ],
};
const run = (passed: number, total: number) => ({
  at: new Date("2026-10-30T09:00:00Z"),
  passed,
  failingTheRun: total - passed,
    failingByStatus: total - passed > 0 ? [{ status: 'failed' as const, count: total - passed }] : [],
  total,
  executions: total,
  variants: 0,
  durationMs: 1000,
  failing: [],
});
const services: ApplicationService[] = [
  {
    project: {
      id: "orders",
      name: "orders",
      path: "/work/orders",
      current: false,
      live: true,
      application: "Shop",
    },
    glance: {
      run: run(38, 40),
      scenarios: 40,
      gauges: [
        { key: "cases", percent: 75 },
        { key: "quality", percent: 30 },
      ],
    },
    move: {
      kind: "failing",
      passed: 38,
      total: 40,
      failingTheRun: 2, failingByStatus: [{ status: 'failed' as const, count: 2 }],
      at: new Date("2026-10-30T10:00:00Z"),
      failing: ["Pay twice"],
    },
    trend: [60, 70],
  },
  {
    project: {
      id: "stock",
      name: "stock",
      path: "/work/stock",
      current: false,
      report: "/work/stock/reports/stock.html",
      application: "Shop",
    },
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
  {
    project: {
      id: "",
      name: "shop-front",
      path: "/work/shop-front",
      current: false,
      application: "Shop",
    },
  },
];
const trends = {
  gauges: {
    cases: {
      values: [70, 75, 81],
      change: 11,
      joins: [{ index: 1, services: ["stock", "orders"] }],
    },
    routes: { values: [50, 45], change: -5, from: "2026-10-20T00:00:00Z" },
    actions: { values: [1, 2], change: 1 },
  },
  scenarios: -2,
  scenariosFrom: "2026-10-18T00:00:00Z",
  joins: [{ service: "stock", at: "2026-10-24T12:00:00Z" }],
} as unknown as HomeTrends;
const history = {
  tracks: [{ name: "Shop", points: [] }],
  metrics: ["cases", "scenarios"],
  releases: [],
} as HistoryPanel;

describe("an application's home", () => {
  it("says its header, its gauges with their curves, its note and its services", () => {
    expect(
      applicationHomeViewOf(
        "Shop",
        glance,
        services,
        { trends, history },
        "en",
        dates,
      ),
    ).toEqual({
      header: {
        kind: "Application",
        name: "Shop",
        marks: [
          { letters: "OR", hue: 60 },
          { letters: "ST", hue: 55 },
          { letters: "SF", hue: 209 },
        ],
        history: "History",
        manage: "Manage the application",
      },
      say: [
        { text: "3 services, 52 scenarios." },
        { text: " " }, { text: "orders failed at its last run.", bold: true },
      ],
      gauges: [
        {
          key: "cases",
          label: "Case coverage",
          percent: 81,
          fraction: "81/100",
          tier: "high",
          opensHistory: true,
          trend: {
            values: [70, 75, 81],
            marks: [{ index: 1, label: "stock and orders join the curve" }],
            said: "+11 pts in 2 weeks",
            down: false,
          },
        },
        {
          key: "routes",
          label: "Covered routes",
          percent: 45,
          fraction: null,
          tier: "low",
          opensHistory: false,
          trend: {
            values: [50, 45],
            marks: [],
            said: "−5 pts since day 10-20",
            down: true,
          },
        },
        {
          key: "actions",
          label: "Observed actions touched",
          percent: 60,
          fraction: "3/5",
          tier: "mid",
          opensHistory: false,
          trend: null,
        },
      ],
      scenarios: {
        label: "Scenarios",
        count: 52,
        across: "in 3 services",
        grown: "−2 scenarios since day 10-18.",
        opensHistory: true,
      },
      note: "Each gauge adds up its services: the cases they all cover over the cases they all expect. A service of 3 use cases does not weigh as much as one of 40. Each gauge's curve follows the application over time. At each date, it takes the last known run of each service, even if it is several days old, and adds its figures to the gauge's total. stock joins the curves on October 24: the vertical line marks this jump, which the changes leave out.",
      services: {
        title: "The services",
        note: "the most worrying first: a failure, a fall, a run that dates",
        columns: {
          service: "Service · last run",
          cases: "Case coverage",
          routes: "Covered routes",
          quality: "Semantic rating",
          trend: "Semantic rating, 2 weeks",
        },
        rows: [
          {
            name: "orders",
            mark: { letters: "OR", hue: 60 },
            href: "/projects/orders/home",
            tone: "down",
            meters: [
              { percent: 75, tier: "plain" },
              null,
              { percent: 30, tier: "low" },
            ],
            trend: [60, 70],
            said: [
              { text: "2 failing", bold: true },
              { text: " of 40, at 2026-10-30T10:00" },
            ],
            copies: null,
            branch: null,
          },
          {
            name: "stock",
            mark: { letters: "ST", hue: 55 },
            href: "/projects/stock/",
            tone: "plain",
            meters: [null, { percent: 90, tier: "plain" }, null],
            said: [{ text: "12 / 12 green, at 2026-10-30T09:00" }],
            copies: null,
            branch: null,
          },
          {
            name: "shop-front",
            mark: { letters: "SF", hue: 209 },
            href: null,
            tone: "quiet",
            meters: [null, null, null],
            said: [{ text: "No run yet: its measures come with the first" }],
            copies: null,
            branch: null,
          },
        ],
      },
      branches: null,
    });
  });

  it("draws no curve, no growth and no History button without a history", () => {
    const view = applicationHomeViewOf(
      "Shop",
      { ...glance, failing: [] },
      services.slice(1, 2),
      {},
      "en",
      dates,
    );
    expect({
      header: view.header,
      say: view.say,
      gauges: view.gauges,
      scenarios: view.scenarios,
      note: view.note,
    }).toEqual({
      header: {
        kind: "Application",
        name: "Shop",
        marks: [{ letters: "ST", hue: 55 }],
        history: null,
        manage: "Manage the application",
      },
      say: [{ text: "3 services, 52 scenarios." }],
      gauges: [
        {
          key: "cases",
          label: "Case coverage",
          percent: 81,
          fraction: "81/100",
          tier: "high",
          opensHistory: false,
          trend: null,
        },
        {
          key: "routes",
          label: "Covered routes",
          percent: 45,
          fraction: null,
          tier: "low",
          opensHistory: false,
          trend: null,
        },
        {
          key: "actions",
          label: "Observed actions touched",
          percent: 60,
          fraction: "3/5",
          tier: "mid",
          opensHistory: false,
          trend: null,
        },
      ],
      scenarios: {
        label: "Scenarios",
        count: 52,
        across: "in 3 services",
        grown: null,
        opensHistory: false,
      },
      note: "Each gauge adds up its services: the cases they all cover over the cases they all expect. A service of 3 use cases does not weigh as much as one of 40.",
    });
  });
});
