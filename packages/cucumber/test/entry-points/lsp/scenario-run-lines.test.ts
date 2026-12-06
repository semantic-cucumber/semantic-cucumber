import { describe, expect, it } from 'vitest';
import { readFeature } from '../../../src/analysis/sources/feature-corpus';
import type { ProjectSources } from '../../../src/analysis/sources/project-sources';
import { readScenarioRunLines } from '../../../src/entry-points/lsp/workspace/feature-steps';

const linesAndBlocks = (feature: string) => readScenarioRunLines(feature).map(({ line, blockLine }) => ({ line, blockLine }));

describe('the lines a run keys the scenarios of a feature by', () => {
  it('a scenario by its heading, an outline by each example row, its header left out', () => {
    const feature = [
      'Feature: Orders',
      '',
      '  Background:',
      '    Given Alice is a customer',
      '',
      '  Scenario: One order',
      '    When Alice orders',
      '',
      '  Scenario Outline: Several orders',
      '    When Alice orders <count> items',
      '',
      '    Examples: few',
      '      | count |',
      '      | 1     |',
      '      | 2     |',
      '',
      '    Examples: many',
      '      | count |',
      '      | 50    |',
    ].join('\n');

    expect(linesAndBlocks(feature)).toEqual([
      { line: 5, blockLine: 5 },
      { line: 13, blockLine: 8 },
      { line: 14, blockLine: 8 },
      { line: 18, blockLine: 8 },
    ]);
  });

  it('reads the scenarios of a rule', () => {
    const feature = ['Feature: Orders', '  Rule: Paid', '    Scenario: Paid order', '      When Alice pays'].join('\n');

    expect(linesAndBlocks(feature)).toEqual([{ line: 2, blockLine: 2 }]);
  });

  it('names each as the run does: an outline row by its title with its values, in brackets when the title holds none', () => {
    const feature = [
      'Feature: Orders',
      '  Scenario: One order',
      '    When Alice orders',
      '  Scenario Outline: Alice orders <count> items',
      '    When Alice orders <count> items',
      '    Examples:',
      '      | count |',
      '      | 1     |',
      '      | 2     |',
      '  Scenario Outline: A refused code',
      '    Then the code <code> is refused',
      '    Examples:',
      '      | code  | why   |',
      '      | a\\|b | bar   |',
      '      | 404   | none  |',
    ].join('\n');

    expect(readScenarioRunLines(feature).map(({ line, name }) => [line, name])).toEqual([
      [1, 'One order'],
      [7, 'Alice orders 1 items'],
      [8, 'Alice orders 2 items'],
      [13, 'A refused code [a|b, bar]'],
      [14, 'A refused code [404, none]'],
    ]);
  });

  it('names each with the name the analysis gives the scenario of that line', () => {
    const feature = [
      'Feature: Orders',
      '  Scenario: One order',
      '    When Alice orders',
      '  Scenario Outline: Alice orders <count> items',
      '    When Alice orders <count> items',
      '    Examples:',
      '      | count |',
      '      | 1     |',
      '  Scenario Outline: A refused code',
      '    Then the code <code> is refused',
      '    Examples:',
      '      | code  | why   |',
      '      | a\\|b | bar   |',
    ].join('\n');
    const sources: ProjectSources = { read: () => feature, isFile: () => true, list: () => [] };
    const analysed = new Map(readFeature('/project/features/orders.feature', '/project', sources).map((step) => [Number(step.key.split('|')[0]!.split(':').at(-1)), step.scenario]));

    expect(readScenarioRunLines(feature).map(({ line, name }) => [line + 1, name])).toEqual([...analysed]);
  });

  it('gives each the lines of every scenario of its name in the feature', () => {
    const feature = ['Feature: Orders', '  Rule: Paid', '    Scenario: Same', '  Rule: Unpaid', '    Scenario: Other', '    Scenario: Same'].join('\n');

    expect(readScenarioRunLines(feature).map(({ name, homonyms }) => [name, homonyms])).toEqual([['Same', [2, 5]], ['Other', [4]], ['Same', [2, 5]]]);
  });
});
