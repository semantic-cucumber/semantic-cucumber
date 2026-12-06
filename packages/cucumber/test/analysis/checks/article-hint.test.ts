import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { articleHint, describeArticleHints } from '../../../src/analysis/checks/article-hint';
import { StepMatcher } from '../../../src/analysis/phrases/matcher';

const en = createTranslator(CATALOGS.en, 'en');
const matcher = new StepMatcher([], ['customer', 'merchandiser']);

describe('articleHint', () => {
  it('suggests the optional article when the step writes it before the actor', () => {
    expect(articleHint('the customer receives 204', ['{customer} receives {int}'], matcher)).toEqual({
      phrase: '{customer} receives {int}',
      placeholder: '(the ){customer}',
    });
  });

  it('suggests the article the step actually writes', () => {
    expect(articleHint('a customer receives 204', ['{actor} receives {int}'], matcher)?.placeholder).toBe('(a ){actor}');
  });

  it('suggests nothing when the step already matches a phrase', () => {
    expect(articleHint('Alice receives 204', ['{actor} receives {int}'], matcher)).toBeUndefined();
  });

  it('suggests nothing when the phrase already writes the article', () => {
    expect(articleHint('the the customer receives 204', ['the {customer} receives {int}'], matcher)).toBeUndefined();
  });

  it('suggests nothing when the article is not what keeps the step from matching', () => {
    expect(articleHint('the customer is paid 204', ['{customer} receives {int}'], matcher)).toBeUndefined();
  });

  it('never moves an article before a placeholder that holds no actor', () => {
    expect(articleHint('the order the 204 is paid', ['the order {id:int} is paid'], matcher)).toBeUndefined();
  });
});

describe('describeArticleHints', () => {
  it('lists each undefined step an article keeps from matching, with the phrase to fix', () => {
    const lines = describeArticleHints(
      ['the customer receives 204', 'nothing like it'],
      ['{customer} receives {int}'],
      matcher,
      en,
    );

    expect(lines).toHaveLength(3);
    expect(lines[2]).toContain('the customer receives 204');
    expect(lines[2]).toContain('(the ){customer}');
  });

  it('says nothing when no undefined step owes to an article', () => {
    expect(describeArticleHints(['nothing like it'], ['{customer} receives {int}'], matcher, en)).toEqual([]);
  });
});
