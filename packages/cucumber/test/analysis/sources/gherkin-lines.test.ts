import fs from 'node:fs';
import path from 'node:path';
import { AstBuilder, GherkinClassicTokenMatcher, Parser } from '@cucumber/gherkin';
import { IdGenerator } from '@cucumber/messages';
import { describe, expect, it } from 'vitest';
import { readGherkinLines, writtenKeyword } from '../../../src/analysis/sources/gherkin-lines';

const DEMO_SHOP = path.resolve(__dirname, '../../../../../apps/demo-shop');

/** The 0-based lines Cucumber's own parser reads a step on, its Backgrounds and its Rules included. */
function parsedStepLines(feature: string): number[] {
  const document = new Parser(new AstBuilder(IdGenerator.uuid()), new GherkinClassicTokenMatcher()).parse(feature);
  type Child = { background?: { steps: readonly { location: { line: number } }[] }; scenario?: { steps: readonly { location: { line: number } }[] }; rule?: { children: readonly Child[] } };
  const stepsOf = (children: readonly Child[]): number[] =>
    children.flatMap((child) => [...(child.background?.steps ?? []), ...(child.scenario?.steps ?? [])].map((step) => step.location.line - 1).concat(stepsOf(child.rule?.children ?? [])));
  return stepsOf((document.feature?.children ?? []) as readonly Child[]).sort((left, right) => left - right);
}

const readStepLines = (feature: string) => readGherkinLines(feature).flatMap((line, index) => (line.kind === 'step' ? [index] : []));

const FRENCH = `# language: fr
Fonctionnalité: Les commandes

  Contexte:
    Soit Ada is a client

  Scénario: Ada lit l'écho
    Quand Ada reads the echo
    Alors Ada receives 200
    Et the service answered

  Plan du scénario: Ada lit la page <page>
    Lorsqu'Ada reads the page "<page>"

    Exemples:
      | page |
      | 2    |
`;

const kinds = (text: string) => readGherkinLines(text).map((line) => (line.kind === 'heading' ? `${line.heading} ${line.title}` : line.kind === 'step' ? `${line.step} ${line.text}` : 'other'));

describe('the lines of a feature, read in the language it declares', () => {
  it('reads the headings and steps of a French feature as the parser would', () => {
    expect(kinds(FRENCH)).toEqual([
      'other',
      'feature Les commandes',
      'other',
      'background ',
      'given Ada is a client',
      'other',
      "scenario Ada lit l'écho",
      'when Ada reads the echo',
      'then Ada receives 200',
      'and the service answered',
      'other',
      'outline Ada lit la page <page>',
      'when Ada reads the page "<page>"',
      'other',
      'examples ',
      'other',
      'other',
      'other',
    ]);
  });

  it('reads English when the feature declares no language, Example and Scenarios included', () => {
    expect(kinds('Feature: F\n  Example: E\n    Given a\n    * b\n  Scenario Outline: O\n    When c\n    Scenarios:\n')).toEqual([
      'feature F',
      'scenario E',
      'given a',
      'star b',
      'outline O',
      'when c',
      'examples ',
      'other',
    ]);
  });

  it('gives where the text of a step starts and ends on its line', () => {
    const step = readGherkinLines('# language: fr\nFonctionnalité: F\n  Scénario: S\n    Étant donné que  Ada is a client  \n')[3];

    expect(step).toMatchObject({ kind: 'step', keyword: 'Étant donné que', text: 'Ada is a client', textStart: 21, textEnd: 36 });
  });

  it('reads a line half written as nothing rather than failing the rest of the feature', () => {
    expect(kinds('# language: fr\nFonctionnalité: F\n  Scénar\n  Scénario: S\n    Soi\n    Soit a\n')).toEqual(['other', 'feature F', 'other', 'scenario S', 'other', 'given a', 'other']);
  });

  it('reads English for a language Gherkin does not know', () => {
    expect(kinds('# language: xx\nFeature: F\n')).toEqual(['other', 'feature F', 'other']);
  });
});

describe('the steps of a feature, read line by line', () => {
  const features = fs
    .readdirSync(DEMO_SHOP, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.feature') && !file.includes('node_modules') && !file.includes('dist/'));

  it.each(features)('are those Cucumber parses in %s', (file) => {
    const feature = fs.readFileSync(path.join(DEMO_SHOP, file), 'utf8');

    expect(readStepLines(feature)).toEqual(parsedStepLines(feature));
  });

  it('are none in the description of a feature, of a rule, or of examples', () => {
    const feature = ['Feature: Orders', '  When inventory confirms, shipping ships.', '  Rule: Paid', '    Given a rule told in words', '    Scenario: One', '      When Alice pays', '      Examples: none', '      Then a sentence of the examples'].join('\n');

    expect(readStepLines(feature)).toEqual([5]);
  });

  it('are none in a doc string, whatever its lines start with', () => {
    const feature = ['Feature: Orders', '  Scenario: One', '    When Alice sends:', '      """', '      When a line looks like a step', '      Scenario: or a heading', '      """', '    Then the mail is sent', '    And she writes:', '      ```json', '      Given nothing', '      ```', '    Then done'].join('\n');
    const read = readGherkinLines(feature);

    expect(readStepLines(feature)).toEqual([2, 7, 8, 12]);
    expect(read[5]).toEqual({ kind: 'other' });
  });

  it('opens no doc string on a delimiter written in a description, the scenarios after it read', () => {
    const feature = ['Feature: Orders', '  Background:', '    ```', '    Given Alice is a customer', '  Scenario: A', '    A description quoting', '    """', '    When Alice pays', '  Scenario: B', '    Then done'].join('\n');

    expect(readStepLines(feature)).toEqual(parsedStepLines(feature));
    expect(readGherkinLines(feature)[8]).toMatchObject({ kind: 'heading', heading: 'scenario', title: 'B' });
  });

  it('keeps reading the feature after a doc string typed and not closed yet', () => {
    const feature = ['Feature: Orders', '  Scenario: A', '    When Alice sends:', '      """', '      half written', '  Scenario: B', '    Then done'].join('\n');

    expect(readGherkinLines(feature)[5]).toMatchObject({ kind: 'heading', title: 'B' });
    expect(readStepLines(feature)).toEqual([2, 6]);
  });

  it('reads the steps of a doc string closed by a delimiter of its own kind only', () => {
    const feature = ['Feature: Orders', '  Scenario: One', '    When Alice sends:', '      """', '      ```', '      When still inside', '      """', '    Then done'].join('\n');

    expect(readStepLines(feature)).toEqual([2, 7]);
  });
});

describe('the keyword a feature writes a step with', () => {
  it('is the first of its language, without the star', () => {
    expect([writtenKeyword(FRENCH, 'given'), writtenKeyword(FRENCH, 'and')]).toEqual(['Soit', 'Et']);
    expect([writtenKeyword('Feature: F\n', 'given'), writtenKeyword('Feature: F\n', 'and')]).toEqual(['Given', 'And']);
  });
});
