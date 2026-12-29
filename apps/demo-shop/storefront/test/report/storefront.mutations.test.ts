import { keptUnder, keptValuesIn } from '../../../../../tools/report-mutations/kept-values';
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { incompleteRows } from '../../../../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/incomplete/incomplete-reading';
import type { ReportModel } from '../../../../../packages/cucumber/src/model/judgements/project/model';
import { reportScreensOf } from '../../../../../tools/report-views/screens';
import { reportMutations, type Shown } from '../../../../../tools/report-mutations/report-suite';
import { declaredElements, elementCatalog, frontSynthesis } from '../../../../../packages/cucumber/src/model/judgements/project/front-facet';
import { drawnElements } from '../../../../../tools/report-mutations/page-markup';
import { gaugesOfPage } from '../../../../../tools/report-mutations/served-project';
import { frontWaysForwardShown, guidanceItemsShown } from '../../../../../tools/report-mutations/ways-forward';
import { departuresFromTheReference, type ProjectTolerance } from '../../../../../tools/report-mutations/reference-screens';
import { failuresScreenOf } from '../../../../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/failures/failures-view';

const storefront = reportMutations('apps/demo-shop/storefront');

const stoppingFollowing = 'The customer stops following the parcel of an order';
// 107: the page still mutes the order on its live channel, and no Then checks it any more.
const muteUnchecked = storefront.mutate(stoppingFollowing).without.Then.Fact('the page asks notifications to stop telling about "o-1001"');
// Played alone, the run of the suite sees the mute attributed to no use case only.
const muteUncheckedAlone = storefront.mutate(stoppingFollowing).without.Then.Fact('the page asks notifications to stop telling about "o-1001"').alone();

// A typo in an identifier puts the outage down for another order than the one the act cancels.
const outageForAnotherOrder = storefront
  .mutate('A cancellation that fails leaves the order as it was')
  .replacing('orders cannot cancel "o-1001"', 'Given orders cannot cancel "o-2002"')
  .alone();

beforeAll(() => storefront.play(), 20 * 60_000);
afterAll(() => storefront.cleanUp());

describe('the screens of the suite as written', () => {
  // Rows of the order history stack as copies, and the copy that names and shows the stack is the one the run saw
  // first: its order number and its capture change from one run to the next. Its name keeps the shape of a copy's,
  // and its capture is one of a scenario the run played.
  const stackedByChance: ProjectTolerance = (screen, scenariosPlayed) => {
    const copied = (value: unknown, inStack: boolean): unknown => {
      if (typeof value === 'string') return value.replace(/\bo-\d+\b/g, 'o-<order number>');
      if (Array.isArray(value)) return value.map((item) => copied(item, inStack));
      if (typeof value !== 'object' || value === null) return value;
      return Object.fromEntries(
        Object.entries(value).map(([key, inner]) => {
          if (inStack && key === 'shot') return [key, scenariosPlayed.has((inner as { scenario?: string }).scenario ?? '') ? 'a capture of a scenario played' : inner];
          return [key, copied(inner, key === 'stacked')];
        }),
      );
    };
    return copied(screen, false);
  };

  it('are those of the reference, read as a replay', () => {
    expect(departuresFromTheReference('demo-shop-storefront', storefront.asPlayed, stackedByChance)).toEqual([]);
  });
});

// The findings of 088: these fail until it fixes them.
describe('what the report once got wrong', () => {
  it('knows the parcel news the live channel pushes, though declared with their types', () => {
    // `Messages.create<ParcelShipped>({ topic: 'live', name: 'orderShipped' })` in semantics/messages/notifications.ts, each
    // the message of the use case of the page's reaction, which the scenario's @use-case tag names.
    expect(storefront.report).toHaveEventCase('Show the customer the parcel left', 'nominal', 'covered');
    expect(storefront.report).toHaveEventCase('Show the customer the parcel was delivered', 'nominal', 'covered');
  });

  it('owes no failure the reaction to a parcel news cannot meet: the partners were called by the act before', () => {
    // tracking.feature:30 and :40 open the order (orders, shipping, catalog) before the news arrives; the reaction
    // only shows a toast and a tracking line (values from the neutral agent).
    expect(storefront.report).toHaveEventCase('Show the customer the parcel left', 'inputDown', 'n/a');
    expect(storefront.report).toHaveEventCase('Show the customer the parcel was delivered', 'inputDown', 'n/a');
  });

  it('keeps, in the model it freezes, the stylesheets and fonts its replay shows', () => {
    // The model is what the store, the server and a static site render; the page must look as it did.
    // common/styles.css (`.account-menu`, a woff2 font) and the cross-origin assets/remote-theme.css (`.brand`),
    // per the neutral agent reading the storefront's sources.
    const assets = Object.values(storefront.report.execution?.replayAssets ?? {});
    const stylesheets = assets.flatMap((asset) => ('css' in asset ? [asset.css] : []));

    expect(stylesheets.some((css) => css.includes('.account-menu'))).toBe(true);
    expect(stylesheets.some((css) => css.includes('.brand'))).toBe(true);
    expect(assets.some((asset) => asset.contentType === 'font/woff2')).toBe(true);
  });
});

