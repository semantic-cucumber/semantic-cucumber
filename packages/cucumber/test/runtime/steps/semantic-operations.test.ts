import { afterEach, describe, expect, it, vi } from 'vitest';
import { Instant } from '../../../src/vocabulary/time/instant';
import { Messages } from '../../../src/runtime/use-cases/event';
import { forgetEvents, useMessageTransport } from '../../../src/runtime/systems/event-transport';
import { OPERATIONS_BY_KEYWORD, SEMANTIC_OPERATIONS, type SemanticOperation } from '../../../src/vocabulary/steps/convention';
import { Actor } from '../../../src/runtime/actors/actor';
import { ActorProperty } from '../../../src/runtime/actors/actor-property';
import { identityOf } from '../../../src/runtime/actors/actor-identity';
import { UseCase } from '../../../src/runtime/use-cases/use-case';
import type { ActorConstructor } from '../../../src/runtime/actors/actor-registry';
import { actorsOf } from '../../../src/runtime/actors/actor-parameter';
import { authenticationOf } from '../../../src/runtime/actors/authentication';
import { immediately, Operation, Systems, throughout, within, type RecordedRequest } from '@semantic-cucumber/system';
import { Drivers, useDrivers } from '@semantic-cucumber/system/internal';
import { forgetDrivers, isThroughout, isWithin, recordedRequest } from '@semantic-cucumber/system/internal';
import { withKeywordOperations, withOperations, type EffectDependencies } from '../../../src/runtime/steps/semantic-operations';
import { EffectRegistry } from '../../../src/runtime/fact-checks/effects';
import { isAssertMarker, type ExpectedTable } from '../../../src/runtime/fact-checks/row-match';
import { dataTable, stepHarness } from './play-step';
import { builtByLibrary } from '../../built-by-library';

// The hand-made targets of these tests stand for declared systems: whether a real one is held is `unheld-target.test.ts`'s.
vi.mock('../../../src/runtime/systems/unheld-target', () => ({ unheldPartOf: () => undefined }));

type Attached = { readonly table: ExpectedTable; readonly docString: Readonly<Record<string, unknown>> };

/** What a callback reads of a result: its checks, reached by name since the harness is untyped. */
type Checked = { readonly should: Record<string, (...expected: any[]) => void> }; // eslint-disable-line @typescript-eslint/no-explicit-any

type CheckedRows = unknown[] & Checked;

interface Named {
  readonly name: string;
}
const readingItsName = (system: Named): string => system.name;
const isNamed = (name: Checked): void => name.should['match']!(/./);
/** A project's own observable, the smallest system a check reads. */
const observed = (name: string) => builtByLibrary({ name, form: 'state' as const, mark: async () => null, since: async () => [] });

class Customer extends Actor {}
class Member extends Actor {
  override credentials() {
    return { cookies: { auth: 'Member' } };
  }
}

/** The operations, registered through a harness that compiles and plays them as Cucumber does. */
function operations(options: { actors?: Record<string, ActorConstructor<Actor>>; effects?: EffectDependencies } = {}) {
  const harness = stepHarness({ actors: options.actors ?? { customer: Customer } });
  const ops = withOperations(harness.define, {
    phrases: harness.phrases,
    ...(options.effects === undefined ? {} : { effects: options.effects }),
  }) as unknown as Record<SemanticOperation, (...args: any[]) => any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  return { ...harness, ops };
}

/** A world whose actor of the given name is already introduced. */
function worldWith(harness: ReturnType<typeof stepHarness>, name: string, typeName: string): { world: object; actor: Actor } {
  const world = {};
  const type = harness.actorTypes.get(typeName);
  if (type === undefined) throw new Error(`no actor type ${typeName}`);
  return { world, actor: actorsOf(world, harness.actorTypes).create(name, type) };
}

function deltas(...values: unknown[]): EffectDependencies & { reads: () => number } {
  let reads = 0;
  return {
    effects: new EffectRegistry(),
    observation: () => ({ delta: async () => values[Math.min(reads++, values.length - 1)], noteEntriesRead: () => undefined }) as never,
    reads: () => reads,
  };
}

describe('the operations each keyword offers', () => {
  const registration = () => (() => {}) as (...args: never[]) => void;

  it('places every operation under a keyword', () => {
    const offered = new Set<string>(Object.values(OPERATIONS_BY_KEYWORD).flat());
    expect(SEMANTIC_OPERATIONS.filter((operation) => !offered.has(operation))).toEqual([]);
  });

  it('shares no operation between keywords: a Given sets a fact, a Then.Fact checks it', () => {
    const { Given, When, Then } = OPERATIONS_BY_KEYWORD;
    const shared = SEMANTIC_OPERATIONS.filter(
      (operation) => [Given, When, Then].filter((list) => (list as readonly string[]).includes(operation)).length > 1,
    );
    expect(shared).toEqual([]);
  });

  it('attaches to a keyword only its own operations', () => {
    const then = withKeywordOperations('Then', registration()) as unknown as Record<string, unknown>;
    const when = withKeywordOperations('When', registration()) as unknown as Record<string, unknown>;

    expect(typeof then['Fact']).toBe('function');
    expect(then['ActorPerforms']).toBeUndefined();
    expect(typeof when['ActorPerforms']).toBe('function');
    expect(when['State']).toBeUndefined();
  });
});

