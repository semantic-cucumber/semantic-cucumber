import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runOf, undeclaredEverywhere, undeclaredShown, type ScenarioInReport } from '../../../../../tools/report-mutations/expectations';
import { glanceOf } from '../../../../../packages/cucumber/src/model/judgements/project/project-glance';
import { reportScreensOf } from '../../../../../tools/report-views/screens';
import { reportMutations, type MutationHandle, type Shown } from '../../../../../tools/report-mutations/report-suite';
import { staticModelOf } from '../../../../../tools/report-mutations/static-model';
import { backWaysForwardShown, guidanceItemsShown } from '../../../../../tools/report-mutations/ways-forward';
import type { ReportModel } from '../../../../../packages/cucumber/src/model/judgements/project/model';
import { filterIncomplete, incompleteRows } from '../../../../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/incomplete/incomplete-reading';
import { missingSources } from '../../../../../packages/cucumber/src/report/pages/run-report/back/home/guidance/missing-sources';
import { boxInputsOf } from '../../../../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/scenario/box/box-inputs';
import { operationMocksOf } from '../../../../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/apis/api-view';
import { responseKey, servedExchangeOf } from '../../../../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/apis/api-compare';
import { departuresFromTheReference } from '../../../../../tools/report-mutations/reference-screens';
import { homeGaugeShown } from '../../../../../tools/report-mutations/home-gauges';

const orders = reportMutations('apps/demo-shop/orders', { stack: 'mysql,kafka' });
const facts = orders.sweep.without.Then.Fact().mutants;
const statuses = orders.sweep.without.Then.HttpStatus().mutants;
const onTheBus = (mutant: MutationHandle) => mutant.swept?.systems.some((system) => system.startsWith('bus:')) === true;
const businessRefusal = (mutant: MutationHandle) => mutant.removedStep?.endsWith('receives 422') === true;

// The order a short stock leaves awaiting, read in the whole database as it stands rather than as a row created.
const orderReadWhole = orders.edited('steps/ordering.steps.ts', [
  [
    "Then.Fact('the following order is recorded:').createdIn(ordersDb.tables.orders, (created, { table }) => created.should.contain(table));",
    "Then.Fact('the following order is recorded:').holdsIn(ordersDb, (_database, { table }) => table.hashes(), (rows) => rows.should.haveAtLeast(1));",
  ],
]);

// A feature at the root of features/ falls in the domain named after the project, orders, which takes the
// tag orders by its name: the routes the use cases of ordering call, all tagged orders in openapi.json, are counted there.
const ordersAtTheRoot = orders.copiedToTheRoot('features/ordering/cancel-order.feature');

// The payment provider declared on another route, the service still calling POST /refunds.
const refundsElsewhere = orders.edited('semantics/systems/payments.ts', [["path: '/refunds'", "path: '/payment-refunds'"]]);

// 121: each kind of incompleteness made by hand on a scenario complete as written.
const auditUnchecked = orders.mutate('The stock is reserved, the order is confirmed').without.Then.Fact('the audit trail records the order as "CONFIRMED"');
const undefinedThen = orders.mutate('A gift wrapped order is recorded as such').replacing('the order is recorded gift wrapped', 'And the order is recorded in a silver box').alone();
const inventoryNeverAsked = orders.mutate('The customer reads their orders, the latest first').adding.Given.Fact('inventory can reserve the stock');

// The one refund support makes no longer asserted, support is left a 502, a 409 and a 404 on a refund.
const refundUnasserted = orders.mutate('Support refunds a cancelled order').without('Sam receives 200').alone();

// The anonymous actor no longer declared, its scenarios left to fail.
const withoutAnonymous = orders.edited('semantics/init.ts', [[", visitor: Actors.Anonymous", '']]);

// Read in the service by the neutral agent: without its Given the price is asked once (GET /products/mug-old), the mock
// server answers its own 404, the service refuses with the same 422, and every Then still passes.
const priceNeverPrepared = orders.mutate('A product the catalogue no longer sells cannot be ordered').without.Given.Fact('the catalog no longer sells "mug-old"').everywhere();

// The same scenario, a mock of inventory added and no Then asserting it uncalled: the price is refused before inventory is ever asked (place-order.ts).
const twoTestGaps = orders.mutate('A product the catalogue no longer sells cannot be ordered').without.Given.Fact('the catalog no longer sells "mug-old"').without('inventory is never called').adding.Given.Fact('inventory can reserve the stock').alone();

beforeAll(() => orders.play(), 20 * 60_000);
afterAll(() => orders.cleanUp());

describe('the screens of the suite as written', () => {
  it('are those of the reference, read as a replay', () => {
    expect(departuresFromTheReference('demo-shop-orders', orders.asPlayed)).toEqual([]);
  });
});

describe('every fact the suite checks', () => {
  for (const mutant of facts.filter((mutant) => !onTheBus(mutant))) {
    it(`shows each system it measured unasserted once "${mutant.removedStep}" is removed from "${mutant.scenario}"`, () => {
      expect(mutant).toShowWhatItsKindImplies();
    });
  }
});

