import { describe, expect, it } from 'vitest';
import { boxState, type ReadOnce } from '../../../src/runtime/actors/hidden-controls';
import { UI } from '../../../src/runtime/front/pages';
import type { Selector } from '../../../src/runtime/front/elements/dom';

describe('the state an actor reads of a box before ticking it', () => {
  // A box no click reaches shows nothing of itself, and its state still decides whether there is anything to tick.
  it('is read whatever the page displays of the box', async () => {
    const read: Selector[] = [];
    const readOnce = (async (selector: Selector) => {
      read.push(selector);
      return undefined;
    }) as ReadOnce;

    await boxState(readOnce, UI.components.checkbox('Newsletter'));

    expect(read.map((selector) => selector.shownWhen?.({} as Element))).toEqual([true]);
  });
});
