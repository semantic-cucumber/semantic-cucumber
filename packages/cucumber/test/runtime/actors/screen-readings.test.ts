import { describe, expect, it } from 'vitest';
import type { BrowserDriver } from '@semantic-cucumber/system/internal';
import { awaitSingleTarget } from '../../../src/runtime/actors/screen-readings';
import { UI } from '../../../src/runtime/front/pages';

/** A browser that answers, read after read, the counts given, then the last one. */
function browserCounting(...counts: (number | undefined)[]): BrowserDriver & { readonly reads: () => number } {
  let reads = 0;
  return {
    visibleMatches: async () => counts[Math.min(reads++, counts.length - 1)],
    reads: () => reads,
  } as unknown as BrowserDriver & { readonly reads: () => number };
}

const QUICKLY = { waitMs: 300, pollMs: 10 };

describe('a gesture waiting for the one element it acts on', () => {
  it('goes on when its locator finds one element', async () => {
    await expect(awaitSingleTarget(browserCounting(1), UI.by.role('button', 'Remove'), QUICKLY)).resolves.toBeUndefined();
  });

  // Nothing found yet is the driver's to wait for, as it waits for any target: the gesture says why it gave up.
  it('goes on when its locator finds nothing yet', async () => {
    await expect(awaitSingleTarget(browserCounting(0), UI.by.role('button', 'Remove'), QUICKLY)).resolves.toBeUndefined();
  });

  // A list rendered again shows its old and new rows a moment: the ambiguity of a rendering goes away by itself.
  it('goes on once several elements become one', async () => {
    const browser = browserCounting(2, 2, 1);

    await awaitSingleTarget(browser, UI.by.role('button', 'Remove'), QUICKLY);

    expect(browser.reads()).toBe(3);
  });

  it('fails when several elements stay, saying how many and how to tell them apart', async () => {
    await expect(awaitSingleTarget(browserCounting(3), UI.by.role('button', 'Remove'), QUICKLY)).rejects.toThrow(
      'The button "Remove" matches 3 elements on screen. Declare it in the actions of its list, or give it a more precise locator.',
    );
  });

  // A client of another engine may not count: its own gesture is then the only guard.
  it('goes on when the browser does not count', async () => {
    await expect(awaitSingleTarget(browserCounting(undefined), UI.by.css('.remove'), QUICKLY)).resolves.toBeUndefined();
  });
});