describe('what the page sends on its socket', () => {
  const problemsOf = (model: ReportModel, scenario: string) =>
    incompleteRows(model.incompleteness, model.scenarios.map((entry) => ({ key: entry.key, label: entry.label, feature: entry.feature, line: entry.line, domain: entry.domain, steps: entry.gherkin.length })))
      .find((row) => row.name === scenario)?.problems ?? [];

  it('finds the mute the page sends proved, as the suite is written', () => {
    expect(problemsOf(storefront.report, stoppingFollowing).map((problem) => problem.kind)).not.toContain('unassertedEffect');
  });

  // Its When plays two gestures outside a use case, which attribute nothing: what no Then checks any more
  // goes among its other effects, as an event's other reactions do, and blames no hole.
  it('keeps the mute the page sent, no Then checking it any more, among the other effects of a When of two gestures', () => {
    const { model, scenario } = muteUnchecked.inRuns()[0]!.mutant;
    const key = model.scenarios.find((entry) => entry.label === scenario)?.key;
    const otherEffects = (key === undefined ? [] : (model.execution?.byScenario[key]?.otherReactions ?? [])).map((effect) => effect.system);

    expect(otherEffects).toContain('live:mute');
    expect(problemsOf(model, scenario).map((problem) => problem.kind)).not.toContain('unassertedEffect');
  });

  it('still emits the mute the page sent outside an act, which the map of the application draws', () => {
    expect(muteUncheckedAlone.inRuns()[0]!.mutant.model.emittedEvents).toContain('mute');
  });
});

// anonymous-access.feature:11-15 asks a signed-out visitor for /cart, /orders/12, /account and /admin; the order history
// /orders, reserved to a signed-in customer (semantics/pages/orders.page.ts:4-7), is asked by no scenario signed out.
// The way « the Catalog tab » looks for a tab no screen has: it fails where it is replayed (steps/catalog.steps.ts:32).
const catalogTabRenamed = storefront.edited('steps/catalog.steps.ts', [["throughTab('Catalog', 'actor')", "throughTab('Catalogue', 'actor')"]]);

// The way through the Catalog tab looks for a tab named Catalogue, which the storefront does not draw: the scenario that
// plays that way fails on the step of the way, and only it. The suite holds 115 scenarios: 111 written plus the four
// rows of the outline of anonymous access.
describe('the failures of a run whose way of doing broke', () => {
  it('lists the scenario played that way, with the step that failed and its message, out of every scenario of the suite', () => {
    const failures = failuresScreenOf(catalogTabRenamed.report)!;
    const rows = failures.groups.flatMap((group) => group.rows);

    expect(failures.title.params).toMatchObject({ count: 1, total: 115 });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.name).toContain('the Catalog tab');
    expect(rows[0]!.step).toBe('a visitor opens the catalog');
    expect(rows[0]!.message).toContain('Catalogue');
  });
});

describe('the call to action of the front home', () => {
  it('asks to repair the way of doing that fails, and names it on its sheet', () => {
    expect(frontWaysForwardShown(catalogTabRenamed.report)).toEqual([
      { kind: 'anonymous-access', count: 1 },
      { kind: 'failing-ways', count: 1 },
    ]);
    expect(guidanceItemsShown(catalogTabRenamed.report, 'failing-ways')).toEqual([{ label: expect.stringContaining('“the Catalog tab”'), detail: expect.any(String) }]);
  });

  it('asks to prove the signed-out case of the one reserved page no scenario asks signed out', () => {
    expect(frontWaysForwardShown(storefront.report)).toEqual([{ kind: 'anonymous-access', count: 1 }]);
    expect(guidanceItemsShown(storefront.report, 'anonymous-access')).toEqual([{ label: 'The order history', detail: 'a signed-out user is refused (401)' }]);
  });
});

