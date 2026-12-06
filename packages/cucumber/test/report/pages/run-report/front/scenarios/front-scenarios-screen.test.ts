import { describe, expect, it } from "vitest";
import { frontScenarioHeadScreenOf } from "../../../../../../src/report/pages/run-report/front/scenarios/front-scenarios-view";

interface Scenario {
  readonly feature: string;
  readonly label: string;
  readonly actors: readonly string[];
  readonly domain: string;
  readonly journey?: readonly string[];
  readonly status?: string;
  readonly failedWays?: readonly { readonly way: string }[];
}

const labels = {
  scenarioName: (scenario: Scenario) => `Named ${scenario.label}`,
  pageName: (route: string) => `page ${route}`,
};

const scenarios: Scenario[] = [
  {
    feature: "cart.feature",
    label: "adds to cart",
    actors: ["visitor", "customer"],
    domain: "cart",
    journey: ["/", "/cart"],
    status: "passed",
  },
  {
    feature: "checkout.feature",
    label: "pays",
    actors: ["customer"],
    domain: "—",
    journey: [],
    status: "failed",
    failedWays: [{ way: "by card" }, { way: "by voucher" }],
  },
  {
    feature: "orders.feature",
    label: "lists orders",
    actors: ["merchant"],
    domain: "orders",
    status: "flaky",
  },
  {
    feature: "orders.feature",
    label: "exports orders",
    actors: ["merchant"],
    domain: "orders",
  },
];

describe("the head of a scenario of a front", () => {
  const ways = {
    label: { key: "front.scenario.ways" as const },
    chips: [{ way: "", label: "by card", on: true, status: null }],
  };

  it("names the scenario, says its journey through declared and undeclared pages, and shows its ways as given", () => {
    expect(
      frontScenarioHeadScreenOf(
        scenarios[0],
        { ...scenarios[0]!, journey: ["/", "/legacy", "/cart"] },
        ["/", "/cart"],
        ways,
        labels,
      ),
    ).toEqual({
      name: "Named adds to cart",
      journey: {
        label: { key: "front.scenario.journey" },
        stops: [
          { route: "/", name: "page /", declared: true },
          { route: "/legacy", name: "page /legacy", declared: false },
          { route: "/cart", name: "page /cart", declared: true },
        ],
      },
      ways: {
        label: { key: "front.scenario.ways" },
        chips: [{ way: "", label: "by card", on: true, status: null }],
      },
    });
  });

  it("says no journey when the scenario shown went through no page, and nothing without a scenario", () => {
    expect([
      frontScenarioHeadScreenOf(
        scenarios[2],
        scenarios[2],
        ["/"],
        null,
        labels,
      ),
      frontScenarioHeadScreenOf(undefined, undefined, ["/"], null, labels),
    ]).toEqual([
      { name: "Named lists orders", journey: null, ways: null },
      null,
    ]);
  });
});

describe('the head of a front scenario of several acts', () => {
  it('says the scenario is set apart from the measure, with its acts and the remedies of a front', () => {
    const twoActs = { feature: 'features/orders.feature', label: 'Two acts', actors: [], domain: 'orders', playedActs: ['browses the orders', 'removes a wishlist item'] };

    expect(frontScenarioHeadScreenOf(twoActs, twoActs, [], null, labels)?.severalActs).toEqual({
      title: { key: 'box.severalActs.title', params: { count: 2 } },
      why: { key: 'front.scenario.severalActs.why' },
      remedy: { key: 'front.scenario.severalActs.remedy' },
      acts: ['browses the orders', 'removes a wishlist item'],
    });
  });

  it('says nothing of the acts of a scenario that plays one', () => {
    const oneAct = { feature: 'features/orders.feature', label: 'One act', actors: [], domain: 'orders', playedActs: ['browses the orders'] };

    expect(frontScenarioHeadScreenOf(oneAct, oneAct, [], null, labels)).not.toHaveProperty('severalActs');
  });
});