describe('every status the suite asserts', () => {
  for (const mutant of statuses.filter((mutant) => !businessRefusal(mutant))) {
    it(`leaves its case uncovered once "${mutant.removedStep}" is removed from "${mutant.scenario}"`, () => {
      expect(mutant).toShowWhatItsKindImplies();
    });
  }
});

// Read on a run of the service instrumented; values from the neutral agent, its doubts left out.
const placed = orders.scenario('The stock is reserved, the order is confirmed').traced();
const cancelled = orders.scenario('An order awaiting stock is cancelled without asking inventory').traced();

describe('the sequence diagrams', () => {
  it('draws an order placed at the catalogue price: the price asked, the order recorded, the stock reserved', () => {
    expect(placed).toShowParticipants([
      { name: 'customer', kind: 'actor' },
      { name: '@demo-shop/orders', kind: 'sut' },
      { name: 'catalog', kind: 'api' },
      { name: 'shop', kind: 'db' },
      { name: 'inventory', kind: 'api' },
    ]);
    expect(placed).toShowMessages([
      { from: 'customer', to: '@demo-shop/orders', label: 'Place an order' },
      { to: 'catalog', label: 'Read a product', effect: 'consumed' }, // the price read from the catalogue's stub
      { to: 'shop', label: 'INSERT orders' },
      { to: 'inventory', label: 'Reserve the stock of an order', effect: 'observed' }, // "inventory is asked to reserve …"
      { to: 'shop', label: 'UPDATE orders' },
    ]);
    expect(placed).not.toShowMessages([{ to: 'kafka' }]); // placing an order announces nothing
  });

  it('draws a cancellation that never asks inventory, and announces it', () => {
    expect(cancelled).toShowMessages([
      { from: 'customer', to: '@demo-shop/orders', label: 'Cancel an order' },
      { to: 'shop', label: 'SELECT orders' },
      { to: 'shop', label: 'UPDATE orders', effect: 'observed' }, // "the order "o-2" is now "CANCELLED""
      { to: 'kafka', label: 'send shop.orders' },
    ]);
    expect(cancelled).not.toShowMessages([{ to: 'inventory' }]);
  });
});

describe('the suite as written', () => {
  // The figures the report shows; a change of the lib that moves them says so here.
  it('counts its scenarios, and the cases it covers out of those it expects', () => {
    // 7 cancel-order + 3 hide-order + 5 list-orders + 11 place-order + 6 refund-order.
    expect(orders.report.corpus.scenarios).toBe(32);
    // Expected and applicable cases only; 400, 422, 409, 502, 503 are not expected cases:
    // Place an order, two triggers, neither naming a resource (no path param):
    //   current 3/3: nominal, unauthenticated, forbidden (support) covered. An order sent again under its
    //   idempotency key answers 200: the nominal case again, no new one.
    //   legacy 1/3: the way "the legacy route" is written in every scenario that orders, so its cases are those of
    //   current: nominal covered by the replay of place-order:15, the only scenario the coverage plan replays with
    //   that way; unauthenticated, forbidden written but not played.
    // List my orders (no path param) 3/3: nominal, unauthenticated (visitor), forbidden (support's 403) covered.
    // Cancel an order 4/4: nominal, unauthenticated, forbidden, notFound covered.
    // Hide an order from the history 3/4: nominal, unauthenticated covered, forbidden by the neutralised 204;
    //   notFound missing.
    // Refund an order 4/4: nominal, unauthenticated, forbidden, notFound covered.
    // Covered 3+1+3+4+3+4 = 18, expected 3+3+3+4+4+4 = 21.
    expect(orders.everywhere).toShowScore({ coveredCases: 18, totalCases: 21 });
  });

  it('reads the price at the catalogue, and tests the catalogue down', () => {
    expect(orders.report).toHaveDependency('Place an order', 'catalog:products', { failureTested: true }); // "Nothing is recorded while the catalogue is unavailable"
    expect(orders.report).toHaveDependency('Place an order', 'inventory:reservations', { failureTested: true }); // "Inventory is unavailable, the order stays placed"
  });

  it('names a partner given whole to a Given by its declared name, never by its variable', () => {
    // `Given.Fact('inventory is unavailable', inventory, …)`: the system is `inventory:reservations`.
    expect(orders.report).not.toHaveDependency('Place an order', 'inventory');
  });

  it('names a partner a Then checks is never called by its declared name too', () => {
    // "inventory is never called" (ordering.steps.ts:182) checks `inventory` whole, by .not.requested.
    const neverCalled = orders.report.scenarios.flatMap((scenario) => scenario.absences.map((absence) => absence.system));
    expect(neverCalled).toContain('inventory:reservations');
    expect(neverCalled).not.toContain('inventory');
  });

  it('shows who may do what', () => {
    expect(orders.report).toHaveRight('Place an order', 'customer', 'allowed'); // Alice receives 201
    expect(orders.report).toHaveRight('Place an order', 'support agent', 'refused'); // "Support cannot place an order": 403
    expect(orders.report).toHaveRight('Refund an order', 'support agent', 'allowed'); // Sam receives 200
    expect(orders.report).toHaveRight('Refund an order', 'customer', 'refused'); // "A customer cannot refund their own order": 403
  });
});

