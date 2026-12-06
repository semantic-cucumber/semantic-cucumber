import { describe, expect, it } from "vitest";
import { applicationPanelOf } from "../../../src/workspace/history/trends/application-panel";
import type {
  HistoryPanel,
  PanelPoint,
} from "../../../src/workspace/history/trends/history-panel";
import type { MeasuredPoint } from "../../../src/workspace/history/trends/home-trends";
import { renderApplicationHome } from "../../../src/report/pages/application/home/application-home-page";
import {
  projectAddresses,
  renderProjectHome,
} from "../../../src/report/pages/project/project-home-page";
import { openPage } from "./page-reading";
import { ScreenGuard } from "./screen-guard";

// The guard of the History panel: a project's, with tracks, domains, releases and what changed, and an application's, with its services joining.
process.env.TZ = "UTC";

const NOT_TEXT = [
  /^section\.periods\.\d+\.period$/,
  /^section\.tracks\.options\.\d+\.value$/,
  /^(period|track)$/,
  /\.(metric|on|down|off|kind|index|at|dense|reading|shown)$/,
  /\.values\.\d+$/,
  /^chart\.drawing\.(lines|axis|scale\.(low|high|step)|selection)\b/,
  /\.levels\.\d+\.value$/,
  /^changes\.request\./,
  /^changes\.versus$/,
];
const DAY = 86_400_000;
const daysAgo = (days: number) =>
  new Date(Date.now() - days * DAY).toISOString();
const point = (
  days: number,
  scenarios: number,
  cases: number,
  more: Partial<PanelPoint> = {},
): PanelPoint => ({
  at: daysAgo(days),
  commit: `c0ffee${days}abc`,
  branch: "main",
  subject: `Measure ${days}`,
  values: {
    scenarios,
    cases,
    quality: 70 + scenarios,
    duration: scenarios / 10,
  },
  ratios: { cases: { covered: cases / 5, total: 20 } },
  domains: {
    ordering: { scenarios: scenarios - 3, cases: cases + 5 },
    billing: { scenarios: 3, cases: cases - 10 },
  },
  ...more,
});
const panel: HistoryPanel = {
  tracks: [
    {
      name: "feat/refund",
      main: "main",
      forkAt: daysAgo(20),
      points: [
        point(120, 8, 40),
        point(40, 10, 45, { commit: null }),
        point(10, 12, 50, { branch: "feat/refund", subject: undefined }),
        point(2, 14, 55, { branch: "feat/refund" }),
      ],
    },
    {
      name: "feat/refund · postgres",
      main: "main · postgres",
      filter: "@migrated",
      points: [point(39, 3, 20), point(1, 3, 25)],
    },
    {
      name: "main",
      points: [point(120, 8, 40), point(40, 10, 45), point(5, 11, 45)],
    },
  ],
  metrics: ["scenarios", "cases", "quality", "duration"],
  releases: [{ name: "v0.2.0", at: daysAgo(30) }],
  changes: {
    month: { cases: 10, scenarios: 4 },
    quarter: { cases: 10 },
    all: {},
  },
};
const measured = (
  days: number,
  scenarios: number,
  covered: number,
): MeasuredPoint => ({
  at: daysAgo(days),
  measures: { scenarios, cases: { covered, total: 100 }, semanticPercent: 50 },
});

