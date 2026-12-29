import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { reactionEffects } from '../../../../../packages/cucumber/src/model/judgements/application/cross-service-links';
import { uncoveredCases } from '../../../../../packages/cucumber/src/report/pages/run-report/back/home/guidance/home-tracks';
import { uncalledStubsRemedyInCheck } from '../../../../../tools/report-mutations/printed-outputs';
import { reportMutations } from '../../../../../tools/report-mutations/report-suite';
import { backWaysForwardShown, guidanceItemsShown } from '../../../../../tools/report-mutations/ways-forward';
import { departuresFromTheReference } from '../../../../../tools/report-mutations/reference-screens';

const shipping = reportMutations('apps/demo-shop/shipping', { stack: 'mysql,kafka' });
const facts = shipping.sweep.without.Then.Fact().mutants;

beforeAll(() => shipping.play(), 20 * 60_000);
afterAll(() => shipping.cleanUp());

describe('the screens of the suite as written', () => {
  it('are those of the reference, read as a replay', () => {
    expect(departuresFromTheReference('demo-shop-shipping', shipping.asPlayed)).toEqual([]);
  });
});

describe('every fact the suite checks', () => {
  for (const mutant of facts) {
    it(`is shown unasserted once "${mutant.removedStep}" is removed from "${mutant.scenario}"`, () => {
      expect(mutant).toShowWhatItsKindImplies();
    });
  }
});

describe('every status the suite asserts', () => {
  for (const mutant of shipping.sweep.without.Then.HttpStatus().mutants) {
    it(`leaves its case uncovered once "${mutant.removedStep}" is removed from "${mutant.scenario}"`, () => {
      expect(mutant).toShowWhatItsKindImplies();
    });
  }
});

describe('the holes left on purpose', () => {
  const twice = shipping.scenario('A confirmation delivered twice ships the order once').everywhere();

  it('shows the address stubbed at customers for a shipment that already exists, never asked', () => {
    expect(twice).toShowUncalledStub('customers:delivery addresses'); // the delivery address asked of customers
  });

  it('has check name the causes of that stub without an order, the path the application did not take among them', () => {
    // The library cannot tell which one holds: the shipment exists already, so the service never asks for the address.
    const remedy = uncalledStubsRemedyInCheck(shipping.everywhere.printed.check) ?? '';

    expect(remedy).toMatch(/did not take the path/i);
    expect(remedy).toMatch(/cache/i);
    expect(remedy).toMatch(/after the end of the scenario/i);
    expect(remedy).toMatch(/does not need/i);
    expect(remedy).not.toMatch(/\bfirst\b|otherwise|remove the Given/i);
  });

  it('does not test a visitor tracking a parcel', () => {
    expect(shipping.report).toHaveCase('Track the parcel of an order', 'unauthenticated', 'missing'); // no 401 scenario; the scope changes nothing here
    expect(shipping.report).toHaveRight('Track the parcel of an order', 'visitor', 'unknown'); // no scenario has a visitor track
  });
});

describe('the answer of the act', () => {
  it('opens behind the code of the Box the body the service answered, the tracking number of the parcel', () => {
    expect(shipping.scenario('A customer tracks the parcel of their order')).toOpenBehindItsCode('TRK-2');
  });
});

// Read in the service by the neutral agent: without its Given the address is asked once (GET /delivery-addresses/:email),
// the mock server answers its own 404, which the service reads as "no address", and the scenario still passes.
describe('a call of the act no mock answers', () => {
  const addressNeverPrepared = shipping.mutate('A customer without address gets a shipment missing one').without.Given.Fact('customers knows no address for "bob@demo-shop.test"').everywhere();

  it('is drawn among the inputs of the Box as not mocked', () => {
    expect(addressNeverPrepared).toShowInputTile('customers:delivery addresses', 'unmocked');
    expect(addressNeverPrepared).toSayItReads(1);
  });

  it('is not drawn so while the Given prepares the answer', () => {
    expect(shipping.scenario('A customer without address gets a shipment missing one')).not.toShowInputTile('customers:delivery addresses', 'unmocked');
  });

  // Several handlers may hear the event: the call is shown in the Box, and reproached to no scenario.
  it('is no test gap of a scenario an event triggers', () => {
    expect(addressNeverPrepared).toBeReproachedWithNoUnmockedQuery();
  });
});

// Read on a run of the service instrumented; values from the neutral agent, its doubts left out.
const prepared = shipping.scenario('A confirmed order gets a shipment to prepare').traced();