describe('storefront-home', () => {
  // The home of the storefront, and of its application, as the report server draws them.


  describe('the home of a front', () => {
    // The cases of its use cases of the screen count as a back's: the home shows them, the reactions
    // to events among them, beside the actions touched and the rights tested.
    // Expected values derived by hand from the storefront's pages, steps, use cases and features (never from the
    // library), for a run where every scenario passes, played with the coverage plan (each .via way once):
    // - actions, interactive elements on screen owned by their nearest scope, the copies of a repeated row counted
    //   once, touched by a gesture:
    //   layout 9/13, / 2/6, /login 3/3, /products 5/6, /products/:sku 9/16, /cart 7/11, /orders 1/2,
    //   /orders/:orderId 3/5, /account 8/11, /admin 8/9, /unauthorized 1/1, /forbidden 0/1, /not-found 0/1;
    // - cases, covered by a passing scenario: nominal 22/22 (the two event use cases among them), unauthenticated
    //   0/16 (the 401s are reached by a bare navigation, which plays no use case), forbidden 1/4, credentials
    //   refused 1/1, outage 4/15;
    // - rights, one row per routed page but the 401, 403 and 404 ones: the four public ones 4/4, /cart,
    //   /orders/:orderId and /account 6/6, /admin 3/3, /orders 1/2 (no scenario asks it signed out).
    it('shows the actions touched, the cases of its use cases and the rights tested its execution report counts', async () => {
      const gauges = gaugesOfPage(await (await storefront.served()).homePage());

      expect(gauges['Observed actions touched']?.fraction).toBe('56/85');
      expect(gauges['Case coverage']?.fraction).toBe('28/58');
      expect(gauges['Rights tested']?.fraction).toBe('14/15');
      expect(gauges['Reactions to events']).toBeUndefined();
    });

    // Read by a neutral agent in semantics/, the steps and the Angular code: the pages where a use case makes a gesture,
    // and those whose own element a Then reads after it. An address reached, a layout toast, a refusal page count for none.
    const useCasesOn = (route: string) => [...(storefront.report.actionCoverage?.pages.find((page) => page.route === route)?.useCases ?? ['no such page'])].sort();

    it('lists under a page the use case whose outcome a Then reads there, after its gestures elsewhere', () => {
      expect(useCasesOn('/orders/:orderId')).toEqual(['Cancel an order', 'Place the order in the cart']);
    });

    it('lists under a page no use case that only starts from it or is sent to it', () => {
      expect(useCasesOn('/')).toEqual([]);
      expect(useCasesOn('/products')).toEqual(['Add a product to the cart']);
    });

    it('lists under a refusal page no use case it refused', () => {
      expect(useCasesOn('/forbidden')).toEqual([]);
    });

    it('adds the cases of its use cases to the case coverage of its application', async () => {
      const served = await storefront.served();
      const home = gaugesOfPage(await served.homePage());
      const application = gaugesOfPage(await (await served.fetch('/applications/demo-shop/')).text());

      expect(application['Case coverage']?.fraction).toBe(home['Case coverage']?.fraction);
      expect(application['Observed actions touched']).toBeDefined();
    });
  });
});

describe('storefront-elements', () => {
  // The home and the elements view of the storefront count its declared elements alike.
  const withBanner = storefront.edited('semantics/pages/layout.page.ts', [[
    "    accountMenuEntries:",
    "    banner: UI.components.element(UI.by.css('header .banner'), { description: 'A banner' }),\n    accountMenuEntries:",
  ]]);


  const homeCount = (model: Shown) => frontSynthesis(model.pages, model.scenariosWithOneAct, () => undefined, model.scenarios).elements;
  const catalogCount = (model: Shown) => elementCatalog(model.pages).reduce((sum, group) => sum + group.elements.length, 0);

  describe('the declared elements of a front', () => {
    // Counted among the elements of semantics/pages: 10 on the layout, 83 across the 12 other pages.
    // Each button read for its state is the one clicked, each field read the one filled, and the stars read the ones chosen, declared once.
    it('are as many on the home as in the elements view, the layout counted once and said so', () => {
      const model = storefront.played().asWritten[0]!;

      expect(homeCount(model)).toEqual({ total: 93, shared: 10 });
      expect(catalogCount(model)).toBe(93);
      expect(declaredElements(model.pages)).toEqual({ total: 93, shared: 10 });
    });

    it('grow by one on both when the layout declares one more', () => {
      expect(homeCount(withBanner.report)).toEqual({ total: 94, shared: 11 });
      expect(catalogCount(withBanner.report)).toBe(94);
    });
  });
});

