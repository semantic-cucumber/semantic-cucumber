import { describe, expect, it } from 'vitest';
import { throughout } from '../../src/index';

describe('throughout', () => {
  it('holds a check over the window it is given, read again at the pace it is given', () => {
    expect(throughout('3s')).toMatchObject({ holdFor: 3_000 });
    expect(throughout('3s', '500ms')).toEqual({ holdFor: 3_000, pollEvery: 500 });
    expect(throughout(3_000, 500)).toEqual({ holdFor: 3_000, pollEvery: 500 });
  });

  it('refuses what is not a duration, saying what it expected', () => {
    expect(() => throughout('three seconds' as never)).toThrow(/is not a duration/);
  });
});