describe('the Cucumber edge', () => {
  it('registers the phrase as is, then replaces it with its compiled regex', () => {
    const { ops, registered, compile } = operations();
    ops.ActorPerforms('{customer} opens warehouse {warehouseId:word}', () => undefined);

    expect(registered[0]?.args[0]).toBe('{customer} opens warehouse {warehouseId:word}');
    compile();
    expect(registered[0]?.config.pattern).toBeInstanceOf(RegExp);
  });

  it('hands the callback a named object, resolved by type', async () => {
    const { ops, play } = operations();
    let received: Record<string, unknown> | undefined;
    ops.ActorPerforms('{customer} opens warehouse {warehouseId:word} after {delay:int} seconds', (named: Record<string, unknown>) => {
      received = named;
    });

    await play('customer opens warehouse 2001-0023 after 5 seconds');

    expect(received?.['customer']).toBeInstanceOf(Customer);
    expect(received?.['warehouseId']).toBe('2001-0023');
    expect(received?.['delay']).toBe(5);
  });

  it('accepts the step without an attachment (callback style) as with one (promise style)', async () => {
    const { ops, play } = operations();
    const seen: unknown[] = [];
    ops.Fact('the label is {label:string}').holdsIn(
      observed('db:x'),
      (db: Named, { label, docString }: Record<string, unknown>) => {
        seen.push([label, docString]);
        return db.name;
      },
      isNamed,
    );

    await play('the label is "a"');
    await play('the label is "b"', '{ "level": 3 }', {}, 0);

    expect(seen).toEqual([
      ['a', undefined],
      ['b', { level: 3 }],
    ]);
  });

  it('surfaces the callback failure in both styles', async () => {
    const { ops, play } = operations();
    ops.Fact('it fails').holdsIn(observed('db:x'), readingItsName, () => {
      throw new Error('boom');
    });

    await expect(play('it fails')).rejects.toThrow('boom');
    await expect(play('it fails', dataTable([{ a: '1' }]))).rejects.toThrow('boom');
  });

  it('files a DataTable under table and parses a JSON DocString, leaving it raw otherwise', async () => {
    const { ops, play } = operations();
    const seen: unknown[] = [];
    ops.Fact('the {kind:word} rows exist').holdsIn(
      observed('db:x'),
      (db: Named, { kind, table, docString }: Record<string, unknown>) => {
        seen.push({ kind, table, docString });
        return db.name;
      },
      isNamed,
    );
    const table = dataTable([{ id: 'n-1' }]);

    await play('the product rows exist', table);
    await play('the product rows exist', 'SELECT * FROM x');

    expect(seen).toEqual([
      { kind: 'product', table, docString: undefined },
      { kind: 'product', table: undefined, docString: 'SELECT * FROM x' },
    ]);
  });

  it('applies the transformer of a suite type, with the World as this', async () => {
    const { ParameterType } = await import('@cucumber/cucumber-expressions');
    const harness = stepHarness({
      suiteTypes: [new ParameterType('ago', ['\\d+ days ago'], null, function (this: { now: number }, raw: string) {
        return this.now - Number.parseInt(raw, 10);
      }, true, false)],
    });
    const ops = withOperations(harness.define, { phrases: harness.phrases }) as unknown as Record<'Fact', (...a: unknown[]) => { holdsIn(...checked: unknown[]): void }>;
    let whenValue: unknown;
    ops.Fact('it happened {when:ago}').holdsIn(
      observed('db:x'),
      (db: Named, { when }: Record<string, unknown>) => {
        whenValue = when;
        return db.name;
      },
      isNamed,
    );

    await harness.play('it happened 3 days ago', undefined, { now: 10 });

    expect(whenValue).toBe(7);
  });

  // The library's {instant}, taken from the scenario's now, and its {duration}, a length.
  it('gives an {instant} placeholder the instant it names, and a {duration} its length, through the compiled phrase', async () => {
    const harness = stepHarness();
    const ops = withOperations(harness.define, { phrases: harness.phrases }) as unknown as Record<'Fact', (...a: unknown[]) => { holdsIn(...checked: unknown[]): void }>;
    const lengths = stepHarness();
    const lengthOps = withOperations(lengths.define, { phrases: lengths.phrases }) as unknown as Record<'Fact', (...a: unknown[]) => { holdsIn(...checked: unknown[]): void }>;
    let openedAt: unknown;
    let keptFor: unknown;
    ops.Fact('the request was opened {openedAt:instant}').holdsIn(
      observed('db:x'),
      (db: Named, values: Record<string, unknown>) => {
        openedAt = values['openedAt'];
        return db.name;
      },
      isNamed,
    );
    lengthOps.Fact('an address kept for {keptFor:duration}').holdsIn(
      observed('db:x'),
      (db: Named, values: Record<string, unknown>) => {
        keptFor = values['keptFor'];
        return db.name;
      },
      isNamed,
    );

    await harness.play('the request was opened 8 days ago');
    expect(openedAt).toBeInstanceOf(Instant);
    expect(openedAt).toMatchObject({ written: '8 days ago', kind: 'relative' });

    await harness.play('the request was opened just now');
    expect(openedAt).toMatchObject({ written: 'just now', kind: 'now' });

    await lengths.play('an address kept for an hour');
    expect(keptFor).toEqual({ milliseconds: 3_600_000 });
  });

  it('refuses placeholders without a type at compile time, in a single error', () => {
    const { ops, compile } = operations();
    ops.ActorPerforms('{customer} opens warehouse {warehouseId}', () => undefined);
    ops.Fact('the order {orderId} exists').holdsIn(observed('db:x'), readingItsName, isNamed);

    expect(() => compile()).toThrow(/2 placeholders name a type that does not exist[\s\S]*\{warehouseId\}[\s\S]*\{orderId\}/);
  });

  it('refuses a malformed phrase at registration', () => {
    expect(() => operations().ops.Fact('{int} of {int}')).toThrow(/two placeholders are named "int"/);
  });

  it('refuses a regular expression', () => {
    const { ops, registered } = operations();

    expect(() => ops.ActorPerforms(/^a customer calls (\S+)$/, () => {})).toThrow(/ActorPerforms does not accept a regular expression/);
    expect(registered).toHaveLength(0);
  });

  it('keeps the operations out of enumeration', () => {
    expect(Object.keys(operations().ops)).not.toContain('ActorPerforms');
  });
});

describe('the actors of the phrase', () => {
  it('resolves {who:actor} to any declared actor', async () => {
    const { ops, play } = operations({ actors: { customer: Customer, member: Member } });
    let resolvedActor: unknown;
    ops.ActorPerforms('{who:actor} leaves', ({ who }: Record<string, unknown>) => {
      resolvedActor = who;
    });

    await play('member leaves');

    expect(resolvedActor).toBeInstanceOf(Member);
  });

  it('resolves an actor introduced by name, and refuses one of another type', async () => {
    const harness = operations({ actors: { customer: Customer, member: Member } });
    harness.ops.ActorPerforms('{inviter:customer} invites', () => undefined);
    const { world } = worldWith(harness, 'Carol', 'member');

    await expect(harness.play('Carol invites', undefined, world)).rejects.toThrow(/"Carol" is introduced as member, and this placeholder expects customer/);
  });

  it('refuses an ActorPerforms without an actor in the phrase: there is no default actor anymore', () => {
    const { ops, compile } = operations();
    ops.ActorPerforms('the user visits the page {path:word}', () => undefined);

    expect(() => compile()).toThrow(/names no actor, and the operation acts on one/);
  });

  it('requires a single actor where the operation acts on it', () => {
    const secondArgument = { ActorHasRoles: ['support'], ActorHasAccessToScope: 'the head office', ActorHasInvalidCredentials: 'a label' };
    for (const [operation, second] of Object.entries(secondArgument)) {
      const { ops, compile } = operations({ actors: { customer: Customer, member: Member } });
      ops[operation as SemanticOperation]('{a:customer} and {b:member} are here', second, () => {});
      expect(() => compile()).toThrow(/names 2 actors, and the operation acts on one/);
    }
  });

  it('ActorIs introduces the actor from {actorName} and {actorType}', async () => {
    const { ops, play } = operations();
    const alice = new Actor('Alice', 'customer');
    let received: Record<string, unknown> | undefined;
    ops.ActorIs('{actorName} is a {actorType}', (named: Record<string, unknown>) => {
      received = named;
      return alice;
    });

    await expect(play('Alice is a customer')).resolves.toBe(alice);
    expect(received?.['actorName']).toBe('Alice');
    expect((received?.['actorType'] as { name: string }).name).toBe('customer');
  });

  it('requires the callback that presents an actor to return it, promise included', async () => {
    const { ops, play } = operations();
    ops.ActorIs('{actorName} is a {actorType}', async () => undefined);

    await expect(play('Alice is a customer')).rejects.toThrow(/Given\.Actor received no actor/);
  });
});

describe('roles, scope and facts', () => {
  it('removes the role list before registering', () => {
    const { ops, registered } = operations();
    ops.ActorHasRoles('the {customer} email is unconfirmed', ['emailUnconfirmed'], () => {});

    expect(registered[0]?.args).toHaveLength(2);
    expect(registered[0]?.args[0]).toBe('the {customer} email is unconfirmed');
  });

  it('refuses a role list that is not literal', () => {
    expect(() =>
      operations().ops.ActorHasRoles('the {customer} email is unconfirmed', () => ['emailUnconfirmed'], () => {}),
    ).toThrow(/must be an array of strings/);
  });

  it('ActorHasRoles without a callback applies the roles to the actor of the phrase', async () => {
    const harness = operations();
    harness.ops.ActorHasRoles('the {customer} acts as a customer', ['customer']);
    const { world, actor } = worldWith(harness, 'Alice', 'customer');

    await harness.play('the Alice acts as a customer', undefined, world);

    expect(identityOf(actor).roles).toEqual(['customer']);
  });

  it('ActorHasRoles without a callback awaits an overridden async assignRoles', async () => {
    class Async extends Actor {
      applied?: readonly string[];
      override async assignRoles(roles: readonly string[]): Promise<void> {
        await Promise.resolve();
        this.applied = roles;
      }
    }
    const harness = operations({ actors: { merchandiser: Async } });
    harness.ops.ActorHasRoles('the {merchandiser} acts as buyer', ['buyer']);
    const { world, actor } = worldWith(harness, 'Zoe', 'merchandiser');

    await harness.play('the Zoe acts as buyer', undefined, world);

    expect((actor as Async).applied).toEqual(['buyer']);
  });

  it('ActorHasAccessToScope keeps its callback, with a literal scope or a placeholder', async () => {
    const { ops, play } = operations();
    const seen: unknown[] = [];
    ops.ActorHasAccessToScope('the {customer} reaches the head office', 'the head office', () => seen.push('literal'));
    ops.ActorHasAccessToScope('the {customer} may act in {country:scope}', ({ country }: Record<string, unknown>) => seen.push(country));

    await play('the customer reaches the head office', undefined, {}, 0);
    await play('the customer may act in "ES"', undefined, {}, 1);

    expect(seen).toEqual(['literal', 'ES']);
  });

  it('ResourceInScope needs no actor, and takes its scope label out of what Cucumber receives', async () => {
    const { ops, registered, play } = operations();
    let played = false;
    ops.ResourceInScope('the order {order:resource} belongs to another', 'another-customer').applyIn(builtByLibrary({ name: 'orders' }), () => {
      played = true;
    });

    await play('the order "s-1" belongs to another');

    expect(registered[0]?.args).toHaveLength(2);
    expect(played).toBe(true);
  });

  it('ActorProperty calls the fact establish with the actor of the phrase', async () => {
    const { ops, play } = operations();
    const seen: unknown[] = [];
    ops.ActorProperty('the {customer} has not completed', { name: 'inscription non terminée', establish: (a: unknown) => seen.push(a) });

    await play('the customer has not completed');

    expect(seen[0]).toBeInstanceOf(Customer);
  });

  it('hands establish the values of the phrase, in place as in a property declared apart', async () => {
    const { ops, play } = operations();
    const seen: unknown[] = [];
    const establish = (_actor: unknown, { language }: { language: string }) => seen.push(language);
    ops.ActorProperty('the {customer} reads in {language:string}', { name: 'language', establish });
    ops.ActorProperty('the {customer} writes in {language:string}', new ActorProperty('language', { establish }));

    await play('the customer reads in "French"', undefined, {}, 0);
    await play('the customer writes in "German"', undefined, {}, 1);

    expect(seen).toEqual(['French', 'German']);
  });

  it('lets establish read the DataTable of its step', async () => {
    const { ops, play } = operations();
    const seen: unknown[] = [];
    ops.ActorProperty('the {customer} holds:', { name: 'holds', establish: (_actor: unknown, { table }: { table: ExpectedTable }) => seen.push(table.hashes()) });

    await play('the customer holds:', dataTable([{ sku: 'A-1' }]));

    expect(seen).toEqual([[{ sku: 'A-1' }]]);
  });

  it('refuses, for the property of an actor, a 2nd argument that is not a fact', () => {
    expect(() => operations().ops.ActorProperty('the {customer} x', () => {})).toThrow(/Given\.ActorHasProperty is a fact/s);
  });
});

