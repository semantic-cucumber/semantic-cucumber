import { describe, expect, it } from "vitest";
import type { PanelPoint, PanelTrack } from "../../../../../src/workspace/history/trends/history-panel";
import {
  historyChangeListOf,
  historyPanelScreenOf,
  historyTipOf,
  type HistoryContext,
  type HistoryData,
  type HistoryScreen,
  type HistoryState,
} from "../../../../../src/report/pages/shared/history/history-chart-view";
import type { HistoryPanelText } from "../../../../../src/report/pages/shared/history/history-panel-text";

const words: HistoryPanelText = {
  metrics: {
    scenarios: "Scenarios",
    cases: "Cases",
    duration: "Duration",
    quality: "Quality",
  },
  changes: {
    points: { one: "{change} pt", other: "{change} pts" },
    count: "{change}",
    seconds: "{change} s",
    locale: "en",
  },
  summary: {
    one: "{count} point on {track} since {date}",
    other: "{count} points on {track} since {date}",
  },
  domainsBy: "Domains by {metric}",
  wholeProject: "Whole project",
  previous: "{change} since the previous",
  range: "From {from} to {to} on {track}",
  dragHint: "drag to choose",
  versusRange: "{track} on {to} against {other} on {from}",
  against: "Against {track}",
  unchanged: "Nothing changed",
};
const context = (more: Partial<HistoryContext> = {}): HistoryContext => ({
  words,
  periods: { month: 31, quarter: 92, all: null },
  dateOf: (at) => `D${at.slice(5, 10)}`,
  changesServed: true,
  ...more,
});

const point = (
  at: string,
  values: PanelPoint["values"],
  domains: PanelPoint["domains"],
  extra: Partial<PanelPoint> = {},
): PanelPoint => ({
  at: `${at}T00:00:00.000Z`,
  commit: null,
  branch: null,
  values,
  domains,
  ...extra,
});
const refund: PanelTrack = {
  name: "feat/refund",
  main: "main",
  forkAt: "2026-09-01T00:00:00.000Z",
  points: [
    point(
      "2026-06-01",
      { scenarios: 8, cases: 40, duration: 0 },
      { ordering: { scenarios: 4, cases: 50 }, billing: { scenarios: 4 } },
      {
        commit: "abcdef1234",
        branch: "main",
        subject: "First",
        ratios: { cases: { covered: 8, total: 20 } },
      },
    ),
    point(
      "2026-08-15",
      { scenarios: 10, cases: 45, duration: 1.5 },
      { ordering: { scenarios: 6, cases: 55 }, billing: { scenarios: 4 } },
    ),
    point(
      "2026-09-20",
      { scenarios: 12, cases: 44 },
      {
        ordering: { scenarios: 7, cases: 60 },
        billing: { scenarios: 5, cases: 20 },
      },
      {
        commit: "1234567890",
        branch: "feat/refund",
        subject: "Refund",
        ratios: { cases: { covered: 11, total: 25 } },
      },
    ),
    point(
      "2026-10-10",
      { scenarios: 13, cases: 52, duration: 2 },
      {
        ordering: { scenarios: 8, cases: 61 },
        billing: { scenarios: 5, cases: 30 },
      },
      {
        commit: "fedcba9876",
        branch: "feat/refund",
        ratios: { cases: { covered: 13, total: 25 } },
      },
    ),
  ],
};
const main: PanelTrack = {
  name: "main",
  points: [
    point(
      "2026-06-01",
      { scenarios: 8, cases: 40, duration: 0 },
      { ordering: { scenarios: 4 } },
    ),
    point(
      "2026-08-15",
      { scenarios: 10, cases: 45, duration: 1.5 },
      { ordering: { scenarios: 6 } },
    ),
    point(
      "2026-10-05",
      { scenarios: 11, cases: 47, duration: 1 },
      { ordering: { scenarios: 7 } },
    ),
  ],
};
const data: HistoryData = {
  tracks: [refund, main],
  metrics: ["scenarios", "cases", "duration"],
  releases: [
    { name: "v0.1.0", at: "2026-07-01T00:00:00.000Z" },
    { name: "v0.0.1", at: "2026-01-01T00:00:00.000Z" },
  ],
  joins: [
    {
      at: "2026-09-10T00:00:00.000Z",
      service: "stock",
      details: { cases: "+3 cases" },
      tip: "stock joined",
    },
    {
      at: "2026-05-01T00:00:00.000Z",
      service: "catalog",
      details: {},
      tip: "catalog joined",
    },
  ],
  changes: {
    month: { cases: 7 },
    quarter: { cases: -2, scenarios: 4 },
    all: {},
  },
};
const state = (more: Partial<HistoryState> = {}): HistoryState => ({
  track: "feat/refund",
  metric: "cases",
  period: "quarter",
  domain: null,
  compare: "main",
  hidden: {},
  range: null,
  changes: "time",
  ...more,
});
const screen = (
  chosen: Partial<HistoryState> = {},
  more: Partial<HistoryContext> = {},
  shown: HistoryData = data,
): HistoryScreen => historyPanelScreenOf(shown, state(chosen), context(more));

