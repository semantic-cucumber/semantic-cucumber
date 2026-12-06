import { describe, expect, it } from "vitest";
import { elementTypeOf } from "../../../../../../src/report/pages/run-report/front/elements/front-elements-view";
import type { CardRun } from "../../../../../../src/model/judgements/project/front-facet";
import {
  captureCaptionScreenOf,
  captureLegendScreenOf,
  frontPageScreenOf,
  frontPagesGridScreenOf,
  pageElementsScreenOf,
  type CaptionScreen,
  type GridPageReading,
  type PageCardReading,
} from "../../../../../../src/report/pages/run-report/front/pages/front-pages-view";

const caption: CaptionScreen = {
  scenario: "cart.feature|adds",
  frame: 2,
  failed: false,
  title: { key: "front.capture.openReplay" },
  name: "Adds",
  when: { key: "front.capture.atArrival" },
  failedLabel: null,
};

const cart: GridPageReading = {
  route: "/cart",
  description: "the cart",
  role: "page",
  scenarios: ["a", "b"],
  regions: [{}],
  targets: [{}, {}],
  crossing: [
    {
      actors: ["customer"],
      inputs: [{ family: "partner", system: "payments" }],
      effects: [{ family: "database", system: "orders" }],
    },
    {
      actors: ["customer", "visitor"],
      inputs: [],
      effects: [
        { family: "partner", system: "payments" },
        { family: "partner", system: "stock" },
      ],
    },
  ],
  coverage: { declared: { touched: 2, total: 2 }, undeclared: { touched: 0, total: 3 } },
  refusals: ["UNAUTHENTICATED"],
  caption,
};

const denied: GridPageReading = {
  route: "/denied",
  role: "FORBIDDEN",
  scenarios: [],
  crossing: [],
  coverage: undefined,
  refusals: [],
  caption: null,
};

describe("the grid of the pages of a front", () => {
  it("says the lede, every section and the card of every page a run crossed", () => {
    expect(
      frontPagesGridScreenOf(
        [cart, denied],
        [
          { kind: "public", routes: ["/cart"] },
          { kind: "protected", routes: [] },
          { kind: "outcome", routes: ["/denied"] },
        ],
        true,
        { key: 'front.actions.unmeasured', params: { count: 3 } },
      ),
    ).toEqual({
      title: { key: "tab.pages" },
      reserve: { key: 'front.actions.unmeasured', params: { count: 3 } },
      lede: { list: [
          { key: "front.pages.declared", params: { count: 2 } },
          { key: "front.pages.crossed", params: { count: 1 } },
        ], as: 'dots' },
      sections: [
        {
          kind: "public",
          title: { key: "front.section.public.title" },
          count: 1,
          hint: { key: "front.section.public.hint" },
          empty: null,
          cards: [
            {
              index: 0,
              title: "The cart",
              badge: null,
              route: "/cart",
              declaredElements: null,
              caption: {
                scenario: "cart.feature|adds",
                frame: 2,
                failed: false,
                title: { key: "front.capture.openReplay" },
                name: "Adds",
                when: { key: "front.capture.atArrival" },
                failedLabel: null,
              },
              refusals: {
                label: { key: "front.page.refusals", params: { count: 1 } },
                items: [{ key: "front.page.refusal.UNAUTHENTICATED" }],
              },
              seenBy: { key: "front.page.seenBy" },
              actors: ["Customer", "Visitor"],
              noScenario: null,
              scenarios: { key: "front.page.scenarios", params: { count: 2 } },
              apis: { key: "front.page.apisCalled", params: { count: 2 } },
              actions: [
                { text: { key: "front.page.declaredTouched", params: { touched: 2, total: 2 } }, hint: { key: "front.page.declaredTouchedHint" } },
                { text: { key: "front.page.undeclaredTouched", params: { touched: 0, total: 3 } }, hint: { key: "front.page.estimatedHint" } },
              ],
            },
          ],
        },
        {
          kind: "protected",
          title: { key: "front.section.protected.title" },
          count: null,
          hint: null,
          empty: { key: "front.section.protected.empty" },
          cards: [],
        },
        {
          kind: "outcome",
          title: { key: "front.section.outcome.title" },
          count: 1,
          hint: { key: "front.section.outcome.hint" },
          empty: null,
          cards: [
            {
              index: 1,
              title: "/denied",
              badge: "🔒 403",
              route: "/denied",
              declaredElements: null,
              caption: null,
              refusals: null,
              seenBy: { key: "front.page.seenBy" },
              actors: [],
              noScenario: { key: "front.page.noScenario" },
              scenarios: { key: "front.page.scenarios", params: { count: 0 } },
              apis: { key: "front.page.apisCalled", params: { count: 0 } },
              actions: [],
            },
          ],
        },
      ],
    });
  });

  it("says only the declared elements of a page without a run", () => {
    expect(
      frontPagesGridScreenOf(
        [cart],
        [{ kind: "declared", routes: ["/cart"] }],
        false,
        null,
      ),
    ).toEqual({
      title: { key: "tab.pages" },
      reserve: null,
      lede: { list: [{ key: "front.pages.declared", params: { count: 1 } }], as: 'dots' },
      sections: [
        {
          kind: "declared",
          title: { key: "front.section.declared.title" },
          count: 1,
          hint: { key: "front.section.declared.hint" },
          empty: null,
          cards: [
            {
              index: 0,
              title: "The cart",
              badge: null,
              route: "/cart",
              declaredElements: {
                key: "front.page.declaredElements",
                params: { count: 3 },
              },
              caption: null,
              refusals: null,
              seenBy: null,
              actors: [],
              noScenario: null,
              scenarios: null,
              apis: null,
              actions: [],
            },
          ],
        },
      ],
    });
  });
});

