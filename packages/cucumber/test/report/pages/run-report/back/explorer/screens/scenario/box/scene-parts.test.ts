import { describe, expect, it } from 'vitest';
import { familyClass } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/box/SceneParts';

describe('the colour of a tile in a Box', () => {
  it('paints a browser storage as the data it is, like a database or a cache', () => {
    expect(familyClass('storage')).toBe(familyClass('database'));
    expect(familyClass('cache')).toBe('fam-base');
  });
});