describe("the summary of the History panel", () => {
  it("counts the points of the period on the track shown, since the first", () => {
    expect(
      [
        screen(),
        screen({ period: "month" }),
        screen({ period: "all", track: "main", compare: null }),
        screen(
          {},
          {},
          { ...data, tracks: [{ name: "feat/refund", points: [] }] },
        ),
      ].map(({ summary, period, track }) => ({ summary, period, track })),
    ).toEqual([
      {
        summary: "3 points on feat/refund since D08-15",
        period: "quarter",
        track: "feat/refund",
      },
      {
        summary: "2 points on feat/refund since D09-20",
        period: "month",
        track: "feat/refund",
      },
      {
        summary: "3 points on main since D06-01",
        period: "all",
        track: "main",
      },
      {
        summary: "0 points on feat/refund since ",
        period: "quarter",
        track: "feat/refund",
      },
    ]);
  });
});

describe("the tiles of the measures", () => {
  it("says each measure on the whole project, its count, its change and which is chosen", () => {
    expect([
      screen().metrics,
      screen({ period: "month", metric: "duration" }).metrics,
    ]).toEqual([
      [
        {
          metric: "scenarios",
          label: "Scenarios",
          value: "13",
          counts: null,
          change: "+4",
          down: false,
          on: false,
        },
        {
          metric: "cases",
          label: "Cases",
          value: "52%",
          counts: "13/25",
          change: "−2 pts",
          down: true,
          on: true,
        },
        {
          metric: "duration",
          label: "Duration",
          value: "2 s",
          counts: null,
          change: "+0.5 s",
          down: true,
          on: false,
        },
      ],
      [
        {
          metric: "scenarios",
          label: "Scenarios",
          value: "13",
          counts: null,
          change: "+1",
          down: false,
          on: false,
        },
        {
          metric: "cases",
          label: "Cases",
          value: "52%",
          counts: "13/25",
          change: "+7 pts",
          down: false,
          on: false,
        },
        {
          metric: "duration",
          label: "Duration",
          value: "2 s",
          counts: null,
          change: "",
          down: false,
          on: true,
        },
      ],
    ]);
  });

  it("keeps the values of the whole project when a domain is chosen, and drops the counts and the server change", () => {
    expect(screen({ domain: "ordering", metric: "scenarios" }).metrics).toEqual(
      [
        {
          metric: "scenarios",
          label: "Scenarios",
          value: "13",
          counts: null,
          change: "+3",
          down: false,
          on: true,
        },
        {
          metric: "cases",
          label: "Cases",
          value: "52%",
          counts: null,
          change: "+7 pts",
          down: false,
          on: false,
        },
        {
          metric: "duration",
          label: "Duration",
          value: "2 s",
          counts: null,
          change: "+0.5 s",
          down: true,
          on: false,
        },
      ],
    );
  });

  it("works out the change itself when the server tells none", () => {
    expect(
      screen(
        { period: "all" },
        {},
        { ...data, changes: undefined },
      ).metrics.map(({ metric, change, down }) => ({ metric, change, down })),
    ).toEqual([
      { metric: "scenarios", change: "+5", down: false },
      { metric: "cases", change: "+12 pts", down: false },
      { metric: "duration", change: "+2 s", down: true },
    ]);
  });
});

