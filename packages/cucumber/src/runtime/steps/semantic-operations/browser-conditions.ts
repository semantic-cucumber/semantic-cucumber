import type { Adapters } from '@semantic-cucumber/system/adapters';
import { browserDriver } from '@semantic-cucumber/system/internal';
import { type Callback, refusePositionalCallback, takingNamed } from './callbacks';
import type { Body, BodyRequest } from './step-body';

type ConditionsOf = (named: Record<string, unknown>) => Adapters.BrowserConditions;

/** `Given.BrowserIs(phrase, conditions)`: the conditions written, or computed from the phrase's named object. */
export function browserIsBody({ passed, step }: BodyRequest): Body {
  const given = passed[1];
  if (given === undefined) throw conditionsMissing(step.phrase.source);
  if (!isConditions(given) && typeof given !== 'function') throw notConditions(step.phrase.source);
  if (typeof given === 'function') refusePositionalCallback(given as Callback, step.phrase.source, 1, 'BrowserIs');
  passed.splice(1, 1);
  const conditionsOf: ConditionsOf = typeof given === 'function' ? (given as ConditionsOf) : () => given;
  return {
    code: takingNamed(function (this: unknown, named) {
      return browserDriver().applyConditions(conditionsOf.call(this, named as Record<string, unknown>));
    }),
  };
}

function isConditions(value: unknown): value is Adapters.BrowserConditions {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function conditionsMissing(phrase: string): Error {
  return new Error(
    `Given.BrowserIs('${phrase}') says no condition: write them after the phrase, ` +
      `Given.BrowserIs('${phrase}', { screen: { width, height } }), or compute them from it, ({ … }) => ({ clock: … }).`,
  );
}

function notConditions(phrase: string): Error {
  return new Error(
    `Given.BrowserIs('${phrase}', …) takes the browser's conditions, an object of clock, online, permissions and screen, ` +
      'or a function computing them from the phrase.',
  );
}