// cart/*.feature: a line of the cart holds a quantity (Decrease, Increase) and actions (Save for later, Remove), each
// group's first button at the same rank; a scenario saves a line for later, none decreases a quantity.
describe('the actions of a line of the cart', () => {
  it('are each a place of its own, the button a scenario clicked touched, the one none clicked untouched', () => {
    const actions = storefront.report.actionCoverage?.pages.find((page) => page.route === '/cart')?.actions ?? [];
    const startingWith = (start: string) => actions.filter((action) => action.name.startsWith(start)).map(({ touched }) => ({ touched }));

    expect(startingWith('Decrease')).toEqual([{ touched: false }]);
    expect(startingWith('Save')).toEqual([{ touched: true }]);
  });
});

describe('storefront-scenarios', () => {
  // « scenarios » counts the scenarios written, « executions » what was played.
  const withoutCartTab = storefront.edited('steps/navigation.steps.ts', [["\n  .via('the Cart tab', throughTab('Cart', 'customer'));", ';']]);


  const withoutTags = (html: string) => html.replace(/<[^>]+>/g, '');
  const textOf = (html: string, className: string): string[] => drawnElements(html, 'p', className).map(({ body }) => withoutTags(body));

  // Counted in the sources: 115 scenarios written (111 plus an outline of 4 rows), 9 more runs,
  // one per way of doing besides the default, the coverage plan playing each once.
  describe('the scenarios and the executions of a run', () => {
    it('are told apart on the home of the project', async () => {
      const [sentence] = textOf(await (await storefront.served()).homePage(), 'glance-run');

      expect(sentence).toMatch(/ of 115 scenarios green; the scenarios took .+\. 124 executions, 9 of them through another way\./);
    });

    it('count the same scenarios on the row of the application as in its header', async () => {
      const page = await (await (await storefront.served()).fetch('/applications/demo-shop/')).text();

      expect(textOf(page, 'app-say')[0]).toContain('115 scenarios');
      const rows = drawnElements(page, 'span', 'svc-name').map(({ body }) => withoutTags(/<small[^>]*>([\s\S]*?)<\/small>/.exec(body)?.[1] ?? ''));

      expect(rows).toEqual([expect.stringMatching(/^\d+ \/ 115 green/)]);
    });

    it('are those the execution report counts', async () => {
      const summary = (await (await storefront.served()).executionModel()).execution?.summary;

      expect([summary?.scenarios?.total, summary?.total, summary?.variants]).toEqual([115, 124, 9]);
    });

    it('a way of doing taken away plays one execution less, the scenarios unchanged', () => {
      const summary = withoutCartTab.report.execution?.summary;

      expect([summary?.scenarios?.total, summary?.total, summary?.variants]).toEqual([115, 123, 8]);
    });
  });
});

describe('storefront-captures', () => {
  // The capture was the first frame on the page in corpus order, the arrival, whatever the scenario became.
  it('shows the cart as a scenario that passed saw it, once a Then checked the screen', () => {
    const report = storefront.report;
    const capture = report.pages.find((page) => page.route === '/cart')?.capture;
    const run = capture === undefined ? undefined : report.execution?.byScenario[capture.scenario];
    const frame = run?.replay?.frames[capture!.frame] as { moment?: string } | undefined;

    expect(run?.status).toBe('passed');
    expect(frame?.moment).toBe('outcome');
  });
});

// catalog/reviews.feature: a customer chooses a rating among five stars, radio buttons of one group
// (angular/src/app/product/reviews.component.ts), declared as UI.components.radioGroup('Your rating') by product.page.ts.
describe('the stars a customer rates a product with', () => {
  it('are one action of the product page, declared by its radio group and touched by the scenario that chose one', () => {
    const product = storefront.report.actionCoverage?.pages.find((page) => page.route === '/products/:sku');
    const stars = (product?.actions ?? []).filter((action) => action.role === 'radio');

    expect(stars).toHaveLength(1);
    expect(stars[0]).toMatchObject({ touched: true, copies: 5, declared: true, container: 'radiogroup « Your rating »' });
  });

  it('show under the line that checks it the radio the customer chose', () => {
    // catalog/reviews.feature:52, steps/reviews.steps.ts reads it by should.haveChosen.
    const read = readsUnderLinesOf('A review cannot be posted before a rating is chosen')('the rating given is 5 stars');

    expect(read?.map((sample) => JSON.parse(sample).chosen)).toEqual([{ value: '5', label: '5 stars' }]);
  });
});

