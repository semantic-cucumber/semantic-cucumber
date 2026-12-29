import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { immediately, Operation, Systems, together, type RecordedRequest } from '@semantic-cucumber/system';
import { useDrivers } from '@semantic-cucumber/system/internal';
import { forgetDrivers, recordedRequest } from '@semantic-cucumber/system/internal';
import { EffectRegistry } from '../../../src/runtime/fact-checks/effects';
import { ScenarioObservation } from '../../../src/runtime/observation/observation';
import { dataOf } from '../../../src/runtime/observed-values/read-only-view';
import { withOperations } from '../../../src/runtime/steps/semantic-operations';
import { stepHarness } from './play-step';

type Check = (...args: any[]) => Chain; // eslint-disable-line @typescript-eslint/no-explicit-any
interface Chain {
  readonly sent: Check;
  readonly requested: Check;
  readonly not: { readonly sent: Check };
}
interface Calls {
  readonly should: { contain(expected: unknown): void; haveCount(expected: number): void };
  readonly [index: number]: unknown;
}
type Parts = Readonly<Record<string, Calls>> & { readonly byLeaf: Readonly<Record<string, Calls>> };

const MAILER = '/mailer/v1/messages';
const received: RecordedRequest[] = [];

function mailOf(kind: string, orderId: string): RecordedRequest {
  return recordedRequest({ url: MAILER, method: 'POST', bodyText: JSON.stringify({ kind, fields: { orderId } }), contentType: 'application/json' } as never);
}

const mailCommand = (kind: string) => Operation.command({ description: `Send a ${kind} mail`, match: { method: 'POST', path: MAILER, body: { matches: [{ kind }] } } });

function systems() {
  useDrivers({ http: { loadBaseline: async () => undefined, stub: async () => undefined, placed: () => undefined, recorded: async () => [...received], everything: async () => [...received] } as never });
  const mailbox = Systems.Mailbox.create({ name: 'outbox', backend: 'mail', operations: { orderConfirmed: mailCommand('order-confirmed'), welcome: mailCommand('welcome') } });
  const inventory = Systems.ExternalApi.create({
    name: 'inventory',
    operations: { reserve: Operation.command({ description: 'Reserve the stock', match: { method: 'POST', path: '/orders/:orderId/reservation' }, query: ['mode'] }) },
  });
  return { mailbox, inventory };
}

/** A phrase registered, the When begun, the requests received during it, then the phrase played. */
async function played(watched: readonly unknown[], during: readonly RecordedRequest[], define: (Fact: (phrase: string) => Chain) => void): Promise<void> {
  const harness = stepHarness();
  const observation = new ScenarioObservation();
  const ops = withOperations(harness.define, { phrases: harness.phrases, effects: { effects: new EffectRegistry(), observation: () => observation } }) as unknown as {
    Fact: (phrase: string) => Chain;
  };
  define(ops.Fact);
  observation.watch(watched as never);
  await observation.enterActionGroup();
  received.push(...during);
  await harness.play('the fact');
}

beforeEach(() => void (received.length = 0));
afterEach(() => forgetDrivers());

describe('a whole system of calls, checked without a callback', () => {
  it('fails when none of its commands was requested, naming the system', async () => {
    const { mailbox, inventory } = systems();

    await expect(played([mailbox, mailbox.orderConfirmed, mailbox.welcome], [], (Fact) => Fact('the fact').sent(mailbox))).rejects.toThrow(
      'Nothing was sent to "mail:outbox" during this When.',
    );
    await expect(played([inventory, inventory.reserve], [], (Fact) => Fact('the fact').requested(inventory))).rejects.toThrow(
      'Nothing was requested of "inventory" during this When.',
    );
  });

  it('passes once one of its commands was requested', async () => {
    const { mailbox } = systems();

    await expect(played([mailbox, mailbox.orderConfirmed, mailbox.welcome], [mailOf('welcome', 'o-2')], (Fact) => Fact('the fact').sent(mailbox))).resolves.toBeUndefined();
  });
});

