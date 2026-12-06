import { describe, expect, it } from "vitest";
import type { CheckResult } from "../../../../src/model/check";
import { withDraftRequests } from "../../../../src/model/facts/run/draft-requests";
import {
  scenarioTallyOf,
  type Execution,
  type ScenarioRun,
} from "../../../../src/model/facts/run/execution";
import type { Incompleteness } from "../../../../src/model/judgements/project/migration/incomplete-scenarios";
import { buildReportModel, type ActionEntry } from "../../../../src/model/judgements/project/model";
import type { ScenarioEntry } from "../../../../src/model/facts/project/scenarios";
import { stackMatrix } from "../../../../src/model/judgements/project/run/stack-matrix";
import { nominalShareOf, scenariosPlayingNoUseCaseOf } from "../../../../src/model/judgements/project/synthesis";
import { useCaseHolesOf } from "../../../../src/report/pages/run-report/back/explorer/holes/use-case-holes";
import type { WayCoverage, WayRuns } from "../../../../src/model/judgements/project/coverage/way-coverage";
import {
  failingWaysOf,
  unprovenWaysOf,
  wayStateOf,
} from "../../../../src/model/judgements/project/coverage/way-judgements";

// The judgements the home reads that had no direct test, their rules as the code applies them.

const effect = (system: string, extra: Record<string, unknown> = {}) => ({
  system,
  change: "created",
  samples: [],
  ...extra,
});

describe("the holes of each use case", () => {
  const scenarios = [
    {
      key: "orders/a.feature:3|Place",
      feature: "test/features/orders/a.feature",
      scenario: "Place",
      label: "places",
      actions: ["Place an order"],
    },
    {
      key: "orders/a.feature:9|Place twice",
      feature: "test/features/orders/a.feature",
      scenario: "Place twice",
      label: "places twice",
      actions: ["Place an order", "GET /v1/stock"],
    },
    {
      feature: "test/features/orders/b.feature",
      scenario: "Cancel",
      label: "cancels",
      actions: ["Cancel an order"],
    },
  ];
  const byScenario = {
    "orders/a.feature:3|Place": {
      status: "passed",
      durationMs: 1,
      silentEffects: [
        effect("db:orders.created", { systemKey: "db:orders" }),
        effect("mail → shop"),
      ],
      observedEffects: [effect("db:stock")],
    },
    "orders/a.feature:9|Place twice": {
      status: "passed",
      durationMs: 1,
      silentEffects: [effect("db:orders.updated", { systemKey: "db:orders" })],
      observedEffects: [effect("mail:shop")],
    },
    "b.feature|Cancel": {
      status: "passed",
      durationMs: 1,
      silentEffects: [effect("db:orders.removed")],
      observedEffects: [],
    },
  };

  it("lists, for each action, the effects its scenarios produce and none of them checks, the most holed first", () => {
    expect(
      useCaseHolesOf(scenarios, { byScenario } as unknown as Execution),
    ).toEqual([
      {
        action: "Place an order",
        gaps: [
          {
            system: "db:orders.created",
            change: "created",
            samples: [],
            systemKey: "db:orders",
            example: {
              scenario: "Place",
              label: "places",
              feature: "a.feature",
            },
            producers: [
              { scenario: "Place", label: "places", feature: "a.feature" },
              {
                scenario: "Place twice",
                label: "places twice",
                feature: "a.feature",
              },
            ],
          },
        ],
      },
      {
        action: "GET /v1/stock",
        gaps: [
          {
            system: "db:orders.updated",
            change: "created",
            samples: [],
            systemKey: "db:orders",
            example: {
              scenario: "Place twice",
              label: "places twice",
              feature: "a.feature",
            },
            producers: [
              {
                scenario: "Place twice",
                label: "places twice",
                feature: "a.feature",
              },
            ],
          },
        ],
      },
      {
        action: "Cancel an order",
        gaps: [
          {
            system: "db:orders.removed",
            change: "created",
            samples: [],
            example: {
              scenario: "Cancel",
              label: "cancels",
              feature: "b.feature",
            },
            producers: [
              { scenario: "Cancel", label: "cancels", feature: "b.feature" },
            ],
          },
        ],
      },
    ]);
  });

  it("has no hole without a run", () => {
    expect(useCaseHolesOf(scenarios, null)).toEqual([]);
  });

  it("sees no hole in what a scenario that failed left: it stopped before the phrase that would have checked it", () => {
    const failed = {
      "orders/a.feature:3|Place": {
        status: "failed",
        durationMs: 1,
        silentEffects: [effect("db:orders.created", { systemKey: "db:orders" })],
        observedEffects: [],
      },
    };

    expect(useCaseHolesOf(scenarios, { byScenario: failed } as unknown as Execution)).toEqual([]);
  });
});