describe("the caption of a capture", () => {
  const scenario = {
    label: "pays",
    gherkin: [
      { text: "the customer opens the cart" },
      { text: "the cart is shown" },
    ],
  };
  const scenarioName = (named: { label: string }) => `Named ${named.label}`;

  it("names the scenario, the moment and its failure, and says nothing without an image or a scenario", () => {
    expect([
      captureCaptionScreenOf(
        { scenario: "k", frame: 4 },
        { step: 1, moment: "outcome" },
        scenario,
        "failed",
        scenarioName,
      ),
      captureCaptionScreenOf(
        { scenario: "k", frame: 0 },
        { step: 0, moment: "gesture" },
        scenario,
        "passed",
        scenarioName,
      ),
      captureCaptionScreenOf(
        { scenario: "k", frame: 1 },
        {},
        scenario,
        undefined,
        scenarioName,
      ),
      captureCaptionScreenOf(
        undefined,
        { step: 0 },
        scenario,
        "passed",
        scenarioName,
      ),
      captureCaptionScreenOf(
        { scenario: "k", frame: 1 },
        undefined,
        scenario,
        "passed",
        scenarioName,
      ),
    ]).toEqual([
      {
        scenario: "k",
        frame: 4,
        failed: true,
        title: { key: "front.capture.openReplay" },
        name: "Named pays",
        when: {
          key: "front.capture.afterCheck",
          params: { step: "the cart is shown" },
        },
        failedLabel: { key: "front.capture.failed" },
      },
      {
        scenario: "k",
        frame: 0,
        failed: false,
        title: { key: "front.capture.openReplay" },
        name: "Named pays",
        when: {
          key: "front.capture.beforeGesture",
          params: { step: "the customer opens the cart" },
        },
        failedLabel: null,
      },
      {
        scenario: "k",
        frame: 1,
        failed: false,
        title: { key: "front.capture.openReplay" },
        name: "Named pays",
        when: { key: "front.capture.atArrival" },
        failedLabel: null,
      },
      null,
      null,
    ]);
  });
});