describe('a whole system of calls, read by its parts', () => {
  const sent = [mailOf('order-confirmed', 'o-1'), mailOf('welcome', 'o-2')];

  it('reads in a part what its command reads alone: the calls, with their request', async () => {
    const { mailbox } = systems();
    const watched = [mailbox, mailbox.orderConfirmed, mailbox.welcome];
    const read: Record<string, unknown> = {};
    await played(watched, sent, (Fact) =>
      Fact('the fact').sent(mailbox.orderConfirmed, (mails: Calls) => {
        read['alone'] = dataOf(mails);
        mails.should.haveCount(1);
      }),
    );
    received.length = 0;
    await played(watched, sent, (Fact) =>
      Fact('the fact').sent(mailbox, (delta: Parts) => {
        read['part'] = dataOf(delta['orderConfirmed']);
        delta['orderConfirmed']!.should.contain({ request: { method: 'POST' }, body: { fields: { orderId: 'o-1' } } });
        delta['welcome']!.should.haveCount(1);
      }),
    );

    expect(read['part']).toEqual(read['alone']);
  });

  it('reads the path and the query of each call of a part of an external API', async () => {
    const { inventory } = systems();
    const reservation = recordedRequest({ url: '/orders/o-9/reservation?mode=fast', method: 'POST', bodyText: '{}', contentType: 'application/json' } as never);

    await expect(
      played([inventory, inventory.reserve], [reservation], (Fact) =>
        Fact('the fact').requested(inventory, (delta: Parts) => delta['reserve']!.should.contain({ params: { orderId: 'o-9' }, query: { mode: 'fast' } })),
      ),
    ).resolves.toBeUndefined();
  });

  it('reads a part the same way by the name of its leaf', async () => {
    const { mailbox } = systems();

    await expect(
      played([mailbox, mailbox.orderConfirmed, mailbox.welcome], sent, (Fact) =>
        Fact('the fact').sent(mailbox, (delta: Parts) => delta.byLeaf['mail:outbox:orderConfirmed']!.should.contain({ request: { method: 'POST' } })),
      ),
    ).resolves.toBeUndefined();
  });

  it('reads the calls of each command gathered by together, and of a whole system gathered in another', async () => {
    const { mailbox, inventory } = systems();
    const reservation = recordedRequest({ url: '/orders/o-9/reservation?mode=fast', method: 'POST', bodyText: '{}', contentType: 'application/json' } as never);
    const mails = together('mails', mailbox.orderConfirmed, mailbox.welcome);
    const partners = together('partners', inventory);
    type Nested = { readonly byLeaf: Readonly<Record<string, Parts>> };

    await expect(
      played([mails, mailbox.orderConfirmed, mailbox.welcome], sent, (Fact) =>
        Fact('the fact').sent(mails, (delta: Parts) => delta.byLeaf['mail:outbox:welcome']!.should.contain({ request: { method: 'POST' } })),
      ),
    ).resolves.toBeUndefined();
    received.length = 0;
    await expect(
      played([partners, inventory, inventory.reserve], [reservation], (Fact) =>
        Fact('the fact').requested(partners, (delta: Nested) => delta.byLeaf['inventory']!['reserve']!.should.contain({ params: { orderId: 'o-9' } })),
      ),
    ).resolves.toBeUndefined();
  });

  it('leaves as requests the calls no command of the system recognises', async () => {
    const { mailbox } = systems();
    let unrecognised: unknown;

    await played([mailbox, mailbox.orderConfirmed, mailbox.welcome], [mailOf('password-reset', 'o-3')], (Fact) =>
      Fact('the fact').sent(mailbox, (delta: Parts) => {
        unrecognised = dataOf(delta.byLeaf['mail:outbox:undeclared']);
        delta.byLeaf['mail:outbox:undeclared']!.should.haveCount(1);
      }),
    );

    expect(unrecognised).toEqual([expect.objectContaining({ url: MAILER, method: 'POST' })]);
  });

  it('shows the requests as they were measured when an absence without a callback fails', async () => {
    const { mailbox } = systems();

    await expect(played([mailbox, mailbox.orderConfirmed, mailbox.welcome], sent, (Fact) => Fact('the fact').not.sent(mailbox, immediately()))).rejects.toThrow(
      `mail:outbox:orderConfirmed: [{"url":"${MAILER}","method":"POST"`,
    );
  });

  it('counts what a filter of an absence keeps of a part', async () => {
    const { mailbox } = systems();
    const watched = [mailbox, mailbox.orderConfirmed, mailbox.welcome];
    const noConfirmation = (Fact: (phrase: string) => Chain) => Fact('the fact').not.sent(mailbox, immediately(), (delta: Parts) => delta['orderConfirmed']);

    await expect(played(watched, [mailOf('welcome', 'o-2')], noConfirmation)).resolves.toBeUndefined();
    received.length = 0;
    await expect(played(watched, sent, noConfirmation)).rejects.toThrow(/Found: 1/);
  });
});
