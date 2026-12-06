import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { captureGroupSources, describeParameterTypeCoincidences, parameterTypeCoincidences, registryOwner, staticRegistry } from '../../../src/analysis/checks/parameter-type-coincidences';
import type { SuiteParameterType } from '../../../src/vocabulary/steps/suite-definitions';

/** Cucumber's arbitration over its built-in types plus the suite's ones. */
const ownedBy = (types: readonly SuiteParameterType[]) =>
  registryOwner(staticRegistry(types), (name) => types.some((type) => type.name === name));

const checkout = { pattern: /^the comment of (the customer's|another) account is "([^"]*)"$/, file: 'steps/checkout.steps.ts', line: 12 };
const account = { name: 'account', regexps: ["the customer's|another"] };

describe('parameterTypeCoincidences', () => {
  it('reports a regex step’s group that a suite type with the same pattern takes', () => {
    expect(parameterTypeCoincidences([checkout], ownedBy([account]))).toEqual([
      {
        type: 'account',
        group: "the customer's|another",
        rank: 1,
        step: checkout.pattern.source,
        file: 'steps/checkout.steps.ts',
        line: 12,
      },
    ]);
  });

  it('reports nothing when the type’s pattern differs, even by one character', () => {
    expect(parameterTypeCoincidences([checkout], ownedBy([{ name: 'account', regexps: ["the customer's account|another account"] }]))).toEqual([]);
  });

  it('looks only at top-level groups, as Cucumber does', () => {
    const nested = { pattern: /^reserve (([0-9]+) units)$/, file: 'steps/a.ts', line: 1 };

    expect(parameterTypeCoincidences([nested], ownedBy([{ name: 'count', regexps: ['[0-9]+'] }]))).toEqual([]);
  });

  it('reports nothing without a suite type', () => {
    expect(parameterTypeCoincidences([checkout], ownedBy([]))).toEqual([]);
  });

  it('leaves to {int} the (\\d+) group a suite type also declares: Cucumber prefers it', () => {
    const status = { pattern: /^the response status is (\d+)$/, file: 'steps/http.ts', line: 3 };

    expect(parameterTypeCoincidences([status], ownedBy([{ name: 'outcome', regexps: ['\\d+'] }]))).toEqual([]);
  });

  it('names the suite type when two types tie for the group', () => {
    const owner = ownedBy([
      { name: 'account', regexps: ["the customer's|another"] },
      { name: 'accountOwnership', regexps: ["the customer's|another"] },
    ]);

    expect(parameterTypeCoincidences([checkout], owner)[0]?.type).toBe('account');
  });
});

describe('captureGroupSources', () => {
  it('splits groups with Cucumber’s parser: classes, escapes and non-capturing groups included', () => {
    expect(captureGroupSources(/^a (b\)|c) (?:d) ([^)]+) "(.*)"$/)).toEqual(['b\\)|c', '[^)]+', '.*']);
  });
});

describe('describeParameterTypeCoincidences', () => {
  const translate = createTranslator(CATALOGS.en, 'en');

  it('names the type, the group and its rank, the location, and the remedy', () => {
    const lines = describeParameterTypeCoincidences(parameterTypeCoincidences([checkout], ownedBy([account])), translate);

    expect(lines[0]).toBe("⚠ 1 regex group is converted by a parameter type: the step receives that type's value, not the text.");
    expect(lines[1]).toBe("    steps/checkout.steps.ts:12  group 1  (the customer's|another) → {account}");
    expect(lines[2]).toContain('rewrite the step as a Cucumber expression');
  });

  it('says nothing when there is nothing', () => {
    expect(describeParameterTypeCoincidences([], translate)).toEqual([]);
  });
});

// Two groups of one regex taken over alike read as one line printed twice.
describe('two capture groups of one step', () => {
  it('are told apart by their rank', () => {
    const kafka = { pattern: /^the following event (\S+) is sent on topic (\S+) with the payload$/, file: 'steps/kafka.steps.ts', line: 9 };

    const found = parameterTypeCoincidences([kafka], ownedBy([{ name: 'action', regexps: ['\\S+'] }]));

    expect(found.map((coincidence) => coincidence.rank)).toEqual([1, 2]);
  });

  it('read as one line that names both ranks', () => {
    const kafka = { pattern: /^the following event (\S+) is sent on topic (\S+) with the payload$/, file: 'steps/kafka.steps.ts', line: 9 };
    const translate = createTranslator(CATALOGS.en, 'en');

    const lines = describeParameterTypeCoincidences(parameterTypeCoincidences([kafka], ownedBy([{ name: 'action', regexps: ['\\S+'] }])), translate);

    expect(lines.slice(1, -1)).toEqual(['    steps/kafka.steps.ts:9  groups 1, 2  (\\S+) → {action}']);
  });
});
