import { describe, expect, it } from "vitest";
import type { CardRun, PageElementCard } from "../../../../../../src/model/judgements/project/front-facet";
import {
  elementSheetScreenOf,
  frontElementsScreenOf,
  type DeclaredItem,
  type ElementCardReading,
  type FrontElementsInput,
} from "../../../../../../src/report/pages/run-report/front/elements/front-elements-view";

const placeName = (route: string) =>
  route === "*" ? { key: "front.allPages" as const } : `Page ${route}`;

const catalog = [
  {
    family: "read",
    type: "TOASTER",
    elements: [{ route: "*", key: "toaster", used: 3 }],
  },
  {
    family: "read",
    type: "gallery",
    elements: [
      {
        route: "/products",
        key: "gallery",
        description: "the gallery",
        used: 0,
      },
    ],
  },
  {
    family: "touch",
    type: "button",
    elements: [
      { route: "/cart", key: "pay", used: 2 },
      { route: "/cart", key: "empty", used: 0 },
    ],
  },
];

const itemOf = (
  family: string,
  type: string,
  element: DeclaredItem["element"],
  shot?: unknown,
): DeclaredItem => ({
  element,
  family,
  type,
  locator: `#${element.key}`,
  region: family === "read",
  scenarios: [],
  ...(shot === undefined ? {} : { shot }),
});

const retained = [
  {
    family: "read",
    type: "TOASTER",
    items: [itemOf("read", "TOASTER", catalog[0]!.elements[0]!, { frame: 1 })],
  },
  {
    family: "read",
    type: "gallery",
    items: [itemOf("read", "gallery", catalog[1]!.elements[0]!)],
  },
  {
    family: "touch",
    type: "button",
    items: [
      itemOf("touch", "button", catalog[2]!.elements[0]!),
      itemOf("touch", "button", catalog[2]!.elements[1]!),
    ],
  },
];

const lone = {
  id: "action:/cart:3",
  route: "/cart",
  name: "Apply",
  description: "coupon form",
  type: "button",
  family: "touch",
  declared: false,
  scenarios: ["s1", "s2"],
} as PageElementCard & { route: string };
const layoutLink = {
  id: "action:*:1",
  route: "*",
  name: "Help",
  type: "link",
  family: "touch",
  declared: false,
  scenarios: [],
  shot: { frame: 2 },
} as PageElementCard & { route: string };
const boxA = {
  id: "action:/orders:1",
  route: "/orders",
  name: "Box 0001",
  type: "button",
  family: "touch",
  declared: false,
  scenarios: ["s1"],
  slot: "stack-1",
} as PageElementCard & { route: string };
const boxB = {
  id: "action:/orders:2",
  route: "/orders",
  name: "Box 0002",
  type: "button",
  family: "touch",
  declared: false,
  scenarios: [],
  slot: "stack-1",
} as PageElementCard & { route: string };
const pile: ElementCardReading = {
  id: "stack:/orders",
  name: "Box …",
  type: "button",
  family: "touch",
  declared: false,
  scenarios: ["s1"],
  members: [boxA, boxB],
};

const input = (
  family: FrontElementsInput["family"],
  text: string,
  folded: boolean,
): FrontElementsInput => ({
  declared: { total: 4, shared: 1 },
  catalog,
  retained,
  undeclaredTotal: 5,
  undeclared: [lone, layoutLink, boxA, boxB],
  stacked: folded ? [lone, layoutLink, pile] : [lone, layoutLink, boxA, boxB],
  runs: (folded
    ? [{ card: lone }, { card: layoutLink }, { card: pile }]
    : [
        { card: lone },
        { card: layoutLink },
        {
          band: {
            slot: "stack-1",
            name: "Box …",
            description: "",
            cards: [boxA, boxB],
          },
        },
      ]) as CardRun[],
  family,
  text,
  executed: true,
  ofAPart: false,
  hasCoverage: true,
  shotsShown: true,
});

