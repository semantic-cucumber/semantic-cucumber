import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gestureClock } from '../../../src/runtime/actors/gesture-clock';
import { pacedByGestures } from '../../../src/runtime/steps/semantic-operations/gesture-pace';

const IDLE = 35_000;
const STEP = "When.ActorPerforms('{customer} pays the order')";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('a step that plays gestures, paced by them', () => {
  it('goes on as long as gestures follow one another, whatever the time they take together', async () => {
    const played = pacedByGestures(STEP, IDLE, async () => {
      for (const gesture of ['click the button "Cart"', 'fill the textbox "Coupon"', 'click the button "Pay"']) {
        gestureClock.touch(gesture);
        await pause(30_000);
      }
      return 'paid';
    });
    await vi.advanceTimersByTimeAsync(90_000);

    await expect(played).resolves.toBe('paid');
  });

  it('fails when the step waits longer than a gesture may, naming the last gesture it made', async () => {
    const played = pacedByGestures(STEP, IDLE, async () => {
      gestureClock.touch('click the button "Pay"');
      await pause(60_000);
    });
    const failure = expect(played).rejects.toThrow(
      `${STEP} went 35 s without a gesture since click the button "Pay". A gesture waits for its element and then fails naming it: the step waits on something else.`,
    );
    await vi.advanceTimersByTimeAsync(40_000);

    await failure;
  });

  it('says the step made no gesture yet when it stalls before its first', async () => {
    const played = pacedByGestures(STEP, IDLE, () => pause(60_000));
    const failure = expect(played).rejects.toThrow(`${STEP} went 35 s without a gesture since it began.`);
    await vi.advanceTimersByTimeAsync(40_000);

    await failure;
  });

  it('passes on the error of the step itself', async () => {
    const played = pacedByGestures(STEP, IDLE, () => Promise.reject(new Error('locator.click: Timeout 30000ms exceeded')));

    await expect(played).rejects.toThrow('locator.click: Timeout 30000ms exceeded');
  });
});