describe('the sequence diagram', () => {
  it('draws a shipment prepared from a confirmed order: the event received, the address asked, the shipment recorded', () => {
    expect(prepared).toShowParticipants([
      { name: 'kafka', kind: 'bus' },
      { name: '@demo-shop/shipping', kind: 'sut' },
      { name: 'shop', kind: 'db' },
      { name: 'customers', kind: 'api' },
    ]);
    expect(prepared).toShowMessages([
      { from: 'kafka', to: '@demo-shop/shipping' },
      { to: 'shop', label: 'SELECT shipments' },
      { to: 'customers', label: 'Read the delivery address of a customer', effect: 'consumed' },
      { to: 'shop', label: 'INSERT shipments' },
    ]);
    expect(prepared).not.toShowMessages([{ to: 'carrier' }]);
  });
});

describe('the holes to fill, on the home', () => {
  it('are the mocks never called when every effect is checked', () => {
    // cancelLabel (cancelled-order:8) and readDeliveryAddress (prepare-shipment:15), counted by the neutral agent.
    expect(shipping.report).toOfferToFillTheHoles([['uncalledMock', 2]]);
  });

  it('name on their sheet the two scenarios that put a mock down and never had it called', () => {
    expect(guidanceItemsShown(shipping.report, 'uncalledMock').map((item) => item.label)).toEqual([
      'A confirmation delivered twice ships the order once',
      'An order cancelled before the hand-over is not shipped',
    ]);
  });
});

describe('the suite as written', () => {
  // The figures the report shows; a change of the lib that moves them says so here.
  it('counts its scenarios, and the cases it covers out of those it expects', () => {
    // As written: cancelled-order 2, delivery 2, hand-over 3, prepare-shipment 4, track-parcel 2 (Backgrounds not counted).
    expect(shipping.report.corpus.scenarios).toBe(13);
    // Expected and applicable action cases, a 400 no expected case:
    // Hand a parcel over (restricted, :id) 2/4: nominal hand-over:11, forbidden hand-over:19; unauthenticated, notFound missing.
    //   hand-over:25 (422, the carrier's 404 a business answer) is a business refusal, which never counts.
    // Report a parcel delivered (authenticated, its token alone; no path param, notFound not applicable) 2/2: nominal
    //   delivery:10, unauthenticated delivery:16.
    // Track the parcel of an order (restricted, :orderId) 2/4: nominal track-parcel:9, forbidden track-parcel:15 (Bob's 404 out of scope);
    //   unauthenticated, notFound missing.
    // Event cases, by the use case each scenario's @use-case tag names (the values of the neutral agent):
    // "Prepare the shipment of a confirmed order" (OrderConfirmed) 1/1: nominal prepare-shipment:9 (and :20, customers'
    //   404 a business answer). inputDown prepare-shipment:25 (customers made unavailable) is observed, not expected: what
    //   the reaction reads from customers, no Then checks, so another handler of the event may have read it.
    // "Stop the shipment of a cancelled order" (OrderCancelled) 1/1: nominal cancelled-order:8; inputDown not expected,
    //   no scenario triggering it depends on a partner.
    // Covered 2+2+2+1+1 = 8, expected 4+2+4+1+1 = 12.
    expect(shipping.everywhere).toShowScore({ coveredCases: 8, totalCases: 12 });
  });

  it('covers the use cases its events trigger', () => {
    expect(shipping.report).toHaveEventCase('Prepare the shipment of a confirmed order', 'nominal', 'covered'); // "A confirmed order gets a shipment to prepare"
    expect(shipping.report).toHaveEventCase('Prepare the shipment of a confirmed order', 'inputDown', 'observed'); // "When the address cannot be read…": customers, read during the event, no Then checks it
    expect(shipping.report).toHaveDependency('Prepare the shipment of a confirmed order', 'customers:delivery addresses', { failureSuggested: true }); // its outage suggested, not owed
    expect(shipping.scenario('A confirmed order gets a shipment to prepare')).toShowInputOfUnverifiedOrigin('customers'); // its Box says it as the sheet does
    expect(shipping.report).toHaveEventCase('Stop the shipment of a cancelled order', 'nominal', 'covered'); // "An order cancelled before the hand-over is not shipped"
  });

  it('models every scenario: each scenario of an event names its use case by its tag', () => {
    // prepare-shipment (4) and cancelled-order (2) are tagged with their use case; hand-over, delivery and track-parcel are played by an actor.
    expect(shipping.report.corpus.scenariosWithoutModel).toBe(0);
  });

  it("reads the 404 on someone else's parcel as forbidden, not as an unknown order", () => {
    expect(shipping.report).toHaveCase('Track the parcel of an order', 'forbidden', 'covered'); // Bob's 404 beyond the declared scope
    expect(shipping.report).toHaveCase('Track the parcel of an order', 'notFound', 'missing'); // :orderId applies, no unknown order is tracked
  });

  it("shows in the Context section the parcel refused out of the customer's scope, not missing", () => {
    // Values from the neutral agent: Alice owns o-2 (ResourceInScope), Bob does not (Customer.scopes() is its own name).
    expect(shipping.report).toHaveContext('Track the parcel of an order', { scope: 'in scope', code: '200', grant: 'allowed' }); // track-parcel:9, Alice receives 200
    expect(shipping.report).toHaveContext('Track the parcel of an order', { scope: 'out of scope', code: '404', grant: 'refused' }); // track-parcel:15, Bob receives 404
    // The matrix says the customer allowed, Alice's 200 being enough: its cell names Bob's refusal, which that success hid.
    expect(shipping.report).toHaveRight('Track the parcel of an order', 'customer', 'allowed');
    expect(shipping.report).toNameRefusalBesideRight('Track the parcel of an order', 'customer', '404');
  });

  it('shows who may do what', () => {
    expect(shipping.report).toHaveRight('Hand a parcel over to the carrier', 'warehouse operator', 'allowed'); // Will receives 200
    expect(shipping.report).toHaveRight('Hand a parcel over to the carrier', 'customer', 'refused'); // Alice receives 403
  });
});