describe("the elements tab of a front", () => {
  it("holds an element only waited for among those the tests use, and shows it so", () => {
    const waited = { route: "/cart", key: "empty", used: 0, landmarks: 1 };
    const screen = frontElementsScreenOf({ ...input("touch", "", true), retained: [retained[0]!, retained[1]!, { ...retained[2]!, items: [retained[2]!.items[0]!, { ...retained[2]!.items[1]!, element: waited }] }] as typeof retained }, { placeName });
    const card = screen.body.kind === "declared" ? screen.body.groups.flatMap((group) => group.cards).find((each) => each.key === "empty") : undefined;

    expect(card).toMatchObject({ used: true, use: { key: "front.element.landmarkFor", params: { count: 1 } } });
  });

  it("says the lede, the families and the declared elements a run measured, the read ones shown", () => {
    expect(
      frontElementsScreenOf(input("read", "", true), { placeName }),
    ).toEqual({
      title: { key: "tab.elements" },
      lede: {
        list: [
          { key: "front.catalog.declared", params: { count: 4 } },
          { key: "front.elements.shared", params: { count: 1 } },
        ],
        as: "dots",
      },
      searchCount: null,
      families: [
        {
          name: "read",
          label: { key: "front.catalog.family.read" },
          count: 2,
          on: true,
        },
        {
          name: "touch",
          label: { key: "front.catalog.family.touch" },
          count: 2,
          on: false,
        },
        {
          name: "undeclared",
          label: { key: "front.catalog.family.undeclared" },
          count: 4,
          on: false,
        },
      ],
      body: {
        kind: "declared",
        sub: { key: "front.catalog.readSub" },
        groups: [
          {
            type: "TOASTER",
            icon: "🔔",
            label: { key: "front.elementType.TOASTER" },
            count: 1,
            cards: [
              {
                index: 0,
                name: "toaster",
                place: { key: "front.allPages" },
                key: "toaster",
                use: { key: "front.catalog.usedBy", params: { count: 3 } },
                used: true,
                layout: true,
                noImage: null,
              },
            ],
          },
          {
            type: "gallery",
            icon: "•",
            label: "gallery",
            count: 1,
            cards: [
              {
                index: 1,
                name: "the gallery",
                place: "Page /products",
                key: "gallery",
                use: { key: "front.element.neverRead" },
                used: false,
                layout: false,
                noImage: { key: "front.element.noRunImage" },
              },
            ],
          },
        ],
      },
    });
  });

  it("says the touched elements without a run, searched, with no capture to show", () => {
    expect(
      frontElementsScreenOf(
        {
          ...input("touch", " pay ", true),
          executed: false,
          declared: { total: 4, shared: 0 },
          undeclaredTotal: 0,
          undeclared: [],
          stacked: [],
          runs: [],
          shotsShown: false,
        },
        { placeName },
      ),
    ).toEqual({
      title: { key: "tab.elements" },
      lede: { list: [{ key: "front.catalog.declared", params: { count: 4 } }], as: "dots" },
      searchCount: {
        key: "front.search.shownOf",
        params: { count: 4, total: 4 },
      },
      families: [
        {
          name: "read",
          label: { key: "front.catalog.family.read" },
          count: 2,
          on: false,
        },
        {
          name: "touch",
          label: { key: "front.catalog.family.touch" },
          count: 2,
          on: true,
        },
        {
          name: "undeclared",
          label: { key: "front.catalog.family.undeclared" },
          count: 0,
          on: false,
        },
      ],
      body: {
        kind: "declared",
        sub: { key: "front.catalog.touchSub" },
        groups: [
          {
            type: "button",
            icon: "👆",
            label: { key: "front.elementType.button" },
            count: 2,
            cards: [
              {
                index: 0,
                name: "pay",
                place: "Page /cart",
                key: "pay",
                use: { key: "front.noRun" },
                used: true,
                layout: false,
                noImage: { key: "front.noRun" },
              },
              {
                index: 1,
                name: "empty",
                place: "Page /cart",
                key: "empty",
                use: { key: "front.noRun" },
                used: true,
                layout: false,
                noImage: { key: "front.noRun" },
              },
            ],
          },
        ],
      },
    });
  });

  it("says the elements seen on screen but not declared, a stack folded then unfolded", () => {
    expect([
      frontElementsScreenOf(input("undeclared", "", true), { placeName }).body,
      frontElementsScreenOf(input("undeclared", "", false), { placeName }).body,
    ]).toEqual([
      {
        kind: "undeclared",
        sub: { key: "front.catalog.undeclaredSub" },
        runs: [
          {
            band: null,
            cards: [
              {
                index: 0,
                name: "Apply",
                place: { key: "front.catalog.placeDescribed", params: { place: "Page /cart", description: "coupon form" } },
                use: { key: "front.catalog.touchedBy", params: { count: 2 } },
                touched: true,
                layout: false,
                stacked: false,
                noImage: { key: "front.element.noRunImage" },
              },
            ],
          },
          {
            band: null,
            cards: [
              {
                index: 1,
                name: "Help",
                place: { key: "front.allPages" },
                use: { key: "front.catalog.neverTouched" },
                touched: false,
                layout: true,
                stacked: false,
                noImage: null,
              },
            ],
          },
          {
            band: null,
            cards: [
              {
                index: 2,
                name: "Box …",
                place: { key: "front.catalog.placeStacked", params: { place: "Page /orders", count: 2 } },
                use: {
                  key: "front.catalog.labelsTouched",
                  params: { touched: 1, total: 2 },
                },
                touched: false,
                layout: false,
                stacked: true,
                noImage: { key: "front.element.noRunImage" },
              },
            ],
          },
        ],
      },
      {
        kind: "undeclared",
        sub: { key: "front.catalog.undeclaredSub" },
        runs: [
          {
            band: null,
            cards: [
              {
                index: 0,
                name: "Apply",
                place: { key: "front.catalog.placeDescribed", params: { place: "Page /cart", description: "coupon form" } },
                use: { key: "front.catalog.touchedBy", params: { count: 2 } },
                touched: true,
                layout: false,
                stacked: false,
                noImage: { key: "front.element.noRunImage" },
              },
            ],
          },
          {
            band: null,
            cards: [
              {
                index: 1,
                name: "Help",
                place: { key: "front.allPages" },
                use: { key: "front.catalog.neverTouched" },
                touched: false,
                layout: true,
                stacked: false,
                noImage: null,
              },
            ],
          },
          {
            band: {
              slot: "stack-1",
              label: {
                key: "front.stack.labels",
                params: { name: "Box …", count: 2 },
              },
            },
            cards: [
              {
                index: 2,
                name: "Box 0001",
                place: "Page /orders",
                use: { key: "front.catalog.touchedBy", params: { count: 1 } },
                touched: true,
                layout: false,
                stacked: false,
                noImage: { key: "front.element.noRunImage" },
              },
              {
                index: 3,
                name: "Box 0002",
                place: "Page /orders",
                use: { key: "front.catalog.neverTouched" },
                touched: false,
                layout: false,
                stacked: false,
                noImage: { key: "front.element.noRunImage" },
              },
            ],
          },
        ],
      },
    ]);
  });

  it("says why a family shows nothing", () => {
    expect([
      frontElementsScreenOf(
        { ...input("read", "zzz", true), retained: [] },
        { placeName },
      ).body,
      frontElementsScreenOf(
        {
          ...input("undeclared", "", true),
          undeclared: [],
          stacked: [],
          runs: [],
          hasCoverage: false,
        },
        { placeName },
      ).body,
    ]).toEqual([
      {
        kind: "empty",
        text: { key: "front.search.noElement", params: { text: "zzz" } },
      },
      {
        kind: "empty",
        text: { key: "front.catalog.empty.undeclaredWithoutRun" },
      },
    ]);
  });
});

