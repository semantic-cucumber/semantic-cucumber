import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { reactionEffects } from '../../../../../packages/cucumber/src/model/judgements/application/cross-service-links';
import type { ReportModel } from '../../../../../packages/cucumber/src/model/judgements/project/model';
import { reportMutations, type MutationHandle } from '../../../../../tools/report-mutations/report-suite';
import { backWaysForwardShown, guidanceItemsShown } from '../../../../../tools/report-mutations/ways-forward';
import { departuresFromTheReference } from '../../../../../tools/report-mutations/reference-screens';

const notifications = reportMutations('apps/demo-shop/notifications', { stack: 'kafka' });
const facts = notifications.sweep.without.Then.Fact().mutants;
// An absence verified inside the step's callback: the analysis does not know the step asserts an absence.
const absenceInACallback = (mutant: MutationHandle) =>
  ['no mail is sent', 'Grace hears nothing live'].some((absence) => mutant.removedStep?.startsWith(absence) === true);

// The live channel's driver taken away, the channel still imported.
const withoutItsDriver = notifications.edited('semantics/init.ts', [
  [
    "\n  // A browser cannot set a header on a WebSocket: the storefront offers the customer's token as a protocol, after bearer.\n" +
      "  .withPush('websocket', {\n" +
      "    url: process.env['NOTIFICATIONS_LIVE_URL'] ?? 'ws://localhost:3003/live',\n" +
      "    protocols: ['bearer', signToken({ kind: 'customer', sub: LIVE_CUSTOMER }, AUTH_SECRET)],\n" +
      '  });',
    ';',
  ],
]);

// The channel opened with a token the service did not sign: it refuses the connection of every scenario.
const refusedByTheService = notifications.edited('semantics/init.ts', [["signToken({ kind: 'customer', sub: LIVE_CUSTOMER }, AUTH_SECRET)],", "signToken({ kind: 'customer', sub: LIVE_CUSTOMER }, 'another secret')],"]]);

// The same live news followed as Server-Sent Events, the token as bearer, in place of the WebSocket.
const overServerSentEvents = notifications.edited('semantics/init.ts', [
  [
    "  .withPush('websocket', {\n" +
      "    url: process.env['NOTIFICATIONS_LIVE_URL'] ?? 'ws://localhost:3003/live',\n" +
      "    protocols: ['bearer', signToken({ kind: 'customer', sub: LIVE_CUSTOMER }, AUTH_SECRET)],\n" +
      '  });',
    "  .withPush('sse', {\n" +
      "    url: process.env['NOTIFICATIONS_EVENTS_URL'] ?? 'http://localhost:3003/live/events',\n" +
      '    headers: { authorization: `Bearer ${signToken({ kind: \'customer\', sub: LIVE_CUSTOMER }, AUTH_SECRET)}` },\n' +
      '  });',
  ],
]);

// The same channel over socket.io, at its default path, the token as bearer.
const overSocketIo = notifications.edited('semantics/init.ts', [
  [
    "  .withPush('websocket', {\n" +
      "    url: process.env['NOTIFICATIONS_LIVE_URL'] ?? 'ws://localhost:3003/live',\n" +
      "    protocols: ['bearer', signToken({ kind: 'customer', sub: LIVE_CUSTOMER }, AUTH_SECRET)],\n" +
      '  });',
    "  .withPush('socket.io', {\n" +
      "    url: process.env['NOTIFICATIONS_SOCKET_IO_URL'] ?? 'http://localhost:3003',\n" +
      '    headers: { authorization: `Bearer ${signToken({ kind: \'customer\', sub: LIVE_CUSTOMER }, AUTH_SECRET)}` },\n' +
      '  });',
  ],
]);

// 121: the tag of the feature removed, its first scenario plays no use case any more.
const untagged = notifications.edited('features/notification/notify-customer.feature', [['@use-case:mailOrderConfirmation\n', '']]);

beforeAll(() => notifications.play(), 20 * 60_000);
afterAll(() => notifications.cleanUp());

describe('the screens of the suite as written', () => {
  it('are those of the reference, read as a replay', () => {
    expect(departuresFromTheReference('demo-shop-notifications', notifications.asPlayed)).toEqual([]);
  });
});

// Read on a run of the service instrumented; values from the neutral agent, its doubts left out.
const welcomed = notifications.scenario('A new customer is welcomed').traced();

