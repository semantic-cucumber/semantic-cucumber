import { describe, expect, it } from 'vitest';
import { scenarioKey } from '../../../src/vocabulary/scenario-identity';
import type { StepOccurrence } from '../../../src/analysis/sources/feature-corpus';
import { StepMatcher } from '../../../src/analysis/phrases/matcher';
import { analyse, describeFinding, describeUnmatched } from '../../../src/analysis/checks/role-check';
import type { StepDeclaration } from '../../../src/analysis/declarations/step-declarations';
import { CATALOGS, createTranslator } from '../../../src/i18n';

const french = createTranslator(CATALOGS.fr, 'fr');

const declaration = (over: Partial<StepDeclaration> = {}): StepDeclaration => ({
  pattern: 'an order numbered {string} exists',
  source: 'an order numbered {string} exists',
  role: 'context',
  file: 'steps/order.steps.ts',
  line: 12,
  ...over,
});

const occurrence = (over: Partial<StepOccurrence> = {}): StepOccurrence => ({
  text: 'an order numbered "A-1024" exists',
  role: 'context',
  feature: 'features/order.feature',
  scenario: 'Cancel an order',
  line: 4,
  scenarioLine: 3,
  key: scenarioKey('features/order.feature', 3, 'Cancel an order'),
  ...over,
});

describe('analyse', () => {
  it('reports nothing when declaration and use agree', () => {
    expect(analyse([declaration()], [occurrence()]).findings).toEqual([]);
  });

  it('reports a context used as an outcome, with both positions', () => {
    const { findings } = analyse([declaration()], [occurrence({ role: 'outcome' })]);

    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
      declared: 'context',
      used: 'outcome',
      declaredAt: 'steps/order.steps.ts:12',
    });
    expect(findings[0]?.occurrences[0]).toMatchObject({ feature: 'features/order.feature', line: 4 });
  });

  it('groups the uses of one sentence and sorts them by frequency', () => {
    const { findings } = analyse(
      [declaration(), declaration({ pattern: 'rare {string}', source: 'rare {string}', line: 30 })],
      [
        occurrence({ role: 'outcome' }),
        occurrence({ role: 'outcome', scenario: 'Un autre', line: 9 }),
        occurrence({ text: 'rare "x"', role: 'outcome', line: 20 }),
      ],
    );

    expect(findings.map((f) => f.occurrences.length)).toEqual([2, 1]);
  });

  // An expression the analysis could not read must not become an accusation: count it, do not judge it.
  it('counts without reporting the steps no declaration covers', () => {
    const result = analyse([declaration()], [occurrence({ text: 'quelque chose d’inconnu' })]);

    expect(result.unmatched).toHaveLength(1);
    expect(result.findings).toEqual([]);
  });

  it('matches a sentence with the project’s parameter types', () => {
    const declared = declaration({ pattern: 'the order history of {shop} is empty', source: 'the order history of {shop} is empty', role: 'outcome' });
    const use = occurrence({ text: 'the order history of Acme Store is empty', role: 'outcome' });

    const result = analyse([declared], [use], { parameterTypes: [{ name: 'shop', regexp: '[A-Z]\\w+ Store' }] });

    expect(result.unmatched).toEqual([]);
  });

  it('says which type is missing for a step only a declaration with an unknown type would cover', () => {
    const declared = declaration({ pattern: 'the order history of {shop} is empty', source: 'the order history of {shop} is empty', role: 'outcome' });
    const use = occurrence({ text: 'the order history of Acme Store is empty', role: 'outcome' });

    expect(analyse([declared], [use]).unmatched).toEqual([{ occurrence: use, unknownTypes: ['shop'] }]);
  });

  it('ignores a step without role — the generic keyword expresses no intent', () => {
    const result = analyse([declaration()], [occurrence({ role: undefined })]);

    expect(result).toMatchObject({ unmatched: [], findings: [] });
  });

  it('returns the analysed volume', () => {
    const result = analyse([declaration()], [occurrence(), occurrence()]);

    expect(result).toMatchObject({ steps: 2, declarations: 1 });
  });
});