describe('authentication', () => {
  it('keeps the reason on the actor once its credentials are damaged', async () => {
    const harness = operations({ actors: { member: Member } });
    const damaged: unknown[] = [];
    harness.ops.ActorHasInvalidCredentials('the {member} session has expired', 'expired session', ({ member }: Record<string, unknown>) =>
      damaged.push(member),
    );
    const { world, actor } = worldWith(harness, 'Max', 'member');

    await harness.play('the Max session has expired', undefined, world);

    expect(damaged).toEqual([actor]);
    expect((await authenticationOf(actor).present()).invalid).toBe('expired session');
  });

  it('requires the reason and the callback of ActorHasInvalidCredentials', () => {
    expect(() => operations().ops.ActorHasInvalidCredentials('{customer} credentials are invalid', () => {})).toThrow(
      /takes the reason for the rejection, then a callback/,
    );
  });

  it('refuses a computed reason', () => {
    expect(() => operations().ops.ActorHasInvalidCredentials('{customer} is invalid', () => 'x', () => {})).toThrow(
      /ActorHasInvalidCredentials.*must be a string —/s,
    );
  });

  it('refuses a callback on ActorSignedOut', () => {
    expect(() => operations().ops.ActorSignedOut('the {customer} is signed out', () => {})).toThrow(/ActorSignedOut does not take a callback/);
  });

  it('ActorSignedOut stops presenting the actor credentials', async () => {
    const harness = operations({ actors: { member: Member } });
    harness.ops.ActorSignedOut('the {member} is signed out');
    const { world, actor } = worldWith(harness, 'Max', 'member');

    await harness.play('the Max is signed out', undefined, world);

    expect(await authenticationOf(actor).present()).toEqual({ credentials: {}, authenticated: false });
  });
});

describe('Then.HttpStatus', () => {
  const cancelOrder = UseCase.define({ description: 'Cancel the order', exec: () => ({ status: 403, statusCode: 403 }) });

  const cancelled = async (harness: ReturnType<typeof operations>): Promise<object> => {
    const { world, actor } = worldWith(harness, 'Alice', 'customer');
    await actor.performs(cancelOrder);
    return world;
  };

  it('without a callback, passes when the status of the last use case played matches and throws otherwise', async () => {
    const harness = operations();
    harness.ops.HttpStatus('{customer} receives {status:int}');
    const world = await cancelled(harness);

    await expect(harness.play('Alice receives 403', undefined, world)).resolves.toBeUndefined();
    await expect(harness.play('Alice receives 200', undefined, world)).rejects.toThrow(/Expected HTTP status 200, got 403/);
  });

  it('is refused with a callback, the whole result being read by Then.Result with the use cases it fits', () => {
    const { ops } = operations();

    expect(() => ops.HttpStatus('{customer} receives {status:int}', () => undefined)).toThrow(
      "Step.HttpStatus('{customer} receives {status:int}') checks the status alone. To read the whole result, write " +
        "Then.Result('{customer} receives {status:int}').of(useCase, (result, { … }) => …).",
    );
  });

  it('is refused when its phrase writes no status to compare, a number written in full included', () => {
    for (const phrase of ['{customer} is refused', '{customer} receives 403', 'the call is refused']) {
      const { ops, compile } = operations();
      ops.HttpStatus(phrase);

      expect(() => compile()).toThrow(`Step.HttpStatus('${phrase}') names no status to compare.`);
    }
  });

  it('reads, when its phrase names no actor, the status of the last use case a When played', async () => {
    const harness = operations();
    harness.ops.HttpStatus('the response status is {status:int}');
    const world = await cancelled(harness);

    await expect(harness.play('the response status is 403', undefined, world)).resolves.toBeUndefined();
    await expect(harness.play('the response status is 200', undefined, world)).rejects.toThrow(/Expected HTTP status 200, got 403/);
  });

  it('says that no use case was played when the actor played none', async () => {
    const harness = operations();
    harness.ops.HttpStatus('{customer} receives {status:int}');
    const { world } = worldWith(harness, 'Alice', 'customer');

    await expect(harness.play('Alice receives 403', undefined, world)).rejects.toThrow('"Alice" played no use case in this scenario.');
  });
});

