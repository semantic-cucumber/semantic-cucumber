import { describe, expect, it } from 'vitest';

import { trialVerdicts, type CucumberFeature } from './trial-verdicts';

const step = (status: string, error_message?: string) => ({ keyword: 'Then ', name: 'the item is created', result: { status, ...(error_message === undefined ? {} : { error_message }) } });
const scenario = (family: string, trial: 'effect' | 'withheld', ...steps: ReturnType<typeof step>[]) => ({
  name: `${family} ${trial}`,
  tags: [{ name: `@family:${family}` }, { name: `@${trial}` }],
  steps,
});
const report = (...elements: ReturnType<typeof scenario>[]): CucumberFeature[] => [{ elements }];

describe('the verdict of a family played twice', () => {
  it('holds when the scenario where the effect happens passes and the one where it is withheld fails', () => {
    const verdicts = trialVerdicts(report(scenario('created', 'effect', step('passed')), scenario('created', 'withheld', step('failed', 'No row created'))));

    expect(verdicts).toEqual([{ family: 'created', verdict: 'sound', effect: { status: 'passed' }, withheld: { status: 'failed', message: 'No row created' } }]);
  });

  it('is a false green when the check passes whether the effect happened or not', () => {
    const verdicts = trialVerdicts(report(scenario('created', 'effect', step('passed')), scenario('created', 'withheld', step('passed'))));

    expect(verdicts.map((verdict) => verdict.verdict)).toEqual(['falseGreen']);
  });

  it('is a false red when the check fails although the effect happened', () => {
    const verdicts = trialVerdicts(report(scenario('created', 'effect', step('failed', 'boom')), scenario('created', 'withheld', step('failed', 'boom'))));

    expect(verdicts.map((verdict) => verdict.verdict)).toEqual(['falseRed']);
  });

  it('is upside down when the check passes only where the effect was withheld', () => {
    const verdicts = trialVerdicts(report(scenario('created', 'effect', step('failed', 'boom')), scenario('created', 'withheld', step('passed'))));

    expect(verdicts.map((verdict) => verdict.verdict)).toEqual(['upsideDown']);
  });

  it('counts a step left undefined or ambiguous as a scenario that did not pass, saying so', () => {
    const verdicts = trialVerdicts(report(scenario('created', 'effect', step('passed'), step('undefined')), scenario('created', 'withheld', step('ambiguous'))));

    expect(verdicts[0]).toMatchObject({ verdict: 'falseRed', effect: { status: 'undefined' }, withheld: { status: 'ambiguous' } });
  });

  it('says a family is missing one of its two scenarios rather than judging it on one', () => {
    const verdicts = trialVerdicts(report(scenario('created', 'effect', step('passed'))));

    expect(verdicts.map((verdict) => verdict.verdict)).toEqual(['incomplete']);
  });
});