describe("the curve", () => {
  const drawingOf = (shown: HistoryScreen) => {
    const drawing = shown.chart.drawing;
    if (drawing === null) return null;
    return {
      lines: drawing.lines.map((line) => ({
        kind: line.kind,
        name: line.name,
        values: line.entries.map((entry) => entry.value),
      })),
      dense: drawing.dense,
      levels: drawing.scale.levels.map((level) => level.label),
      ticks: drawing.ticks.map((tick) => tick.date),
      releases: drawing.releases.map((release) => release.name),
      joinMarks: drawing.joinMarks,
      selection: drawing.selection,
    };
  };

  it("draws the compared track and the one shown, with their legend, scale, dates, releases and arrivals", () => {
    const shown = screen();
    expect({
      legend: shown.chart.legend,
      domain: shown.chart.domain,
      drawing: drawingOf(shown),
    }).toEqual({
      legend: [
        { kind: "own", name: "feat/refund", off: false },
        { kind: "compare", name: "main", off: false },
      ],
      domain: null,
      drawing: {
        lines: [
          { kind: "compare", name: "main", values: [45, 47] },
          { kind: "own", name: "feat/refund", values: [45, 44, 52] },
        ],
        dense: false,
        levels: ["40%", "45%", "50%", "55%"],
        ticks: ["D08-15", "D09-02", "D09-21", "D10-10"],
        releases: [],
        joinMarks: [
          {
            index: 0,
            number: "1",
            service: "stock",
            at: "2026-09-10T00:00:00.000Z",
          },
        ],
        selection: null,
      },
    });
  });

  it("leaves out a line hidden by its legend, and draws nothing once both are hidden", () => {
    expect(
      [
        screen({ hidden: { compare: true } }),
        screen({ hidden: { compare: true, own: true } }),
      ].map((shown) => ({
        legend: shown.chart.legend,
        drawing: drawingOf(shown),
      })),
    ).toEqual([
      {
        legend: [
          { kind: "own", name: "feat/refund", off: false },
          { kind: "compare", name: "main", off: true },
        ],
        drawing: {
          lines: [{ kind: "own", name: "feat/refund", values: [45, 44, 52] }],
          dense: false,
          levels: ["40%", "45%", "50%", "55%"],
          ticks: ["D08-15", "D09-02", "D09-21", "D10-10"],
          releases: [],
          joinMarks: [
            {
              index: 0,
              number: "1",
              service: "stock",
              at: "2026-09-10T00:00:00.000Z",
            },
          ],
          selection: null,
        },
      },
      {
        legend: [
          { kind: "own", name: "feat/refund", off: true },
          { kind: "compare", name: "main", off: true },
        ],
        drawing: null,
      },
    ]);
  });

  it("shows the domain chosen, and the range dragged across the curve", () => {
    const shown = screen({
      domain: "ordering",
      metric: "scenarios",
      compare: null,
      period: "all",
      range: {
        from: "2026-08-01T00:00:00.000Z",
        to: "2026-09-30T00:00:00.000Z",
      },
    });
    expect({
      legend: shown.chart.legend,
      domain: shown.chart.domain,
      drawing: drawingOf(shown),
    }).toEqual({
      legend: [],
      domain: "ordering",
      drawing: {
        lines: [{ kind: "own", name: "feat/refund", values: [4, 6, 7, 8] }],
        dense: false,
        levels: ["2", "4", "6", "8", "10"],
        ticks: ["D06-01", "D07-14", "D08-27", "D10-10"],
        releases: ["v0.1.0"],
        joinMarks: [
          {
            index: 0,
            number: "1",
            service: "stock",
            at: "2026-09-10T00:00:00.000Z",
          },
        ],
        selection: {
          from: "2026-08-15T00:00:00.000Z",
          to: "2026-09-20T00:00:00.000Z",
        },
      },
    });
  });
});