describe('the rights matrix', () => {
  it('reads support left with codes that prove no right as inconclusive, not refused', () => {
    // refund-order.feature: Sam receives 502 (:22), 409 (:29), 404 (:40), and no more 200.
    for (const { mutant } of refundUnasserted.inRuns()) expect(mutant.model).toHaveRight('Refund an order', 'support agent', 'inconclusive');
  });

  it('keeps a refusal of authentication apart from a refusal of authorization', () => {
    expect(orders.report).toHaveRight('Place an order', 'visitor', 'refused', 'auth'); // place-order:93, the visitor receives 401
    expect(orders.report).toHaveRight('Place an order', 'support agent', 'refused', null); // place-order:87, Sam receives 403; ActorIs poses no role
  });
});

// The findings of 088: these fail until it fixes them.
describe('what the report once got wrong', () => {
  it('marks each write of the diagram by what checked it: the order recorded and the cancellation announced observed, the audit silent', () => {
    expect(placed).toShowMessages([{ to: 'shop', label: 'INSERT orders', effect: 'observed' }]); // "an order of 2 … is recorded"
    expect(cancelled).toShowMessages([{ to: 'shop', label: 'UPDATE orders', effect: 'observed' }, { effect: 'silent' }]); // the audit row, which no Then of this scenario asserts
    expect(cancelled).toShowMessages([{ to: 'kafka', label: 'send shop.orders', effect: 'observed' }]); // "orders announces that the order "o-2" is cancelled"
  });

  for (const mutant of facts.filter(onTheBus)) {
    it(`shows "${mutant.removedStep}" unasserted once removed, on every run`, () => {
      expect(mutant).toShowWhatItsKindImplies();
    });
  }

  for (const mutant of statuses.filter(businessRefusal)) {
    it(`counts the 422 of "${mutant.scenario}" in a case of the action`, () => {
      expect(mutant).toShowWhatItsKindImplies();
    });
  }

  // The case of a 400 is `badRequest`: listed where a scenario or the route writes it, never expected.
  it('expects no malformed request of any action, a 400 not telling why the request was refused', () => {
    const badRequests = orders.report.actions.flatMap((action) => action.cases.filter((entry) => entry.kind === 'badRequest').map((entry) => [action.name, entry.expected]));

    expect(badRequests.length).toBeGreaterThan(0);
    expect(badRequests.filter(([, expected]) => expected)).toEqual([]);
  });

  it('measures its HTTP routes against the routes of its OpenAPI', () => {
    const routes = orders.report.http;
    // 7 operations in openapi.json. Proven on mysql,kafka (no stack tag: every scenario plays):
    // POST /orders by "Alice orders 2 units" (place-order:15, default way); POST /api/orders by its "· via the legacy route"
    // variant, the coverage plan playing it once in the first scenario using the step (place-order:12);
    // GET /orders by "Alice lists their orders" (list-orders:15);
    // cancel, refund, hide by "cancels / refunds / hides the order" (cancel-order:14, refund-order:13, hide-order:12).
    // No action reads a single order: GET /orders/{orderId} is never sent.
    expect(routes).toMatchObject({ total: 7, covered: 6, orphans: [] });
    expect(routes?.untested.map((route) => `${route.method} ${route.path}`)).toEqual(['GET /orders/{orderId}']); // no action declares it
  });
});

// Values from the neutral agent applying the rule of the entries' roles to the orders sources.
const reservationRead = [
  'The stock is reserved, the order is confirmed', // stubbed RESERVED (:14), reservation checked (:20)
  'A gift wrapped order is recorded as such', // stubbed RESERVED (:24), checked (:30)
  'The stock is short, the order awaits it', // stubbed SHORTAGE (:34), checked (:41)
  'Inventory is unavailable, the order stays placed', // put down (:45), checked (:52)
].map((scenario) => orders.scenario(scenario));

describe('a dependency says if it is read, written or both', () => {
  for (const scenario of reservationRead) {
    it(`keeps the reservation an input of "${scenario.scenario}": its answer is read, its call written`, () => {
      expect(scenario).toHaveInput('inventory:reservations');
    });
  }

  it('keeps the answer the reservation gave, the very thing that tells a confirmed order from one awaiting stock', () => {
    expect(reservationRead[0]).toHaveReadAnswer('inventory:reservations', 'RESERVED'); // stubbed at place-order.feature:14
    expect(reservationRead[2]).toHaveReadAnswer('inventory:reservations', 'SHORTAGE'); // stubbed at :34
  });

  it('gives each partner of placing an order its role', () => {
    expect(orders.report).toHaveDependency('Place an order', 'catalog:products', { role: 'read' }); // a query
    expect(orders.report).toHaveDependency('Place an order', 'inventory:reservations', { role: 'read-written' }); // answered, put down, checked
  });
});

describe('what the run saw that nothing declares', () => {
  it('shows nothing undeclared in the suite as written, which declares every table and route it touches', () => {
    expect(undeclaredEverywhere(orders.report)).toEqual([]);
  });

  // Its Given stubs the refund on the declared route, so the real POST /refunds gets a 404 and the scenario fails at its
  // status: the reading taken at the failing step still holds what the When called.
  it('shows the route of the payment provider as undeclared once no operation declares it', () => {
    const subject = { model: refundsElsewhere.report, scenario: 'Support refunds a cancelled order' };

    expect(runOf(subject).run.status).toBe('failed');
    expect(undeclaredShown(subject, 'POST /refunds')).toBeUndefined();
  });
});

