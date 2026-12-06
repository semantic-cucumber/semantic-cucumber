import { describe, expect, it } from "vitest";
import type { FrontSynthesis } from "../../../../../../src/model/judgements/project/front-facet";
import {
  frontHomeScreenOf,
  type FrontHomeInput,
  type HomeActionCoverage,
} from "../../../../../../src/report/pages/run-report/front/home/front-home-view";
import type { WaysScreen } from "../../../../../../src/report/pages/run-report/shared/way/way-view";

const labels = {
  pageName: (route: string) => `Page ${route}`,
  scenarioName: (scenario: { actors: readonly string[] }) =>
    `Scenario of ${scenario.actors.join("+")}`,
  actionLabel: (action: { touched: boolean }) =>
    action.touched ? "button Pay" : "link Back",
  tierOf: (percent: number) =>
    (percent < 50 ? "low" : percent < 80 ? "mid" : "high") as
      "low" | "mid" | "high",
};

const synthesis = {
  executed: true,
  passed: 3,
  total: 4,
  pages: 3,
  elements: { total: 9, shared: 2 },
  unvisitedPages: [],
  access: [],
  matrix: {
    contexts: [
      { actor: "Anonymous", roles: [], anonymous: true },
      { actor: "customer", roles: [] },
      { actor: "merchant", roles: ["admin", "viewer"] },
      { actor: "merchant", roles: [], invalid: "expired" },
    ],
    rows: [
      {
        route: "/catalog",
        role: "page",
        access: "public",
        cases: [{ kind: "nominal", proven: true }],
        signedOut: { kind: "nominal", proven: true },
        cells: [
          { reached: 2, refused: [] },
          { reached: 0, refused: [] },
          { reached: 0, refused: [] },
          { reached: 0, refused: [] },
        ],
      },
      {
        route: "/orders",
        role: "page",
        access: "authenticated",
        cases: [
          { kind: "nominal", proven: true },
          { kind: "unauthenticated", proven: true },
          { kind: "forbidden", proven: true },
        ],
        signedOut: { kind: "unauthenticated", proven: true },
        cells: [
          { reached: 0, refused: ["UNAUTHENTICATED"] },
          { reached: 0, refused: [] },
          { reached: 1, refused: ["FORBIDDEN"] },
          { reached: 0, refused: [] },
        ],
      },
      {
        route: "/denied",
        role: "FORBIDDEN",
        cells: [
          { reached: 0, refused: [] },
          { reached: 0, refused: [] },
          { reached: 1, refused: [] },
          { reached: 0, refused: [] },
        ],
      },
    ],
    tested: [2, 0, 2, 0],
    holes: 0,
  },
  untestedOnReserved: [],
  untestedAnonymous: [],
  anonymityMeasured: true,
} as unknown as FrontSynthesis;

const none = { touched: 0, total: 0 };
const declaredBreakdown = (touched: number, total: number) => ({ key: "front.actions.breakdownDeclared", params: { touched, total } });

const coverage: HomeActionCoverage = {
  pages: [
    {
      route: "*",
      touched: 1,
      total: 4,
      declared: { touched: 1, total: 1 },
      undeclared: { touched: 0, total: 3 },
      actions: [
        { touched: true },
        { touched: false },
        { touched: false },
        { touched: false },
      ],
    },
    { route: "/orders", touched: 0, total: 0, declared: none, undeclared: none, actions: [] },
    { route: "/catalog", touched: 5, total: 5, declared: { touched: 5, total: 5 }, undeclared: none, actions: [{ touched: true }] },
  ],
  toStrengthen: ["*", "/orders"],
  unmeasuredScenarios: 2,
};

const waysScreen: WaysScreen = {
  intro: [{ key: "ways.intro" }],
  cards: [
    {
      step: "the customer pays",
      failing: true,
      ways: [
        {
          name: "by card",
          byDefault: { key: "ways.byDefault" },
          dot: "failed",
          count: { key: "ways.failedOf", params: { failed: 1, total: 2 } },
          countFails: true,
          runs: [],
        },
      ],
    },
  ],
};

const scenarios = [
  {
    actors: ["customer"],
    gherkin: [
      { role: "action", semantic: true },
      { role: "outcome", semantic: false },
    ],
  },
  {
    actors: ["merchant", "customer"],
    gherkin: [
      { role: "context" },
      { role: "action", semantic: false },
      { role: "outcome", semantic: false },
    ],
  },
  { actors: ["customer"], gherkin: [{ role: "outcome", semantic: true }] },
];