describe('Then.Result', () => {
  const placeOrder = UseCase.define({ description: 'Place an order', exec: (_actor, { sku }: { sku: string }) => ({ status: 201, body: { id: `o-${sku}`, sku } }) });
  const listOrders = UseCase.define({ description: 'List the orders', exec: () => ({ status: 200, body: [{ id: 'o-1' }, { id: 'o-2' }] }) });
  const readReference = UseCase.define({ description: 'Read the reference', exec: () => 'o-1001' });

  const withAlice = () => {
    const harness = operations();
    const { world, actor } = worldWith(harness, 'Alice', 'customer');
    return { ops: harness.ops, play: harness.play, world, alice: actor };
  };

  it('hands the callback the result of the use case named by .of, then the named object, each part of the result carrying should', async () => {
    const { ops, play, world, alice } = withAlice();
    ops.Result('{customer} is answered the order {id:string}').of(placeOrder, (result: { body: Checked }, { id }: Record<string, unknown>) => result.body.should['match']!({ id }));
    await alice.performs(placeOrder, { sku: 'mug' });

    await expect(play('Alice is answered the order "o-mug"', undefined, world)).resolves.toBeUndefined();
    await expect(play('Alice is answered the order "o-lamp"', undefined, world)).rejects.toThrow(
      'should.match failed on the result of "Place an order", .body. It differs on — id: expected "o-lamp" ≠ observed "o-mug".',
    );
  });

  it('reads the result of the last time the use case was played', async () => {
    const { ops, play, world, alice } = withAlice();
    ops.Result('{customer} is answered the order {id:string}').of(placeOrder, (result: { body: Checked }, { id }: Record<string, unknown>) => result.body.should['match']!({ id }));
    await alice.performs(placeOrder, { sku: 'mug' });
    await alice.performs(placeOrder, { sku: 'lamp' });

    await expect(play('Alice is answered the order "o-lamp"', undefined, world)).resolves.toBeUndefined();
  });

  it('reads, of several use cases named, the result of the one played last', async () => {
    const { ops, play, world, alice } = withAlice();
    ops.Result('{customer} is answered {status:int}').of([placeOrder, listOrders], (result: Checked, { status }: Record<string, unknown>) => result.should['match']!({ status }));
    await alice.performs(listOrders);
    await alice.performs(placeOrder, { sku: 'mug' });

    await expect(play('Alice is answered 201', undefined, world)).resolves.toBeUndefined();
    await expect(play('Alice is answered 200', undefined, world)).rejects.toThrow('should.match failed on the result of "Place an order".');
  });

  it('fails when the actor played none of the use cases named, and says which ones it played', async () => {
    const { ops, play, world, alice } = withAlice();
    ops.Result('{customer} is shown the orders').of([listOrders, readReference], () => undefined);

    await expect(play('Alice is shown the orders', undefined, world)).rejects.toThrow('"Alice" played no use case in this scenario.');
    await alice.performs(placeOrder, { sku: 'mug' });
    await expect(play('Alice is shown the orders', undefined, world)).rejects.toThrow(
      '"Alice" did not perform "List the orders" nor "Read the reference" in this scenario, and performed "Place an order".',
    );
  });

  it('hands a result that is no object nor list by what carries its checks', async () => {
    const { ops, play, world, alice } = withAlice();
    ops.Result('{customer} is given the reference {reference:string}').of(readReference, (result: Checked, { reference }: Record<string, unknown>) => result.should['equal']!(reference));
    ops.Result('{customer} is given a reference of the shop').of(readReference, (result: Checked) => result.should['match']!(/^o-\d+$/));
    ops.Result('{customer} is given a long reference').of(readReference, (result: Checked) => result.should['satisfy']!((reference: string) => void expect(reference).toHaveLength(6)));
    await alice.performs(readReference);

    await expect(play('Alice is given the reference "o-1001"', undefined, world, 0)).resolves.toBeUndefined();
    await expect(play('Alice is given a reference of the shop', undefined, world, 1)).resolves.toBeUndefined();
    await expect(play('Alice is given a long reference', undefined, world, 2)).resolves.toBeUndefined();
    await expect(play('Alice is given the reference "o-1"', undefined, world, 0)).rejects.toThrow('should.equal failed on the result of "Read the reference". Expected "o-1", read "o-1001".');
  });

  it('is refused with a callback of its own, the result being read by .of', () => {
    const { ops } = operations();

    expect(() => ops.Result('{customer} is shown the orders', () => undefined)).toThrow(
      "Step.Result('{customer} is shown the orders') reads the result of a use case, named by .of: " +
        "Step.Result('{customer} is shown the orders').of(listOrders, (result, { … }) => result.body.should.haveCount(2)).",
    );
  });

  it('is refused when no .of names a use case, or when two do', () => {
    const none = operations();
    none.ops.Result('{customer} is shown the orders');
    expect(() => none.compile()).toThrow("Step.Result('{customer} is shown the orders') names no use case. Chain .of(useCase, (result, { … }) => …).");

    const chain = operations().ops.Result('{customer} is shown the orders');
    chain.of(listOrders, () => undefined);
    expect(() => chain.of(placeOrder, () => undefined)).toThrow(
      "Step.Result('{customer} is shown the orders') names its use cases twice. One .of takes them all: .of([listOrders, readDraftOrders], …).",
    );
  });

  it('loads with the empty list a definition just generated holds, and fails when played until a use case is named', async () => {
    const { ops, play, world, alice } = withAlice();
    ops.Result('{customer} is shown the orders').of([], () => undefined);
    await alice.performs(listOrders);

    await expect(play('Alice is shown the orders', undefined, world)).rejects.toThrow(
      "Step.Result('{customer} is shown the orders').of([], …) names no use case yet. Name in the list the use case whose result it reads.",
    );
  });

  it('reads no result of an earlier use case when the last one the actor played ended without one', async () => {
    const failing = UseCase.define({
      description: 'Cancel the order',
      exec: () => {
        throw new Error('refused');
      },
    });
    const harness = operations();
    harness.ops.HttpStatus('{customer} receives {status:int}');
    const { world, actor } = worldWith(harness, 'Alice', 'customer');
    await actor.performs(listOrders);
    await actor.performs(failing).catch(() => undefined);

    await expect(harness.play('Alice receives 200', undefined, world)).rejects.toThrow('"Alice" performed "Cancel the order", which ended without a result.');
  });

  it('checks the fields of a result that is an instance of a class as those of an object, and refuses on a value the checks of a list', async () => {
    class Receipt {
      constructor(readonly id: string, readonly total: number) {}
    }
    const readReceipt = UseCase.define({ description: 'Read the receipt', exec: () => new Receipt('r-1', 30) });
    const { ops, play, world, alice } = withAlice();
    ops.Result('{customer} is given the receipt {id:string}').of(readReceipt, (result: Checked, { id }: Record<string, unknown>) => result.should['match']!({ id }));
    ops.Result('{customer} is given the whole receipt {id:string}').of(readReceipt, (result: Checked, { id }: Record<string, unknown>) => result.should['equal']!({ id, total: 30 }));
    ops.Result('{customer} is given a list of references').of(readReference, (result: Checked) => result.should['haveCount']!(1));
    await alice.performs(readReceipt);
    await alice.performs(readReference);

    await expect(play('Alice is given the receipt "r-1"', undefined, world, 0)).resolves.toBeUndefined();
    await expect(play('Alice is given the receipt "r-2"', undefined, world, 0)).rejects.toThrow('It differs on — id: expected "r-2" ≠ observed "r-1".');
    await expect(play('Alice is given the whole receipt "r-1"', undefined, world, 1)).resolves.toBeUndefined();
    await expect(play('Alice is given a list of references', undefined, world, 2)).rejects.toThrow(
      'should.haveCount failed on the result of "Read the reference". A value that is no object nor list was read there, and haveCount verifies a list.',
    );
  });

  it('is refused when its phrase names two actors, the library not telling whose result it reads', () => {
    const { ops, compile } = operations();
    ops.Result('{customer} is shown the orders of {owner:customer}').of(listOrders, () => undefined);

    expect(() => compile()).toThrow(
      "Step.Result('{customer} is shown the orders of {owner:customer}', …) names 2 actors, and the library reads the result of one: it cannot tell whose.",
    );
  });

  it('is refused when what .of names is no use case', () => {
    const { ops } = operations();

    expect(() => ops.Result('{customer} is shown the orders').of({ name: 'orders' }, () => undefined)).toThrow(
      "Step.Result('{customer} is shown the orders').of(…) expects a use case, or a list of use cases, then a callback: .of(listOrders, (result, { … }) => …).",
    );
  });
});