describe('the domains come from the folders of features/', () => {
  const integrationBase = path.resolve('apps/demo-shop/orders/test/integration');

  it('asks, before any run, to test no outage a scenario already poses', () => {
    // Read by a neutral agent in the features and the steps: the four outages orders owes are each posed by a scenario
    // (the catalogue and inventory for placing, inventory for cancelling, the payment provider for refunding). No run
    // has judged them yet: the sheet says them posed, not verified (d27), and the home asks for none of them.
    const model = staticModelOf(integrationBase, '@demo-shop/orders');

    expect(model.synthesis.questions.filter((question) => question.kind === 'dependency')).toEqual([]);
  });

  it('reads the suite as written in one domain, its folder of features/, with semantics/ cut the same', () => {
    const model = staticModelOf(integrationBase, '@demo-shop/orders');

    expect(new Set(model.scenarios.map((scenario) => scenario.domain))).toEqual(new Set(['ordering']));
    expect(model.featureDomains).toEqual({ flat: false, names: ['ordering'], orphans: [], withoutUseCase: [] });
  });

  it('puts every scenario of a flattened features/ in the domain named after the service, and names the folder of semantics/ it no longer has', () => {
    const flattened = fs.mkdtempSync(path.join(os.tmpdir(), 'orders-flat-'));
    try {
      fs.cpSync(integrationBase, flattened, { recursive: true, filter: (source) => !source.includes('node_modules') });
      for (const feature of fs.readdirSync(path.join(flattened, 'features/ordering'))) {
        fs.renameSync(path.join(flattened, 'features/ordering', feature), path.join(flattened, 'features', feature));
      }

      const model = staticModelOf(flattened, '@demo-shop/orders');

      expect(new Set(model.scenarios.map((scenario) => scenario.domain))).toEqual(new Set(['orders']));
      // Read in the suite: its 32 scenarios each play, by their When, a use case of semantics/domains/ordering/use-cases.ts,
      // which takes no domain once features/ is flat: transverse, none undeclared.
      expect(model.featureDomains).toEqual({
        flat: true,
        names: ['orders'],
        orphans: [{ domain: 'ordering', directory: 'semantics/domains/ordering' }],
        withoutUseCase: [{ domain: 'orders', playedFrom: [], playingTransverse: 32, playingUndeclared: 0 }],
      });
    } finally {
      fs.rmSync(flattened, { recursive: true, force: true });
    }
  });

  it('names a folder of features/ no use case serves yet among the domains, a domain to migrate', () => {
    const split = fs.mkdtempSync(path.join(os.tmpdir(), 'orders-billing-'));
    try {
      fs.cpSync(integrationBase, split, { recursive: true, filter: (source) => !source.includes('node_modules') });
      fs.mkdirSync(path.join(split, 'features/billing'));
      fs.renameSync(path.join(split, 'features/ordering/refund-order.feature'), path.join(split, 'features/billing/refund-order.feature'));

      const model = staticModelOf(split, '@demo-shop/orders');

      expect(model.featureDomains.names).toEqual(['billing', 'ordering']);
      expect(model.synthesis.domains.map((domain) => domain.domain)).toEqual(['ordering']);
    } finally {
      fs.rmSync(split, { recursive: true, force: true });
    }
  });
});

