import { describe, expect, it } from 'vitest';
import { resultNatureOf } from '../../../src/runtime/observed-values/result-natures';

describe('what the result of a method of an array proves', () => {
  it.each(['filter', 'slice', 'toSorted', 'toReversed'])('is a selection after %s', (method) => {
    expect(resultNatureOf(method)).toBe('selection');
  });

  it.each(['map', 'flatMap'])('is derived after %s', (method) => {
    expect(resultNatureOf(method)).toBe('derived');
  });

  it('depends after concat on what was joined', () => {
    expect(resultNatureOf('concat')).toBe('joined');
  });

  it.each<string | symbol>(['find', 'at', 'flat', 'some', 'indexOf', 'join', 'length', 'constructor', 'toString', Symbol.iterator])('is no collection to verify after %s', (method) => {
    expect(resultNatureOf(method)).toBeUndefined();
  });
});
