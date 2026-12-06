import { describe, expect, it } from 'vitest';
import { camelCase, kebabCase, labelOf, pascalCase, wordsOf } from '../../../src/authoring/planning/naming';

describe('naming a generated declaration', () => {
  it('reads the same words however the name is written', () => {
    for (const written of ['stock cache', 'stock-cache', 'stock_cache', 'stockCache', 'StockCache']) {
      expect(wordsOf(written)).toEqual(['stock', 'cache']);
    }
  });

  it('writes a class, a variable, a file and a label from them', () => {
    expect(pascalCase('stock cache')).toBe('StockCache');
    expect(camelCase('order-api')).toBe('orderApi');
    expect(kebabCase('TaskDetail')).toBe('task-detail');
    expect(labelOf('task-detail')).toBe('Task detail');
  });
});
