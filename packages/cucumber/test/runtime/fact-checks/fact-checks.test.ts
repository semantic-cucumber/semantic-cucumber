import { describe, expect, it, vi } from 'vitest';
import { immediately, Systems, table, throughout, within, type RecordedRequest } from '@semantic-cucumber/system';
import { recordedRequest } from '@semantic-cucumber/system/internal';
import type { SemanticOperation } from '../../../src/vocabulary/steps/convention';
import { EffectRegistry } from '../../../src/runtime/fact-checks/effects';
import { withKeywordOperations, withOperations, type EffectDependencies } from '../../../src/runtime/steps/semantic-operations';
import { type ExpectedTable } from '../../../src/runtime/fact-checks/row-match';
import type { CollectionVocabulary } from '../../../src/runtime/observed-values/vocabulary';
import { dataTable, stepHarness } from '../steps/play-step';
import { builtByLibrary } from '../../built-by-library';

// The hand-made targets of these tests stand for declared systems: whether a real one is held is `unheld-target.test.ts`'s.
vi.mock('../../../src/runtime/systems/unheld-target', () => ({ unheldPartOf: () => undefined }));

type Operations = Record<SemanticOperation, (...args: any[]) => any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const placed = builtByLibrary({ name: 'bus:orders', form: 'journal' as const, mark: () => 0, since: () => [] });
const updated = builtByLibrary({ name: 'db:orders.updated', form: 'state' as const, mark: () => 0, since: () => [] });
const ordersDb = builtByLibrary({ name: 'db:orders', status: (_id: string) => 'REFUNDED', form: 'state' as const, mark: () => 0, since: () => [] });
const sessions = Systems.SqlDatabase.create({ name: 'db:shipping', tables: { sessions: table('sessions', { key: 'id' }) } }).tables.sessions;
type Rows<Row = unknown> = Row[] & { readonly should: CollectionVocabulary };
interface ReadText {
  readonly should: { equal(expected: unknown): void };
}
const readingStatus = (db: typeof ordersDb): string => db.status('o-2');
const refunded = (status: ReadText): void => status.should.equal('REFUNDED');
const section = builtByLibrary({ name: 'dom:checkout::summary', form: 'state' as const, readsPresent: true as const, screen: { projection: {} }, mark: () => null, since: () => [] });

interface EntriesNoted {
  readonly system: string;
  readonly delivered: unknown;
  readonly read: unknown;
}

/** What the observation hands each system: its own deltas, read in turn, and what each phrase said it read of them. */
function deltasBySystem(bySystem: Record<string, unknown[]>): EffectDependencies & { reads: (name: string) => number; noted: EntriesNoted[] } {
  const reads = new Map<string, number>();
  const noted: EntriesNoted[] = [];
  return {
    noted,
    effects: new EffectRegistry(),
    observation: () =>
      ({
        delta: async (system: { name: string }) => {
          const count = reads.get(system.name) ?? 0;
          reads.set(system.name, count + 1);
          const values = bySystem[system.name] ?? [[]];
          return values[Math.min(count, values.length - 1)];
        },
        noteRead: () => undefined,
        noteEntriesRead: (system: { name: string }, delivered: unknown, read: unknown) => noted.push({ system: system.name, delivered, read }),
      }) as never,
    reads: (name) => reads.get(name) ?? 0,
  };
}

function then(effects?: EffectDependencies) {
  const harness = stepHarness();
  const ops = withKeywordOperations('Then', harness.define, {
    phrases: harness.phrases,
    ...(effects === undefined ? {} : { effects }),
  }) as unknown as Operations;
  return { ...harness, Then: ops };
}

/** An outbound operation that records what it was asked to have received. */
function refundPayment() {
  return {
    operation: builtByLibrary({
      name: 'payments:refundPayment',
      description: 'Refund a payment',
      semanticFamily: 'call' as const,
      form: 'journal' as const,
      mark: () => 0,
      since: () => [],
      callOf: (request: RecordedRequest) => ({ params: {}, query: {}, body: request.body, request }),
    }),
  };
}