describe('the secrets a run handles', () => {
  // account/sign-in.feature:8 types this password; customers answers with a token, kept in the session cookie.
  const typedPassword = 'correct horse';
  const jsonWebToken = /eyJ[\w-]+\.eyJ[\w-]+\.[\w-]*/;
  const playedFile = (name: string) => fs.readFileSync(path.join(storefront.asPlayed.reports, name), 'utf8');
  const signInRuns = () => {
    const model = JSON.parse(playedFile('demo-shop-storefront.model.json')) as { run: { runs: { scenario: string; status: string }[] } };
    return model.run.runs.filter((run) => run.scenario === 'A visitor signs in and lands on the catalog');
  };

  it('writes neither the password typed nor the token received among the facts of the run', () => {
    const model = JSON.parse(playedFile('demo-shop-storefront.model.json')) as { run: unknown };
    const facts = JSON.stringify(model.run);

    expect(facts).not.toContain(typedPassword);
    expect(facts).not.toMatch(jsonWebToken);
    expect(playedFile('semantic-exec.json')).not.toContain(typedPassword);
    expect(playedFile('semantic-exec.json')).not.toMatch(jsonWebToken);
    expect(playedFile('semantic-report.html')).not.toMatch(jsonWebToken);
  });

  it('keeps the field of each secret, its value masked, and the scenario reading the real values passes', () => {
    const runs = signInRuns();

    expect(runs.length).toBeGreaterThan(0);
    expect(runs.every((run) => run.status === 'passed')).toBe(true);
    expect(keptUnder(runs, 'password')).toContain('<redacted>');
    expect(keptUnder(runs, 'token')).toContain('<redacted>');
    expect(keptValuesIn(runs)).toContainEqual(expect.objectContaining({ name: 'session', value: '<redacted>' }));
  });

  it('replays the password field with dots that do not tell the length of what was typed', () => {
    const replayed = playedFile('semantic-exec.json');

    expect(replayed).not.toContain('*'.repeat(typedPassword.length));
    expect(replayed).not.toContain('•'.repeat(typedPassword.length));
    expect(replayed).toContain('••••••••');
  });
});

// The act cancels o-1001, the outage answers only o-2002: the mock server never served it, so it proves no outage case.
describe('an outage put down for another order than the one the act cancels', () => {
  it('is told never met, the act having called the operation only for another order', () => {
    const { model, scenario } = outageForAnotherOrder.inRuns()[0]!.mutant;
    const problems =
      incompleteRows(model.incompleteness, model.scenarios.map((entry) => ({ key: entry.key, label: entry.label, feature: entry.feature, line: entry.line, domain: entry.domain, steps: entry.gherkin.length })))
        .find((row) => row.name === scenario)?.problems ?? [];

    expect(problems.map((problem) => problem.kind)).toContain('missedOutage');
  });
});

// Expected from the features and the steps alone: a query is an input, a command an output, each put down on its own.
describe('the Box of a scenario that reads and commands the same partner', () => {
  it('leaves the read among the inputs as it answered, the command alone being put down', () => {
    // orders/cancel.feature:30: GET /orders/:orderId succeeds, POST …/cancel fails with 503.
    const cancelling = storefront.scenario('A cancellation that fails leaves the order as it was');
    expect(cancelling).toShowInputTile('orders', 'plain');
    expect(cancelling).toShowOutputTile('orders', 'down');
    // catalog/reviews.feature:64: the product and its reviews are read, posting the review fails with 503.
    expect(storefront.scenario('A review that cannot be posted keeps what was written')).toShowInputTile('catalog', 'plain');
  });

  it('hangs on the input the calls that read, the command standing among the outputs', () => {
    // account/addresses.feature:20: the profile is read, the address added.
    expect(storefront.scenario('Adding an address, validated with Enter')).toHangOnInputTile('customers', ['customers:myProfile']);
    // orders/history.feature:20: the orders are listed, one is hidden, which no Then checks.
    const hiding = storefront.scenario('Hiding an order removes it from the history');
    expect(hiding).toHangOnInputTile('orders', ['orders:myOrders']);
    expect(hiding).toShowOutputTile('orders', 'unasserted');
  });
});

// Expected from the features and the steps alone (an independent reader): who plays the When, or which event it receives.
describe('who starts a scenario of the page', () => {
  it('is the event the page receives, with its payload, the customer who opened the page playing nothing', () => {
    // orders/tracking.feature:47: `When the parcel of "o-1001" ships with tracking "TRK-42"`, a When.MessageReceived.
    expect(storefront.scenario('The parcel ships while the customer watches the order')).toBeStartedBy({ event: 'orderShipped', payload: { orderId: 'o-1001', trackingNumber: 'TRK-42' } });
    // orders/tracking.feature:61: `And the parcel of "o-1001" is delivered`.
    expect(storefront.scenario('News of the parcel reaches the customer on another tab')).toBeStartedBy({ event: 'orderDelivered', payload: { orderId: 'o-1001' } });
  });

  it('is listed on the sheet of the use case its event triggers', () => {
    // @use-case:showParcelLeft tags one scenario, tracking.feature:43.
    expect(storefront.report).toListAsPlayingOnSheet('Show the customer the parcel left', ['The parcel ships while the customer watches the order']);
  });
});