describe('the sequence diagram', () => {
  it('draws an account mail: the event received, then the welcome mail sent and checked', () => {
    expect(welcomed).toShowParticipants([
      { name: 'kafka', kind: 'bus' },
      { name: '@demo-shop/notifications', kind: 'sut' },
    ]);
    expect(welcomed).toShowMessages([{ from: 'kafka', to: '@demo-shop/notifications' }, { effect: 'observed' }]); // "a welcome mail is sent to …"
  });
});

describe('the suite as written', () => {
  // The figures the report shows; a change of the lib that moves them says so here.
  it('counts its scenarios, and the cases it covers out of those it expects', () => {
    // 2 account-mails + 5 notify-customer + 6 stock-alerts + 4 live-tracking.
    expect(notifications.report.corpus.scenarios).toBe(17);
    // Actions, both access 'public' (unauthenticated and forbidden n/a):
    // "Ask to hear when a product is back in stock" 1/1: nominal covered (stock-alerts:8, 201); its 400
    //   (stock-alerts:13) is no expected case, out of the score; notFound n/a, no path parameter.
    // "Take a stock alert back" 2/2: nominal (stock-alerts:18, 204) and notFound (stock-alerts:24, 404) covered.
    // Use cases an event triggers, each named by the @use-case tag of its scenarios (the values of
    //   the neutral agent): the mailing ones of OrderConfirmed, StockShortage, CustomerRegistered, CustomerDeleted,
    //   OrderShipped and StockReplenished each 1/2: nominal covered (its mail sent); inputDown expected, the reaction
    //   depending on the mail provider, a partner, never put down. The live ones of OrderShipped and
    //   OrderDelivered each 1/1: nominal covered (live-tracking: the push Grace hears); inputDown n/a, the push channel
    //   being the service's own and not a partner.
    // Covered 1 + 2 + 8 = 11, expected 1 + 2 + 14 = 17.
    expect(notifications.everywhere).toShowScore({ coveredCases: 11, totalCases: 17 });
  });

  const MAILING_USE_CASES = [
    'Mail the customer that the order is confirmed',
    'Tell the customer the order awaits stock',
    'Welcome a new customer',
    'Confirm the deletion of an account',
    'Mail the customer that the parcel left',
    'Tell those waiting that a product is back in stock',
  ];

  it('covers every use case its events trigger that mails, never tested with the mail provider down', () => {
    for (const useCase of MAILING_USE_CASES) {
      expect(notifications.report).toHaveEventCase(useCase, 'nominal', 'covered'); // each has a scenario that sends its mail
      expect(notifications.report).toHaveEventCase(useCase, 'inputDown', 'missing'); // each sends through the mail provider, a partner: expected, never put down
    }
  });

  it('says, at the end of the run and in check, on how many scenarios its finding on unverified effects bears', () => {
    // Counted by a neutral agent in the features and the steps: 17 scenarios, each played once, 13 of them with a When
    // that receives an event. The 4 others are the stock alerts a visitor asks for or takes back.
    const { runConsole, check } = notifications.everywhere.printed;

    for (const printed of [runConsole, check]) {
      expect(printed).toContain('the 4 scenarios judged, out of 17');
      expect(printed).toContain('Scenarios triggered by a message are not judged on their effects.');
    }
  });

  it('counts under one case the two confirmations whose Then checks that no mail left, whatever made the service drop them', () => {
    // notify-customer: "A confirmation without customer is ignored" and "An announcement delivered again is not mailed
    // twice" both end on "no mail is sent about the order". No Then tells an event ignored from an event rejected.
    const confirmation = notifications.report.actions.find((entry) => entry.name === 'Mail the customer that the order is confirmed');
    expect(confirmation?.eventCases?.find((entry) => entry.kind === 'ignored')).toMatchObject({ expected: false, covered: true, scenarios: 2 });
  });

  it('relays a shipped and a delivered parcel on the live channel', () => {
    // live-tracking: neither use case mails, their only output is the push Grace hears.
    expect(notifications.report).toHaveEventCase('Tell the customer the parcel left', 'nominal', 'covered');
    expect(notifications.report).toHaveEventCase('Tell the customer the parcel was delivered', 'nominal', 'covered');
  });

  it('models every scenario: each scenario of an event names its use case by its tag', () => {
    // Every scenario of an event carries @use-case, or is played by an actor (stock-alerts), the two scenarios of
    // suite-managed-mappings included: their When is the semantic step of a confirmed order.
    expect(notifications.report.corpus.scenariosWithoutModel).toBe(0);
  });
});

