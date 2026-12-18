import { describe, expect, it } from 'vitest';
import { REDACTED } from '@semantic-cucumber/system/internal';
import { publishedRun } from '../../../src/entry-points/formatters/published-run';
import type { ScenarioRun } from '../../../src/model/facts/run/execution';

const signIn = 'When Alice signs in with password: "correct horse"';
const failedRun: ScenarioRun = {
  feature: 'Sign in with password: "correct horse"',
  scenario: 'Alice signs in with password: "correct horse"',
  line: 3,
  status: 'failed',
  durationMs: 12,
  steps: [{ text: signIn, status: 'failed', message: 'expected { password: "correct horse" } to deeply equal {}' }],
};

describe('a run as it is published', () => {
  // The analysis reads the same Gherkin: a step whose text changed would no longer find its line, nor its failure.
  it('keeps the feature, the scenario and the text of its steps as written, which join it to its analysis', () => {
    const published = publishedRun(failedRun);

    expect([published.feature, published.scenario, published.steps?.[0]?.text]).toEqual([failedRun.feature, failedRun.scenario, signIn]);
  });

  it('masks the secrets of what it observed, the message of a failed step among them', () => {
    expect(publishedRun(failedRun).steps?.[0]?.message).toBe(`expected { password: "${REDACTED}" } to deeply equal {}`);
  });
});