// Expected from the features, the steps and the application alone (an independent reader).
describe('a Then that reads what the act removed', () => {
  const scenarioNamed = (label: string) => storefront.report.scenarios.find((entry) => entry.label === label);
  const effectsOf = (label: string) => storefront.report.execution?.byScenario[scenarioNamed(label)?.key ?? '']?.observedEffects ?? [];

  it('reads a key of the browser the act emptied as a change of that key, and denies nothing of its storage', () => {
    // orders/checkout.feature:17 and cart/later.feature:36: placing the order empties the cart the browser keeps.
    for (const label of ['Placing the order sends it to orders and opens it', 'Only the cart leaves with the order']) {
      expect(storefront.scenario(label)).toShowOutputTile('storage:shop', 'plain');
      expect((scenarioNamed(label)?.stateChanges ?? []).map((change) => change.key)).toContain('storage:shop.cart');
      expect((scenarioNamed(label)?.absences ?? []).map((absence) => absence.system)).not.toContain('storage:shop');
    }
  });

  it('counts the occurrences gone from the screen as removals', () => {
    // orders/history.feature:20: hiding the order o-1001 takes its line off the list.
    const hidden = effectsOf('Hiding an order removes it from the history').find((effect) => effect.system.includes('orders::orders'));
    expect(hidden?.change).toMatchObject({ kind: 'state', removed: 1 });
    // orders/checkout.feature:49: Escape closes the dialog a Then saw shown two steps before.
    const closed = effectsOf('Escape closes the order dialog').find((effect) => effect.system.includes('cart::checkout'));
    expect(closed?.change).toMatchObject({ kind: 'state', removed: 1 });
  });
});

describe('what the browser keeps, among the outputs of the Box', () => {
  // semantics/storage.ts declares `storage:shop` and `storage:tab` as browser storages: no external API.
  it('is drawn as a browser storage, whether a Then checks it or the run alone saw it written', () => {
    // cart/later.feature:10: setting a line aside writes the cart, which no Then checks, and what is kept for later.
    expect(storefront.scenario('A line set aside for later leaves the total')).toDrawOutputsOfFamily('storage:shop', 'storage');
    // catalog/browse.feature:40: opening a product notes it among those recently viewed, in the storage of the tab.
    expect(storefront.scenario("Clicking a product's photo opens its page")).toDrawOutputsOfFamily('storage:tab', 'storage');
  });
});

describe('the dependencies of a use case, on its sheet', () => {
  // orders/cancel.feature: `orders cannot cancel "o-1001"` (:31) puts orders down; shipping answers a 404 fixed in the
  // step (:9), an answer and no outage. One outage tested out of the two owed.
  it('are said tested in part, not covered, while an outage owed is never tested', () => {
    expect(storefront.report).toSayOfDependenciesOnSheet('Cancel an order', 'common.partlyTested', 1, 2);
  });
});

// Two scenarios of the showcase the audit of the screens found wanting, the report being right about both.
describe('the showcase, as its own report reads it', () => {
  const incompleteness = (scenario: string) =>
    incompleteRows(storefront.report.incompleteness, storefront.report.scenarios.map((entry) => ({ key: entry.key, label: entry.label, feature: entry.feature, line: entry.line, domain: entry.domain, steps: entry.gherkin.length })))
      .find((row) => row.name === scenario)?.problems ?? [];

  it('checks the toast telling the default address changed, which the page shows', () => {
    // account/addresses.feature: vanilla/src/account.ts and the Angular component both toast "Default address changed".
    expect(incompleteness('Another address becomes the default').map((problem) => problem.kind)).not.toContain('unassertedEffect');
  });

  it('opens catalog management on a catalog that answers, no error toast shown beside the panel', () => {
    // access/access-control.feature: the board loads the products of a category when it opens (vanilla/src/management.ts).
    const key = storefront.report.scenarios.find((entry) => entry.label === 'A merchandiser opens catalog management')?.key ?? '';
    const run = storefront.report.execution?.byScenario[key];
    const toasts = [...(run?.otherReactions ?? []), ...(run?.silentEffects ?? []), ...(run?.observedEffects ?? [])].filter((effect) => effect.system.includes('toasts'));

    expect(run?.status).toBe('passed');
    expect(toasts.flatMap((toast) => toast.samples ?? []).join(' ')).not.toContain('could not be loaded');
  });
});