describe("a page of a front", () => {
  const labels = {
    scenarioName: (scenario: { label: string; status?: string }) =>
      `Named ${scenario.label}`,
    statusOf: (scenario: { label: string; status?: string }) => scenario.status,
    statusSaid: (status: string) =>
      status === "passed" ? { key: "status.passed" as const } : status,
  };
  const cards = [
    { family: "read", scenarios: [] },
    { family: "touch", scenarios: ["a"] },
  ];

  it("says the head, the capture, the tabs and the scenarios of a page a run crossed", () => {
    expect(
      frontPageScreenOf(
        cart,
        {
          executed: true,
          ofAPart: false,
          crossing: [{ label: "adds", status: "passed" }, { label: "drafts" }],
          cards,
          view: "elements",
          scenariosTab: true,
          capturable: true,
          caption,
        },
        labels,
      ),
    ).toEqual({
      crumb: { key: "front.page.crumb" },
      title: "The cart",
      badge: null,
      route: "/cart",
      open: { key: "front.pageSheet.open" },
      captureShown: true,
      noCapture: null,
      caption: {
        scenario: "cart.feature|adds",
        frame: 2,
        failed: false,
        title: { key: "front.capture.openReplay" },
        name: "Adds",
        when: { key: "front.capture.atArrival" },
        failedLabel: null,
      },
      tabs: [
        {
          view: "ignored",
          label: { key: "front.page.tab.ignored" },
          count: 1,
          warn: true,
          on: true,
        },
        {
          view: "used",
          label: { key: "front.page.tab.used" },
          count: 1,
          warn: false,
          on: false,
        },
        {
          view: "scenarios",
          label: { key: "front.page.tab.scenarios" },
          count: 2,
          warn: false,
          on: false,
        },
      ],
      scenarios: {
        heading: { key: "front.pageSheet.scenarios", params: { count: 2 } },
        items: [
          {
            status: { status: "passed", label: { key: "status.passed" } },
            name: "Named adds",
          },
          { status: null, name: "Named drafts" },
        ],
        none: null,
        pick: { key: "front.page.scenario" },
      },
    });
  });

  it("says a page without a run, nothing crossing it, and its capture none could rebuild", () => {
    expect(
      frontPageScreenOf(
        denied,
        {
          executed: false,
          ofAPart: false,
          crossing: [],
          cards,
          view: "elements",
          scenariosTab: false,
          capturable: false,
          caption: null,
        },
        labels,
      ),
    ).toEqual({
      crumb: { key: "front.page.crumb" },
      title: "/denied",
      badge: "🔒 403",
      route: "/denied",
      open: { key: "front.pageSheet.open" },
      captureShown: false,
      noCapture: { key: "front.capture.none" },
      caption: null,
      tabs: [
        {
          view: "all",
          label: { key: "front.page.tab.all" },
          count: 2,
          warn: false,
          on: true,
        },
      ],
      scenarios: {
        heading: { key: "front.pageSheet.scenarios", params: { count: 0 } },
        items: [],
        none: { key: "front.page.noScenarioCrosses" },
        pick: { key: "front.page.scenario" },
      },
    });
  });
});