describe('Then.Result, the act it reads', () => {
  const placeOrder = UseCase.define({ description: 'Place an order', exec: (_actor, { sku }: { sku: string }) => ({ status: 201, body: { id: `o-${sku}`, sku } }) });
  const listOrders = UseCase.define({ description: 'List the orders', exec: () => ({ status: 200, body: [{ id: 'o-1' }, { id: 'o-2' }] }) });

  const withAliceAndBob = () => {
    const harness = operations();
    const { world, actor: alice } = worldWith(harness, 'Alice', 'customer');
    const type = harness.actorTypes.get('customer');
    if (type === undefined) throw new Error('no actor type customer');
    const bob = actorsOf(world, harness.actorTypes).create('Bob', type);
    return { ops: harness.ops, play: harness.play, world, alice, bob };
  };

  it('reads, when the phrase names no actor, the last time any actor played the use case .of names', async () => {
    const { ops, play, world, alice, bob } = withAliceAndBob();
    ops.Result('the order {id:string} is answered').of(placeOrder, (result: { body: Checked }, { id }: Record<string, unknown>) => result.body.should['match']!({ id }));
    await alice.performs(placeOrder, { sku: 'mug' });
    await bob.performs(placeOrder, { sku: 'lamp' });
    await alice.performs(listOrders);

    await expect(play('the order "o-lamp" is answered', undefined, world)).resolves.toBeUndefined();
    await expect(play('the order "o-mug" is answered', undefined, world)).rejects.toThrow('should.match failed on the result of "Place an order", .body.');
  });

  it('reads, when the phrase names no actor, the act played last even by the actor presented first', async () => {
    const { ops, play, world, alice, bob } = withAliceAndBob();
    ops.Result('the order {id:string} is answered').of(placeOrder, (result: { body: Checked }, { id }: Record<string, unknown>) => result.body.should['match']!({ id }));
    await bob.performs(placeOrder, { sku: 'lamp' });
    await alice.performs(placeOrder, { sku: 'mug' });

    await expect(play('the order "o-mug" is answered', undefined, world)).resolves.toBeUndefined();
  });

  it('still reads, when the phrase names an actor, what that actor played alone', async () => {
    const { ops, play, world, alice, bob } = withAliceAndBob();
    ops.Result('{customer} is answered the order {id:string}').of(placeOrder, (result: { body: Checked }, { id }: Record<string, unknown>) => result.body.should['match']!({ id }));
    await alice.performs(placeOrder, { sku: 'mug' });
    await bob.performs(placeOrder, { sku: 'lamp' });

    await expect(play('Alice is answered the order "o-mug"', undefined, world)).resolves.toBeUndefined();
  });

  it('says, when the phrase names no actor, that nobody performed the use case and what was performed', async () => {
    const { ops, play, world, bob } = withAliceAndBob();
    ops.Result('the order {id:string} is answered').of(placeOrder, () => undefined);

    await expect(play('the order "o-mug" is answered', undefined, world)).rejects.toThrow('No use case was played in this scenario.');
    await bob.performs(listOrders);
    await expect(play('the order "o-mug" is answered', undefined, world)).rejects.toThrow(
      'Nobody performed "Place an order" in this scenario, and "List the orders" was performed.',
    );
  });

  it('reads, for a status whose phrase names no actor, the last use case played by anyone', async () => {
    const { ops, play, world, alice, bob } = withAliceAndBob();
    ops.HttpStatus('the response status is {status:int}');
    await alice.performs(placeOrder, { sku: 'mug' });
    await bob.performs(listOrders);

    await expect(play('the response status is 200', undefined, world)).resolves.toBeUndefined();
    await expect(play('the response status is 201', undefined, world)).rejects.toThrow('Expected HTTP status 201, got 200 (the result of "List the orders", played by "Bob").');
  });
});

describe('ways of doing', () => {
  it('gives every way the same named object', async () => {
    const harness = stepHarness({ actors: { customer: Customer } });
    const seen: unknown[] = [];
    const selection = { current: () => 'by keyboard', markPlayed: () => undefined };
    const ops = withOperations(harness.define, {
      phrases: harness.phrases,
      ways: { selection: selection as never, install: () => undefined, declared: () => true },
    }) as unknown as Record<'ActorPerforms', (...a: unknown[]) => { via: (label: string, way: unknown) => unknown }>;

    ops.ActorPerforms('{customer} saves {name:word}', 'by mouse', ({ name }: Record<string, unknown>) => seen.push(['mouse', name])).via(
      'by keyboard',
      ({ name }: Record<string, unknown>) => seen.push(['keyboard', name]),
    );

    await harness.play('customer saves draft');

    expect(seen).toEqual([['keyboard', 'draft']]);
  });
});

describe('Then.State', () => {
  const outbox = observed('mail:outbox');

  it('removes the system before handing over to Cucumber', () => {
    const { ops, registered } = operations();
    ops.Fact('the outbox is empty').holdsIn(outbox, readingItsName, isNamed);

    expect(registered[0]?.args[0]).toBe('the outbox is empty');
    expect(registered[0]?.args).not.toContain(outbox);
  });

  it('hands its system, then what the Gherkin says, without a delta', async () => {
    const { ops, play } = operations();
    const receivedArguments: unknown[][] = [];
    ops.Fact('no mail was sent to {address:string}').holdsIn(
      outbox,
      (...args: unknown[]) => {
        receivedArguments.push(args);
        return outbox.name;
      },
      isNamed,
    );

    await play('no mail was sent to "marie@exemple.fr"');

    expect(receivedArguments).toEqual([[outbox, { address: 'marie@exemple.fr' }]]);
  });

  it('refuses a system of messages, a message being sent rather than held', () => {
    const inbox = builtByLibrary({ name: 'mail:inbox', semanticFamily: 'message' as const, form: 'journal' as const, mark: () => 0, since: () => [] });

    expect(() => operations().ops.Fact('no mail was sent').holdsIn(inbox, readingItsName, isNamed)).toThrowError(
      "Step.Fact('no mail was sent').holdsIn(…) does not read messages, and \"mail:inbox\" holds nothing but what was sent. Read it with .sent(…) on a mailbox, a topic or a push message, or with .not.sent(…, immediately()) when nothing was to be sent.",
    );
  });

  // Built by the library and not by hand: the family a view states is what the refusal reads.
  it.each([
    ['bus', () => Systems.MessageBus.create({ name: 'bus:held', topics: {} })],
    ['push', () => Systems.PushChannel.create({ name: 'push:live', messages: {} })],
  ])('refuses a whole declared view of the %s family, which says no semantic family itself', (_family, declare) => {
    const view = declare();

    expect(() => operations().ops.Fact('nothing was published').holdsIn(view, readingItsName, isNamed)).toThrowError(/\.holdsIn\(…\) does not read messages/);
  });

  it('refuses a phrase without a system', () => {
    expect(() => operations().ops.Fact('the outbox is empty').holdsIn('mailbox', () => undefined)).toThrowError(/\.holdsIn\(…\) takes the system first/);
  });

  it('refuses an object that only has a name, the report would show it as a system', () => {
    expect(() => operations().ops.Fact('the answer is kept').holdsIn({ name: 'api:last-answer' }, readingItsName, isNamed)).toThrowError(
      /Step\.Fact\('the answer is kept'\)\.holdsIn\(…\) takes the system first.*Received: an object named "api:last-answer"/,
    );
  });

  it('refuses an object written by hand, whatever it looks like', () => {
    const byHand = { name: 'db:shop', family: 'database', form: 'state', mark: async () => null, since: async () => [] };

    expect(() => operations().ops.Fact('the shop is kept').holdsIn(byHand, readingItsName, isNamed)).toThrow(/declared with Systems[\s\S]*db:shop/);
  });

  it('refuses an element of a page, which the screen verbs read', () => {
    const link = builtByLibrary({ name: 'dom:shop::link', form: 'state', readsPresent: true, screen: { projection: {} }, mark: async () => null, since: async () => [] });

    expect(() => operations().ops.Fact('the link is there').holdsIn(link, isNamed)).toThrowError(
      /"dom:shop::link" is an element of a page.*\.shown\(dom:shop::link, …\)/,
    );
  });

  it('accepts a declared view, which is no observable itself', () => {
    const shopDb = Systems.SqlDatabase.create({ name: 'db:shop', tables: {} });

    expect(() => operations().ops.Fact('the shop is kept').holdsIn(shopDb, readingItsName, isNamed)).not.toThrow();
  });

  describe('a system that observes nothing', () => {
    const findUser = Operation.query({ description: 'Find a user by name', match: { method: 'POST', path: '/users/username' } });
    const addAddress = Operation.command({ description: 'Grant an access', match: { method: 'POST', path: '/accesses' } });

    it('is refused when it declares only queries, naming the operation to observe instead', () => {
      const directory = Systems.ExternalApi.create({ name: 'customers', operations: { findUser } });

      expect(() => operations().ops.Fact('the directory is never asked').not.requested(directory, immediately())).toThrowError(
        /"customers" declares no command[\s\S]*any assertion on it would pass[\s\S]*observe the operation itself \(findUser\): \.not\.requested\(<system>\.findUser, immediately\(\)\)/,
      );
    });

    it('lets the query itself be observed', () => {
      const directory = Systems.ExternalApi.create({ name: 'customers', operations: { findUser } });

      expect(() => operations().ops.Fact('the directory is never asked').not.requested(directory.findUser, immediately())).not.toThrow();
    });

    it('lets a system with a command be observed as a whole', () => {
      const customers = Systems.ExternalApi.create({ name: 'customers', operations: { findUser, addAddress } });

      expect(() => operations().ops.Fact('accounts receives no command').not.requested(customers, immediately())).not.toThrow();
    });
  });

  it('names the written verb when its system is missing', () => {
    expect(() => operations().ops.Fact('a mail is sent').changedIn('mailbox', () => undefined)).toThrowError(
      /Step\.Fact\('a mail is sent'\)\.changedIn\(…\) takes the observed system first/,
    );
    expect(() => operations().ops.Fact('the outbox is empty').holdsIn('mailbox', () => undefined)).toThrowError(
      /Step\.Fact\('the outbox is empty'\)\.holdsIn\(…\) takes the system first/,
    );
  });
});