describe('a fact checked in several systems', () => {
  it('plays each check, each reading what its verb says', async () => {
    const refund = recordedRequest({ url: '/refunds', method: 'POST', bodyText: '{"orderId":"o-2"}' });
    const effects = deltasBySystem({ 'db:orders.updated': [[{ after: { id: 'o-2', status: 'REFUNDED' } }]], 'payments:refundPayment': [[refund]] });
    const { Then, play } = then(effects);
    const { operation } = refundPayment();
    const seen: unknown[] = [];

    Then.Fact('the order {orderId:string} is refunded')
      .requested(operation, (calls: Rows, named: unknown) => {
        seen.push(['requested', calls, named]);
        calls.should.haveCount(1);
      })
      .changedIn(updated, (rows: Rows, named: unknown) => {
        seen.push(['changed', rows, named]);
        rows.should.haveCount(1);
      })
      .holdsIn(
        ordersDb,
        (db: typeof ordersDb, named: { orderId: string }) => {
          seen.push(['holds', db, named]);
          return db.status(named.orderId);
        },
        refunded,
      );

    await play('the order "o-2" is refunded');

    // Played together: in whatever order they end.
    expect(seen).toHaveLength(3);
    expect(seen).toEqual(
      expect.arrayContaining([
        ['requested', [{ params: {}, query: {}, body: { orderId: 'o-2' }, request: refund }], { orderId: 'o-2' }],
        ['changed', [{ after: { id: 'o-2', status: 'REFUNDED' } }], { orderId: 'o-2' }],
        ['holds', ordersDb, { orderId: 'o-2' }],
      ]),
    );
  });

  // The proofs of a Then are independent: one failing hides none of the others.
  it('plays every check even when one fails, and lists each, held or not', async () => {
    const { Then, play } = then(deltasBySystem({}));
    const played: string[] = [];

    Then.Fact('the order is refunded')
      .changedIn(updated, () => {
        throw new Error('no row updated');
      })
      .holdsIn(
        ordersDb,
        (db: typeof ordersDb) => {
          played.push('holds');
          return db.status('o-2');
        },
        refunded,
      )
      .changedIn(placed, () => {
        throw new Error('no OrderRefunded');
      });

    const failure = play('the order is refunded');
    await expect(failure).rejects.toThrow(/✗ db:orders\.updated: no row updated/);
    await expect(failure).rejects.toThrow(/✓ db:orders/);
    await expect(failure).rejects.toThrow(/✗ bus:orders: no OrderRefunded/);
    expect(played).toEqual(['holds']);
  });

  it('starts every check at once: a state shown for a while is not missed behind a longer budget', async () => {
    const effects = deltasBySystem({ 'bus:orders': [[], [], [], [{ type: 'OrderRefunded' }]] });
    const { Then, play } = then(effects);
    const startedAt: Record<string, number> = {};
    const start = Date.now();

    Then.Fact('the refund is announced and shown')
      .changedIn(placed, within('2s'), (published: Rows) => {
        startedAt['bus'] ??= Date.now() - start;
        published.should.haveCount(1);
      })
      .holdsIn(
        ordersDb,
        (db: typeof ordersDb) => {
          startedAt['db'] ??= Date.now() - start;
          return db.status('o-2');
        },
        refunded,
      );

    await play('the refund is announced and shown');
    expect(startedAt['db']).toBeLessThan(50);
  });

  it('keeps the message of a single check as it is', async () => {
    const { Then, play } = then(deltasBySystem({}));
    Then.Fact('the order is refunded').changedIn(updated, () => {
      throw new Error('no row updated');
    });

    await expect(play('the order is refunded')).rejects.toThrow(/^no row updated$/);
  });

  it('gives each check its own budget, and the step the longest of them', async () => {
    const effects = deltasBySystem({ 'bus:orders': [[], [], [{ type: 'OrderRefunded' }]] });
    const { Then, registered, play } = then(effects);

    Then.Fact('the refund is announced')
      .changedIn(placed, within('2s'), (published: Rows) => published.should.haveCount(1))
      .holdsIn(ordersDb, within('3s'), readingStatus, refunded);

    expect(registered[0]?.args[1]).toEqual({ timeout: 8_000 });
    await play('the refund is announced');
    expect(effects.reads('bus:orders')).toBe(3);
  });

  it('leaves alone a timeout the project wrote', () => {
    const { Then, registered } = then(deltasBySystem({}));
    Then.Fact('the refund is announced', { timeout: 60_000 }).changedIn(placed, within('2s'), () => undefined);

    expect(registered[0]?.args[1]).toEqual({ timeout: 60_000 });
  });

  it('records what the lib measures for the phrase, and mentions the system a check reads itself', () => {
    const effects = deltasBySystem({});
    const { Then } = then(effects);
    const { operation } = refundPayment();

    Then.Fact('the order is refunded').requested(operation).changedIn(updated, () => undefined).holdsIn(ordersDb, readingStatus, refunded);

    expect(effects.effects.systemsOf('the order is refunded').map((system) => system.name)).toEqual([
      'payments:refundPayment',
      'db:orders.updated',
    ]);
    expect([...effects.effects.measured()]).toContain('db:orders');
  });

  it('lets each check read only some of the placeholders', async () => {
    const refund = recordedRequest({ url: '/refunds', method: 'POST', bodyText: '{"orderId":"o-2"}' });
    const { Then, play } = then(deltasBySystem({ 'payments:refundPayment': [[refund]] }));
    const { operation } = refundPayment();

    Then.Fact('the order {orderId:string} of {customer:string} is refunded')
      .requested(operation, (calls: Rows, { orderId }: Record<string, unknown>) => calls.should.contain({ body: { orderId } }))
      .holdsIn(ordersDb, readingStatus, refunded);

    await expect(play('the order "o-2" of "alice" is refunded')).resolves.toBeUndefined();
  });

  it('refuses the DataTable of the step when no check has a callback to compare it', async () => {
    const { Then, play } = then(deltasBySystem({ 'db:orders.updated': [[{ id: 'o-1', status: 'PLACED' }]] }));
    Then.Fact('the following order is recorded:').sent({ ...updated, semanticFamily: 'message' as const });

    await expect(play('the following order is recorded:', dataTable([{ id: 'o-1', status: 'PLACED' }]))).rejects.toThrow(
      /is played with a DataTable, but its definition has no callback to compare it/,
    );
  });

  it('counts the DataTable as read when one of the checks of the fact reads it', async () => {
    const { Then, play } = then(deltasBySystem({ 'db:orders.updated': [[{ id: 'o-1', status: 'PLACED' }]] }));
    Then.Fact('the following order is recorded and kept:')
      .changedIn(updated, (rows: Rows, { table }: { table: ExpectedTable }) => rows.should.contain(table))
      .holdsIn(ordersDb, readingStatus, refunded);

    await play('the following order is recorded and kept:', dataTable([{ id: 'o-1', status: 'PLACED' }]));
  });

  it('refuses the DataTable when none of the callbacks of the fact reads it', async () => {
    const { Then, play } = then(deltasBySystem({ 'db:orders.updated': [[{ id: 'o-1', status: 'PLACED' }]] }));
    Then.Fact('the following order is recorded and kept:')
      .changedIn(updated, (rows: Rows) => rows.should.haveAtLeast(1))
      .holdsIn(ordersDb, readingStatus, refunded);

    await expect(play('the following order is recorded and kept:', dataTable([{ id: 'o-1' }]))).rejects.toThrow(
      /but its definition has no callback that reads it/,
    );
  });

  // Cucumber reads the timeout once the step runs: its options are given at registration, the checks come after.
  it('gives Cucumber the phrase and its options, the checks being for the library', () => {
    const { Then, registered } = then(deltasBySystem({}));
    Then.Fact('the order is refunded').holdsIn(ordersDb, readingStatus, refunded);

    expect(registered[0]?.args).toHaveLength(3);
    expect(registered[0]?.args[0]).toBe('the order is refunded');
    expect(registered[0]?.args[1]).toEqual({ timeout: undefined });
  });

  it('keeps .forLegacyScenarios chainable after the checks', () => {
    const { Then } = then(deltasBySystem({}));
    const chain = Then.Fact('the order is refunded').holdsIn(ordersDb, readingStatus, refunded);

    expect(typeof chain.forLegacyScenarios).toBe('function');
  });

  it('is checked under Then only: a Given sets its fact, and a When has none', () => {
    const defining = () => (() => {}) as (...args: never[]) => void;
    const set = (withKeywordOperations('Given', defining()) as unknown as Record<string, (phrase: string) => object>)['Fact']!('the order is placed');
    expect(Object.keys(set).sort()).toEqual(['applyIn', 'forLegacyScenarios']);
    expect(typeof (withKeywordOperations('When', defining()) as unknown as Record<string, unknown>)['Fact']).toBe('undefined');
  });
});

describe('an object shaped as what the library passes its own verbs', () => {
  it('is an argument a verb does not take, and no way to turn a presence into an absence', () => {
    const { Then } = then(deltasBySystem({}));

    expect(() => Then.Fact('the payment is refunded').requested(refundPayment().operation, { assertion: 'none' })).toThrow("Then.Fact('the payment is refunded').requested(…) received arguments it does not read: object.");
  });
});

