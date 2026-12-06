import { describe, expect, it } from 'vitest';
import { identityOf, runKeyOf, scenarioKey } from '../../src/vocabulary/scenario-identity';

const located = (id: string, line: number) => ({ id, location: { line } });

const document = {
  feature: {
    children: [
      { scenario: located('plain', 3) },
      {
        rule: {
          children: [
            { scenario: { ...located('outline', 10), examples: [{ tableBody: [located('row-a', 14), located('row-b', 15)] }] } },
          ],
        },
      },
    ],
  },
};

describe('scenarioKey', () => {
  it('keeps the folder of the file and its name, then the line and the name', () => {
    expect(scenarioKey('features/checkout/read.feature', 7, 'Lire')).toBe('checkout/read.feature:7|Lire');
    // The analysis (relative to its root) and the run (relative to the cwd) fall on the same key.
    expect(scenarioKey('/abs/test/integration/features/checkout/read.feature', 7, 'Lire')).toBe('checkout/read.feature:7|Lire');
    expect(scenarioKey('test\\integration\\features\\checkout\\read.feature', 7, 'Lire')).toBe('checkout/read.feature:7|Lire');
  });

  // One key for both, their scenarios at the same line merged into one, with the steps of both.
  it('tells apart two files of one name in two folders', () => {
    expect(scenarioKey('features/merchandiser/list.feature', 3, 'List')).not.toBe(scenarioKey('features/customer/list.feature', 3, 'List'));
  });

  it('keeps a file without a folder as it is', () => {
    expect(scenarioKey('read.feature', 7, 'Lire')).toBe('read.feature:7|Lire');
  });
});

describe('runKeyOf', () => {
  it('files a scenario under the key its model gives it', () => {
    expect(runKeyOf({ key: 'ordering/cancel.feature:12|Cancel', feature: 'features/ordering/cancel.feature', scenario: 'Cancel' })).toBe('ordering/cancel.feature:12|Cancel');
  });

  it('files a scenario of a model frozen before the keys under its file name and its name', () => {
    expect([runKeyOf({ feature: 'features/ordering/cancel.feature', scenario: 'Cancel' }), runKeyOf({ feature: 'cancel.feature' }), runKeyOf({})]).toEqual(['cancel.feature|Cancel', 'cancel.feature|', '|']);
  });
});

describe('identityOf', () => {
  it('takes the line the pickle carries when Cucumber locates it', () => {
    const identity = identityOf({ gherkinDocument: document, pickle: { uri: 'a.feature', name: 'S', astNodeIds: ['plain'], location: { line: 42 } } });

    expect(identity).toEqual({ feature: 'a.feature', scenario: 'S', line: 42 });
  });

  it('finds the line of the scenario by its node in the document otherwise', () => {
    expect(identityOf({ gherkinDocument: document, pickle: { astNodeIds: ['plain'] } }).line).toBe(3);
  });

  it('finds the line of an outline case at its Examples row, inside a rule', () => {
    expect(identityOf({ gherkinDocument: document, pickle: { astNodeIds: ['outline', 'row-b'] } }).line).toBe(15);
  });

  it('gives line 0 when the pickle points at no known node', () => {
    expect(identityOf({ gherkinDocument: document, pickle: { astNodeIds: ['unknown'] } }).line).toBe(0);
  });
});