describe('the incomplete scenarios', () => {
  // What the view shows: its rows, computed by the functions the page injects, on the model of the run.
  const rowsOf = (model: ReportModel) =>
    incompleteRows(model.incompleteness, model.scenarios.map((scenario) => ({ key: scenario.key, label: scenario.label, feature: scenario.feature, line: scenario.line, domain: scenario.domain, steps: scenario.gherkin.length })));
  const rowOf = (model: ReportModel, scenario: string) => rowsOf(model).find((row) => row.name === scenario);
  const lineOf = (model: ReportModel, scenario: string, text: string) =>
    model.scenarios.find((entry) => entry.label === scenario)?.gherkin.find((step) => step.text === text)?.line;
  const mutantOf = (mutant: MutationHandle) => mutant.inRuns()[0]!.mutant;

  // The cancellation writes the audit trail and no phrase checks it: the audit silent.
  it('finds every scenario of the suite as written complete but the cancellation, whose audit trail nothing checks, its run dated', () => {
    const cancellation = 'An order awaiting stock is cancelled without asking inventory';
    const { incompleteness } = orders.report;

    expect(incompleteness).toMatchObject({ measuredWithRun: true, complete: incompleteness.total - 1 });
    expect(rowsOf(orders.report).map((row) => [row.name, row.problems])).toEqual([
      [cancellation, [{ kind: 'unassertedEffect', line: lineOf(orders.report, cancellation, 'Alice cancels the order "o-2"'), detail: expect.stringMatching(/audit/u) }]],
    ]);
    expect(orders.report.execution?.summary.endedAt).toEqual(expect.any(Number));
  });

  // ordering/place-order.feature:35: the When writes a row of orders, which the Then now reads in the whole database.
  it('names, as a guess, the Then that read the whole database the When wrote a row in, with the verb that checks it', () => {
    const scenario = 'The stock is short, the order awaits it';
    const model = orderReadWhole.report;

    expect(rowOf(model, scenario)?.problems).toContainEqual({
      kind: 'unassertedEffect',
      line: lineOf(model, scenario, 'the following order is recorded:'),
      text: 'the following order is recorded:',
      detail: expect.stringMatching(/orders/u),
      verb: 'createdIn',
      guessed: true,
    });
  });

  it('shows an effect no Then checks any more at the line of the When, the audit trail it wrote', () => {
    const { model, scenario } = mutantOf(auditUnchecked);
    const row = rowOf(model, scenario);

    expect(row?.problems).toEqual([{ kind: 'unassertedEffect', line: lineOf(model, scenario, 'Alice orders 2 units of "mug-blue"'), detail: expect.stringMatching(/audit/u) }]);
    expect(filterIncomplete(rowsOf(model), ['unassertedEffect']).map((shown) => shown.name)).toContain(scenario);
    expect(filterIncomplete(rowsOf(model), ['undefinedStep']).map((shown) => shown.name)).not.toContain(scenario);
  });

  // The home of the application, the home of the server and the glance of the project read this of a run: a
  // scenario whose step has no definition fails the run, and is not one that failed.
  it('tells a scenario not defined apart from one that failed, among those failing the run', () => {
    const { model } = mutantOf(undefinedThen);
    const run = glanceOf(model as never, new Date(0)).run;

    expect(run?.failingByStatus).toEqual([{ status: 'undefined', count: 1 }]);
    expect(run?.failingTheRun).toBe(1);
  });

  it('shows a step no definition covers at its line, the run telling it undefined', () => {
    const subject = mutantOf(undefinedThen);
    const { model, scenario } = subject;

    expect(runOf(subject).run.status).toBe('undefined');
    expect(rowOf(model, scenario)?.problems).toEqual([
      { kind: 'undefinedStep', line: lineOf(model, scenario, 'the order is recorded in a silver box'), text: 'the order is recorded in a silver box' },
    ]);
  });

  it('shows a mock the scenario posed and its When never called', () => {
    const { model, scenario } = mutantOf(inventoryNeverAsked);

    // A mock is pointed at the Given posing it: the one the mutant adds.
    const posed = 'inventory can reserve the stock';

    expect(rowOf(model, scenario)?.problems).toEqual([{ kind: 'uncalledMock', line: lineOf(model, scenario, posed), text: posed, detail: expect.stringMatching(/inventory/u) }]);
    expect(filterIncomplete(rowsOf(model), ['uncalledMock']).map((shown) => shown.name)).toEqual([scenario]);
  });
});

describe('what the report cannot see', () => {
  it('lacks no source in the suite as written, which declares them all', () => {
    expect(missingSources(orders.report)).toEqual([]);
  });

  it('lacks the anonymous actor once init.ts no longer declares it', () => {
    expect(missingSources(withoutAnonymous.report)).toEqual(['anonymousActor']);
  });
});

describe('orders-served', () => {
  // What the report server shows of orders, a classic suite of the same files beside it.
  const twinned = orders.twinned('features/ordering/cancel-order.feature');


  // Values read in the features, not in a run: its file's Background (2 steps) and its own 7.
  const cancelled = 'The customer cancels their order, its stock goes back to inventory';
  const stepsWritten = 9;

  describe('the project as the report server shows it', () => {
    it('shows a scenario once, with its steps once and its own source', async () => {
      const shown = (await (await orders.served()).executionModel()).scenarios.filter((entry) => entry.scenario === cancelled);

      expect(shown.map((entry) => ({ feature: entry.feature, domain: entry.domain, steps: entry.gherkin.length }))).toEqual([
        { feature: 'features/ordering/cancel-order.feature', domain: 'ordering', steps: stepsWritten },
      ]);
    });

    it('answers the model a service zoom asks for as data a page can read', async () => {
      const answer = await (await orders.served()).fetch('/applications/demo-shop/model/0');

      expect(answer.headers.get('content-type')).toContain('application/json');
      expect((JSON.parse(await answer.text()) as { project: string }).project).toBe('@demo-shop/orders');
    });
  });

  describe('two features of one name in two folders', () => {
    it('shows two scenarios, each with its own steps and its own source', () => {
      const shown = twinned.report.scenarios.filter((entry) => entry.scenario === cancelled);

      expect(shown.map((entry) => ({ feature: entry.feature, steps: entry.gherkin.length })).sort((a, b) => a.feature.localeCompare(b.feature))).toEqual([
        { feature: expect.stringMatching(/^features\/ordering\/__mutation-[^/]+\/cancel-order\.feature$/u), steps: stepsWritten },
        { feature: 'features/ordering/cancel-order.feature', steps: stepsWritten },
      ]);
    });
  });
});