// A hole is told of the use case: an effect none of its scenarios checks. A scenario this run could not play its checks
// in (left out, not started, failed before them) still writes them, and the analysis reads what they check: an effect
// one of them writes a check of is no hole. A scenario the project skips by a hook checks nothing, at any run: its
// checks clear nothing. Nor do those of a refusal, which produces no change: on a table they only deny one.
describe("the holes of a use case some of whose scenarios could not play their checks", () => {
  const checking = (key: string, extra: Record<string, unknown> = {}) => ({
    text: "the order is recorded",
    role: "outcome",
    semantic: true,
    systems: [{ key, family: "database", reading: "change", ...extra }],
  });
  const placing = {
    key: "orders/a.feature:3|Place",
    feature: "test/features/orders/a.feature",
    scenario: "Place",
    actions: ["Place an order"],
    outcomes: ["201"],
    gherkin: [],
  };
  const placingAndChecking = (outcomes: readonly string[], ...gherkin: readonly unknown[]) => ({
    key: "orders/a.feature:9|Place and check",
    feature: "test/features/orders/a.feature",
    scenario: "Place and check",
    actions: ["Place an order"],
    outcomes,
    gherkin,
  });
  const placed = {
    "orders/a.feature:3|Place": {
      status: "passed",
      durationMs: 1,
      silentEffects: [effect("db:orders.created", { systemKey: "db:orders" })],
      observedEffects: [],
    },
  };
  const holesWith = (other: unknown, otherRun?: Record<string, unknown>) =>
    useCaseHolesOf([placing, other] as never, {
      byScenario: { ...placed, ...(otherRun === undefined ? {} : { "orders/a.feature:9|Place and check": otherRun }) },
    } as unknown as Execution).map((holes) => [holes.action, holes.gaps.map((gap) => gap.systemKey ?? gap.system)]);

  it("sees no hole in an effect a scenario left out of the run checks: the whole suite checks it", () => {
    expect(holesWith(placingAndChecking(["201"], checking("db:orders.created")))).toEqual([]);
  });

  it("sees no hole in an effect a scenario Cucumber never started checks, nor one a scenario that failed before its checks does", () => {
    expect(holesWith(placingAndChecking(["201"], checking("db:orders.created")), { status: "skipped", durationMs: 0, notStarted: true })).toEqual([]);
    expect(holesWith(placingAndChecking(["201"], checking("db:orders.created")), { status: "failed", durationMs: 1, observedEffects: [] })).toEqual([]);
  });

  it("keeps the hole when the scenario that checks it was skipped by a hook of the project: no run checks it", () => {
    expect(holesWith(placingAndChecking(["201"], checking("db:orders.created")), { status: "skipped", durationMs: 1 })).toEqual([["Place an order", ["db:orders"]]]);
  });

  it("reads a check of a table as a check of its facets, and a check of a facet as one of its table", () => {
    const facetCreated = { "orders/a.feature:3|Place": { status: "passed", durationMs: 1, silentEffects: [effect("db:orders.lines.created", { systemKey: "db:orders.lines" })], observedEffects: [] } };
    const facetHolesWith = (other: unknown) =>
      useCaseHolesOf([placing, other] as never, { byScenario: facetCreated } as unknown as Execution).map((holes) => holes.gaps.map((gap) => gap.systemKey));

    expect(facetHolesWith(placingAndChecking(["201"], checking("db:orders")))).toEqual([]);
    expect(holesWith(placingAndChecking(["201"], checking("db:orders.lines.created")))).toEqual([]);
  });

  it("keeps the hole when the scenario that could not play is a refusal: its check only denies a change", () => {
    expect(holesWith(placingAndChecking(["403"], checking("db:orders.created")))).toEqual([["Place an order", ["db:orders"]]]);
    expect(holesWith(placingAndChecking(["503"], checking("db:orders.created")))).toEqual([["Place an order", ["db:orders"]]]);
    expect(holesWith(placingAndChecking([], { ...checking("db:orders.created"), expectsRefusal: true }))).toEqual([["Place an order", ["db:orders"]]]);
    expect(holesWith(placingAndChecking([], { ...checking("db:orders.created"), businessRefusal: true }))).toEqual([["Place an order", ["db:orders"]]]);
  });

  it("keeps the hole when that scenario checks another system, reads a state, or checks an absence", () => {
    expect(holesWith(placingAndChecking(["201"], checking("db:stock.created")))).toEqual([["Place an order", ["db:orders"]]]);
    expect(holesWith(placingAndChecking(["201"], checking("db:orders", { reading: "state" })))).toEqual([["Place an order", ["db:orders"]]]);
    expect(holesWith(placingAndChecking(["201"], checking("db:orders.created", { absent: true })))).toEqual([["Place an order", ["db:orders"]]]);
  });

  it("keeps the hole when that scenario played and passed: its check saw no such effect", () => {
    expect(holesWith(placingAndChecking(["201"], checking("db:orders.created")), { status: "passed", durationMs: 1, observedEffects: [] })).toEqual([
      ["Place an order", ["db:orders"]],
    ]);
  });

  it("keeps the hole of another use case the scenario does not play", () => {
    const cancelling = { ...placingAndChecking(["200"], checking("db:orders.created")), actions: ["Cancel an order"] };

    expect(holesWith(cancelling)).toEqual([["Place an order", ["db:orders"]]]);
  });
});