async function walkPanel(
  guard: ScreenGuard,
  label: string,
  html: string,
  url: string,
  answers: unknown[][],
): Promise<void> {
  const { document, settle, close } = await openPage(html, url);
  const window = document.defaultView as unknown as Window & typeof globalThis;
  Object.assign(window, {
    fetch: async () => ({ json: async () => answers.shift() ?? [] }),
  });
  const panelElement = document.getElementById("history") as HTMLElement & {
    shownView?: unknown;
  };
  const inspect = (state: string) =>
    guard.inspect(`${label} ${state}`, panelElement, panelElement.shownView);
  const turns = async () => {
    for (let turn = 0; turn < 3; turn++)
      await new Promise((done) => setTimeout(done));
    await settle();
  };
  const hashTo = async (hash: string) => {
    window.location.hash = hash;
    window.dispatchEvent(new window.Event("hashchange"));
    await turns();
  };
  const click = async (element: Element | null | undefined) => {
    if (!element) return;
    (element as HTMLElement).click();
    window.dispatchEvent(new window.Event("hashchange"));
    await turns();
  };
  await hashTo("#history");
  inspect("open");
  const picker = panelElement.querySelector<HTMLSelectElement>("#hTrack");
  for (const track of picker
    ? Array.from(picker.options).map((option) => option.value)
    : [""]) {
    if (picker) {
      picker.value = track;
      picker.dispatchEvent(new window.Event("change"));
      await turns();
    }
    for (const period of ["month", "quarter", "all"]) {
      await click(panelElement.querySelector(`[data-period="${period}"]`));
      for (const metric of Array.from(
        panelElement.querySelectorAll("#hMetrics [data-metric]"),
      ).map((tile) => tile.getAttribute("data-metric"))) {
        await click(
          panelElement.querySelector(`#hMetrics [data-metric="${metric}"]`),
        );
        inspect(`${track} ${period} ${metric}`);
        for (const dot of Array.from(
          panelElement.querySelectorAll("#hChart .dot"),
        )) {
          dot.dispatchEvent(new window.MouseEvent("mouseenter"));
          inspect(`${track} ${period} ${metric} tip`);
        }
      }
      const firstDomain = panelElement.querySelector("#hDomains [data-domain]");
      if (firstDomain) {
        await click(firstDomain);
        inspect(`${track} ${period} a domain`);
        await click(panelElement.querySelector("#hDomainClear"));
      }
      const legend = panelElement.querySelector("#hLegend [data-line]");
      if (legend) {
        await click(legend);
        inspect(`${track} ${period} a line hidden`);
        await click(
          panelElement.querySelector(
            `#hLegend [data-line="${legend.getAttribute("data-line")}"]`,
          ),
        );
      }
      const versus = panelElement.querySelector('[data-changes="versus"]');
      if (
        versus &&
        !(panelElement.querySelector("#hChangesMode") as HTMLElement).hidden
      ) {
        await click(versus);
        inspect(`${track} ${period} against`);
        await click(panelElement.querySelector('[data-changes="time"]'));
      }
      const svg = panelElement.querySelector("#hChart")!;
      svg.dispatchEvent(
        new window.MouseEvent("mousedown", { clientX: 200, bubbles: true }),
      );
      window.dispatchEvent(
        new window.MouseEvent("mousemove", { clientX: 650 }),
      );
      window.dispatchEvent(new window.MouseEvent("mouseup", { clientX: 650 }));
      await turns();
      inspect(`${track} ${period} dragged`);
    }
    const compare = panelElement.querySelector<HTMLSelectElement>("#hCompare");
    if (compare) {
      compare.value = "";
      compare.dispatchEvent(new window.Event("change"));
      await turns();
      inspect(`${track} compared with none`);
    }
  }
  await close();
}

describe("the guard of the History panel: the page shows the view, all of it, and nothing else", () => {
  it("holds through a project's and an application's panels in all their states", async () => {
    const guard = new ScreenGuard({ notText: NOT_TEXT });
    const change = (figure: string, title: string, detail?: string) => ({
      figure,
      title,
      down: figure.startsWith("−"),
      ...(detail ? { detail } : {}),
    });
    const answers = [
      [
        change("+2", "Scenarios added", "Refund twice"),
        change("−1", "Case lost"),
      ],
      [],
    ];
    for (let more = 0; more < 40; more++)
      answers.push([change(`+${more}`, `Change ${more}`)]);
    await walkPanel(
      guard,
      "project",
      renderProjectHome({
        hasRun: true,
        project: "orders",
        canRun: true,
        locale: "en",
        glance: {
          run: {
            passed: 1,
            failingTheRun: 0, failingByStatus: [],
            total: 1,
            executions: 1,
            variants: 0,
            durationMs: 9,
            at: new Date(),
            failing: [],
          },
          gauges: [],
        },
        history: { panel },
        addresses: {
          ...projectAddresses("orders"),
          historyChanges: "/changes",
        },
      }),
      "http://localhost/projects/orders/home",
      answers,
    );
    const history = applicationPanelOf("Shop", [
      {
        name: "orders",
        points: [
          measured(60, 40, 30),
          measured(30, 45, 40),
          measured(4, 50, 60),
        ],
      },
      { name: "stock", points: [measured(20, 10, 5), measured(2, 12, 8)] },
    ]);
    const project = (id: string) => ({
      id,
      name: id,
      path: `/work/${id}`,
      live: true,
      current: false,
      application: "Shop",
    });
    await walkPanel(
      guard,
      "application",
      renderApplicationHome(
        "Shop",
        [project("orders"), project("stock")],
        [{ project: project("orders") }, { project: project("stock") }],
        "en",
        new Date(),
        history ? { history } : {},
      ),
      "http://localhost/applications/Shop/",
      [],
    );

    expect(guard.verdict()).toEqual({ misses: [], strays: [], unshown: [] });
  }, 120_000);
});