const input: FrontHomeInput = {
  project: "storefront",
  synthesis,
  played: { passed: 3, total: 4 },
  coverage,
  rights: { done: 4, total: 12 },
  useCaseCases: { covered: 1, total: 4 },
  checks: {
    todo: [
      { key: "access-outcomes", missing: 1, codes: ["404"] },
      { key: "failing-ways", missing: 1 },
    ],
    held: ["unvisited-pages", "anonymous-access"],
  },
  catalog: [
    { type: "button", elements: [{}, {}, {}] },
    { type: "TOASTER", elements: [{}] },
    { type: "carousel", elements: [{}, {}] },
  ],
  scenarios,
  ways: 1,
  waysScreen,
  sections: [
    { kind: "public", routes: ["/catalog"] },
    { kind: "protected", routes: ["/orders"] },
    { kind: "outcome", routes: ["/denied"] },
    { kind: "unestablished", routes: [] },
  ],
};

describe("the screen of the home of a front", () => {
  it("says the head, the gauges, the checks, the ways, the actions and the rights of a front a run measured", () => {
    expect(frontHomeScreenOf(input, labels)).toEqual({
      head: {
        title: "storefront",
        inventory: { list: [
            { key: "front.health.pages", params: { count: 3 } },
            { key: "front.health.elements", params: { count: 9 } },
            { key: "front.elements.shared", params: { count: 2 } },
          ], as: 'dots' },
      },
      gauges: [
        {
          label: { key: "front.health.scenariosGreen" },
          percent: 75,
          fraction: { key: "front.health.scenariosFraction", params: { done: 3, count: 4 } },
          tier: "mid",
          section: null,
          explanation: { key: "front.health.scenariosGreenExplained" },
          go: null,
          none: null,
          breakdown: null,
        },
        {
          label: { key: "front.health.actionsTouched" },
          percent: 66.7,
          fraction: { key: "front.health.actionsFraction", params: { done: 6, count: 9 } },
          tier: "mid",
          section: "fhActions",
          explanation: { key: "front.health.actionsTouchedExplained" },
          go: { key: "front.health.actionsGo" },
          none: null,
          breakdown: { list: [declaredBreakdown(6, 6), { key: "front.actions.breakdownUndeclared", params: { touched: 0, total: 3 } }], as: "dots" },
        },
        {
          label: { key: "front.health.useCaseCases" },
          percent: 25,
          fraction: { key: "front.health.casesFraction", params: { done: 1, count: 4 } },
          tier: "low",
          section: null,
          explanation: { key: "front.health.useCaseCasesExplained" },
          go: null,
          none: null,
          breakdown: null,
        },
        {
          label: { key: "front.health.rightsTested" },
          percent: 33.3,
          fraction: { key: "front.health.casesFraction", params: { done: 4, count: 12 } },
          tier: "low",
          section: "fhRights",
          explanation: { key: "front.health.rightsTestedExplained" },
          go: { key: "front.health.rightsGo" },
          none: null,
          breakdown: null,
        },
      ],
      inventory: null,
      todo: {
        title: { key: "cta.title" },
        count: { key: "cta.count", params: { count: 2 } },
        cards: [
          {
            key: "access-outcomes",
            defect: false,
            title: { key: "front.check.accessOutcomes.title" },
            missing: 1,
            unit: { key: "guide.accessOutcomes.unit", params: { count: 1 } },
            sentence: {
              key: "guide.accessOutcomes.sentence",
              params: { count: 1, codes: "404" },
            },
          },
          {
            key: "failing-ways",
            defect: true,
            title: { key: "front.check.failingWays.title" },
            missing: 1,
            unit: { key: "guide.failingWays.unit", params: { count: 1 } },
            sentence: {
              key: "guide.failingWays.sentence",
              params: { count: 1, codes: "" },
            },
          },
        ],
      },
      held: [
        { key: "front.check.unvisitedPages.held" },
        { key: "front.check.anonymousAccess.held" },
      ],
      ways: {
        title: { key: "front.ways.title" },
        steps: { key: "front.ways.steps", params: { count: 1 } },
        intro: [{ key: "ways.intro" }],
        more: {
          summary: { key: "front.more.howPlayed" },
          body: { key: "ways.how" },
        },
        cards: [
          {
            step: "the customer pays",
            failing: true,
            ways: [
              {
                name: "by card",
                byDefault: { key: "ways.byDefault" },
                dot: "failed",
                count: {
                  key: "ways.failedOf",
                  params: { failed: 1, total: 2 },
                },
                countFails: true,
                runs: [],
              },
            ],
          },
        ],
      },
      actions: {
        title: { key: "front.actions.title" },
        count: 1,
        sub: { key: "front.actions.sub" },
        more: {
          summary: { key: "front.more.howMeasured" },
          body: { key: "front.actions.how" },
        },
        notes: [{ key: "front.actions.unmeasured", params: { count: 2 } }],
        none: null,
        cards: [
          {
            route: "*",
            name: { key: "front.allPages" },
            untouched: {
              key: "front.actions.neverTouched",
              params: { count: 3 },
            },
            bar: {
              percent: 25,
              label: { key: "front.actions.touchedOf", params: { touched: "1", total: "4" } },
              breakdown: { list: [declaredBreakdown(1, 1), { key: "front.actions.breakdownUndeclared", params: { touched: 0, total: 3 } }], as: "dots" },
            },
            hidden: false,
            narrow: true,
            actions: [
              { label: "button Pay", touched: true },
              { label: "link Back", touched: false },
              { label: "link Back", touched: false },
              { label: "link Back", touched: false },
            ],
            seenOnlyDisabled: null,
            fold: { key: "front.actions.clickToFold" },
            seeOnPage: null,
          },
          {
            route: "/orders",
            name: "Page /orders",
            untouched: {
              key: "front.actions.neverTouched",
              params: { count: 0 },
            },
            bar: {
              percent: 0,
              label: { key: "front.actions.touchedOf", params: { touched: "0", total: "0" } },
              breakdown: null,
            },
            hidden: false,
            narrow: true,
            actions: [],
            seenOnlyDisabled: null,
            fold: null,
            seeOnPage: { key: "front.actions.seeOnPage" },
          },
        ],
        seeAll: null,
      },
      rights: {
        title: { key: "front.rights.title" },
        sub: { key: "front.rights.sub" },
        reserve: { key: "front.actions.unmeasured", params: { count: 2 } },
        more: {
          summary: { key: "front.more.howToRead" },
          body: { key: "front.rights.how" },
        },
        groups: [
          {
            label: { key: "front.rights.anonymous" },
            split: false,
            hint: { key: "front.rights.anonymousHint" },
            columns: [],
          },
          {
            label: "Customer",
            split: false,
            hint: null,
            columns: [],
          },
          {
            label: "Merchant",
            split: true,
            hint: null,
            columns: [
              { roles: "admin, viewer", invalid: null, noRole: null },
              {
                roles: null,
                invalid: {
                  text: "expired",
                  hint: { key: "front.rights.invalidHint" },
                },
                noRole: null,
              },
            ],
          },
        ],
        sections: [
          {
            kind: "public",
            title: { key: "front.section.public.title" },
            rows: [
              {
                route: "/catalog",
                name: "Page /catalog",
                badge: null,
                cells: [
                  {
                    kind: "yes",
                    marks: [
                      {
                        text: "✓ 2",
                        title: {
                          key: "front.rights.reached",
                          params: { count: 2 },
                        },
                      },
                    ],
                    gap: null,
                    never: null,
                  },
                  {
                    kind: "no",
                    marks: [],
                    gap: null,
                    never: { key: "front.rights.neverAsked" },
                  },
                  {
                    kind: "no",
                    marks: [],
                    gap: null,
                    never: { key: "front.rights.neverAsked" },
                  },
                  {
                    kind: "no",
                    marks: [],
                    gap: null,
                    never: { key: "front.rights.neverAsked" },
                  },
                ],
              },
            ],
          },
          {
            kind: "protected",
            title: { key: "front.section.protected.title" },
            rows: [
              {
                route: "/orders",
                name: "Page /orders",
                badge: null,
                cells: [
                  {
                    kind: "refused",
                    marks: [
                      {
                        text: "🔑 401",
                        title: { key: "front.rights.refusalObserved" },
                      },
                    ],
                    gap: null,
                    never: null,
                  },
                  {
                    kind: "no",
                    marks: [],
                    gap: null,
                    never: { key: "front.rights.neverAsked" },
                  },
                  {
                    kind: "refused",
                    marks: [
                      {
                        text: "✓ 1",
                        title: {
                          key: "front.rights.reached",
                          params: { count: 1 },
                        },
                      },
                      {
                        text: "🔒 403",
                        title: { key: "front.rights.refusalObserved" },
                      },
                    ],
                    gap: null,
                    never: null,
                  },
                  {
                    kind: "no",
                    marks: [],
                    gap: null,
                    never: { key: "front.rights.neverAsked" },
                  },
                ],
              },
            ],
          },
        ],
        footer: {
          label: { key: "front.rights.pagesTested" },
          hint: { key: "front.rights.pagesTestedHint" },
          counts: ["2/3", "0/3", "2/3", "0/3"],
        },
      },
    });
  });

  it("says only what the code declares of a front with no run: the inventory and what is left to migrate", () => {
    expect(
      frontHomeScreenOf(
        {
          ...input,
          project: undefined,
          synthesis: { ...synthesis, executed: false },
          coverage: null,
          checks: { todo: [], held: [] },
          catalog: [],
          scenarios: [{ actors: [], gherkin: [] }],
          ways: 0,
          waysScreen: null,
        },
        labels,
      ),
    ).toEqual({
      head: { title: null, inventory: null },
      gauges: null,
      inventory: {
        banner: { key: "front.noRun.banner" },
        title: { key: "front.inventory.title" },
        sub: { key: "front.inventory.sub" },
        facts: [
          {
            count: 3,
            label: { key: "front.inventory.pages", params: { count: 3 } },
            detail: null,
          },
          {
            count: 9,
            label: { key: "front.inventory.elements", params: { count: 9 } },
            detail: { list: [{ key: "front.elements.shared", params: { count: 2 } }], as: 'dots' },
          },
          {
            count: 1,
            label: { key: "front.inventory.scenarios", params: { count: 1 } },
            detail: null,
          },
        ],
        migrate: {
          title: { key: "front.migrate.title" },
          count: null,
          sub: { key: "front.migrate.none" },
          drafts: [],
        },
      },
      todo: null,
      held: [],
      ways: null,
      actions: null,
      rights: null,
    });
  });

  it("keeps the card of the actions of the layout in the list when no page is left to strengthen", () => {
    const actions = frontHomeScreenOf(
      { ...input, coverage: { pages: [{ route: "*", touched: 1, total: 3, declared: { touched: 1, total: 3 }, undeclared: none, actions: [] }], toStrengthen: ["*"] } },
      labels,
    ).actions!;
    expect([actions.count, actions.none, actions.cards.map((card) => card.route)]).toEqual([null, null, ["*"]]);
  });

  it("offers to see all the pages to strengthen past eight, and says none is left when there is none", () => {
    const many = Array.from({ length: 9 }, (_, index) => ({
      route: `/p${index}`,
      touched: index,
      total: 9,
      declared: { touched: index, total: 9 },
      undeclared: none,
      actions: [],
    }));
    expect([
      frontHomeScreenOf(
        {
          ...input,
          checks: { todo: [], held: [] },
          waysScreen: null,
          coverage: {
            pages: many,
            toStrengthen: many.map((page) => page.route),
            untracedGestures: 1,
          },
        },
        labels,
      ).actions,
      frontHomeScreenOf(
        { ...input, coverage: { pages: [], toStrengthen: [] } },
        labels,
      ).actions,
    ]).toEqual([
      {
        title: { key: "front.actions.title" },
        count: 9,
        sub: { key: "front.actions.sub" },
        more: {
          summary: { key: "front.more.howMeasured" },
          body: { key: "front.actions.how" },
        },
        notes: [{ key: "front.actions.untraced", params: { count: 1 } }],
        none: null,
        cards: [
          {
            route: "/p0",
            name: "Page /p0",
            untouched: {
              key: "front.actions.neverTouched",
              params: { count: 9 },
            },
            bar: {
              percent: 0,
              label: { key: "front.actions.touchedOf", params: { touched: "0", total: "9" } },
              breakdown: { list: [declaredBreakdown(0, 9)], as: "dots" },
            },
            hidden: false,
            narrow: true,
            actions: [],
            seenOnlyDisabled: null,
            fold: null,
            seeOnPage: { key: "front.actions.seeOnPage" },
          },
          {
            route: "/p1",
            name: "Page /p1",
            untouched: {
              key: "front.actions.neverTouched",
              params: { count: 8 },
            },
            bar: {
              percent: 11.1,
              label: { key: "front.actions.touchedOf", params: { touched: "1", total: "9" } },
              breakdown: { list: [declaredBreakdown(1, 9)], as: "dots" },
            },
            hidden: false,
            narrow: true,
            actions: [],
            seenOnlyDisabled: null,
            fold: null,
            seeOnPage: { key: "front.actions.seeOnPage" },
          },
          {
            route: "/p2",
            name: "Page /p2",
            untouched: {
              key: "front.actions.neverTouched",
              params: { count: 7 },
            },
            bar: {
              percent: 22.2,
              label: { key: "front.actions.touchedOf", params: { touched: "2", total: "9" } },
              breakdown: { list: [declaredBreakdown(2, 9)], as: "dots" },
            },
            hidden: false,
            narrow: true,
            actions: [],
            seenOnlyDisabled: null,
            fold: null,
            seeOnPage: { key: "front.actions.seeOnPage" },
          },
          {
            route: "/p3",
            name: "Page /p3",
            untouched: {
              key: "front.actions.neverTouched",
              params: { count: 6 },
            },
            bar: {
              percent: 33.3,
              label: { key: "front.actions.touchedOf", params: { touched: "3", total: "9" } },
              breakdown: { list: [declaredBreakdown(3, 9)], as: "dots" },
            },
            hidden: false,
            narrow: true,
            actions: [],
            seenOnlyDisabled: null,
            fold: null,
            seeOnPage: { key: "front.actions.seeOnPage" },
          },
          {
            route: "/p4",
            name: "Page /p4",
            untouched: {
              key: "front.actions.neverTouched",
              params: { count: 5 },
            },
            bar: {
              percent: 44.4,
              label: { key: "front.actions.touchedOf", params: { touched: "4", total: "9" } },
              breakdown: { list: [declaredBreakdown(4, 9)], as: "dots" },
            },
            hidden: false,
            narrow: true,
            actions: [],
            seenOnlyDisabled: null,
            fold: null,
            seeOnPage: { key: "front.actions.seeOnPage" },
          },
          {
            route: "/p5",
            name: "Page /p5",
            untouched: {
              key: "front.actions.neverTouched",
              params: { count: 4 },
            },
            bar: {
              percent: 55.6,
              label: { key: "front.actions.touchedOf", params: { touched: "5", total: "9" } },
              breakdown: { list: [declaredBreakdown(5, 9)], as: "dots" },
            },
            hidden: false,
            narrow: true,
            actions: [],
            seenOnlyDisabled: null,
            fold: null,
            seeOnPage: { key: "front.actions.seeOnPage" },
          },
          {
            route: "/p6",
            name: "Page /p6",
            untouched: {
              key: "front.actions.neverTouched",
              params: { count: 3 },
            },
            bar: {
              percent: 66.7,
              label: { key: "front.actions.touchedOf", params: { touched: "6", total: "9" } },
              breakdown: { list: [declaredBreakdown(6, 9)], as: "dots" },
            },
            hidden: false,
            narrow: true,
            actions: [],
            seenOnlyDisabled: null,
            fold: null,
            seeOnPage: { key: "front.actions.seeOnPage" },
          },
          {
            route: "/p7",
            name: "Page /p7",
            untouched: {
              key: "front.actions.neverTouched",
              params: { count: 2 },
            },
            bar: {
              percent: 77.8,
              label: { key: "front.actions.touchedOf", params: { touched: "7", total: "9" } },
              breakdown: { list: [declaredBreakdown(7, 9)], as: "dots" },
            },
            hidden: false,
            narrow: true,
            actions: [],
            seenOnlyDisabled: null,
            fold: null,
            seeOnPage: { key: "front.actions.seeOnPage" },
          },
          {
            route: "/p8",
            name: "Page /p8",
            untouched: {
              key: "front.actions.neverTouched",
              params: { count: 1 },
            },
            bar: {
              percent: 88.9,
              label: { key: "front.actions.touchedOf", params: { touched: "8", total: "9" } },
              breakdown: { list: [declaredBreakdown(8, 9)], as: "dots" },
            },
            hidden: true,
            narrow: true,
            actions: [],
            seenOnlyDisabled: null,
            fold: null,
            seeOnPage: { key: "front.actions.seeOnPage" },
          },
        ],
        seeAll: {
          more: { key: "front.actions.seeAll" },
          less: { key: "common.seeLess" },
        },
      },
      {
        title: { key: "front.actions.title" },
        count: null,
        sub: { key: "front.actions.sub" },
        more: {
          summary: { key: "front.more.howMeasured" },
          body: { key: "front.actions.how" },
        },
        notes: [],
        none: { key: "front.actions.none" },
        cards: [],
        seeAll: null,
      },
    ]);
  });
});