describe('a command mocked without an answer', () => {
  // steps/account.steps.ts:21 mocks the closing by `succeedsWith(204)`: no body comes back, the page reads nothing
  // of customers there, and :45 checks the call. The use case writes to customers, and reads nothing from it.
  it('is written, not read and written, on the sheet of its use case', () => {
    const sheets = (reportScreensOf(storefront.report, new Date(0))['use-cases'] as { readonly sheets: Record<string, { readonly dependencies?: { readonly entries: readonly { readonly system: string; readonly role: { readonly key: string } | null }[] } | null }> }).sheets;
    const closing = Object.entries(sheets).find(([name]) => name.startsWith('Close the account'))?.[1];

    expect(closing?.dependencies?.entries.map((entry) => [entry.system, entry.role?.key])).toEqual([['customers', 'action.role.written']]);
  });
});

interface ScriptLine { readonly parts: readonly { readonly text: string }[]; readonly systems: readonly { readonly key: string; readonly payloads: readonly { readonly samples?: readonly string[] }[] }[] }

function readsUnderLinesOf(scenario: string): (step: string) => readonly string[] | undefined {
  const scenarios = reportScreensOf(storefront.report, new Date(0)).scenarios as Record<string, { readonly script: { readonly lines: readonly ScriptLine[] } }>;
  const lines = Object.entries(scenarios).find(([key]) => key.endsWith(`|${scenario}`))?.[1].script.lines ?? [];
  return (step) => lines.find((line) => line.parts.map((part) => part.text).join('') === step)?.systems.flatMap((system) => system.payloads.flatMap((payload) => payload.samples ?? []));
}

describe('two Then reading the same element', () => {
  // catalog/reviews.feature:49 and :51 read the button that posts a review, before and after the rating:
  // steps/reviews.steps.ts:42 checks it disabled, :43 enabled, by should.beDisabled and should.beEnabled.
  it('each show under their step what that step read, not what the first one did', () => {
    const readBy = readsUnderLinesOf('A review cannot be posted before a rating is chosen');

    expect(readBy('the review cannot be posted yet')).toEqual(['{"text":"Post my review","enabled":false}']);
    expect(readBy('the review can be posted')).toEqual(['{"text":"Post my review","enabled":true}']);
  });
});

describe('the route a scenario checks, by a page or written in the phrase', () => {
  // access/access-control.feature:7: "/cart" asked by a visitor ends on UnauthorizedPage (route '/unauthorized'),
  // then on "/login"; steps/access.steps.ts checks the first by AccessDenied and the page, the second by RouteIs and the route.
  const signingInFirst = 'A visitor is asked to sign in before reaching a cart, then led to signing in';

  it('reads the route of the browser, which the Box draws among the outputs as the run read it', () => {
    expect(storefront.scenario(signingInFirst)).toShowOutputTile('dom:route', 'plain');
  });

  it('shows under each line the route its step read', () => {
    const readBy = readsUnderLinesOf(signingInFirst);

    expect(readBy('the visitor must sign in first')).toEqual(['{"route":"/unauthorized"}']);
    expect(readBy('the visitor lands on "/login"')).toEqual(['{"route":"/login"}']);
  });
});

describe('a Then.UI.AccessDenied notified by a page', () => {
  // access/access-control.feature:23: a customer is refused catalog management; steps/access.steps.ts:22 checks it
  // by ForbiddenPage, whose route is '/forbidden'.
  const refused = 'A customer may not take a product off sale';

  it('reads the route of the browser, which the Box draws among the outputs as the run read it', () => {
    expect(storefront.scenario(refused)).toShowOutputTile('dom:route', 'plain');
  });

  it('shows under its line the route its step read', () => {
    expect(readsUnderLinesOf(refused)('the customer is refused catalog management')).toEqual(['{"route":"/forbidden"}']);
  });
});

describe('a Then.UI.AccessDenied notified by an element', () => {
  // account/sign-in.feature:19: a wrong password is refused; steps/session.steps.ts checks it by LoginPage.error,
  // which the next line of the feature reads as "Wrong e-mail or password.".
  it('shows under its line what its step read of that element', () => {
    const read = readsUnderLinesOf('A wrong password is refused')('the sign-in is refused');

    expect(read).toHaveLength(1);
    expect(read?.[0]).toContain('Wrong e-mail or password.');
  });
});

