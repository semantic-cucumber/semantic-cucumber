import { describe, expect, it } from 'vitest';
import { optionAsked } from '../../src/vocabulary/option-asked';

const options = [
  { value: '1', label: '2' },
  { value: '2', label: 'Two' },
];
const asked = (text: string) => optionAsked(options, text, (option) => option);

describe('the option a choice designates', () => {
  it('is the one of that value, before one of that label', () => {
    expect(asked('2')).toBe(options[1]);
  });

  it('is found by its label where no value is that text', () => {
    expect(asked('Two')).toBe(options[1]);
    expect(asked('three')).toBeUndefined();
  });
});