describe('Then.Fact(…).requested: the callback reads the calls', () => {
  function outbound(note?: string) {
    return builtByLibrary({
      name: 'customers:addAddress',
      description: 'Grant an access',
      semanticFamily: 'call' as const,
      form: 'journal' as const,
      mark: () => 0,
      since: () => [] as RecordedRequest[],
      callOf: (request: RecordedRequest) => ({ params: { orderId: request.url.split('/')[2] ?? '' }, query: {}, body: request.body, request }),
      nearMissesNote: async () => note,
    });
  }
  const grant = (orderId: string, body: unknown) =>
    recordedRequest({ url: `/orders/${orderId}/access`, method: 'POST', bodyText: JSON.stringify(body) });

  it('gives the callback each call as { params, query, body, request }', async () => {
    const received: unknown[] = [];
    const sent = grant('s-1', { days: 3 });
    const { ops, play } = operations({ effects: deltas([sent]) });
    ops.Fact('accounts was asked to grant an access').requested(outbound(), (calls: CheckedRows) => {
      received.push(...calls);
      calls.should['haveCount']!(1);
    });

    await play('accounts was asked to grant an access');

    expect(received).toEqual([{ params: { orderId: 's-1' }, query: {}, body: { days: 3 }, request: sent }]);
  });

  it('compares a call to the phrase by a written assertion', async () => {
    const { ops, play } = operations({ effects: deltas([grant('s-1', { days: 3 })]) });
    ops.Fact('accounts granted {days:int} days on {orderId:string}').requested(outbound(), (calls: Checked, { days, orderId }: Record<string, unknown>) =>
      calls.should['contain']!({ params: { orderId }, body: { days } }),
    );

    await expect(play('accounts granted 3 days on "s-1"')).resolves.toBeUndefined();
    await expect(play('accounts granted 4 days on "s-1"')).rejects.toThrow(/body\.days: expected 4 ≠ observed 3/);
  });

  it('checks, bare, that the operation was called at least once', async () => {
    const called = operations({ effects: deltas([grant('s-1', {})]) });
    called.ops.Fact('accounts was asked to grant an access').requested(outbound());
    await expect(called.play('accounts was asked to grant an access')).resolves.toBeUndefined();

    const silent = operations({ effects: deltas([]) });
    silent.ops.Fact('accounts was asked to grant an access').requested(outbound());
    await expect(silent.play('accounts was asked to grant an access')).rejects.toThrow('"Grant an access" was not requested during this When.');
  });

  it('adds the calls that reached the route with another body when none of its own came', async () => {
    const note = '1 call(s) reached the route without matching the expected body:\n  POST /mail';
    const bare = operations({ effects: deltas([]) });
    bare.ops.Fact('a mail is sent').requested(outbound(note));
    await expect(bare.play('a mail is sent')).rejects.toThrow(/"Grant an access" was not requested during this When\.\n1 call\(s\) reached the route without matching the expected body/);

    const written = operations({ effects: deltas([]) });
    written.ops.Fact('a mail is sent to {to:string}').requested(outbound(note), (calls: Checked, { to }: Record<string, unknown>) => calls.should['contain']!({ body: { to } }));
    await expect(written.play('a mail is sent to "a@x"')).rejects.toThrow(/empty collection[\s\S]*reached the route/);
  });

  it('says nothing of the route when the calls of its own are there but differ', async () => {
    const { ops, play } = operations({ effects: deltas([grant('s-1', { days: 3 })]) });
    ops.Fact('accounts granted {days:int} days').requested(outbound('1 call(s) reached the route'), (calls: Checked, { days }: Record<string, unknown>) =>
      calls.should['contain']!({ body: { days } }),
    );

    await expect(play('accounts granted 4 days')).rejects.toThrow(/^(?![\s\S]*reached the route)/);
  });

  it('waits for the call over the within window, reading the calls again', async () => {
    const effects = deltas([], [], [grant('s-1', {})]);
    const { ops, registered, play } = operations({ effects });
    ops.Fact('the task API received a deletion').requested(outbound(), within(1_000));

    expect(registered[0]?.args.some(isWithin)).toBe(false);
    await play('the task API received a deletion');
    expect(effects.reads()).toBe(3);
  });

  it('gives an absence filter the calls too', async () => {
    const { ops, play } = operations({ effects: deltas([grant('s-1', {})]) });
    ops.Fact('nothing is granted on {orderId:string}').not.requested(outbound(), immediately(), (calls: { params: { orderId: string } }[], { orderId }: Record<string, unknown>) =>
      calls.filter((call) => call.params.orderId === orderId),
    );

    await expect(play('nothing is granted on "s-2"')).resolves.toBeUndefined();
    await expect(play('nothing is granted on "s-1"')).rejects.toThrow();
  });

  it('lets Cucumber options through', () => {
    const { ops, registered } = operations({ effects: deltas([]) });
    ops.Fact('… {orderId:word}', { timeout: 30_000 }).requested(outbound(), () => undefined);

    expect(registered[0]?.args[1]).toEqual({ timeout: 30_000 });
  });
});

describe('the time a gesture in the browser is given', () => {
  afterEach(() => forgetDrivers());
  const timeoutOf = (args: readonly unknown[] | undefined): unknown => (args?.[1] as { timeout?: unknown } | undefined)?.timeout;

  // A use case of several gestures took the time of one: Cucumber no longer bounds it, the library paces it gesture by gesture.
  it('leaves a step that plays gestures unbounded by Cucumber, each gesture bounded by the client', () => {
    useDrivers({ browser: Drivers.browser({ gestureTimeout: 30_000 } as never) });
    const { ops, registered } = operations();
    ops.ActorPerforms('{customer} opens warehouse {warehouseId:word}', () => undefined);

    expect(timeoutOf(registered[0]?.args)).toBe(-1);
  });

  it("keeps Cucumber's timeout where no browser acts", () => {
    const { ops, registered } = operations();
    ops.ActorPerforms('{customer} opens warehouse {warehouseId:word}', () => undefined);

    expect(timeoutOf(registered[0]?.args)).toBeUndefined();
  });

  it('keeps a timeout the project wrote', () => {
    useDrivers({ browser: Drivers.browser({ gestureTimeout: 30_000 } as never) });
    const { ops, registered } = operations();
    ops.ActorPerforms('{customer} opens warehouse {warehouseId:word}', { timeout: 8_000 }, () => undefined);

    expect(timeoutOf(registered[0]?.args)).toBe(8_000);
  });
});

describe('the phrase that grants itself time', () => {
  const journal = builtByLibrary({ name: 'socket', form: 'journal' as const, mark: () => 0, since: () => [] as unknown[] });

  it('removes the marker and gives the step the time to reach its end', () => {
    const { ops, registered } = operations({ effects: deltas([]) });
    ops.Fact('a live notification is delivered').changedIn(journal, within('20s'), () => {});

    expect(registered[0]?.args.some(isWithin)).toBe(false);
    expect(registered[0]?.args[1]).toEqual({ timeout: 25_000 });
  });

  it('does not override a timeout the project wrote itself', () => {
    const { ops, registered } = operations({ effects: deltas([]) });
    ops.Fact('a live notification is delivered', { timeout: 60_000 }).changedIn(journal, within('20s'), () => {});

    expect(registered[0]?.args[1]).toEqual({ timeout: 60_000 });
  });

  it('replays the phrase until it passes', async () => {
    const { ops, play } = operations();
    let attempts = 0;
    ops.Fact('an order exists').holdsIn(
      observed('db:orders'),
      within('2s'),
      (db: Named) => {
        attempts += 1;
        if (attempts < 3) throw new Error('not yet');
        return db.name;
      },
      isNamed,
    );

    await play('an order exists');

    expect(attempts).toBe(3);
  });

  it('lets a phrase without a marker fail at the first attempt', async () => {
    const { ops, play } = operations();
    let attempts = 0;
    ops.Fact('an order exists').holdsIn(
      observed('db:orders'),
      (): string => {
        attempts += 1;
        throw new Error('no order');
      },
      isNamed,
    );

    await expect(play('an order exists')).rejects.toThrow('no order');
    expect(attempts).toBe(1);
  });
});