const way = (
  name: string,
  isDefault: boolean,
  ...statuses: (string | undefined)[]
) => ({
  way: name,
  isDefault,
  runs: statuses.map((status, index) => ({
    scenario: `s${index}`,
    scenarioKey: `k${index}`,
    key: `k${index} · via ${name}`,
    ...(status === undefined ? {} : { status }),
  })),
});

const ways = [
  {
    step: "the customer opens the order",
    ways: [
      way("by the menu", true, "failed"),
      way("by the tab", false, "passed", "skipped"),
      way("by the link", false),
      way("by the search", false, undefined),
    ],
  },
  {
    step: "the customer pays",
    ways: [
      way("by card", true, "passed"),
      way("by transfer", false, "failed"),
      way("by voucher", false, "passed"),
    ],
  },
] as unknown as WayCoverage[];

describe("the ways of doing that fail, and those never played", () => {
  it("lists the other ways an execution of which failed, and only those", () => {
    expect(failingWaysOf(ways).map((each) => each.way)).toEqual([
      "by transfer",
    ]);
  });

  it("lists, after a run, the other ways no execution played: none at all, or none that passed or failed", () => {
    expect(unprovenWaysOf(ways, true).map((each) => each.way)).toEqual([
      "by the link",
      "by the search",
    ]);
  });

  it("names the step each way it lists belongs to", () => {
    expect([...failingWaysOf(ways), ...unprovenWaysOf(ways, true)].map((each) => [each.step, each.way])).toEqual([
      ["the customer pays", "by transfer"],
      ["the customer opens the order", "by the link"],
      ["the customer opens the order", "by the search"],
    ]);
  });

  it("lists none without a run", () => {
    expect(unprovenWaysOf(ways, false)).toEqual([]);
  });

  // The variant is a copy of its scenario: a step nobody recognises stops both before the way is played.
  it("does not count as broken a way whose variant stopped before it, as its scenario did, but as never played", () => {
    const stopped = [
      {
        step: "the customer opens the order",
        ways: [
          way("by the menu", true, "undefined"),
          way("by the tab", false, "undefined"),
          way("by the link", false, "ambiguous"),
          way("by the search", false, "skipped"),
          way("by the history", false, "pending"),
          way("by the bookmark", false, "unknown"),
        ],
      },
    ] as unknown as WayCoverage[];

    expect(failingWaysOf(stopped)).toEqual([]);
    expect(unprovenWaysOf(stopped, true).map((each) => each.way)).toEqual([
      "by the tab",
      "by the link",
      "by the search",
      "by the history",
      "by the bookmark",
    ]);
  });

  it("keeps a way broken when one of its executions failed beside one that did not play", () => {
    const mixed = [{ step: "the customer pays", ways: [way("by card", true, "passed"), way("by transfer", false, "skipped", "failed")] }] as unknown as WayCoverage[];

    expect(failingWaysOf(mixed).map((each) => each.way)).toEqual(["by transfer"]);
    expect(unprovenWaysOf(mixed, true)).toEqual([]);
  });
});

