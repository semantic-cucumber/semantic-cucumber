import { describe, expect, it } from 'vitest';
import { derived, together, type Observable } from '@semantic-cucumber/system';
import { projectMovement } from '../../../src/runtime/observation/execution-log';
import { PhraseReadings } from '../../../src/runtime/observation/reading/phrase-readings';
import type { AnyObservable } from '../../../src/runtime/observation/observation';

const observed = (name: string, systemKey?: string) =>
  ({ name, ...(systemKey === undefined ? {} : { systemKey }), form: 'journal', mark: async () => 0, since: async () => [] }) as unknown as Observable<unknown, unknown>;

const welcome = observed('mail:outbox:welcome', 'mail:outbox');
const receipt = observed('mail:outbox:receipt', 'mail:outbox');
const ring = observed('push:phone:ring', 'push:phone');
const placed = observed('bus:placed');
const paid = observed('bus:paid');
const views = [{ name: 'bus:orders', topics: { placed, paid } }];

const recorded = (system: unknown, delta: unknown) =>
  projectMovement({ system: system as AnyObservable, delta }, views).map((effect) => [effect.system, effect.systemKey]);

describe('what moved on parts gathered under a name of their own', () => {
  it('is kept part by part, each under its own system', () => {
    const notices = together('notices', welcome, ring);

    expect(recorded(notices, { byLeaf: { 'mail:outbox:welcome': ['a'], 'push:phone:ring': ['b'] } })).toEqual([
      ['mail:outbox:welcome', 'mail:outbox'],
      ['push:phone:ring', 'push:phone'],
    ]);
  });

  it('leaves out a part that did not move', () => {
    const notices = together('notices', welcome, ring);

    expect(recorded(notices, { byLeaf: { 'mail:outbox:welcome': ['a'], 'push:phone:ring': [] } })).toEqual([['mail:outbox:welcome', 'mail:outbox']]);
  });

  it('reaches the parts of a gathering inside another', () => {
    const notices = together('notices', together('mails', welcome, receipt), ring);

    expect(recorded(notices, { byLeaf: { 'mail:outbox:receipt': ['a'] } })).toEqual([['mail:outbox:receipt', 'mail:outbox']]);
  });

  it('keeps the name where it is the system of every part', () => {
    const mailbox = together('mail:outbox', welcome, receipt);

    expect(recorded(mailbox, { byLeaf: { 'mail:outbox:welcome': ['a'] } })).toEqual([['mail:outbox → welcome', 'mail:outbox']]);
  });

  it('keeps the name of a view gathering its own topics', () => {
    const orders = together('bus:orders', placed, paid);

    expect(recorded(orders, { byLeaf: { 'bus:paid': ['a'] } })).toEqual([['bus:orders / bus:paid', 'bus:orders']]);
  });

  it('keeps the name of a system gathering parts that say none', () => {
    const tables = together('db:orders', observed('db:orders.lines.created'), observed('db:orders.lines.removed'));

    expect(recorded(tables, { byLeaf: { 'db:orders.lines.created': ['a'] } })).toEqual([['db:orders / db:orders.lines.created', 'db:orders']]);
  });
});

describe('a slice of parts gathered under a name of their own', () => {
  const sliceOf = (...parts: Observable<unknown, unknown>[]) => derived(together('digest', ...parts), 'sent', (delta) => Object.values(delta.byLeaf).flat());

  it('is kept under the one system of its parts', () => {
    expect(recorded(sliceOf(welcome, receipt), ['a'])).toEqual([['digest.sent', 'mail:outbox']]);
  });

  it('is kept under the view holding all its parts', () => {
    expect(recorded(sliceOf(placed, paid), ['a'])).toEqual([['digest.sent', 'bus:orders']]);
  });

  const partsRead = (system: unknown) => projectMovement({ system: system as AnyObservable, delta: ['a'] }, views).map((effect) => effect.partsRead);

  it('keeps the only operation it reads, which its own name does not tell', () => {
    expect(partsRead(sliceOf(welcome))).toEqual([['mail:outbox:welcome']]);
  });

  const partsMoved = async (system: Observable<unknown, unknown>) =>
    projectMovement({ system: system as unknown as AnyObservable, delta: await system.since(await system.mark()) }, views).map((effect) => effect.partsRead);

  it('keeps only the operations that moved', async () => {
    const sent = { ...welcome, since: async () => ['a'] };

    expect(await partsMoved(sliceOf(sent, receipt))).toEqual([['mail:outbox:welcome']]);
  });

  it('keeps them on the entries a phrase read, which the report keeps in place of the whole', async () => {
    const slice = sliceOf({ ...welcome, since: async () => ['a'] }, receipt);
    const delivered = (await slice.since(await slice.mark())) as unknown[];
    const readings = new PhraseReadings();
    readings.noteEntries(slice as unknown as AnyObservable, delivered, delivered);

    const [effect] = projectMovement({ system: slice as unknown as AnyObservable, delta: readings.readOf(slice as unknown as AnyObservable, delivered) }, views);

    expect(effect?.partsRead).toEqual(['mail:outbox:welcome']);
  });

  it('credits no operation where the slice reads something else too and nothing tells which moved', () => {
    expect(partsRead(sliceOf(welcome, placed))).toEqual([undefined]);
  });

  it('keeps them on the entries no phrase read', async () => {
    const slice = sliceOf({ ...welcome, since: async () => ['a', 'b'] }, receipt);
    const delivered = (await slice.since(await slice.mark())) as unknown[];
    const readings = new PhraseReadings();
    const observed = slice as unknown as AnyObservable;
    readings.consult(observed);
    readings.noteEntries(observed, delivered, delivered.slice(0, 1));

    const [effect] = projectMovement({ system: observed, delta: readings.unreadOf(observed, delivered) }, views);

    expect(effect?.partsRead).toEqual(['mail:outbox:welcome']);
  });

  it('credits no operation where several are read and nothing tells which moved', () => {
    expect(partsRead(sliceOf(welcome, receipt))).toEqual([undefined]);
  });

  it('keeps none for the topics of a view, which are no operations', () => {
    expect(partsRead(sliceOf(placed, paid))).toEqual([undefined]);
  });

  it('is left as named where its parts belong to two systems, nothing telling them apart', () => {
    expect(recorded(sliceOf(welcome, ring), ['a'])).toEqual([['digest.sent', 'digest']]);
  });
});
