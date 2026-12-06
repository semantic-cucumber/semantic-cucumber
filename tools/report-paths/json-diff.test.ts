import { describe, expect, it } from 'vitest';
import { differencesBetween, differencesByBranch } from './json-diff';

describe('the differences between two models', () => {
  it('finds none between equal values, whatever the order of their keys', () => {
    expect(differencesBetween({ a: 1, b: { c: [1, 2] } }, { b: { c: [1, 2] }, a: 1 })).toEqual([]);
  });

  it('names the path of a value that changed', () => {
    expect(differencesBetween({ http: { total: 2 } }, { http: { total: 3 } })).toEqual([{ path: 'http.total', rebuilt: 2, frozen: 3 }]);
  });

  it('names a key present on one side only, the other side undefined', () => {
    expect(differencesBetween({ a: 1 }, { a: 1, b: null })).toEqual([{ path: 'b', rebuilt: undefined, frozen: null }]);
  });

  it('indexes the items of an array, and names the extra items of the longer one', () => {
    expect(differencesBetween({ list: [1, 2] }, { list: [1, 5, 6] })).toEqual([
      { path: 'list[1]', rebuilt: 2, frozen: 5 },
      { path: 'list[2]', rebuilt: undefined, frozen: 6 },
    ]);
  });

  it('stops at a value whose kind changed rather than descending into it', () => {
    expect(differencesBetween({ http: null }, { http: { total: 2 } })).toEqual([{ path: 'http', rebuilt: null, frozen: { total: 2 } }]);
  });
});

describe('the differences grouped by branch of the model', () => {
  it('counts them under the first key of their path, array indexes left out', () => {
    const differences = [
      { path: 'scenarios[3].status', rebuilt: 'passed', frozen: 'failed' },
      { path: 'scenarios[7].status', rebuilt: 'passed', frozen: 'failed' },
      { path: 'http.total', rebuilt: 2, frozen: 3 },
    ];
    expect(differencesByBranch(differences)).toEqual([
      { branch: 'scenarios', count: 2, paths: ['scenarios[].status'] },
      { branch: 'http', count: 1, paths: ['http.total'] },
    ]);
  });
});