// The findings of 088: these fail until it fixes them.
describe('what the report once got wrong', () => {
  it('marks the shipment recorded as observed in the diagram', () => {
    expect(prepared).toShowMessages([{ to: 'shop', label: 'INSERT shipments', effect: 'observed' }]); // "a shipment of the order "o-1" is created …"
  });

  it('expects no partner down for an event whose reaction depends on none', () => {
    expect(shipping.report).toHaveEventCase('Stop the shipment of a cancelled order', 'inputDown', 'n/a'); // the reaction only updates the shipments table, no partner (events)
  });

  const confirmed = shipping.scenario('A confirmed order gets a shipment to prepare');
  const cancellation = shipping.scenario('An order cancelled before the hand-over is not shipped').everywhere();

  it('reads the address stubbed with the e-mail as written, though shipping encodes it', () => {
    expect(confirmed).toHaveInput('customers:delivery addresses'); // the delivery address read at customers, its stub matching the encoded e-mail (constat 6)
  });

  it('asks to test only partners down, never the database or the bus of the service', () => {
    const ownInfrastructure = shipping.report.synthesis.questions.flatMap((question) =>
      question.kind === 'dependency' && ['database', 'cache', 'event'].includes(question.family ?? '') ? [`${question.action} → ${question.system}`] : [],
    );
    expect(ownInfrastructure).toEqual([]);
  });

  it('shows a stub of a command that nobody calls', () => {
    // The suite poses the carrier's label cancellation, copied from a neighbour; a shipment to prepare has no label.
    expect(cancellation).toShowUncalledStub('carrier:labels:cancelLabel');
    // A mock a Given poses prepares the scenario: no Then verifies a cancellation, so the scenario shows none as its effect.
    expect(shipping.scenario('An order cancelled before the hand-over is not shipped')).not.toHaveEffect('carrier:labels');
  });

  // A Then that fails after the When: the When ran and never cancelled the label, whatever fails next.
  const failedAfterItsWhen = shipping
    .mutate('An order cancelled before the hand-over is not shipped')
    .adding.Then.Fact('the shipment "s-1" goes from "TO_PREPARE" to "DELIVERED"', { after: 'the shipment "s-1" goes from "TO_PREPARE" to "CANCELLED"' })
    .failing()
    .everywhere();

  it('shows the stub its When never called though a later Then fails, on every output', () => {
    expect(failedAfterItsWhen).toShowUncalledStub('carrier:labels:cancelLabel');
  });

  it('measures its HTTP routes against the routes of its OpenAPI', () => {
    const routes = shipping.report.http;
    // 4 operations in openapi.json. Proven on mysql,kafka (no stack tag: every scenario plays):
    // dispatch by "Will hands the shipment over" (hand-over:13), the webhook by "the carrier reports the parcel delivered"
    // (delivery:11), tracking by "Alice tracks the parcel" (track-parcel:11). The events go to the bus, not over HTTP.
    // No action reads a shipment: GET /shipments/{shipmentId} is never sent.
    expect(routes).toMatchObject({ total: 4, covered: 3, orphans: [] });
    expect(routes?.untested.map((route) => `${route.method} ${route.path}`)).toEqual(['GET /shipments/{shipmentId}']); // no action declares it
  });

  it('says, at the end of the run and in check, on how many scenarios its finding on unverified effects bears', () => {
    // Counted by a neutral agent in the features and the steps: 13 scenarios, each played once, 6 of them with a When
    // that receives an event (prepare-shipment 4, cancelled-order 2).
    const { runConsole, check } = shipping.everywhere.printed;

    for (const printed of [runConsole, check]) {
      expect(printed).toContain('the 7 scenarios judged, out of 13');
      expect(printed).toContain('Scenarios triggered by a message are not judged on their effects.');
    }
  });

  it('asks on the sheet of the hand-over for the outage of the carrier alone, never for that of its own base or bus', () => {
    // hand-over: the carrier is a partner the service calls, never put down. The shipments base and the shipping bus
    // are the service's own: no outage of them is asked for (d27), and their line does not read as a gap.
    expect(shipping.report).toDrawDependencyOutage('Hand a parcel over to the carrier', 'carrier:labels', 'miss');
    expect(shipping.report).toDrawDependencyOutage('Hand a parcel over to the carrier', 'db:shipments', 'muted');
    expect(shipping.report).toDrawDependencyOutage('Hand a parcel over to the carrier', 'bus:shipping', 'muted');
  });

  it('draws the label the carrier refused as any call no Then checks: observed, not verified', () => {
    // hand-over:25: the carrier answers 404 for Ajaccio and the scenario checks the 422 and the shipments, never the label asked for.
    expect(shipping.scenario('The carrier does not deliver to the city of the shipment')).toShowOutputTile('carrier:labels', 'unasserted');
  });

  it('still asks to test the hand-over with the carrier down, once it answers that it does not serve a city', () => {
    // The carrier's labels, a partner, never put down: its 404 for Ajaccio is an answer, not a failure.
    expect(shipping.report).toAsk({ action: 'Hand a parcel over to the carrier', kind: 'dependency', system: 'carrier:labels' });
    expect(shipping.report).toHaveDependency('Hand a parcel over to the carrier', 'carrier:labels', { failureTested: false });
  });
});