describe("the arrivals under the curve", () => {
  it("lists the arrivals of the axis with what each brought to the measure", () => {
    expect([
      screen().joins,
      screen({ metric: "scenarios" }).joins,
      screen({ hidden: { compare: true, own: true } }).joins,
    ]).toEqual([
      [
        {
          index: 0,
          number: "1",
          service: "stock",
          date: "D09-10",
          detail: "+3 cases",
        },
      ],
      [
        {
          index: 0,
          number: "1",
          service: "stock",
          date: "D09-10",
          detail: null,
        },
      ],
      [],
    ]);
  });
});

describe("what changed", () => {
  it("reads over time, between the bounds of the period or of the range dragged", () => {
    expect([
      screen().changes,
      screen({
        range: {
          from: "2026-09-01T00:00:00.000Z",
          to: "2026-10-31T00:00:00.000Z",
        },
      }).changes,
    ]).toEqual([
      {
        versus: "Against main",
        reading: "time",
        range: "From D08-15 to D10-10 on feat/refund · drag to choose",
        request: {
          from: { track: "feat/refund", at: "2026-08-15T00:00:00.000Z" },
          to: { track: "feat/refund", at: "2026-10-10T00:00:00.000Z" },
        },
      },
      {
        versus: "Against main",
        reading: "time",
        range: "From D09-20 to D10-10 on feat/refund · drag to choose",
        request: {
          from: { track: "feat/refund", at: "2026-09-20T00:00:00.000Z" },
          to: { track: "feat/refund", at: "2026-10-10T00:00:00.000Z" },
        },
      },
    ]);
  });

  it("reads against the compared track when chosen, or when nothing changed over time", () => {
    expect([
      screen({ changes: "versus" }).changes,
      screen(
        { period: "month", compare: "main" },
        {},
        {
          ...data,
          tracks: [{ ...refund, points: refund.points.slice(3) }, main],
        },
      ).changes,
    ]).toEqual([
      {
        versus: "Against main",
        reading: "versus",
        range: "feat/refund on D10-10 against main on D10-05",
        request: {
          from: { track: "main", at: "2026-10-05T00:00:00.000Z" },
          to: { track: "feat/refund", at: "2026-10-10T00:00:00.000Z" },
        },
      },
      {
        versus: "Against main",
        reading: "versus",
        range: "feat/refund on D10-10 against main on D10-05",
        request: {
          from: { track: "main", at: "2026-10-05T00:00:00.000Z" },
          to: { track: "feat/refund", at: "2026-10-10T00:00:00.000Z" },
        },
      },
    ]);
  });

  it("is not shown without the server, nor without any reading", () => {
    expect([
      screen({}, { changesServed: false }).changes,
      screen(
        { compare: null, period: "month" },
        {},
        {
          ...data,
          tracks: [{ ...refund, points: refund.points.slice(3) }, main],
        },
      ).changes,
    ]).toEqual([null, null]);
  });
});

