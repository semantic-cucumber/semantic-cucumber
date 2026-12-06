import { describe, expect, it } from 'vitest';
import { readRunVariables, writeRunVariables } from '../../../src/configuration/project/run-variables';

describe('the variables run hands to the suite it plays', () => {
  it('reads back, on the suite side, what the run wrote', () => {
    const environment: NodeJS.ProcessEnv = {};

    writeRunVariables(environment, { stack: 'mysql + kafka', filter: { tags: '@migrated', declared: 5 }, migration: '@migrated', observe: true });

    expect(readRunVariables(environment)).toEqual({
      stack: 'mysql + kafka',
      filter: { tags: '@migrated', declared: 5 },
      migration: '@migrated',
      observe: true,
    });
  });

  it('reads back that Cucumber plays without strict mode, and says nothing of it otherwise', () => {
    const environment: NodeJS.ProcessEnv = {};

    writeRunVariables(environment, { notStrict: true });
    expect(readRunVariables(environment)).toEqual({ observe: false, notStrict: true });

    writeRunVariables(environment, { notStrict: undefined });
    expect(readRunVariables(environment)).toEqual({ observe: false });
  });

  it('reads back that run plays the ways of doing itself, and says nothing of it otherwise', () => {
    const environment: NodeJS.ProcessEnv = {};

    writeRunVariables(environment, { waysPlayed: true });
    expect(readRunVariables(environment)).toEqual({ observe: false, waysPlayed: true });

    writeRunVariables(environment, { waysPlayed: undefined });
    expect(readRunVariables(environment)).toEqual({ observe: false });
  });

  it('reads nothing but the absence of observation from an environment no run wrote to', () => {
    expect(readRunVariables({ PATH: '/usr/bin' })).toEqual({ observe: false });
  });

  it('clears what a previous run of the same process left, when the change says there is none', () => {
    const environment: NodeJS.ProcessEnv = {};
    writeRunVariables(environment, { stack: 'mysql', filter: { tags: '@smoke', declared: 3 }, migration: '@migrated', observe: true });

    writeRunVariables(environment, { stack: undefined, filter: undefined, migration: undefined, observe: false });

    expect(readRunVariables(environment)).toEqual({ observe: false });
    expect(Object.keys(environment)).toEqual([]);
  });

  it('leaves alone what the change does not name: each variable is written when the run knows it', () => {
    const environment: NodeJS.ProcessEnv = {};
    writeRunVariables(environment, { stack: 'mysql' });

    writeRunVariables(environment, { migration: '@migrated' });

    expect(readRunVariables(environment)).toMatchObject({ stack: 'mysql', migration: '@migrated' });
  });

  it('reads a filter without its count of declared scenarios as no filter', () => {
    const environment: NodeJS.ProcessEnv = { SEMANTIC_CUCUMBER_FILTER: '@smoke' };

    expect(readRunVariables(environment).filter).toBeUndefined();
  });
});
