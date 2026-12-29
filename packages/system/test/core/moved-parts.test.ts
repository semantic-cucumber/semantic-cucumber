import { describe, expect, it } from 'vitest';
import { together } from '../../src/core/composite';
import { derived } from '../../src/core/derived';
import { movedPartsOf } from '../../src/core/moved-parts';
import type { Observable } from '../../src/core/system';

const journal = (name: string, entries: string[]) =>
  ({ name, form: 'journal', mark: async () => ({}), since: async () => entries }) as unknown as Observable<object, string[]>;

const read = async <M, D>(observable: Observable<M, D>) => observable.since(await observable.mark());

const welcome = journal('mail:outbox:welcome', ['a']);
const receipt = journal('mail:outbox:receipt', []);
const ring = journal('push:phone:ring', ['b']);

describe('the parts that moved behind a derived slice', () => {
  it('are those of its source that carried something', async () => {
    const slice = derived(together('digest', welcome, receipt), 'sent', (delta) => Object.values(delta.byLeaf).flat());

    expect(movedPartsOf(await read(slice))).toEqual(['mail:outbox:welcome']);
  });

  it('are the innermost ones of gatherings inside one another', async () => {
    const slice = derived(together('digest', together('mails', welcome, receipt), ring), 'sent', (delta) => Object.keys(delta.byLeaf));

    expect(movedPartsOf(await read(slice))).toEqual(['mail:outbox:welcome', 'push:phone:ring']);
  });

  it('follow a slice derived from another', async () => {
    const slice = derived(together('digest', welcome, receipt), 'sent', (delta) => Object.values(delta.byLeaf).flat());

    expect(movedPartsOf(await read(derived(slice, 'count', (entries) => ({ count: entries.length }))))).toEqual(['mail:outbox:welcome']);
  });

  it('leave what the slice hands over untouched', async () => {
    const slice = derived(together('digest', welcome, receipt), 'sent', (delta) => Object.values(delta.byLeaf).flat());

    const delta = await read(slice);

    expect([delta, Reflect.ownKeys(delta as object)]).toEqual([['a'], ['0', 'length']]);
  });

  it('are only those every read agrees on, where a project hands over one same object', async () => {
    const touched = ['touched'];
    const acts = [[['a'], []], [[], ['b']]] as const;
    const readOf = (act: (typeof acts)[number]) => derived(together('digest', journal('one', [...act[0]]), journal('two', [...act[1]])), 'touched', () => touched);

    await read(readOf(acts[0]));
    await read(readOf(acts[1]));

    expect(movedPartsOf(touched)).toEqual([]);
  });

  it('are unknown of a slice that hands over a plain value', async () => {
    const slice = derived(together('digest', welcome, receipt), 'sent', (delta) => Object.keys(delta.byLeaf).length);

    expect(movedPartsOf(await read(slice))).toBeUndefined();
  });

  it('are none of a slice of a single journal', async () => {
    expect(movedPartsOf(await read(derived(welcome, 'kept', (entries) => [...entries])))).toBeUndefined();
  });
});
