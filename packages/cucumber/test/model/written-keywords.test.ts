import { describe, expect, it } from 'vitest';
import { keywordOfRole, writtenKeywordsOf } from '../../src/model/written-keywords';

describe('the keyword of each step, as its feature writes it', () => {
  it('is the word written, whatever the role: a Given after a Given, a But, a word of another language', () => {
    const written = [
      { text: 'a shop', line: 2, keyword: 'Given', role: 'context' },
      { text: 'a cart', line: 6, keyword: 'Given', role: 'context' },
      { text: 'a book', line: 7, keyword: 'Et', role: 'context' },
      { text: 'the order is placed', line: 8, keyword: 'When', role: 'action' },
      { text: 'it is not shipped', line: 9, keyword: 'But', role: 'outcome' },
    ];

    expect(writtenKeywordsOf(written, 5)).toEqual(['Given', 'Given', 'Et', 'When', 'But']);
  });

  it('is told by the role for a model that keeps none, And after the same role, the scenario starting anew after its Background', () => {
    const unworded = [
      { text: 'a shop', line: 2, role: 'context' },
      { text: 'a cart', line: 6, role: 'context' },
      { text: 'a book', line: 7, role: 'context' },
      { text: 'the order is placed', line: 8, role: 'action' },
      { text: 'it is placed', line: 9, role: 'outcome' },
      { text: 'a free text', line: 10, role: 'unknown' },
    ];

    expect(writtenKeywordsOf(unworded, 5)).toEqual(['Given', 'Given', 'And', 'When', 'Then', '*']);
  });

  it('runs the Background and the scenario together when nothing tells where the scenario begins', () => {
    expect(writtenKeywordsOf([{ text: 'a shop', line: 2, role: 'context' }, { text: 'a cart', line: 6, role: 'context' }], undefined)).toEqual(['Given', 'And']);
  });
});

describe('the keyword a role stands for, where a step is quoted alone', () => {
  it('is Given, When or Then, and a star for a step of no role', () => {
    expect(['context', 'action', 'outcome', 'unknown', undefined].map(keywordOfRole)).toEqual(['Given', 'When', 'Then', '*', '*']);
  });
});
