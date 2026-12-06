import { describe, expect, it } from 'vitest';
import { ScreenReads } from '../../../src/runtime/fact-checks/screen-reads';
import type { AnyObservable } from '../../../src/runtime/observation/observation';

const button = { name: 'postReviewButton' } as unknown as AnyObservable;
const title = { name: 'title' } as unknown as AnyObservable;

describe('the reads of the screen a scenario keeps', () => {
  it('keeps for each step what its check read of an element another step read too', () => {
    const reads = new ScreenReads();
    reads.enterStep(0);
    reads.note(button, { enabled: false });
    reads.enterStep(2);
    reads.note(button, { enabled: true });

    expect(reads.take()).toEqual([
      { system: button, delta: { enabled: false }, step: 0 },
      { system: button, delta: { enabled: true }, step: 2 },
    ]);
  });

  it('keeps the last read of an element within one step, and each element of that step', () => {
    const reads = new ScreenReads();
    reads.enterStep(0);
    reads.note(button, { enabled: false });
    reads.note(title, 'Desk lamp');
    reads.note(button, { enabled: true });

    expect(reads.take()).toEqual([
      { system: title, delta: 'Desk lamp', step: 0 },
      { system: button, delta: { enabled: true }, step: 0 },
    ]);
  });

  it('forgets the reads it gave to the scenario closing', () => {
    const reads = new ScreenReads();
    reads.enterStep(1);
    reads.note(button, 1);
    reads.take();

    expect(reads.take()).toEqual([]);
  });
});