describe('a fact holding nothing new: .unchangedIn', () => {
  it('passes when nothing changed during the whole window', async () => {
    const effects = deltasBySystem({ 'bus:orders': [[]] });
    const { Then, play } = then(effects);
    Then.Fact('nothing is announced').not.changedIn(placed, throughout(20, 5));

    await play('nothing is announced');
    expect(effects.reads('bus:orders')).toBeGreaterThan(1);
  });

  it('fails as soon as something arrives during the window', async () => {
    const { Then, play } = then(deltasBySystem({ 'bus:orders': [[], [{ type: 'OrderRefunded' }]] }));
    Then.Fact('nothing is announced').not.changedIn(placed, throughout(1_000, 5));

    await expect(play('nothing is announced')).rejects.toThrow(/OrderRefunded/);
  });

  it('reads once under immediately(), when the effect would already be there', async () => {
    const effects = deltasBySystem({ 'payments:refundPayment': [[]] });
    const { Then, play } = then(effects);
    Then.Fact('no refund is asked').not.requested(refundPayment().operation, immediately());

    await play('no refund is asked');
    expect(effects.reads('payments:refundPayment')).toBe(1);
  });

  it('fails under immediately() when something changed', async () => {
    const { Then, play } = then(deltasBySystem({ 'db:orders.updated': [[{ id: 'o-1' }]] }));
    Then.Fact('no order is changed').not.changedIn(updated, immediately());

    await expect(play('no order is changed')).rejects.toThrow(/o-1/);
  });

  it('counts only what its filter keeps, the filter receiving the delta and the named object', async () => {
    const mails = [{ orderId: 'o-1' }];
    const { Then, play } = then(deltasBySystem({ 'bus:orders': [mails] }));
    Then.Fact('no mail is sent about the order {orderId:string}').not.changedIn(placed, throughout(20, 5), (sent: { orderId: string }[], { orderId }: { orderId: string }) =>
      sent.filter((mail) => mail.orderId === orderId),
    );

    await play('no mail is sent about the order "o-2"');
    await expect(play('no mail is sent about the order "o-1"')).rejects.toThrow(/o-1/);
  });

  // A filter written with braces and no return keeps undefined: counted as nothing, the absence could never fail.
  it('fails when its filter returns nothing, a return being missing, even when nothing happened', async () => {
    const { Then, play } = then(deltasBySystem({ 'bus:orders': [[]] }));
    Then.Fact('no mail is sent about the order {orderId:string}').not.changedIn(placed, immediately(), (sent: { orderId: string }[], { orderId }: { orderId: string }) => {
      sent.filter((mail) => mail.orderId === orderId);
    });

    await expect(play('no mail is sent about the order "o-1"')).rejects.toThrow(/no mail is sent about the order[\s\S]*returned nothing[\s\S]*return/);
  });

  it('fails the same on another absence verb whose filter returns nothing', async () => {
    const { Then, play } = then(deltasBySystem({ 'payments:refundPayment': [[]] }));
    Then.Fact('no refund is asked').not.requested(refundPayment().operation, immediately(), (asked: unknown[]) => {
      asked.filter(Boolean);
    });

    await expect(play('no refund is asked')).rejects.toThrow(/returned nothing/);
  });

  it('passes when its filter keeps an empty list', async () => {
    const { Then, play } = then(deltasBySystem({ 'bus:orders': [[{ orderId: 'o-1' }]] }));
    Then.Fact('no mail is sent about the order {orderId:string}').not.changedIn(placed, immediately(), (sent: { orderId: string }[], { orderId }: { orderId: string }) =>
      sent.filter((mail) => mail.orderId === orderId),
    );

    await play('no mail is sent about the order "o-2"');
  });

  // An absence read too early goes green, and nothing shows it: the developer says when to read, always.
  it('refuses an absence without a budget', () => {
    const { Then } = then(deltasBySystem({}));
    expect(() => Then.Fact('no order is changed').not.changedIn(updated)).toThrow(/immediately\(\)[\s\S]*throughout/);
  });

  it('refuses within, which would pass at the first round', () => {
    const { Then } = then(deltasBySystem({}));
    expect(() => Then.Fact('nothing is announced').not.changedIn(placed, within('2s'))).toThrow(/throughout/);
  });
});

