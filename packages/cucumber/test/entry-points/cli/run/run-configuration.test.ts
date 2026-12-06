import { describe, expect, it } from 'vitest';
import { playedSourcesOf } from '../../../../src/entry-points/cli/run/run-configuration';
import { projectWith } from '../generate/fixtures';

describe('what a run analyses, the scenarios it plays and nothing beside them', () => {
  it('is features/ without a Cucumber configuration, the steps anywhere under the root', () => {
    expect(playedSourcesOf(projectWith({ 'features/orders.feature': '', 'outside/other.feature': '' }))).toEqual({ features: 'features', steps: '.' });
  });

  it('is the whole root with a Cucumber configuration, which names its own paths', () => {
    expect(playedSourcesOf(projectWith({ 'cucumber.mjs': '', 'specs/orders.feature': '' }))).toEqual({});
  });
});
