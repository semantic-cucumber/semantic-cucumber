import { describe, expect, it } from 'vitest';
import { bodyContains, containsJsonPath } from '../../src/http/body-match';
import { CONTAINS_CASES } from './body-match.cases';

describe('bodyContains', () => {
  for (const { body, carries, why } of CONTAINS_CASES) {
    it(`${carries ? 'matches' : 'refuses'} a body with ${why}`, () => {
      expect(bodyContains(body, { a: 1, b: 2 })).toBe(carries);
    });
  }

  it('reads an array value as one of its values', () => {
    expect(bodyContains({ noticeId: 4102 }, { noticeId: [4101, 4102] })).toBe(true);
    expect(bodyContains({ noticeId: 1 }, { noticeId: [4101, 4102] })).toBe(false);
  });

  it('matches a null value only where the field is null', () => {
    expect(bodyContains({ expectedBack: null }, { expectedBack: null })).toBe(true);
    expect(bodyContains({ expectedBack: 3 }, { expectedBack: null })).toBe(false);
  });
});

describe('containsJsonPath', () => {
  it('writes the whole motif as one filter, its values on the same object', () => {
    expect(containsJsonPath({ a: 1, b: 'x' })).toBe('$..[?(@["a"] == 1 && @["b"] == "x")]');
  });

  it('writes an array value as a disjunction', () => {
    expect(containsJsonPath({ noticeId: [1, 2] })).toBe('$..[?((@["noticeId"] == 1 || @["noticeId"] == 2))]');
  });

  it('quotes a key JSONPath would not read bare', () => {
    expect(containsJsonPath({ 'template-id': 7 })).toBe('$..[?(@["template-id"] == 7)]');
  });
});