describe('what the browser holds and the screen shows now: .holdsIn and .shown', () => {
  const showingTotal = { ...section, since: () => [{ total: '12.00' }] };
  const holdingTotal = { ...showingTotal, screen: {} };

  it('fails a callback that verifies nothing of the state read, with no bare form to fall back on', async () => {
    const { Then, play } = then(deltasBySystem({}));
    Then.Fact('the summary shows the total').holdsIn(holdingTotal, () => undefined);

    await expect(play('the summary shows the total')).rejects.toThrow(/was observed, and nothing was verified\. Call \.should on what was observed\.$/);
  });

  it('reads the projection the element shows now, and hands it to the callback', async () => {
    const { Then, play } = then(deltasBySystem({}));
    const seen: unknown[] = [];
    Then.Fact('the summary shows the total').holdsIn(holdingTotal, (rows: Rows) => {
      seen.push(rows);
      rows.should.haveCount(1);
    });

    await play('the summary shows the total');
    expect(seen).toEqual([[{ total: '12.00' }]]);
  });

  it('names the element it reads without measuring it as a change: what it shows is a state', () => {
    const effects = deltasBySystem({});
    const { Then } = then(effects);
    Then.Fact('the summary is shown').shown(section);

    expect(effects.effects.systemsOf('the summary is shown')).toEqual([]);
    expect(effects.effects.measured()).toContain('dom:checkout::summary');
  });

  it('fails .not.shown on a snapshot that still shows the element', async () => {
    const { Then, play } = then(deltasBySystem({}));
    Then.Fact('the summary is not shown').not.shown(showingTotal, immediately());

    await expect(play('the summary is not shown')).rejects.toThrow();
  });

  it('refuses .changedIn on a snapshot, whose mark freezes nothing, naming the verbs of the screen', () => {
    const { Then } = then(deltasBySystem({}));
    expect(() => Then.Fact('the summary appears').changedIn(section, () => undefined)).toThrow(/\.shown\(…\).*\.appears\(…\)/);
  });

  it('refuses .not.changedIn on a snapshot', () => {
    const { Then } = then(deltasBySystem({}));
    expect(() => Then.Fact('the summary stays').not.changedIn(section, immediately())).toThrow(/\.shown\(/);
  });
});

describe('an ill-formed fact is refused', () => {
  it('refuses, before the first scenario, a fact checked nowhere', () => {
    const { Then, compile } = then(deltasBySystem({}));
    Then.Fact('the order is refunded');

    expect(() => compile()).toThrow(/checks it nowhere/);
  });

  it('refuses, as the steps load, two checks in the same system', () => {
    const { Then } = then(deltasBySystem({}));
    const chain = Then.Fact('the order is refunded').holdsIn(ordersDb, readingStatus, refunded);

    expect(() => chain.holdsIn(ordersDb, readingStatus, refunded)).toThrow(/twice in "db:orders"/);
  });

  it('takes each effect on one table as its own check: a row created, another updated, none removed', () => {
    const { Then } = then(deltasBySystem({}));

    expect(() =>
      Then.Fact('the session is closed')
        .createdIn(sessions, () => undefined)
        .updatedIn(sessions, () => undefined)
        .not.removedFrom(sessions, immediately()),
    ).not.toThrow();
  });

  it('refuses, as the steps load, one effect checked twice: one effect, one callback', () => {
    const { Then } = then(deltasBySystem({}));
    const chain = Then.Fact('the session is closed').createdIn(sessions, () => undefined);

    expect(() => chain.createdIn(sessions, () => undefined)).toThrow(/twice in "db:shipping\.sessions\.created"/);
  });

  // A presence held over a window fails at the first round if the effect is not there yet.
  it('refuses throughout on .changedIn', () => {
    const { Then } = then(deltasBySystem({}));
    expect(() => Then.Fact('the refund is announced').changedIn(placed, throughout('3s'), () => undefined)).toThrow(/within/);
  });

  it('refuses a check whose target is not a system', () => {
    const { Then } = then(deltasBySystem({}));
    expect(() => Then.Fact('the order is refunded').holdsIn('orders', () => undefined)).toThrow(/system/);
  });

  it('refuses a check callback written for more arguments than it receives', () => {
    const { Then } = then(deltasBySystem({}));
    expect(() => Then.Fact('the order is refunded').holdsIn(ordersDb, readingStatus, (_read: unknown, _named: unknown, _more: unknown) => undefined)).toThrow(
      /declares 3 arguments, and receives 2/,
    );
  });
});

describe('the operations the library offers', () => {
  it('registers Fact like the others, under a single registration function', () => {
    const harness = stepHarness();
    const ops = withOperations(harness.define, { phrases: harness.phrases }) as unknown as Operations;
    expect(typeof ops.Fact).toBe('function');
  });
});

// The verb follows the semantic family of what it observes: a call, a message, what was shown.
const PLACE_ORDER = 'orders:placeOrder';

/** A command of an external API, recording what it was asked to have received. */
function placeOrder() {
  return {
    operation: builtByLibrary({
      name: PLACE_ORDER,
      description: 'Place an order',
      semanticFamily: 'call' as const,
      form: 'journal' as const,
      mark: () => 0,
      since: () => [],
      callOf: (request: RecordedRequest) => ({ params: {}, query: {}, body: request.body, request }),
    }),
  };
}

/** A mail of a mailbox: technically a request, declared as a message. */
function reportMail() {
  return {
    operation: builtByLibrary({
      name: 'mail:outbox:report',
      description: 'Send a report mail',
      semanticFamily: 'message' as const,
      form: 'journal' as const,
      mark: () => 0,
      since: () => [],
      callOf: (request: RecordedRequest) => ({ params: {}, query: {}, body: request.body, request }),
    }),
  };
}

const findProduct = builtByLibrary({ name: 'catalog:findProduct', semanticFamily: 'call' as const, form: 'journal' as const, mark: () => 0, since: () => [] });
const ordersTopic = builtByLibrary({ name: 'bus:orders.topic', semanticFamily: 'message' as const, form: 'journal' as const, mark: () => 0, since: () => [] });
const createdOrders = builtByLibrary({ name: 'db:orders.created', semanticFamily: 'stored' as const, form: 'state' as const, mark: () => 0, since: () => [] });
const toasts = builtByLibrary({ name: 'dom:layout::toasts', semanticFamily: 'shown' as const, form: 'journal' as const, mark: () => 0, since: () => [] });
const summary = builtByLibrary({
  name: 'dom:checkout::summary',
  semanticFamily: 'state' as const,
  form: 'state' as const,
  readsPresent: true as const,
  screen: { projection: {} },
  mark: () => null,
  since: () => [],
});

describe('a call an external API received: .requested', () => {
  it('hands a callback the calls the operation received, then the named object', async () => {
    const request = recordedRequest({ url: '/orders', method: 'POST', bodyText: '{"sku":"mug","giftWrap":true}' });
    const { Then, play } = then(deltasBySystem({ [PLACE_ORDER]: [[request]] }));
    const seen: unknown[] = [];
    Then.Fact('orders received a gift-wrapped {sku:string}').requested(placeOrder().operation, within('2s'), (received: Rows, named: unknown) => {
      seen.push([received, named]);
      received.should.haveCount(1);
    });

    await play('orders received a gift-wrapped "mug"');
    expect(seen).toEqual([[[{ params: {}, query: {}, body: { sku: 'mug', giftWrap: true }, request }], { sku: 'mug' }]]);
  });

  // The interaction may be the behaviour itself: a cache that spares the call, a search sent as typed.
  it('accepts a query, checked by a callback', async () => {
    const { Then, play } = then(deltasBySystem({ 'catalog:findProduct': [[{ url: '/products/mug' }]] }));
    const seen: unknown[] = [];
    Then.Fact('the catalog is queried').requested(findProduct, (received: Rows) => {
      seen.push(received);
      received.should.haveCount(1);
    });

    await play('the catalog is queried');
    expect(seen).toEqual([[{ url: '/products/mug' }]]);
  });

  it('records the operation as what the phrase measures', () => {
    const effects = deltasBySystem({});
    const { Then } = then(effects);
    Then.Fact('orders received an order').requested(placeOrder().operation);

    expect(effects.effects.systemsOf('orders received an order').map((system) => system.name)).toEqual([PLACE_ORDER]);
  });

  it('refuses what the application stored, naming the verb that reads it', () => {
    const { Then } = then(deltasBySystem({}));
    expect(() => Then.Fact('an order is recorded').requested(createdOrders, () => undefined)).toThrow(/\.changedIn\(/);
  });

  it('refuses a mail, which is a message', () => {
    const { Then } = then(deltasBySystem({}));
    expect(() => Then.Fact('a report is mailed').requested(reportMail().operation)).toThrow(/\.sent\(/);
  });

  it('refuses a target that says no family', () => {
    const { Then } = then(deltasBySystem({}));
    expect(() => Then.Fact('orders received an order').requested(placed, () => undefined)).toThrow(/semantic family/);
  });

  it('refuses throughout, which fails at the first round if the call is not there yet', () => {
    const { Then } = then(deltasBySystem({}));
    expect(() => Then.Fact('orders received an order').requested(placeOrder().operation, throughout('3s'), () => undefined)).toThrow(/within/);
  });
});

describe('no call: .notRequested', () => {
  it('passes under immediately() when the operation received nothing', async () => {
    const effects = deltasBySystem({ [PLACE_ORDER]: [[]] });
    const { Then, play } = then(effects);
    Then.Fact('orders received nothing').not.requested(placeOrder().operation, immediately());

    await play('orders received nothing');
    expect(effects.reads(PLACE_ORDER)).toBe(1);
  });

  it('fails when the operation was called', async () => {
    const { Then, play } = then(deltasBySystem({ [PLACE_ORDER]: [[{ url: '/orders/o-7' }]] }));
    Then.Fact('orders received nothing').not.requested(placeOrder().operation, immediately());

    await expect(play('orders received nothing')).rejects.toThrow(/o-7/);
  });

  it('counts only what its filter keeps', async () => {
    const order = recordedRequest({ url: '/orders', method: 'POST', bodyText: '{"sku":"mug"}' });
    const { Then, play } = then(deltasBySystem({ [PLACE_ORDER]: [[order]] }));
    Then.Fact('orders received no order for {sku:string}').not.requested(
      placeOrder().operation,
      throughout(20, 5),
      (calls: { body: { sku: string } }[], { sku }: { sku: string }) => calls.filter((call) => call.body.sku === sku),
    );

    await play('orders received no order for "pen"');
    await expect(play('orders received no order for "mug"')).rejects.toThrow(/mug/);
  });

  it('refuses an absence without a budget', () => {
    const { Then } = then(deltasBySystem({}));
    expect(() => Then.Fact('orders received nothing').not.requested(placeOrder().operation)).toThrow(/immediately\(\)[\s\S]*throughout/);
  });

  it('refuses a mail, naming the verb of a message', () => {
    const { Then } = then(deltasBySystem({}));
    expect(() => Then.Fact('no report is mailed').not.requested(reportMail().operation, immediately())).toThrow(/\.not\.sent\(/);
  });

  // `together('the outside world', inventory, mailbox)`: one verb would say one family; the fact is one check per family.
  it('refuses a composite whose parts are of different families, asking one check per family', () => {
    const outside = builtByLibrary({ name: 'the outside world', form: 'journal' as const, mark: () => 0, since: () => [], leaves: [placeOrder().operation, reportMail().operation] });
    const { Then } = then(deltasBySystem({}));
    expect(() => Then.Fact('nothing leaves the shop').not.requested(outside, immediately())).toThrow(/one check per family/);
  });
});

describe('a message sent: .sent / .notSent', () => {
  it('hands a callback the messages published on a topic, then the named object', async () => {
    const published = [{ type: 'OrderPlaced', orderId: 'o-1' }];
    const { Then, play } = then(deltasBySystem({ 'bus:orders.topic': [published] }));
    const seen: unknown[] = [];
    Then.Fact('the order {orderId:string} is announced').sent(ordersTopic, within('2s'), (messages: Rows, named: unknown) => {
      seen.push([messages, named]);
      messages.should.haveCount(1);
    });

    await play('the order "o-1" is announced');
    expect(seen).toEqual([[published, { orderId: 'o-1' }]]);
  });

  it('hands a callback the calls a mail received, as a call to an external API', async () => {
    const mail = recordedRequest({ url: '/mail', method: 'POST', bodyText: '{"to":"ops@shop.test"}' });
    const { Then, play } = then(deltasBySystem({ 'mail:outbox:report': [[mail]] }));
    const { operation } = reportMail();
    Then.Fact('a report is mailed to {to:string}').sent(operation, (mails: Rows, { to }: Record<string, unknown>) => mails.should.contain({ body: { to } }));

    await expect(play('a report is mailed to "ops@shop.test"')).resolves.toBeUndefined();
    await expect(play('a report is mailed to "dev@shop.test"')).rejects.toThrow(/body\.to/);
  });

  it('refuses a command of an external API, naming the verb of a call', () => {
    const { Then } = then(deltasBySystem({}));
    expect(() => Then.Fact('an order is sent').sent(placeOrder().operation)).toThrow(/\.requested\(/);
  });

  it('passes .notSent while nothing is published during the window, and fails when a message arrives', async () => {
    const quiet = deltasBySystem({ 'bus:orders.topic': [[]] });
    const first = then(quiet);
    first.Then.Fact('nothing is announced').not.sent(ordersTopic, throughout(20, 5));
    await first.play('nothing is announced');

    const second = then(deltasBySystem({ 'bus:orders.topic': [[], [{ type: 'OrderCancelled' }]] }));
    second.Then.Fact('nothing is announced').not.sent(ordersTopic, throughout(1_000, 5));
    await expect(second.play('nothing is announced')).rejects.toThrow(/OrderCancelled/);
  });

  it('refuses .not.sent on what the application stored', () => {
    const { Then } = then(deltasBySystem({}));
    expect(() => Then.Fact('no order is recorded').not.sent(createdOrders, immediately())).toThrow(/\.not\.changedIn\(/);
  });
});

describe('what appeared during the When: .appears / .not.appears', () => {
  it('hands a callback what the page journal caught, even gone since', async () => {
    const caught = [{ status: 'success', text: 'Saved' }];
    const { Then, play } = then(deltasBySystem({ 'dom:layout::toasts': [caught] }));
    const seen: unknown[] = [];
    Then.Fact('a toast reads {text:string}').appears(toasts, within('2s'), (shown: Rows, named: unknown) => {
      seen.push([shown, named]);
      shown.should.haveCount(1);
    });

    await play('a toast reads "Saved"');
    expect(seen).toEqual([[caught, { text: 'Saved' }]]);
  });

  it('reads what the page shows now as a state, not as what appeared', async () => {
    const { Then, play } = then(deltasBySystem({}));
    const seen: unknown[] = [];
    Then.Fact('the summary shows the total').shown({ ...summary, since: () => [{ total: '12.00' }] }, (rows: Rows) => {
      seen.push(rows);
      rows.should.haveCount(1);
    });

    await play('the summary shows the total');
    expect(seen).toEqual([[{ total: '12.00' }]]);
  });

  it('fails .not.appears when something appears during the window', async () => {
    const { Then, play } = then(deltasBySystem({ 'dom:layout::toasts': [[], [{ status: 'error', text: 'Refused' }]] }));
    Then.Fact('no toast is shown').not.appears(toasts, throughout(1_000, 5));

    await expect(play('no toast is shown')).rejects.toThrow(/Refused/);
  });

  it('refuses .not.appears on a message', () => {
    const { Then } = then(deltasBySystem({}));
    expect(() => Then.Fact('no toast is shown').not.appears(ordersTopic, immediately())).toThrow(/\.not\.sent\(/);
  });
});

/** A declared table: the place, whose facets say what changed in it. */
function ordersTable(withKey = true) {
  const facet = (genre: string) => builtByLibrary({ name: `db:orders.${genre}`, semanticFamily: 'stored' as const, form: 'state' as const, mark: () => 0, since: () => [] });
  const facets = withKey
    ? { created: facet('created'), updated: facet('updated'), removed: facet('removed') }
    : { created: facet('created'), removed: facet('removed') };
  return builtByLibrary({ name: 'db:orders', semanticFamily: 'stored' as const, form: 'state' as const, mark: () => 0, since: () => [], leaves: Object.values(facets), ...facets });
}

// `changedIn(orders.updated)` read "changed in updated": the verb says what changed, the table is the place.
describe('what changed in a table: .createdIn / .updatedIn / .removedFrom', () => {
  it('hands each verb the rows of its kind of change, then the named object', async () => {
    const effects = deltasBySystem({
      'db:orders.created': [[{ id: 'o-2' }]],
      'db:orders.updated': [[{ before: { id: 'o-1', status: 'PAID' }, after: { id: 'o-1', status: 'CANCELLED' } }]],
      'db:orders.removed': [[{ id: 'o-0' }]],
    });
    const { Then, play } = then(effects);
    const seen: unknown[] = [];
    const orders = ordersTable();
    Then.Fact('the order {orderId:string} is replaced')
      .createdIn(orders, (rows: Rows) => {
        seen.push(['created', rows]);
        rows.should.haveCount(1);
      })
      .updatedIn(orders, (rows: Rows, named: unknown) => {
        seen.push(['updated', rows, named]);
        rows.should.haveCount(1);
      })
      .removedFrom(orders, within('2s'), (rows: Rows) => {
        seen.push(['removed', rows]);
        rows.should.haveCount(1);
      });

    await play('the order "o-1" is replaced');
    expect(seen).toEqual(
      expect.arrayContaining([
        ['created', [{ id: 'o-2' }]],
        ['updated', [{ before: { id: 'o-1', status: 'PAID' }, after: { id: 'o-1', status: 'CANCELLED' } }], { orderId: 'o-1' }],
        ['removed', [{ id: 'o-0' }]],
      ]),
    );
  });

  it('records the facet each verb reads, as what the phrase measures', () => {
    const effects = deltasBySystem({});
    const { Then } = then(effects);
    Then.Fact('the order is cancelled').updatedIn(ordersTable(), () => undefined);

    expect(effects.effects.systemsOf('the order is cancelled').map((system) => system.name)).toEqual(['db:orders.updated']);
  });

  it('passes .notCreatedIn when nothing was created, updates allowed', async () => {
    const { Then, play } = then(deltasBySystem({ 'db:orders.created': [[]], 'db:orders.updated': [[{ before: {}, after: {} }]] }));
    Then.Fact('no order is placed').not.createdIn(ordersTable(), immediately());

    await play('no order is placed');
  });

  it('fails .notRemovedFrom when a row was removed during the window', async () => {
    const { Then, play } = then(deltasBySystem({ 'db:orders.removed': [[], [{ id: 'o-9' }]] }));
    Then.Fact('no order is deleted').not.removedFrom(ordersTable(), throughout(1_000, 5));

    await expect(play('no order is deleted')).rejects.toThrow(/o-9/);
  });

  it('refuses an absence without a budget', () => {
    const { Then } = then(deltasBySystem({}));
    expect(() => Then.Fact('no order is changed').not.updatedIn(ordersTable())).toThrow(/immediately\(\)[\s\S]*throughout/);
  });

  it('refuses .updatedIn on a table without a key, whose updates cannot be told', () => {
    const { Then } = then(deltasBySystem({}));
    expect(() => Then.Fact('the log is updated').updatedIn(ordersTable(false), () => undefined)).toThrow(/key/);
  });

  it('refuses a facet: the place is the table', () => {
    const { Then } = then(deltasBySystem({}));
    expect(() => Then.Fact('an order is recorded').createdIn(ordersTable().created, () => undefined)).toThrow(/the table itself/);
  });

  it('refuses a message, naming the verb that reads it', () => {
    const { Then } = then(deltasBySystem({}));
    expect(() => Then.Fact('an order is recorded').createdIn(ordersTopic, () => undefined)).toThrow(/\.sent\(/);
  });
});

// The former writings are refused, each naming the verb of its target's family.
describe('a verb that does not fit the family of its target', () => {
  it('refuses .changedIn on a call, naming .requested', () => {
    const { Then } = then(deltasBySystem({}));
    expect(() => Then.Fact('an order is placed').changedIn(placeOrder().operation, () => undefined)).toThrow(/\.requested\(/);
  });

  it('refuses .not.changedIn on a message, naming .not.sent', () => {
    const { Then } = then(deltasBySystem({}));
    expect(() => Then.Fact('nothing is announced').not.changedIn(ordersTopic, immediately())).toThrow(/\.not\.sent\(/);
  });

  it('refuses .changedIn on a page journal, naming .appears', () => {
    const { Then } = then(deltasBySystem({}));
    expect(() => Then.Fact('a toast appears').changedIn(toasts, () => undefined)).toThrow(/\.appears\(/);
  });

  it('refuses .changedIn on a facet of a table, naming the verb of its kind of change on the table', () => {
    const { Then } = then(deltasBySystem({}));
    expect(() => Then.Fact('an order is recorded').changedIn(createdOrders, () => undefined)).toThrow(/\.createdIn\(/);
  });

  it('refuses .not.changedIn on a facet of a table, naming its negation', () => {
    const { Then } = then(deltasBySystem({}));
    expect(() => Then.Fact('no order is recorded').not.changedIn(createdOrders, immediately())).toThrow(/\.not\.createdIn\(/);
  });

  it('keeps .changedIn and .not.changedIn on a whole table', async () => {
    const { Then, play } = then(deltasBySystem({ 'db:orders': [{ byLeaf: {} }] }));
    Then.Fact('no order is changed').not.changedIn(ordersTable(), immediately());

    await play('no order is changed');
  });

});

describe('a whole system of messages, sent without a callback', () => {
  const orders = builtByLibrary({ name: 'db:orders.orders', form: 'state' as const, semanticFamily: 'message' as const, mark: () => 0, since: () => ({ byLeaf: {} }) });
  const untouched = { byLeaf: { 'db:orders.orders.created': [], 'db:orders.orders.updated': [], 'db:orders.orders.removed': [] } };

  it('fails when none of its rows changed, naming the table', async () => {
    const { Then, play } = then(deltasBySystem({ 'db:orders.orders': [untouched] }));
    Then.Fact('the orders changed').sent(orders);

    await expect(play('the orders changed')).rejects.toThrow('Nothing was sent to "db:orders.orders" during this When.');
  });

  it('fails as well for a state a project measures itself, whose delta holds its rows without parts', async () => {
    const { Then, play } = then(deltasBySystem({ 'db:orders.orders': [{ created: [], updated: [], removed: [] }, { created: [], updated: [], removed: [{ id: 'o-1' }] }] }));
    Then.Fact('the orders changed').sent(orders);

    await expect(play('the orders changed')).rejects.toThrow('Nothing was sent to "db:orders.orders" during this When.');
    await expect(play('the orders changed')).resolves.toBeUndefined();
  });

  it('passes once one of its rows changed', async () => {
    const { Then, play } = then(deltasBySystem({ 'db:orders.orders': [{ byLeaf: { ...untouched.byLeaf, 'db:orders.orders.created': [{ id: 'o-1' }] } }] }));
    Then.Fact('the orders changed').sent(orders);

    await expect(play('the orders changed')).resolves.toBeUndefined();
  });
});

describe('a system read by a .holdsIn, then verified on what was read', () => {
  interface Line {
    readonly sku: string;
    readonly quantity: number;
  }
  interface Lines {
    readonly should: { contain(expected: unknown): void; beEmpty(): void };
    where(expected: unknown): Lines;
  }
  interface Text {
    readonly should: { equal(expected: unknown): void };
  }

  function shop(lines: Line[] = [{ sku: 'desk-lamp', quantity: 1 }]) {
    let reads = 0;
    return builtByLibrary({
      name: 'db:orders',
      form: 'state' as const,
      mark: () => 0,
      since: () => [],
      linesOf: (_orderId: string): Promise<Line[]> => Promise.resolve(lines.slice(0, ++reads >= 3 ? lines.length : 0)),
      allLines: (): Line[] => lines,
      status: (_orderId: string): string => 'REFUNDED',
      reads: () => reads,
    });
  }

  it('hands the check what the reading returned, each part of it bearing should', async () => {
    const db = shop();
    const { Then, play } = then(deltasBySystem({}));
    Then.Fact('the order holds {sku:string}').holdsIn(
      db,
      (orders: typeof db) => orders.allLines(),
      (lines: Lines, { sku }: { sku: string }) => lines.where({ quantity: 1 }).should.contain({ sku }),
    );

    await expect(play('the order holds "desk-lamp"')).resolves.toBeUndefined();
    await expect(play('the order holds "oak-chair"')).rejects.toThrow('should.contain failed on db:orders, .where({ quantity: 1 }).');
  });

  it('gives the reading the system then what the phrase names', async () => {
    const db = shop();
    const { Then, play } = then(deltasBySystem({}));
    const received: unknown[] = [];
    Then.Fact('the order {orderId:string} is refunded').holdsIn(
      db,
      (orders: typeof db, { orderId }: { orderId: string }) => (received.push(orders, orderId), orders.status(orderId)),
      (status: Text) => status.should.equal('REFUNDED'),
    );

    await play('the order "o-2" is refunded');

    expect(received).toEqual([db, 'o-2']);
  });

  it('hands a text by what carries its checks', async () => {
    const db = shop();
    const { Then, play } = then(deltasBySystem({}));
    Then.Fact('the order is cancelled').holdsIn(db, (orders: typeof db) => orders.status('o-2'), (status: Text) => status.should.equal('CANCELLED'));

    await expect(play('the order is cancelled')).rejects.toThrow('should.equal failed on db:orders. Expected "CANCELLED", read "REFUNDED".');
  });

  it('reads the system again at each round of within, until the check passes', async () => {
    const db = shop();
    const { Then, play } = then(deltasBySystem({}));
    Then.Fact('the order ends up with the lamp').holdsIn(
      db,
      within('3s'),
      (orders: typeof db) => orders.linesOf('o-2'),
      (lines: Lines) => lines.should.contain({ sku: 'desk-lamp' }),
    );

    await play('the order ends up with the lamp');

    expect(db.reads()).toBe(3);
  });

  it('fails a check that verifies nothing of what was read', async () => {
    const db = shop();
    const { Then, play } = then(deltasBySystem({}));
    Then.Fact('the order is empty').holdsIn(db, (orders: typeof db) => orders.allLines(), (lines: Line[]) => lines.length === 0);

    await expect(play('the order is empty')).rejects.toThrow('db:orders was observed, and nothing was verified. Call .should on what was read.');
  });

  it('refuses a system given one function, which would read and verify in the same place', () => {
    const { Then } = then(deltasBySystem({}));

    expect(() => Then.Fact('the order is empty').holdsIn(shop(), (orders: { allLines(): unknown }) => orders.allLines())).toThrow(
      "Then.Fact('the order is empty').holdsIn(db:orders, …) takes the reading of the system, then the check of what it read: (db, { id }) => db.ordersOf(id), (read) => read.should.….",
    );
  });

  it('refuses a reading that returns a function, its call forgotten', async () => {
    const db = shop();
    const { Then, play } = then(deltasBySystem({}));
    Then.Fact('the order holds the lamp').holdsIn(db, (orders: typeof db) => orders.allLines, (lines: Lines) => lines.should.contain({ sku: 'desk-lamp' }));

    await expect(play('the order holds the lamp')).rejects.toThrow(
      "Then.Fact('the order holds the lamp').holdsIn(db:orders, …): the reading returned a function instead of what it read. Call it, as (db, { id }) => db.ordersOf(id) does.",
    );
  });

  it('refuses a reading written for more arguments than it receives', () => {
    const { Then } = then(deltasBySystem({}));
    expect(() => Then.Fact('the order holds the lamp').holdsIn(shop(), (_db: unknown, _named: unknown, _more: unknown) => [], () => undefined)).toThrow(
      /holdsIn\('the order holds the lamp', …\): the callback declares 3 arguments, and receives 2/,
    );
  });

  it('refuses a reading on what the library reads itself', () => {
    const { Then } = then(deltasBySystem({}));
    expect(() => Then.Fact('the summary shows the total').holdsIn({ ...section, screen: {} }, (rows: unknown) => rows, () => undefined)).toThrow(
      "Then.Fact('the summary shows the total').holdsIn(dom:checkout::summary, …): the library reads \"dom:checkout::summary\" itself, so its check takes one callback, which receives what was read.",
    );
  });
});

describe('the entries a phrase tells the observation it read', () => {
  it('are those its callback recognised, among what was delivered to it', async () => {
    const delivered = [{ id: 'o-1' }, { id: 'o-2' }];
    const effects = deltasBySystem({ 'db:orders.created': [delivered] });
    const { Then, play } = then(effects);
    Then.Fact('the order {orderId:string} is recorded').createdIn(ordersTable(), (rows: Rows, { orderId }: { orderId: string }) => rows.should.contain({ id: orderId }));

    await play('the order "o-2" is recorded');

    expect(effects.noted).toEqual([{ system: 'db:orders.created', delivered, read: [delivered[1]] }]);
  });

  it('are all of them when its callback stands on the whole of what was delivered', async () => {
    const delivered = [{ id: 'o-1' }, { id: 'o-2' }];
    const effects = deltasBySystem({ 'db:orders.created': [delivered] });
    const { Then, play } = then(effects);
    Then.Fact('two orders are recorded').createdIn(ordersTable(), (rows: Rows) => rows.should.haveCount(2));

    await play('two orders are recorded');

    expect(effects.noted).toEqual([{ system: 'db:orders.created', delivered, read: 'all' }]);
  });

  it('are those of the round that passed, under within', async () => {
    const late = [{ id: 'o-1' }, { id: 'o-2' }];
    const effects = deltasBySystem({ 'db:orders.created': [[], late] });
    const { Then, play } = then(effects);
    Then.Fact('the order is recorded').createdIn(ordersTable(), within('2s'), (rows: Rows) => rows.should.contain({ id: 'o-1' }));

    await play('the order is recorded');

    expect(effects.noted).toEqual([{ system: 'db:orders.created', delivered: late, read: [late[0]] }]);
  });

  it('are those of the last round, under throughout', async () => {
    const [first, last] = [[{ orderId: 'o-1' }], [{ orderId: 'o-1' }, { orderId: 'o-3' }]];
    const effects = deltasBySystem({ 'bus:orders': [first, last] });
    const { Then, play } = then(effects);
    Then.Fact('no mail is sent about the order {orderId:string}').not.changedIn(placed, throughout(20, 5), (sent: { orderId: string }[], { orderId }: { orderId: string }) =>
      sent.filter((mail) => mail.orderId === orderId),
    );

    await play('no mail is sent about the order "o-2"');

    expect(effects.noted.at(-1)).toEqual({ system: 'bus:orders', delivered: last, read: [] });
    expect(effects.noted.filter((note) => note.delivered === first)).toEqual([]);
  });

  // The absence holds for what the filter kept: what it set aside, no phrase verified.
  it('are what the filter of an absence kept', async () => {
    const delivered = [{ orderId: 'o-1' }];
    const effects = deltasBySystem({ 'bus:orders': [delivered] });
    const { Then, play } = then(effects);
    Then.Fact('no mail is sent about the order {orderId:string}').not.changedIn(placed, immediately(), (sent: { orderId: string }[], { orderId }: { orderId: string }) =>
      sent.filter((mail) => mail.orderId === orderId),
    );

    await play('no mail is sent about the order "o-2"');

    expect(effects.noted).toEqual([{ system: 'bus:orders', delivered, read: [] }]);
  });

  it('are all of them for an absence with no filter, which holds for everything', async () => {
    const delivered: unknown[] = [];
    const effects = deltasBySystem({ 'db:orders.updated': [delivered] });
    const { Then, play } = then(effects);
    Then.Fact('no order is changed').not.changedIn(updated, immediately());

    await play('no order is changed');

    expect(effects.noted).toEqual([{ system: 'db:orders.updated', delivered, read: 'all' }]);
  });

  it('refuses a callback on stored data that reads nothing', async () => {
    const effects = deltasBySystem({ 'db:orders.created': [[{ id: 'o-1' }]] });
    const { Then, play } = then(effects);
    Then.Fact('an order is recorded').createdIn(ordersTable(), () => undefined);

    await expect(play('an order is recorded')).rejects.toThrow('db:orders.created was observed, and nothing was verified. Call .should on what was observed.');
    await expect(play('an order is recorded')).rejects.not.toThrow(/remove the callback/);
  });

  it('are none for a message sent, with no callback', async () => {
    const delivered = [{ type: 'OrderPlaced' }];
    const effects = deltasBySystem({ 'bus:orders.topic': [delivered] });
    const { Then, play } = then(effects);
    Then.Fact('an order is announced').sent(ordersTopic, within('2s'));

    await play('an order is announced');

    expect(effects.noted).toEqual([{ system: 'bus:orders.topic', delivered, read: [] }]);
  });

  it('are none for an operation requested, with no callback', async () => {
    const delivered = [recordedRequest({ url: '/orders', method: 'POST', bodyText: '{"sku":"mug"}' })];
    const effects = deltasBySystem({ [PLACE_ORDER]: [delivered] });
    const { Then, play } = then(effects);
    Then.Fact('orders received an order').requested(placeOrder().operation);

    await play('orders received an order');

    expect(effects.noted).toEqual([{ system: PLACE_ORDER, delivered, read: [] }]);
  });

  // The callback is handed calls built from the requests: what it read is said of the requests the observation keeps.
  it('are the requests behind the calls a callback recognised', async () => {
    const [mug, pen] = [recordedRequest({ url: '/orders', method: 'POST', bodyText: '{"sku":"mug"}' }), recordedRequest({ url: '/orders', method: 'POST', bodyText: '{"sku":"pen"}' })];
    const delivered = [mug, pen];
    const effects = deltasBySystem({ [PLACE_ORDER]: [delivered] });
    const { Then, play } = then(effects);
    Then.Fact('orders received a {sku:string}').requested(placeOrder().operation, (calls: Rows, { sku }: { sku: string }) => calls.should.contain({ body: { sku } }));

    await play('orders received a "pen"');

    expect(effects.noted).toEqual([{ system: PLACE_ORDER, delivered, read: [pen] }]);
  });
});