describe('Then.State — throughout (holds over a window)', () => {
  it('removes the marker before registration', () => {
    const { ops, registered } = operations();
    ops.Fact('the session remains open').holdsIn(observed('db:shipping'), throughout(20, 5), readingItsName, isNamed);

    expect(registered[0]?.args.some(isThroughout)).toBe(false);
  });

  it('replays over the window and passes if every round passes', async () => {
    const { ops, play } = operations();
    let attempts = 0;
    ops.Fact('the session remains open').holdsIn(
      observed('db:shipping'),
      throughout(20, 5),
      (db: Named) => {
        attempts += 1;
        return db.name;
      },
      isNamed,
    );

    await play('the session remains open');

    expect(attempts).toBeGreaterThan(1);
  });

  it('catches a flip during the window', async () => {
    const { ops, play } = operations();
    let attempts = 0;
    ops.Fact('the session remains open').holdsIn(
      observed('db:shipping'),
      throughout(1_000, 5),
      (db: Named) => {
        attempts += 1;
        if (attempts >= 3) throw new Error('closed late');
        return db.name;
      },
      isNamed,
    );

    await expect(play('the session remains open')).rejects.toThrow('closed late');
    expect(attempts).toBe(3);
  });
});

describe('When.MessageReceived', () => {
  afterEach(() => forgetEvents());

  it('injects the incoming message first, then the named object, {handler} included', async () => {
    useMessageTransport({ publish: async () => undefined, messageFactories: { json: (eventName, payload) => ({ type: eventName, payload }) } });
    const { ops, play } = operations();
    const event = Messages.create({ topic: 'setup', name: 'ProductStockChanged' });
    const seen: unknown[] = [];
    ops.MessageReceived(
      'a product stock change is notified to {handler:word} for {userId:string}',
      async (incoming: { deliver: (e: unknown, payload: unknown) => Promise<void> }, named: Record<string, unknown>) => {
        seen.push(named);
        await incoming.deliver(event, {});
      },
    );

    await play('a product stock change is notified to Notifications for "u-42"');

    expect(seen).toEqual([{ handler: 'Notifications', userId: 'u-42' }]);
  });

  it('hands the DocString as docString', async () => {
    useMessageTransport({ publish: async () => undefined, messageFactories: { json: (eventName, payload) => ({ type: eventName, payload }) } });
    const { ops, play } = operations();
    const event = Messages.create({ topic: 't', name: 'X' });
    let payload: unknown;
    ops.MessageReceived('inventory announces a shortage:', async (incoming: { deliver: (e: unknown, payload: unknown) => Promise<void> }, { docString }: Record<string, unknown>) => {
      payload = docString;
      await incoming.deliver(event, docString);
    });

    await play('inventory announces a shortage:', '{ "sku": "mug" }');

    expect(payload).toEqual({ sku: 'mug' });
  });

  it('throws when the callback does not deliver the message', async () => {
    useMessageTransport({ publish: async () => undefined, messageFactories: { json: (eventName, payload) => ({ type: eventName, payload }) } });
    const { ops, play } = operations();
    ops.MessageReceived('a product stock change is received', async () => {});

    await expect(play('a product stock change is received')).rejects.toThrow(/must deliver a message/);
  });
});

describe('Then.SideEffect', () => {
  const mailbox = builtByLibrary({ name: 'http:mail', form: 'journal' as const, mark: () => 0, since: () => [] });
  const table = builtByLibrary({ name: 'db:orders', form: 'table' as const, mark: () => 0, since: () => [] });
  const announced = { ...table, semanticFamily: 'message' as const };

  it('hands the delta first, then the named object', async () => {
    const { ops, play } = operations({ effects: deltas([{ to: 'a@x' }]) });
    const seen: unknown[] = [];
    ops.Fact('a mail is sent to {to:word}').changedIn(mailbox, (sent: CheckedRows, said: Record<string, unknown>) => {
      seen.push(sent, said);
      sent.should['haveCount']!(1);
    });

    await play('a mail is sent to a@x');

    expect(seen).toEqual([[{ to: 'a@x' }], { to: 'a@x' }]);
  });

  it('rereads the delta every round and passes if it stays empty the whole window', async () => {
    const effects = deltas([]);
    const { ops, registered, play } = operations({ effects });
    ops.Fact('no mail is sent').not.changedIn(mailbox, throughout(20, 5));

    expect(registered[0]?.args[1]).toEqual({ timeout: 5_020 });
    await play('no mail is sent');
    expect(effects.reads()).toBeGreaterThan(1);
  });

  it('fails as soon as the delta moves during the window', async () => {
    const effects = deltas([], [], [{ to: 'marie@exemple.fr' }]);
    const { ops, play } = operations({ effects });
    ops.Fact('no mail is sent').not.changedIn(mailbox, throughout(1_000, 5));

    await expect(play('no mail is sent')).rejects.toThrow();
    expect(effects.reads()).toBe(3);
  });

  it('names, in its failure, the other facets of the table that moved', async () => {
    const effects: EffectDependencies = {
      effects: new EffectRegistry(),
      observation: () =>
        ({
          delta: async () => [],
          movedNeighbours: async () => [{ name: 'db:orderHistory.orderHistory.updated', delta: [{ before: { accountId: '002' }, after: { accountId: '001' } }] }],
        }) as never,
    };
    const created = builtByLibrary({ name: 'db:orderHistory.orderHistory.created', form: 'journal', mark: async () => 0, since: async () => [] });
    const { ops, play } = operations({ effects });
    ops.Fact('the order history gains an order').changedIn(created, (rows: unknown[]) => expect(rows).toHaveLength(1));

    await expect(play('the order history gains an order')).rejects.toThrow(/In the same table, during this When:\n  db:orderHistory\.orderHistory\.updated/);
  });

  it('also holds for an absence without a filter', async () => {
    const { ops, play } = operations({ effects: deltas([], [{ to: 'marie@exemple.fr' }]) });
    ops.Fact('no mail is sent').not.changedIn(mailbox, throughout(1_000, 5));

    await expect(play('no mail is sent')).rejects.toThrow(/marie@exemple.fr/);
  });

  it('a bare .sent checks that something happened, and nothing more', async () => {
    const filled = operations({ effects: deltas([{ id: 'o-1', paid: false }]) });
    filled.ops.Fact('an order has been created').sent(announced);
    await expect(filled.play('an order has been created')).resolves.toBeUndefined();

    const empty = operations({ effects: deltas([]) });
    empty.ops.Fact('an order has been created').sent(announced);
    await expect(empty.play('an order has been created')).rejects.toThrow(/at least one element/);
  });

  it('refuses a DataTable that its definition has no callback to compare', async () => {
    const { ops, play } = operations({ effects: deltas([{ id: 'o-1' }]) });
    ops.Fact('the following order has been created').sent(announced);

    await expect(play('the following order has been created', dataTable([{ id: 'o-1' }]))).rejects.toThrow(
      "Step.Fact('the following order has been created') is played with a DataTable, but its definition has no callback to compare it. " +
        'Write it: .sent(db:orders, (observed, { table }) => observed.should.containExactly(table))',
    );
  });

  it('refuses a DocString its callback never reads', async () => {
    const { ops, play } = operations({ effects: deltas([{ id: 'o-1' }]) });
    ops.Fact('an order has been created:').changedIn(table, (rows: Checked) => rows.should['haveCount']!(1));

    await expect(play('an order has been created:', '{ "id": "o-1" }')).rejects.toThrow(/is played with a DocString, but its definition has no callback that reads it/);
  });

  it('accepts a DataTable the callback reads, even without comparing it: its author answers for it', async () => {
    const { ops, play } = operations({ effects: deltas([{ id: 'o-1' }]) });
    ops.Fact('the following order has been created').changedIn(table, (rows: Checked, { table: expected }: Attached) => {
      expect(expected).toBeDefined();
      rows.should['haveCount']!(1);
    });

    await expect(play('the following order has been created', dataTable([{ id: 'o-2' }]))).resolves.toBeUndefined();
  });

  it('counts a rest spread as a reading of the DataTable', async () => {
    const { ops, play } = operations({ effects: deltas([{ id: 'o-1' }]) });
    ops.Fact('the following order has been created').changedIn(table, (rows: Checked, { ...said }) => {
      rows.should['contain']!(said.table);
    });

    await expect(play('the following order has been created', dataTable([{ id: 'o-1' }]))).resolves.toBeUndefined();
  });

  it('compares the DataTable through contains, read towards the observed type', async () => {
    const { ops, play } = operations({ effects: deltas([{ id: 'o-1', paid: false }]) });
    ops.Fact('the following order has been created').changedIn(table, (rows: Checked, { table: expected }: Attached) =>
      rows.should['contain']!(expected),
    );

    await expect(play('the following order has been created', dataTable([{ id: 'o-1', paid: 'false' }]))).resolves.toBeUndefined();
    await expect(play('the following order has been created', dataTable([{ id: 'o-1', paid: 'true' }]))).rejects.toThrow(/paid/);
  });

  it('compares a JSON DocString through contains, an object as one element', async () => {
    const { ops, play } = operations({ effects: deltas([{ id: 'o-1', payload: { level: 3 } }]) });
    ops.Fact('a {channel:word} order has been created').changedIn(table, (rows: Checked, { docString }: Attached) =>
      rows.should['contain']!(docString),
    );

    await expect(play('a web order has been created', '{ "payload": { "level": 3 } }')).resolves.toBeUndefined();
    await expect(play('a web order has been created', '{ "payload": { "level": 1 } }')).rejects.toThrow(/payload/);
  });

  it('without initSemantics, refuses the bare verb instead of passing', async () => {
    const { ops, play } = operations();
    ops.Fact('an order has been created').sent(announced);

    await expect(play('an order has been created')).rejects.toThrow(/initSemantics/);
  });

  it('removes the marker from the args before registration', () => {
    const { ops, registered } = operations({ effects: deltas([]) });
    ops.Fact('no notification is created').not.changedIn(table, immediately());

    expect(registered[0]?.args.some(isAssertMarker)).toBe(false);
  });

  it('none() passes on an empty delta and throws otherwise', async () => {
    const empty = operations({ effects: deltas([]) });
    empty.ops.Fact('no notification is created').not.changedIn(table, immediately());
    await expect(empty.play('no notification is created')).resolves.toBeUndefined();

    const filled = operations({ effects: deltas([{ id: 'o-1' }]) });
    filled.ops.Fact('no notification is created').not.changedIn(table, immediately());
    await expect(filled.play('no notification is created')).rejects.toThrow(/nothing/);
  });

  it('a bare .sent composes with within and replays until something happened', async () => {
    const effects = deltas([], [], [{ id: 'o-1' }]);
    const { ops, play } = operations({ effects });
    ops.Fact('an order has been created').sent(announced, within('2s'));

    await play('an order has been created');

    expect(effects.reads()).toBe(3);
  });
});