describe("the state of one way of doing", () => {
  it("says a way broken when one of its executions failed, proven when one passed and none failed, unproven otherwise", () => {
    expect([
      wayStateOf(way("by transfer", false, "passed", "failed") as unknown as WayRuns),
      wayStateOf(way("by voucher", false, "passed", undefined) as unknown as WayRuns),
      wayStateOf(way("by the search", false, "skipped", "undefined") as unknown as WayRuns),
      wayStateOf(way("by the link", false) as unknown as WayRuns),
    ]).toEqual(["broken", "proven", "unproven", "unproven"]);
  });
});

describe("the requests of a scenario without use case", () => {
  const incompleteness = {
    measuredWithRun: true,
    total: 3,
    complete: 0,
    semantic: 0,
    counts: {},
    scenarios: [
      { key: "a", problems: [{ kind: "noUseCase", line: 4 }] },
      { key: "b", problems: [{ kind: "classicThen", line: 6 }] },
      { key: "c", problems: [{ kind: "noUseCase", line: 4 }] },
    ],
  } as unknown as Incompleteness;
  const runs = {
    a: {
      sutCalls: [
        { method: "get", path: "/v1/orders/42" },
        { method: "POST", path: "/v1/orders" },
        { method: "GET", path: "/v1/orders/42" },
        { method: "GET", path: "/health" },
      ],
    },
    b: { sutCalls: [{ method: "GET", path: "/v1/orders/42" }] },
    c: { sutCalls: [] },
  };
  const useCases = [
    {
      description: "Read an order",
      routes: [{ method: "GET", path: "/v1/orders/:id" }],
    },
    {
      description: "Read the last order",
      routes: [{ method: "GET", path: "/v1/orders/last" }],
    },
    {
      description: "Place an order",
      routes: [{ method: "POST", path: "/v1/orders" }],
    },
  ];

  it("gives a scenario without use case the requests its run sent, each once, with the use case of its route", () => {
    expect(withDraftRequests(incompleteness, runs, useCases).scenarios).toEqual(
      [
        {
          key: "a",
          problems: [{ kind: "noUseCase", line: 4 }],
          requests: [
            { method: "get", path: "/v1/orders/42", useCase: "Read an order" },
            { method: "POST", path: "/v1/orders", useCase: "Place an order" },
            { method: "GET", path: "/health" },
          ],
        },
        { key: "b", problems: [{ kind: "classicThen", line: 6 }] },
        { key: "c", problems: [{ kind: "noUseCase", line: 4 }] },
      ],
    );
  });
});

describe("the share of the nominal case", () => {
  const action = (name: string, constant: string | null) =>
    ({ name, constant }) as unknown as ActionEntry;
  const scenario = (
    actions: string[],
    cases: string[] = [],
    eventCase?: string,
  ) =>
    ({
      actions,
      cases,
      ...(eventCase === undefined ? {} : { case: eventCase }),
    }) as unknown as ScenarioEntry;

  it("counts, among the scenarios that play a use case, those that set the nominal case", () => {
    const actions = [
      action("Read an order", "readOrder"),
      action("GET /health", null),
      action("Mail the receipt", "mailReceipt"),
    ];
    const scenarios = [
      scenario(["Read an order"], ["nominal", "notFound"]),
      scenario(["Read an order"], ["notFound"]),
      scenario(["GET /health"], ["nominal"]),
      scenario(["Mail the receipt"], [], "nominal"),
      scenario(["Mail the receipt"], [], "inputDown"),
      scenario(["Read an order", "GET /health"], ["forbidden"]),
    ];

    expect(nominalShareOf(actions, scenarios)).toEqual({
      percent: 40,
      nominalScenarios: 2,
      totalScenarios: 5,
    });
  });

  it("says 0 when no scenario plays a use case", () => {
    expect(
      nominalShareOf([], [scenario(["GET /health"], ["nominal"])]),
    ).toEqual({ percent: 0, nominalScenarios: 0, totalScenarios: 0 });
  });
});

