import { describe, expect, it } from 'vitest';
import { withoutCucumberGlobWarning } from '../../../src/entry-points/cli/quiet-warnings';

describe('the warnings a run prints', () => {
  const emitted: unknown[][] = [];
  const emit = withoutCucumberGlobWarning((...args: unknown[]) => void emitted.push(args));

  // Cucumber 13 lists its paths with node:fs glob, experimental under Node 22: a line about Node, none about the suite.
  it('leaves out the one Node prints when Cucumber lists its paths with fs.glob', () => {
    emit('glob is an experimental feature and might change at any time', 'ExperimentalWarning');
    emit(Object.assign(new Error('glob is an experimental feature and might change at any time'), { name: 'ExperimentalWarning' }));

    expect(emitted).toEqual([]);
  });

  it('keeps every other warning', () => {
    emit('The punycode module is deprecated', 'DeprecationWarning');
    emit('Type Stripping is an experimental feature', 'ExperimentalWarning');

    expect(emitted).toHaveLength(2);
  });
});