describe('orders-box', () => {
  // The Box drew the release of the stock, a command, as a query read.
  const cancellation = 'The customer cancels their order, its stock goes back to inventory';
  const releaseUnchecked = orders.mutate(cancellation).without('inventory is asked to release 1 "mug-blue" of the order "o-1"');


  // Declared in semantics/systems/inventory.ts: releaseStock and reserveStock are commands; catalog's readProduct a query.
  const releaseStock = 'inventory:reservations:releaseStock';
  const readProduct = 'catalog:products:readProduct';

  it('says nothing of the scope of its finding on unverified effects, every execution being judged', () => {
    // Counted by a neutral agent: 32 scenarios, 33 executions (the first of place-order again by the legacy route), each
    // with one When that plays a use case, none receiving an event.
    const { runConsole, check } = orders.everywhere.printed;

    expect(runConsole).not.toContain('judged, out of');
    expect(check).not.toContain('judged, out of');
  });

  it('announces in the head of a scenario as many things read as its Box draws inputs', () => {
    // Read by a neutral agent in place-order.ts and the steps: the act reads the price in the catalogue, a query, and
    // asks inventory to reserve, a command whose mocked answer comes back from its output (13/11). One input, not two.
    expect(orders.scenario('The stock is reserved, the order is confirmed')).toSayItReads(1);
  });

  const boxOf = (subject: ScenarioInReport) => {
    const { entry, run } = runOf(subject);
    const read = boxInputsOf(entry.inputs, run.consumedQueries ?? [], run.seededStates ?? []);
    return {
      inputs: [...read.dependencies.flatMap((dependency) => dependency.payloads), ...read.consumed, ...read.seeded].map((payload) => payload.system),
      outputs: [...(run.observedEffects ?? []), ...(run.silentEffects ?? [])].map((effect) => effect.system),
      unchecked: (run.silentEffects ?? []).map((effect) => effect.system),
      consumed: run.consumedQueries ?? [],
    };
  };

  describe('the Box of a scenario', () => {
    it('draws the release of the stock among the outputs, a command, never among the inputs', () => {
      const box = boxOf({ model: orders.report, scenario: cancellation });

      expect(box.consumed.find((call) => call.system === releaseStock)?.kind).toBe('command');
      expect(box.inputs).not.toContain(releaseStock);
      expect(box.outputs).toContain(releaseStock);
    });

    it('keeps a query among the inputs, read from its dependency', () => {
      const box = boxOf({ model: orders.report, scenario: 'The stock is reserved, the order is confirmed' });

      expect(box.consumed.find((call) => call.system === readProduct)?.kind).toBeUndefined();
      expect(box.inputs).toContain(readProduct);
    });

    it('leaves a release no Then checks among the outputs, observed unchecked, never among the inputs', () => {
      const box = boxOf(releaseUnchecked.inRuns()[0]!.mutant as ScenarioInReport);

      expect(box.inputs).not.toContain(releaseStock);
      expect(box.unchecked.some((system) => system.startsWith('inventory:reservations'))).toBe(true);
    });
  });
});

describe('orders-apis', () => {
  // The APIs view said « value not captured during the run » of a call a phrase proves never made.
  const discontinued = 'A product the catalogue no longer sells cannot be ordered';
  // Played alone: among the grouped mutants, its uncalled mock would join the one the incomplete view expects alone.
  const posedNotCalled = orders.mutate(discontinued).without('inventory is never called').adding.Given.Fact('inventory can reserve the stock').alone();


  const reserveStock = 'inventory:reservations:reserveStock';
  const releaseStock = 'inventory:reservations:releaseStock';

  // What the view lists under a command, an output: the scenarios, by phrase, and what each says of the call.
  const shownUnder = (model: Shown, operation: string) => {
    const executions = model.execution?.byScenario ?? {};
    const outputs = (scenario: Shown['scenarios'][number]) => [...(executions[scenario.key]?.observedEffects ?? []), ...(executions[scenario.key]?.silentEffects ?? [])];
    return operationMocksOf(operation, model.scenarios, outputs, () => (model.execution === null ? 'noRun' : 'played')).map((mock) => ({ scenario: mock.scenario.scenario, step: mock.step, evidence: mock.evidence }));
  };

  describe('what the APIs view says of an operation', () => {
    // Read in the features: « inventory is never called » closes 7 scenarios of place-order and 2 of cancel-order.
    it('says never called, verified, under both operations of inventory, in the 9 scenarios that check it', () => {
      for (const operation of [reserveStock, releaseStock]) {
        const neverCalled = shownUnder(orders.report, operation).filter((mock) => mock.step === 'inventory is never called');

        expect(neverCalled.map((mock) => mock.evidence)).toEqual(Array(9).fill('verifiedAbsent'));
      }
    });

    it('shows inventory unavailable under the reservation it puts down only', () => {
      const scenario = 'Inventory is unavailable, the order stays placed';

      expect(shownUnder(orders.report, releaseStock).map((mock) => mock.scenario)).not.toContain(scenario);
      expect(shownUnder(orders.report, reserveStock).find((mock) => mock.scenario === scenario)?.evidence).toBe('captured');
    });

    it('says a reservation posed and never asked for unobserved, nothing checking it', () => {
      const { model, scenario } = posedNotCalled.inRuns()[0]!.mutant;

      expect(shownUnder(model, reserveStock).find((mock) => mock.scenario === scenario)).toMatchObject({ step: 'inventory can reserve the stock', evidence: 'unobserved' });
    });
  });

  // What the comparator reads of the answer the catalogue mock gave a scenario: a query, an input.
  const answeredTo = (scenario: string) => {
    const executions = orders.report.execution?.byScenario ?? {};
    const mocks = operationMocksOf('catalog:products:readProduct', orders.report.scenarios, (entry) => executions[entry.key]?.consumedQueries ?? [], () => 'played');
    return servedExchangeOf(mocks.find((mock) => mock.scenario.scenario === scenario)?.value?.samples[0]);
  };

  describe('the comparator of the APIs view', () => {
    it('tells the product withdrawn from the catalogue down, neither answered with an invented body', () => {
      const withdrawn = answeredTo(discontinued); // "the catalog no longer sells": unknownResource, a 404 without a body
      const down = answeredTo('Nothing is recorded while the catalogue is unavailable'); // "the catalog is unavailable": unavailable, a 503 without a body

      expect(withdrawn).toMatchObject({ method: 'GET', url: '/products/mug-old', status: 404, body: { kind: 'none' } });
      expect(down).toMatchObject({ method: 'GET', url: '/products/mug-blue', status: 503, body: { kind: 'none' } });
      expect(responseKey(withdrawn!)).not.toBe(responseKey(down!));
    });
  });
});

