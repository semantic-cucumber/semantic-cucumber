import { optionalBrowserDriver } from '@semantic-cucumber/system/internal';
import { gestureClock } from '../../actors/gesture-clock';
import type { PhraseStep, StepBody } from '../phrase-step';
import { LAST_ROUND_MARGIN } from './step-options';

/**
 * A step that plays gestures is no longer bounded as a whole: a use case of ten gestures took the time of one and ended
 * on Cucumber's timeout, which names no element. Each gesture is bounded by the browser client, whose error names what it
 * waited for, and the step only fails when it goes longer than a gesture may without making one.
 */
export function atGesturePace(step: PhraseStep, body: StepBody): StepBody {
  return function (this: unknown, input) {
    const gestureTimeout = optionalBrowserDriver()?.gestureTimeout;
    if (gestureTimeout === undefined) return body.call(this, input);
    return pacedByGestures(`${step.operation}('${step.phrase.source}')`, gestureTimeout + LAST_ROUND_MARGIN, () => body.call(this, input));
  };
}

export async function pacedByGestures<T>(step: string, idle: number, play: () => T | Promise<T>): Promise<T> {
  gestureClock.start();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stalled = new Promise<never>((_, reject) => {
    const check = () => {
      const { at, gesture } = gestureClock.last();
      const left = at + idle - Date.now();
      if (left > 0) timer = setTimeout(check, left);
      else reject(stalledError(step, idle, gesture));
    };
    timer = setTimeout(check, idle);
  });
  try {
    return await Promise.race([Promise.resolve().then(play), stalled]);
  } finally {
    clearTimeout(timer);
  }
}

function stalledError(step: string, idle: number, gesture: string | undefined): Error {
  const since = gesture ?? 'it began';
  return new Error(`${step} went ${idle / 1000} s without a gesture since ${since}. A gesture waits for its element and then fails naming it: the step waits on something else.`);
}