describe('Cucumber’s step options, 2nd and only 2nd', () => {
  const slow = { timeout: 60_000 };
  const journal = builtByLibrary({ name: 'socket', form: 'journal' as const, mark: () => 0, since: () => [] as unknown[] });
  const addAddress = builtByLibrary({ name: 'customers:addAddress', description: 'Grant an access', semanticFamily: 'call' as const, form: 'journal' as const, mark: () => 0, since: () => [] as unknown[] });

  it('passes the options to Cucumber before what qualifies the phrase', () => {
    const { ops, registered } = operations();
    ops.ActorHasAccessToScope('the {customer} reaches the head office', slow, 'the head office', () => undefined);
    ops.ActorHasRoles('the {customer} with an unconfirmed email', slow, ['emailUnconfirmed'], () => undefined);
    ops.ActorHasInvalidCredentials('the {customer} session has expired', slow, 'expired session', () => undefined);
    ops.ActorPerforms('the {customer} approves', slow, 'by default', () => undefined);

    expect(registered.map((step) => step.args.slice(1, -1))).toEqual([[slow], [slow], [slow], [slow]]);
  });

  it('passes the options to Cucumber before the system or the operation', () => {
    const { ops, registered } = operations({ effects: deltas([]) });
    ops.Fact('an order exists', slow).holdsIn(observed('db:orders'), within('2s'), readingItsName, isNamed);
    ops.Fact('a live notification is delivered', slow).changedIn(journal, within('20s'), () => undefined);
    ops.Fact('the grant is requested', slow).requested(addAddress, within('5s'));

    expect(registered.map((step) => step.args.slice(1, -1))).toEqual([[slow], [slow], [slow]]);
  });

  it('passes the options of a phrase the library checks itself, or that brings the broker', () => {
    const { ops, registered } = operations();
    ops.HttpStatus('the {customer} receives {status:int}', slow);
    ops.MessageReceived('a product stock change is received', slow, async () => undefined);

    expect(registered.map((step) => step.args.slice(1, -1))).toEqual([[slow], [slow]]);
  });

  it('gives a budgeted phrase without options the time to reach its end', () => {
    const { ops, registered } = operations({ effects: deltas([]) });
    ops.Fact('a live notification is delivered').changedIn(journal, within('20s'), () => undefined);

    expect(registered[0]?.args.slice(1, -1)).toEqual([{ timeout: 25_000 }]);
  });

  it('refuses options anywhere but 2nd', () => {
    const { ops } = operations({ effects: deltas([]) });
    const inTheHead = /Cucumber's step options go in the head: Step\.Fact\('the grant is requested', \{ timeout: 60_000 \}\)/;
    expect(() => ops.Fact('the grant is requested').changedIn(journal, within('20s'), slow, () => undefined)).toThrow(inTheHead);
    expect(() => ops.Fact('the grant is requested').requested(addAddress, slow)).toThrow(inTheHead);
  });
});

describe('the forms a check refuses', () => {
  const mailbox = builtByLibrary({ name: 'mail:outbox', form: 'journal' as const, mark: () => 0, since: () => [] });
  const keyword = (name: 'Given' | 'Then') => {
    const harness = stepHarness();
    return withKeywordOperations(name, harness.define, { phrases: harness.phrases }) as unknown as Record<string, (...args: any[]) => any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  };

  it('refuses a Given.Fact that names its system in the head, naming .applyIn', () => {
    const expected = "Given.Fact('a session {id:string}', …) names its systems by .applyIn: Given.Fact('a session {id:string}').applyIn(system, (system, { … }) => …).";
    expect(() => keyword('Given')['Fact']!('a session {id:string}', mailbox, () => undefined)).toThrowError(expected);
    expect(() => keyword('Given')['Fact']!('a session {id:string}', () => undefined)).toThrowError(expected);
  });

  it('names only the forms the library offers in what a check refuses', () => {
    const { ops } = operations({ effects: deltas([]) });
    const refusals = [
      () => ops.Fact('a').changedIn('mailbox', () => undefined),
      () => ops.Fact('b').holdsIn('mailbox', () => undefined),
      () => ops.Fact('d').not.changedIn(Systems.ExternalApi.create({ name: 'customers', operations: { findUser: Operation.query({ description: 'Find', match: { method: 'GET', path: '/u' } }) } }), immediately()),
    ];
    const messages = refusals.map((refusal) => {
      try {
        refusal();
        return 'no refusal';
      } catch (error) {
        return (error as Error).message;
      }
    });

    expect(messages.filter((message) => message === 'no refusal' || /SideEffect|OperationRequested|State\('/.test(message))).toEqual([]);
  });
});

describe('a When of gestures', () => {
  afterEach(() => forgetDrivers());

  it('requires an actor in the phrase', () => {
    const { ops, compile } = operations();
    ops.ActorInteractsWithUI('the user opens the menu', () => undefined);

    expect(() => compile()).toThrow(/names no actor, and the operation acts on one/);
  });

  it('is given the time and the pace of gestures, as an act is', () => {
    useDrivers({ browser: Drivers.browser({ gestureTimeout: 30_000 } as never) });
    const { ops, registered } = operations();
    ops.ActorInteractsWithUI('{customer} opens warehouse {warehouseId:word}', () => undefined);

    expect((registered[0]?.args[1] as { timeout?: unknown } | undefined)?.timeout).toBe(-1);
  });

  it('refuses a resource, which only an act of a use case is judged on', () => {
    const { ops } = operations();

    expect(() => ops.ActorInteractsWithUI('{customer} opens warehouse {id:resource}', () => undefined)).toThrow(/Here, write \{x:string\}/);
  });
});