describe('the semantic rating of a front', () => {
  // catalog-management/board.feature: its four scenarios each play a named use case, by the signed-in customer, in
  // semantic steps only, on mocked answers of catalog. A use case of the screen has no result to check: nothing is missing.
  it('reaches 100 % for the domain of the catalog board, whose scenarios model all a front can', () => {
    const rating = storefront.report.quality.byDomain.find((entry) => entry.domain === 'catalog-management');

    expect(rating).toEqual({ domain: 'catalog-management', percent: 100, scenarios: 4 });
  });
});

describe('a Then.UI.BusinessRefusal notified by an element', () => {
  // orders/cancel.feature:23: orders answers a 409 to the cancellation of a shipped order, the scenario declares
  // `Then the cancellation is refused` (steps/orders.steps.ts), notified by the toasts. orders/cancel.feature:16
  // cancels an order for good.
  const refused = 'An order that can no longer be cancelled is refused';
  const undeclared = storefront.mutate(refused).without.Then.Fact('the cancellation is refused').alone();

  it('lists the refusal as a case observed of the use case, beside the nominal case another scenario covers', () => {
    expect(storefront.report).toHaveScreenCase('Cancel an order', 'businessRefusal', 'observed');
    expect(storefront.report).toHaveScreenCase('Cancel an order', 'nominal', 'covered');
  });

  // orders/checkout.feature:28: orders answers a 422 to the order of a product no longer sold, the scenario declares
  // `Then the order is refused`. orders/checkout.feature:17 places an order for good.
  it('lists the refusal of an order as a case observed too, beside the nominal case another scenario covers', () => {
    const casesOf = (scenario: string) => storefront.report.scenarios.find((entry) => entry.scenario === scenario)?.cases;

    expect(casesOf('A product no longer sold is refused, and the order stays to place')).toEqual(['businessRefusal']);
    expect(storefront.report).toHaveScreenCase('Place the order in the cart', 'businessRefusal', 'observed');
    expect(storefront.report).toHaveScreenCase('Place the order in the cart', 'nominal', 'covered');
  });

  it('keeps the customer allowed, whom the other scenario saw cancel an order', () => {
    expect(storefront.report).toHaveRight('Cancel an order', 'customer', 'allowed');
  });

  it('shows under its line the toast its step read', () => {
    const read = readsUnderLinesOf(refused)('the cancellation is refused');

    expect(read).toHaveLength(1);
    expect(read?.[0]).toContain('This order can no longer be cancelled');
  });

  it('counts the scenario as a nominal play once it no longer declares the refusal', () => {
    const casesOf = (report: Shown, scenario: string) => report.scenarios.find((entry) => entry.scenario === scenario)?.cases;
    const { model, scenario } = undeclared.inRuns()[0]!.mutant;

    expect(casesOf(storefront.report, refused)).toEqual(['businessRefusal']);
    expect(casesOf(model, scenario)).toEqual(['nominal']);
    expect(model).toHaveScreenCase('Cancel an order', 'businessRefusal', 'n/a');
  });
});

describe('a right the same actor is also refused', () => {
  // Expected from access/access-control.feature:23, `Then the customer is refused catalog management`.
  it('names that refusal beside the allowed cell of the matrix', () => {
    expect(storefront.report).toNameRefusalBesideRight('Take a product off sale', 'customer', '403');
  });
});

// Read in cart/gift.feature (two lines in the cart) and in the application (common/src/checkout.ts,
// cart/checkout-dialog.component.ts): placing the order sends one order per line, empties the cart, says "Order placed"
// and opens the orders, which reads them. The Thens of the scenario read both orders: the rest comes after.
describe('what the act does after its last Then is met', () => {
  const withoutWrapping = 'An order without gift wrapping says nothing of it';
  const callsOf = (label: string) => {
    const key = storefront.report.scenarios.find((entry) => entry.label === label)?.key ?? '';
    return (storefront.report.execution?.byScenario[key] as { outboundCalls?: readonly { operation: string; count: number }[] } | undefined)?.outboundCalls ?? [];
  };

  it('is seen: the reading of the orders', () => {
    expect(callsOf(withoutWrapping)).toEqual(expect.arrayContaining([expect.objectContaining({ operation: 'orders:myOrders', count: 1 })]));
  });

  it('leaves unverified the toast and the emptied cart, which no Then of the scenario checks', () => {
    expect(storefront.scenario(withoutWrapping)).toShowHole('dom:layout::toasts');
    expect(storefront.scenario(withoutWrapping)).toShowHole('storage:shop.cart');
  });
});