describe("the domains", () => {
  it("cards each domain of the period on the measure the domains have, the chosen one lit", () => {
    expect([
      screen({ domain: "billing" }).domains,
      screen({ metric: "duration", period: "all" }).domains,
    ]).toEqual([
      {
        metric: "cases",
        by: "Domains by Cases",
        shown: true,
        cards: [
          {
            name: "billing",
            value: "30%",
            change: "+10 pts",
            down: false,
            values: [20, 30],
            on: true,
          },
          {
            name: "ordering",
            value: "61%",
            change: "+6 pts",
            down: false,
            values: [55, 60, 61],
            on: false,
          },
        ],
      },
      {
        metric: "cases",
        by: "Domains by Cases",
        shown: true,
        cards: [
          {
            name: "ordering",
            value: "61%",
            change: "+11 pts",
            down: false,
            values: [50, 55, 60, 61],
            on: false,
          },
          {
            name: "billing",
            value: "30%",
            change: "+10 pts",
            down: false,
            values: [20, 30],
            on: false,
          },
        ],
      },
    ]);
  });

  it("hides the section under two domains", () => {
    expect(screen({ track: "main", compare: null }).domains).toEqual({
      metric: "cases",
      by: "Domains by Cases",
      shown: false,
      cards: [],
    });
  });
});

describe("the tip of a point", () => {
  it("says the point, its count, its change since the previous or the services arrived meanwhile, and its commit", () => {
    const own = screen().chart.drawing!.lines.find(
      (line) => line.kind === "own",
    )!;
    const compared = screen().chart.drawing!.lines.find(
      (line) => line.kind === "compare",
    )!;
    expect([
      historyTipOf(own, 0, data, state(), context()),
      historyTipOf(own, 1, data, state(), context()),
      historyTipOf(own, 2, data, state(), context()),
      historyTipOf(compared, 1, data, state(), context()),
    ]).toEqual([
      {
        date: "D08-15",
        branch: "feat/refund",
        measure: "Cases",
        value: "45%",
        counts: null,
        previous: null,
        arrivals: [],
        commit: null,
        subject: null,
      },
      {
        date: "D09-20",
        branch: "feat/refund",
        measure: "Cases",
        value: "44%",
        counts: "11/25",
        previous: null,
        arrivals: ["stock joined"],
        commit: "1234567",
        subject: "Refund",
      },
      {
        date: "D10-10",
        branch: "feat/refund",
        measure: "Cases",
        value: "52%",
        counts: "13/25",
        previous: "+8 pts since the previous",
        arrivals: [],
        commit: "fedcba9",
        subject: "",
      },
      {
        date: "D10-05",
        branch: "main",
        measure: "Cases",
        value: "47%",
        counts: null,
        previous: null,
        arrivals: ["stock joined"],
        commit: null,
        subject: null,
      },
    ]);
  });

  it("drops the count when a domain is chosen", () => {
    const own = screen({ domain: "ordering", compare: null }).chart.drawing!
      .lines[0]!;
    expect(
      historyTipOf(
        own,
        1,
        data,
        state({ domain: "ordering", compare: null }),
        context(),
      ),
    ).toEqual({
      date: "D09-20",
      branch: "feat/refund",
      measure: "Cases",
      value: "60%",
      counts: null,
      previous: null,
      arrivals: ["stock joined"],
      commit: "1234567",
      subject: "Refund",
    });
  });
});

describe("the list of what changed", () => {
  it("says each change by its detail, its title as a note, or that nothing changed", () => {
    expect([
      historyChangeListOf(
        [
          {
            figure: "+2",
            title: "Scenarios added",
            detail: "Refund twice",
            down: false,
          },
          { figure: "−1", title: "Case lost", down: true },
          { figure: "±", title: "Moved" },
        ],
        words,
      ),
      historyChangeListOf([], words),
    ]).toEqual([
      {
        quiet: null,
        items: [
          {
            figure: "+2",
            down: false,
            text: "Refund twice",
            note: "Scenarios added",
          },
          { figure: "−1", down: true, text: "Case lost", note: null },
          { figure: "±", down: false, text: "Moved", note: null },
        ],
      },
      { quiet: "Nothing changed", items: [] },
    ]);
  });
});
