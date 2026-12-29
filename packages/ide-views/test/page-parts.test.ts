// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';

import { byId } from '../src/scripts/dom-element';
import { pageTexts } from '../src/scripts/page-texts';

describe('a page whose host left out a part its script needs', () => {
  it('names the element missing', () => {
    expect(() => byId('gutter')).toThrow('"gutter"');
  });

  it('says it carries no texts', () => {
    expect(() => pageTexts()).toThrow('pageDocument');
  });
});