// The cancelling of a parcel label was « the reaction of its 2 scenarios », though it never happens.
describe('the reactions of shipping to OrderCancelled', () => {
  // Read by a neutral agent: shipping/src never calls DELETE /labels, though cancelled-order.feature:10 mocks it.
  // A mock a Given poses is no reaction: the event shows the calls a Then verifies, and no Then verifies one here.
  // cancelled-order.feature holds the two scenarios that receive it, and no other feature does.
  it('list no call to the carrier, which only a Given names', () => {
    const receiving = shipping.report.scenarios.filter((scenario) => (scenario.events ?? []).includes('OrderCancelled'));

    expect(receiving.map((scenario) => shipping.report.execution?.byScenario[scenario.key]?.status)).toEqual(['passed', 'passed']);
    expect(reactionEffects(shipping.report, 'OrderCancelled')).toEqual([]);
  });
});

// The home offered one way forward, « attach the missing routes », while its questions named the carrier down.
describe('the ways forward of the home of shipping', () => {
  const customersAlwaysUp = shipping.mutate('When the address cannot be read, the shipment awaits it').without('customers is unavailable').alone();

  // Read in the suite: no scenario puts the carrier's labels down, and the questions ask what happens then. The four
  // cases are the unauthenticated and notFound of the hand-over and of the tracking, counted with the score; the two
  // mocks never called are the holes; GET /shipments/{shipmentId} (openapi.json:120) is the route no use case declares.
  it('offer the expected cases left untested before the holes and the routes, and ask what happens when the carrier is down', () => {
    expect(shipping.report.synthesis.questions).toContainEqual(expect.objectContaining({ kind: 'dependency', system: expect.stringMatching(/^carrier:labels/u) }));
    expect(backWaysForwardShown(shipping.report)).toEqual([
      { kind: 'cases', count: 4 },
      { kind: 'holes', count: 2 },
      { kind: 'routes', count: 1 },
    ]);
    expect(guidanceItemsShown(shipping.report, 'cases')).toEqual([
      { label: 'Hand a parcel over to the carrier', detail: 'unauthenticated, resource not found' },
      { label: 'Track the parcel of an order', detail: 'unauthenticated, resource not found' },
    ]);
    expect(guidanceItemsShown(shipping.report, 'routes')).toEqual([{ label: 'GET /shipments/{shipmentId}', detail: null }]);
  });

  // What the reaction reads from customers, no Then checks: its outage is suggested, not expected.
  it('count no case more when the scenario putting customers down puts it down no more', () => {
    expect(customersAlwaysUp.change((model) => uncoveredCases(model.synthesis.score))).toBe(0);
  });
});