describe('a call of the act no mock answers', () => {
  it('is drawn among the inputs of the Box as not mocked', () => {
    expect(priceNeverPrepared).toShowInputTile('catalog:products', 'unmocked');
    expect(priceNeverPrepared).toSayItReads(1);
  });

  it('is not drawn so while the Given prepares the answer', () => {
    expect(orders.scenario('A product the catalogue no longer sells cannot be ordered')).not.toShowInputTile('catalog:products', 'unmocked');
  });

  it('is a test gap of the scenario, said by the incomplete screen, the end of the run and check', () => {
    expect(priceNeverPrepared).toLeaveAQueryUnmocked('catalog:products:readProduct');
  });

  it('is no test gap while the Given prepares the answer', () => {
    expect(orders.scenario('A product the catalogue no longer sells cannot be ordered')).not.toLeaveAQueryUnmocked('catalog:products:readProduct');
  });
});

// Counted in the features and the service by the neutral agent.
describe('the holes to fill, on the home', () => {
  it('are none in a suite that checks every effect and calls every mock', () => {
    expect(orders.report).toOfferToFillTheHoles([]);
  });

  it('name the gravest reason first, each counted in its own unit', () => {
    expect(twoTestGaps.inRuns()[0]!.mutant.model).toOfferToFillTheHoles([['unmockedQuery', 1], ['uncalledMock', 1]]);
  });

  it('name on the sheet of each reason the scenario that left it, and what it left', () => {
    const { model, scenario } = twoTestGaps.inRuns()[0]!.mutant;

    expect(guidanceItemsShown(model, 'unmockedQuery')).toEqual([{ label: scenario, detail: expect.stringContaining('readProduct') }]);
    expect(guidanceItemsShown(model, 'uncalledMock')).toEqual([{ label: scenario, detail: expect.stringContaining('inventory') }]);
  });
});

// The legacy route sends a quantity of 0, which place-order.ts:51 refuses on any route: the way is replayed
// in the first scenario writing its phrase, place-order.feature:14, whose 201 it no longer gets.
const legacyRouteRefused = orders.edited('semantics/domains/ordering/use-cases.ts', [['({ body: { sku, quantity } })', '({ body: { sku, quantity: 0 } })']]);

describe('the call to action of the home', () => {
  it('asks first to repair the way of doing that fails, and names on its sheet the way and the scenario it failed in', () => {
    expect(backWaysForwardShown(legacyRouteRefused.report)[0]).toEqual({ kind: 'broken', count: 1 });
    expect(guidanceItemsShown(legacyRouteRefused.report, 'broken')).toEqual([
      { label: expect.stringContaining('“the legacy route”'), detail: expect.stringContaining('The stock is reserved, the order is confirmed') },
    ]);
  });

  // Seven routes in openapi.json, GET /orders/{orderId} declared by no use case: six attached. POST /api/orders is called
  // by the legacy route alone, replayed in place-order.feature:14 only, whose scenario fails: it is left uncovered, and
  // not by a failure, the other scenarios of « Place an order » declaring it and passing.
  it('writes under the gauge of the routes the six attached, one of them uncovered', () => {
    expect(homeGaugeShown(legacyRouteRefused.report, 'routes')?.gap).toEqual([
      { key: 'home.stat.routesAttached', params: { count: 6 } },
      { key: 'home.stat.routesUncovered', params: { count: 1 } },
    ]);
  });

  // The one expected case no scenario writes: the notFound of « Hide an order from the history », counted with the score
  // of the suite as written (written 20 of the 21 expected). The one route no use case declares: GET /orders/{orderId}
  // (openapi.json:132), the use cases declaring POST /orders, POST /api/orders, GET /orders and the cancel, hide and refund
  // of /orders/:id (semantics/domains/ordering/use-cases.ts).
  it('asks to write the expected case no scenario writes, then to attach the route no use case declares', () => {
    expect(backWaysForwardShown(orders.report)).toEqual([
      { kind: 'cases', count: 1 },
      { kind: 'routes', count: 1 },
    ]);
    expect(guidanceItemsShown(orders.report, 'cases')).toEqual([{ label: 'Hide an order from the history', detail: 'resource not found' }]);
    expect(guidanceItemsShown(orders.report, 'routes')).toEqual([{ label: 'GET /orders/{orderId}', detail: null }]);
  });
});