// Each written after an event: the last reading waits for the service to consume it.
describe('every fact the suite checks', () => {
  for (const mutant of facts.filter((mutant) => !absenceInACallback(mutant))) {
    it(`is shown unasserted once "${mutant.removedStep}" is removed from "${mutant.scenario}"`, () => {
      expect(mutant).toShowWhatItsKindImplies();
    });
  }
});

// The findings of 088: these fail until it fixes them.
describe('what the report once got wrong', () => {
  it('knows that a step asserting an absence in its callback asserts an absence', () => {
    expect(facts.filter(absenceInACallback).map((mutant) => mutant.removedStep)).toEqual([]);
  });

  const welcome = notifications.scenario('A new customer is welcomed');

  it('shows the key remembering the welcome mail written and never asserted, as another reaction of the event', () => {
    expect(welcome).toShowOtherReaction('cache:notified'); // the key remembering the welcome mail, in the notified:* slice
  });

  it('measures its HTTP routes against the routes of its OpenAPI', () => {
    const routes = notifications.report.http;
    // 2 operations in openapi.json, both sent by a When of a scenario the kafka stack plays (no tag filter):
    // POST /stock-alerts by "A visitor asks to hear when a product is back" (stock-alerts:8),
    // DELETE /stock-alerts/{alertId} by "A visitor takes an alert back" (stock-alerts:18). The events go over the bus.
    expect(routes).toMatchObject({ total: 2, covered: 2, orphans: [] });
    expect(routes?.untested.map((route) => `${route.method} ${route.path}`)).toEqual([]);
  });

  it('owes no failure of its own push channel: nothing calls it, nothing can put it down', () => {
    // Their only output is the push on /live, the service's channel to the customer, not a provider.
    expect(notifications.report).toHaveEventCase('Tell the customer the parcel left', 'inputDown', 'n/a');
    expect(notifications.report).toHaveEventCase('Tell the customer the parcel was delivered', 'inputDown', 'n/a');
  });

  it('does not call never measured the mailbox it declares with a backend, which the mail phrases measure', () => {
    // `backend: 'mail', name: 'outbox'`; the welcome and order mails are checked by Then steps (neutral agent).
    const neverMeasured = notifications.report.systems.filter((system) => !system.observed).map((system) => system.name);
    expect(neverMeasured).not.toContain('outbox');
    expect(neverMeasured).not.toContain('mail:outbox');
  });
});

describe('a view declares itself once', () => {
  // Decided with the user: a bus or a push channel registered without its driver stops the run at its start,
  // naming the view, the driver and the remedy, rather than failing scenario after scenario.
  it('stops the run before its scenarios when a push view has no driver, naming the view and how to wire it', () => {
    expect(withoutItsDriver.stopped).toContain('push:live');
    expect(withoutItsDriver.stopped).toContain('withPush');
  });
});

describe('a push channel the service refuses', () => {
  const played = () => refusedByTheService.report.execution!.byScenario;
  const runOf = (name: string) => Object.entries(played()).find(([key]) => key.endsWith(`|${name}`))![1];

  it('is told of every scenario by the run, those that check nothing on it passing', () => {
    expect(Object.values(played()).every((run) => run.unobserved?.some((fact) => fact.reason === 'channelRefused' && fact.system === 'push:live') === true)).toBe(true);
    expect(runOf('A new customer is welcomed').status).toBe('passed');
    expect(runOf('A delivered parcel is told live to its customer').status).toBe('failed');
  });

  it('is said above the pages of the report, once for the 17 scenarios', () => {
    const page = notifications.pageOf(`edited-${refusedByTheService.id}`);

    expect(page.match(/"id":"unobserved-channelRefused"/g)).toHaveLength(1);
    expect(page).toContain('"key":"effects.channelUnobserved","params":{"count":17,');
  });
});

describe('a push view sends to the server', () => {
  // Grace's view sends the mute and waits for the answer: the parcel's news no longer reaches her, its mail still leaves.
  it('mutes a parcel on the live channel through a method of the view', () => {
    expect(notifications.scenario('A parcel the customer muted is no longer told on her channel')).toPass();
  });
});