describe('describeFinding', () => {
  it('names the keywords and locates both ends', () => {
    const [phrase, declaredLine, usedLine, whereLine] = describeFinding({
      source: 'an order exists',
      declared: 'context',
      used: 'outcome',
      declaredAt: 'steps/order.steps.ts:12',
      occurrences: [occurrence({ role: 'outcome' })],
    }, french);

    expect(phrase).toBe('« an order exists »');
    expect(declaredLine).toContain('déclarée avec Given — steps/order.steps.ts:12');
    expect(usedLine).toContain('employée sous Then');
    expect(whereLine).toContain('features/order.feature:4  Cancel an order');
  });

  // The question depends on the use, not always the one of a Given under Then.
  it('asks the question of the use, specific to the role the sentence is used under', () => {
    const asked = (used: 'context' | 'action' | 'outcome') =>
      describeFinding({ source: 'an order exists', declared: used === 'context' ? 'outcome' : 'context', used, declaredAt: 'f.ts:1', occurrences: [occurrence({ role: used })] }, french).at(-1);

    expect(asked('outcome')).toContain('Employée comme résultat');
    expect(asked('context')).toContain('Employée comme contexte');
    expect(asked('action')).toContain('Employée comme When');
  });

  it('abbreviates beyond three uses', () => {
    const lines = describeFinding({
      source: 'an order exists',
      declared: 'context',
      used: 'outcome',
      declaredAt: 'f.ts:1',
      occurrences: Array.from({ length: 7 }, () => occurrence({ role: 'outcome' })),
    }, french);

    expect(lines.at(-2)).toBe('    … et 4 autres');
  });
});

describe('StepMatcher', () => {
  it('matches a Cucumber Expression', () => {
    expect(new StepMatcher().matches('an order numbered "A-1024" exists', 'an order numbered {string} exists')).toBe(true);
  });

  it('matches a regular expression', () => {
    expect(new StepMatcher().matches('a merchandiser calls GET /v1/order', /^a merchandiser calls (GET|POST) (\S+)$/)).toBe(true);
  });

  it('refuses what does not match', () => {
    expect(new StepMatcher().matches('autre chose', 'an order numbered {string} exists')).toBe(false);
  });

  // A parameter type only the project knows: asserting nothing beats a wrong conclusion.
  it('stays silent on an unknown parameter type', () => {
    expect(new StepMatcher().matches('the order A-1024', 'the order {order}')).toBe(false);
  });
});

describe('describeUnmatched', () => {
  it('lists each sentence once, its position first, its count, and its reason when it is not a missing definition', () => {
    const unknownStep = occurrence({ text: 'the order history of Acme is empty', line: 7 });
    const lines = describeUnmatched(
      [
        { occurrence: unknownStep, unknownTypes: ['shop'] },
        { occurrence: { ...unknownStep, line: 9 }, unknownTypes: ['shop'] },
        { occurrence: occurrence({ text: 'nothing like it', line: 3 }), unknownTypes: [] },
      ],
      french,
    );

    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('the order history of Acme is empty');
    expect(lines[0]).toContain('×2');
    expect(lines[0]).toContain('features/order.feature:7');
    expect(lines[0]).toContain('type de paramètre inconnu {shop}');
    expect(lines[1]).toBe('features/order.feature:3   nothing like it');
    expect(lines[0]?.indexOf('the order history')).toBe(lines[1]?.indexOf('nothing like it'));
  });

  it('says the article prevents the match rather than a missing definition', () => {
    const lines = describeUnmatched(
      [
        {
          occurrence: occurrence({ text: 'the customer receives 204' }),
          unknownTypes: [],
          articleHint: { phrase: '{customer} receives {int}', placeholder: '(the ){customer}' },
        },
      ],
      french,
    );

    expect(lines[0]).toContain('vouliez-vous (the ){customer}');
    expect(lines[0]).not.toContain('aucune définition lue');
  });

  it('spots in analysis the sentence an article prevents from matching', () => {
    const { unmatched } = analyse(
      [declaration({ pattern: '{customer} receives {int}', role: 'outcome' })],
      [occurrence({ text: 'the customer receives 204', role: 'outcome' })],
      { actorTypes: ['customer'] },
    );

    expect(unmatched[0]?.articleHint?.placeholder).toBe('(the ){customer}');
  });

  it('summarises beyond ten distinct sentences', () => {
    const steps = Array.from({ length: 12 }, (_, i) => ({ occurrence: occurrence({ text: `phrase ${i}` }), unknownTypes: [] }));

    expect(describeUnmatched(steps, french).at(-1)).toBe('… et 2 autres');
  });
});