// Expected from the features and the steps alone (an independent reader): the actor of the When plays, the others are named.
describe('who starts a scenario', () => {
  it('is the actor playing the use case, an actor the Background names playing nothing', () => {
    // ordering/cancel-order.feature:24: `When Sam cancels the order "o-1"`, Sam a support agent, Alice the customer of the Background.
    expect(orders.scenario('Support cancels the order of a customer')).toBeStartedBy({ actors: ['support agent'] });
    // ordering/list-orders.feature:35 and refund-order.feature:45: the visitor plays, before a 401.
    expect(orders.scenario('A visitor has no history')).toBeStartedBy({ actors: ['visitor'] });
    expect(orders.scenario('A visitor cannot refund an order')).toBeStartedBy({ actors: ['visitor'] });
  });
});

describe('the script of a scenario', () => {
  // ordering/cancel-order.feature:9-19: a Background of `Given` and `And`, then the scenario opens on a `Given` of its own.
  it('shows each step under the keyword its feature writes, a Given after the Background as a Given', () => {
    const scenarios = reportScreensOf(orders.report, new Date(0)).scenarios as Record<string, { readonly script: { readonly lines: readonly { readonly keyword: string }[] } }>;
    const script = Object.entries(scenarios).find(([key]) => key.endsWith('|The customer cancels their order, its stock goes back to inventory'))?.[1].script;

    expect(script?.lines.map((line) => line.keyword)).toEqual(['Given', 'And', 'Given', 'When', 'Then', 'And', 'And', 'And', 'And']);
  });
});

describe('the routes a domain calls under the tag of another', () => {
  it('tells on the home of the project that they are counted in the domain their tag attaches them to', () => {
    const home = reportScreensOf(ordersAtTheRoot.report, new Date(0)).home as { readonly domains: { readonly rows: readonly { readonly domain: string; readonly routes: { readonly state: string; readonly hint?: unknown; readonly choices?: unknown } }[] } };
    const ordering = home.domains.rows.find((row) => row.domain === 'ordering')?.routes;

    expect(ordering).toMatchObject({ state: 'noTag', choices: [] });
    expect(ordering?.hint).toEqual([expect.objectContaining({ key: 'home.domain.taggedElsewhere', params: expect.objectContaining({ tags: 'orders', owners: 'orders' }) })]);
  });
});

// A scenario migrated but for one plain step plays the former bodies of its shared phrases: here the one that places an
// order in its owner's scope, given a former body for this run. That body places no scope, while the When still
// records the order it targets: the library cannot judge the scope, and must not say why wrongly.
const RESOURCE_IN_SCOPE = `Given.ResourceInScope('an order {orderId:resource} placed by {owner:scope}').applyIn(ordersDb, (db, { orderId, owner }) =>
  db.tables.orders.insert({ id: orderId, customer: customerEmail(owner), sku: 'mug-blue', quantity: 1, status: 'CONFIRMED', visibility: 'SHOWN' }),
);`;
const WITH_A_FORMER_BODY = `${RESOURCE_IN_SCOPE.slice(0, -2)}).forLegacyScenarios((orderId: string, owner: string) =>
  ordersDb.tables.orders.insert({ id: orderId, customer: customerEmail(owner), sku: 'mug-blue', quantity: 1, status: 'CONFIRMED', visibility: 'SHOWN' }),
);
PlainGiven('the shop is open', () => undefined);`;
const HIDING = 'The customer hides their order';
const hidingWithAPlainStep = orders.editedTogether([
  {
    file: 'steps/ordering.steps.ts',
    replacements: [
      ["import assert from 'node:assert/strict';\n", "import assert from 'node:assert/strict';\nimport { Given as PlainGiven } from '@cucumber/cucumber';\n"],
      [RESOURCE_IN_SCOPE, WITH_A_FORMER_BODY],
    ],
  },
  { file: 'features/ordering/hide-order.feature', replacements: [['    Given an order "o-1" placed by "Alice"\n', '    Given an order "o-1" placed by "Alice"\n    And the shop is open\n']] },
]);

describe('a scenario whose shared phrase of scope played its former body', () => {
  it('passes, its phrase of scope played by its former body', () => {
    const model = hidingWithAPlainStep.report;
    const hiding = model.scenarios.find((scenario) => scenario.scenario === HIDING)!;

    expect(model.execution?.byScenario[hiding.key]?.status).toBe('passed');
    expect(hiding.gherkin.filter((step) => step.legacy === true).map((step) => step.text)).toEqual(['an order "o-1" placed by "Alice"']);
  });

  it('says nothing of its scope at the end of the run, rather than that no ResourceInScope places the order', () => {
    expect(orders.printedBy(`edited-${hidingWithAPlainStep.id}`).runConsole).not.toContain('"o-1"');
  });
});