describe("the scenarios that play no use case", () => {
  const scenariosWithOneAct = Array.from({ length: 12 }, (_, line) => ({ key: `orders.feature:${line}` }));

  it("are the scenarios of one act the suite cannot tie to a declared use case", () => {
    expect(scenariosPlayingNoUseCaseOf({ scenariosWithOneAct, synthesis: { nominal: { totalScenarios: 9 } } })).toBe(3);
  });

  it("are all of them for a suite whose synthesis ties none", () => {
    expect(scenariosPlayingNoUseCaseOf({ scenariosWithOneAct, synthesis: {} })).toBe(12);
  });
});

describe("the coverage by domain and the routes left out", () => {
  it("leaves out of a domain and of the routes to cover the routes the gauge leaves out", () => {
    const scenarioModel = {
      feature: "test/features/orders/read.feature",
      scenario: "A customer reads an order",
      line: 3,
      key: "orders/read.feature:3|A customer reads an order",
      actors: ["customer"],
      actions: ["Read an order"],
      outcomes: ["200"],
      entities: [],
      facts: [],
      roles: [],
      rolesExplicit: false,
      scope: [],
      scopeExplicit: false,
      scopeKind: null,
      authentications: [],
      writes: [],
      dependencies: [],
      steps: 2,
      semanticSteps: 1,
    };
    const result = {
      models: [scenarioModel],
      actions: [
        {
          name: "readOrder",
          description: "Read an order",
          routes: [{ method: "GET", path: "/v1/orders/:id" }],
          domain: "orders",
        },
      ],
      featureFiles: 1,
      stepFiles: 1,
    } as unknown as CheckResult;
    const routes = [
      { method: "GET", path: "/v1/orders/:id", tag: "orders" },
      { method: "GET", path: "/v1/orders/health", tag: "orders" },
      { method: "GET", path: "/internal/metrics", tag: "internal" },
    ];
    const model = buildReportModel(result, { http: {
      routes,
      exclude: ["/v1/orders/health", "/internal/*"],
    } });

    expect({
      gauge: { covered: model.http?.covered, total: model.http?.total },
      orders: model.domainCoverage?.perDomain.find(
        (domain) => domain.domain === "orders",
      ),
      toCover: model.domainCoverage?.untestedApi,
    }).toEqual({
      gauge: { covered: 1, total: 1 },
      orders: {
        domain: "orders",
        tags: ["orders"],
        covered: 1,
        total: 1,
        percent: 100,
      },
      toCover: [],
    });
  });
});

describe("the scenarios on each stack", () => {
  const run = (
    scenario: string,
    line: number,
    stack: string,
    status: ScenarioRun["status"],
  ): ScenarioRun => ({
    feature: "a.feature",
    scenario,
    line,
    status,
    durationMs: 1,
    stack,
  });

  it("tells each scenario on each stack by its gravest execution, as the last run does, and which diverge", () => {
    const runs = [
      run("Sell", 3, "mysql", "passed"),
      run("Sell · via the tab", 3, "mysql", "undefined"),
      run("Sell · via the link", 3, "mysql", "failed"),
      run("Sell", 3, "postgres", "passed"),
      run("Ship", 9, "mysql", "skipped"),
      run("Ship", 9, "postgres", "failed"),
      run("Pay", 12, "mysql", "passed"),
    ];
    const matrix = stackMatrix(runs);

    expect({
      scenarios: matrix?.scenarios,
      divergent: matrix?.divergent,
    }).toEqual({
      scenarios: {
        "a.feature:3|Sell": { mysql: "failed", postgres: "passed" },
        "a.feature:9|Ship": { mysql: "skipped", postgres: "failed" },
        "a.feature:12|Pay": { mysql: "passed" },
      },
      divergent: ["a.feature:3|Sell"],
    });
  });
});

describe("the count of a model frozen before scenarios were counted once", () => {
  it("reads its executions back", () => {
    expect(
      scenarioTallyOf({
        passed: 6,
        failed: 1,
        other: 2,
        total: 11,
        pending: 1,
        skipped: 1,
      } as never),
    ).toEqual({ passed: 6, failed: 1, other: 2, total: 11 });
  });

  it("reads no other execution as none", () => {
    expect(scenarioTallyOf({ passed: 3, failed: 0, total: 3 })).toEqual({
      passed: 3,
      failed: 0,
      other: 0,
      total: 3,
    });
  });
});