describe('the library follows a push channel of Server-Sent Events', () => {
  it('tells Grace her parcels live over the stream, with no client written', () => {
    for (const scenario of [
      'A parcel handed over to the carrier is told live to its customer',
      'A delivered parcel is told live to its customer',
      "Another customer's parcel is not told on Grace's channel",
    ]) {
      expect(overServerSentEvents.scenario(scenario)).toPass();
    }
  });

  it('cannot mute a parcel over a stream that goes one way', () => {
    expect(overServerSentEvents.scenario('A parcel the customer muted is no longer told on her channel')).not.toPass();
  });
});

describe('the library follows a socket.io channel', () => {
  it('tells Grace her parcels live, and mutes one, with no client written', () => {
    for (const scenario of [
      'A parcel handed over to the carrier is told live to its customer',
      'A delivered parcel is told live to its customer',
      "Another customer's parcel is not told on Grace's channel",
      'A parcel the customer muted is no longer told on her channel',
    ]) {
      expect(overSocketIo.scenario(scenario)).toPass();
    }
  });
});

describe('a scenario of an event without its @use-case tag', () => {
  it('is incomplete, without use case at the line of its scenario, the heading moved up by the tag removed', () => {
    const { incompleteness, scenarios } = untagged.report;
    const confirmed = scenarios.find((scenario) => scenario.label === 'A confirmed order is mailed to the customer');
    const problems = incompleteness.scenarios.find((scenario) => scenario.key === confirmed?.key)?.problems;

    expect(problems).toEqual([{ kind: 'noUseCase', line: 9 }]); // the heading at line 10, a line up without the tag
  });
});

// A reaction was « the reaction of its N scenarios », those that check it does not happen included.
describe('the reactions of notifications to OrderConfirmed', () => {
  const reactionTo = (model: ReportModel, eventId: string, label: RegExp) => {
    const reaction = reactionEffects(model, eventId).find((effect) => label.test(effect.label));
    if (reaction === undefined) throw new Error(`No reaction ${label} to ${eventId}; there are ${reactionEffects(model, eventId).map((effect) => effect.label).join(', ')}.`);
    // Absent from an older report: never read as « seen nowhere ».
    return { observedIn: reaction.observedIn && [...reaction.observedIn].sort(), checkedAbsentIn: reaction.checkedAbsentIn && [...reaction.checkedAbsentIn].sort() };
  };

  // Read by a neutral agent: notify-customer.feature:10 sends the mail; :34 and :41 check none leaves.
  it('say the order-confirmed mail seen in 1 of the 3 scenarios receiving OrderConfirmed, the 2 others checking it does not leave', () => {
    expect(reactionTo(notifications.report, 'OrderConfirmed', /order-confirmed mail/i)).toEqual({
      observedIn: ['A confirmed order is mailed to the customer'],
      checkedAbsentIn: ['A confirmation without customer is ignored', 'An announcement delivered again is not mailed twice'],
    });
  });
});

// The reactions of notifications whose mail provider was never put down are asked about in the questions, through
// that dependency, never offered as a way forward.
describe('the ways forward of the home of notifications', () => {
  it('offer first the expected cases left untested, the reactions to an event put down among them', () => {
    expect(notifications.report.synthesis.questions).toContainEqual(expect.objectContaining({ kind: 'dependency', system: 'mail:outbox' }));
    expect(backWaysForwardShown(notifications.report)[0]?.kind).toBe('cases');
  });

  // The six cases: the mail provider down, owed by each mailing reaction and put down by none. Among them, the order
  // confirmation covers its ignored announcement and the product back its nobody waiting: the four others cover their
  // nominal case alone (use-cases.ts, the @use-case tags of the features).
  it('ask to write the case each mailing reaction owes, then to test beyond the nominal case', () => {
    expect(backWaysForwardShown(notifications.report)).toEqual([
      { kind: 'cases', count: 6 },
      { kind: 'shallow', count: 4 },
    ]);
    expect(guidanceItemsShown(notifications.report, 'cases').map((item) => item.label)).toEqual([
      'Confirm the deletion of an account',
      'Mail the customer that the order is confirmed',
      'Mail the customer that the parcel left',
      'Tell the customer the order awaits stock',
      'Tell those waiting that a product is back in stock',
      'Welcome a new customer',
    ]);
    expect(guidanceItemsShown(notifications.report, 'shallow').map((item) => item.label)).toEqual([
      'Confirm the deletion of an account',
      'Mail the customer that the parcel left',
      'Tell the customer the order awaits stock',
      'Welcome a new customer',
    ]);
  });
});
