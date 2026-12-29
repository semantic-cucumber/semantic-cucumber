import { describe, expect, it } from 'vitest';

import { runArguments } from './suite-run';

describe('the run of a suite', () => {
  const run = { service: '/s', integrationBase: '/s/test/integration', reports: '/tmp/r' };

  it('plays the whole suite into its own reports folder, without serving the report', () => {
    expect(runArguments({ ...run, targets: [] })).toEqual(['semantic-cucumber', 'run', '--reports', '/tmp/r', '--no-serve']);
  });

  it('plays only the features named, on the stack named', () => {
    expect(runArguments({ ...run, targets: ['/s/a.feature'], stack: 'postgres,rabbit' })).toEqual([
      'semantic-cucumber',
      'run',
      '/s/a.feature',
      '--reports',
      '/tmp/r',
      '--no-serve',
      '--stack',
      'postgres,rabbit',
    ]);
  });

  it('plays every scenario of the stack, those its tags leave out included, when the move to the stack is measured', () => {
    expect(runArguments({ ...run, targets: [], stack: 'postgres,rabbit', allScenarios: true })).toEqual([
      'semantic-cucumber',
      'run',
      '--reports',
      '/tmp/r',
      '--no-serve',
      '--stack',
      'postgres,rabbit',
      '--all-scenarios',
    ]);
  });
});