describe("the elements of a tab of a page", () => {
  const pay = {
    id: "pay",
    name: "Pay",
    type: "button",
    family: "touch",
    declared: true,
    scenarios: ["a"],
    locator: 'getByRole("button")',
    shot: { frame: 1 },
  } as PageCardReading;
  const help = {
    id: "help",
    name: "Help",
    type: "carousel",
    family: "read",
    declared: false,
    scenarios: [],
    description: "in the footer",
  } as PageCardReading;
  const boxA = {
    id: "a1",
    name: "Box 1",
    type: "button",
    family: "touch",
    declared: false,
    scenarios: [],
    slot: "s",
  } as PageCardReading;
  const boxB = {
    id: "a2",
    name: "Box 2",
    type: "button",
    family: "touch",
    declared: false,
    scenarios: ["b"],
    slot: "s",
  } as PageCardReading;
  const pile = {
    id: "stack:s",
    name: "Box …",
    type: "button",
    family: "touch",
    declared: false,
    scenarios: ["b"],
    description: "order rows",
    members: [boxA, boxB],
  } as PageCardReading;

  it("groups the cards of a tab by type, a stack folded, with their use, their capture and their declaration", () => {
    expect(
      pageElementsScreenOf(
        {
          shown: [pay, pile, help],
          groups: [
            {
              type: "button",
              count: 2,
              runs: [{ card: pay }, { card: pile }] as CardRun[],
            },
            { type: "carousel", count: 1, runs: [{ card: help }] as CardRun[] },
          ],
          tab: "used",
          run: { executed: true, ofAPart: false },
          shotsShown: true,
        },
        elementTypeOf,
      ),
    ).toEqual({
      empty: null,
      groups: [
        {
          type: "button",
          icon: "👆",
          label: { key: "front.elementType.button" },
          count: 2,
          runs: [
            {
              band: null,
              cards: [
                {
                  index: 0,
                  name: "Pay",
                  locator: 'getByRole("button")',
                  stacked: false,
                  noImage: null,
                  where: null,
                  use: { key: "front.element.usedBy", params: { count: 1 } },
                  unused: false,
                  undeclared: null,
                },
              ],
            },
            {
              band: null,
              cards: [
                {
                  index: 1,
                  name: "Box …",
                  locator: null,
                  stacked: true,
                  noImage: { key: "front.element.noRunImage" },
                  where: { key: "front.element.whereUnfold", params: { description: "order rows" } },
                  use: { key: "front.element.usedBy", params: { count: 1 } },
                  unused: false,
                  undeclared: {
                    label: { key: "front.element.undeclared" },
                    hint: { key: "front.element.undeclaredHint" },
                  },
                },
              ],
            },
          ],
        },
        {
          type: "carousel",
          icon: "•",
          label: "carousel",
          count: 1,
          runs: [
            {
              band: null,
              cards: [
                {
                  index: 2,
                  name: "Help",
                  locator: null,
                  stacked: false,
                  noImage: { key: "front.element.noRunImage" },
                  where: "in the footer",
                  use: { key: "front.element.neverRead" },
                  unused: true,
                  undeclared: {
                    label: { key: "front.element.undeclared" },
                    hint: { key: "front.element.undeclaredHint" },
                  },
                },
              ],
            },
          ],
        },
      ],
    });
  });

  it("frames an unfolded stack in a band, says no run, and says an empty tab", () => {
    expect([
      pageElementsScreenOf(
        {
          shown: [boxA, boxB],
          groups: [
            {
              type: "button",
              count: 2,
              runs: [
                {
                  band: {
                    slot: "s",
                    name: "Box …",
                    description: "",
                    cards: [boxA, boxB],
                  },
                },
              ] as CardRun[],
            },
          ],
          tab: "all",
          run: { executed: false, ofAPart: false },
          shotsShown: false,
        },
        elementTypeOf,
      ),
      pageElementsScreenOf(
        {
          shown: [],
          groups: [],
          tab: "ignored",
          run: { executed: true, ofAPart: false },
          shotsShown: true,
        },
        elementTypeOf,
      ),
    ]).toEqual([
      {
        empty: null,
        groups: [
          {
            type: "button",
            icon: "👆",
            label: { key: "front.elementType.button" },
            count: 2,
            runs: [
              {
                band: {
                  slot: "s",
                  label: {
                    key: "front.stack.labels",
                    params: { name: "Box …", count: 2 },
                  },
                },
                cards: [
                  {
                    index: 0,
                    name: "Box 1",
                    locator: null,
                    stacked: false,
                    noImage: { key: "front.noRun" },
                    where: null,
                    use: { key: "front.noRun" },
                    unused: false,
                    undeclared: {
                      label: { key: "front.element.undeclared" },
                      hint: { key: "front.element.undeclaredHint" },
                    },
                  },
                  {
                    index: 1,
                    name: "Box 2",
                    locator: null,
                    stacked: false,
                    noImage: { key: "front.noRun" },
                    where: null,
                    use: { key: "front.noRun" },
                    unused: false,
                    undeclared: {
                      label: { key: "front.element.undeclared" },
                      hint: { key: "front.element.undeclaredHint" },
                    },
                  },
                ],
              },
            ],
          },
        ],
      },
      { empty: { key: "front.elements.emptyIgnored" }, groups: [] },
    ]);
  });

  it("says what the capture frames, for a tab and for a scenario", () => {
    expect([
      captureLegendScreenOf("ignored", 4, 3),
      captureLegendScreenOf("all", 2, 2),
      captureLegendScreenOf("scenario", 0, 0),
      captureLegendScreenOf("scenario", 3, 1),
    ]).toEqual([
      {
        nothing: null,
        framed: { key: "front.capture.framedIgnored", params: { count: 3 } },
        absent: { key: "front.capture.absentShownBelow", params: { count: 1 } },
      },
      {
        nothing: null,
        framed: { key: "front.capture.framedAll", params: { count: 2 } },
        absent: null,
      },
      {
        nothing: { key: "front.capture.scenarioUsesNothing" },
        framed: null,
        absent: null,
      },
      {
        nothing: null,
        framed: { key: "front.capture.framedByScenario", params: { count: 1 } },
        absent: { key: "front.capture.absent", params: { count: 2 } },
      },
    ]);
  });
});