describe("the sheet of an element of a front", () => {
  const labels = {
    placeName,
    scenarioName: (scenario: { label: string; status?: string }) =>
      `Named ${scenario.label}`,
    statusOf: (scenario: { label: string; status?: string }) => scenario.status,
    statusSaid: (status: string) =>
      status === "passed" ? { key: "status.passed" as const } : status,
  };

  it("says a declared element used by scenarios, offering its page", () => {
    expect(
      elementSheetScreenOf(
        {
          view: {
            name: "pay",
            type: "button",
            route: "/cart",
            codes: ["pay", 'getByRole("button")'],
            declared: true,
            touch: true,
            scenarios: ["a", "b"],
            shot: { frame: 1 },
          },
          index: 0,
          neighbours: 2,
          scenarios: [
            { label: "pays", status: "passed" },
            { label: "retries", status: "flaky" },
            { label: "drafts" },
          ],
          run: { executed: true, ofAPart: false },
          scope: { key: "front.element.scopeSameType" },
          offersPage: true,
          shotShown: true,
        },
        labels,
      ),
    ).toEqual({
      title: { key: "front.element.sheetTitle", params: { icon: "👆", name: "pay" } },
      position: "1 / 2",
      first: true,
      last: false,
      hint: {
        key: "front.element.navHint",
        params: { scope: { key: "front.element.scopeSameType" } },
      },
      meta: {
        type: { key: "front.elementType.button" },
        undeclared: null,
        place: "Page /cart",
        note: null,
        codes: ["pay", 'getByRole("button")'],
        seeInPage: { key: "front.element.seeInPage" },
      },
      heading: { key: "front.element.usedByHeading" },
      scenarios: [
        {
          status: { status: "passed", label: { key: "status.passed" } },
          name: "Named pays",
        },
        { status: { status: "flaky", label: "flaky" }, name: "Named retries" },
        { status: null, name: "Named drafts" },
      ],
      noImage: null,
    });
  });

  it("says an element seen on screen but not declared, on every page, read by no scenario and with no capture", () => {
    expect(
      elementSheetScreenOf(
        {
          view: {
            name: "Help",
            type: "carousel",
            route: "*",
            codes: [],
            note: "in the footer",
            declared: false,
            touch: false,
            scenarios: [],
          },
          index: 2,
          neighbours: 3,
          scenarios: [],
          run: { executed: true, ofAPart: false },
          scope: { key: "front.element.scopeUndeclared" },
          offersPage: true,
          shotShown: false,
        },
        labels,
      ),
    ).toEqual({
      title: { key: "front.element.sheetTitle", params: { icon: "•", name: "Help" } },
      position: "3 / 3",
      first: false,
      last: true,
      hint: {
        key: "front.element.navHint",
        params: { scope: { key: "front.element.scopeUndeclared" } },
      },
      meta: {
        type: "carousel",
        undeclared: {
          label: { key: "front.element.undeclared" },
          hint: { key: "front.element.undeclaredHint" },
        },
        place: { key: "front.allPages" },
        note: "in the footer",
        codes: [],
        seeInPage: null,
      },
      heading: { key: "front.element.noScenarioReads" },
      scenarios: [],
      noImage: { key: "front.element.noImage" },
    });
  });
});
