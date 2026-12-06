import { describe, expect, it } from 'vitest';

import { isCovered, proofUnderPosedFailure, scenarioProofs, strongestProof } from '../../../../../src/model/judgements/project/cases/case-proof';
import type { ScenarioRun } from '../../../../../src/model/facts/run/execution';
import { scenarioKey } from '../../../../../src/vocabulary/scenario-identity';

const run = (scenario: string, status: ScenarioRun['status']) => ({ feature: 'a.feature', scenario, line: 1, status, durationMs: 1 }) as ScenarioRun;

describe('where a case stands against a run', () => {
  it('judges nothing without a run', () => {
    expect(scenarioProofs(undefined)('any')).toBeUndefined();
    expect(scenarioProofs([])('any')).toBeUndefined();
  });

  it('proves a scenario that passed, and tells one that failed from one the run did not play', () => {
    const proofOf = scenarioProofs([run('passed', 'passed'), run('failed', 'failed')]);

    expect(proofOf(scenarioKey('a.feature', 1, 'passed'))).toBe('proven');
    expect(proofOf(scenarioKey('a.feature', 1, 'failed'))).toBe('failed');
    expect(proofOf(scenarioKey('a.feature', 1, 'elsewhere'))).toBe('notPlayed');
  });

  it('does not take a scenario whose steps never ran for a failure: undefined, pending or skipped is not played', () => {
    const proofOf = scenarioProofs([run('undefined', 'undefined'), run('pending', 'pending'), run('skipped', 'skipped')]);

    expect(proofOf(scenarioKey('a.feature', 1, 'undefined'))).toBe('notPlayed');
    expect(proofOf(scenarioKey('a.feature', 1, 'pending'))).toBe('notPlayed');
    expect(proofOf(scenarioKey('a.feature', 1, 'skipped'))).toBe('notPlayed');
  });

  it('takes a case as proven as its best scenario', () => {
    expect(strongestProof(['notPlayed', 'proven', 'failed'])).toBe('proven');
    expect(strongestProof(['notPlayed', 'failed'])).toBe('failed');
    expect(strongestProof([])).toBeUndefined();
  });

  it('covers a written case without a run, and only a proven one with a run', () => {
    expect(isCovered(true, undefined)).toBe(true);
    expect(isCovered(true, 'failed')).toBe(false);
    expect(isCovered(true, 'proven')).toBe(true);
  });
});

describe('the proof of a scenario that posed a failure', () => {
  it('is that its outage was never met when it played and met none of the failures it posed', () => {
    expect(proofUnderPosedFailure('proven', true)).toBe('outageNeverMet');
    expect(proofUnderPosedFailure('failed', true)).toBe('outageNeverMet');
  });

  it('stays not played when the run did not play it, left out or skipped: it could meet no outage', () => {
    expect(proofUnderPosedFailure('notPlayed', true)).toBe('notPlayed');
  });

  it('is its own when it met a failure it posed, and nothing without a run', () => {
    expect(proofUnderPosedFailure('proven', false)).toBe('proven');
    expect(proofUnderPosedFailure(undefined, true)).toBeUndefined();
  });
});
