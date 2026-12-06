import { describe, expect, it } from 'vitest';
import { elementUseOf } from '../../../../src/model/judgements/project/element-use';

describe('a declared action no screen showed', () => {
  const page = (elements: readonly object[] = []) => ({ kind: 'page', route: '/cart', regions: [{ key: 'checkOut', kind: 'BUTTON' }], elements }) as never;
  const neverShown = [{ route: '/cart', key: 'checkOut' }];

  it('is told never shown when no trace of the run shows it either', () => {
    expect(elementUseOf(page(), 'checkOut', false, { neverShown }).neverShown).toBe(true);
  });

  it('is not told so when an image of the run shows it, or a scenario waited for it', () => {
    expect(elementUseOf(page([{ key: 'checkOut', scenarios: [], shot: {} }]), 'checkOut', false, { neverShown }).neverShown).toBeUndefined();
    expect(elementUseOf(page([{ key: 'checkOut', scenarios: [], landmarkFor: ['waited'] }]), 'checkOut', false, { neverShown }).neverShown).toBeUndefined();
  });

  it('is not told so when a read of the screen found it', () => {
    expect(elementUseOf(page(), 'checkOut', false, { neverShown, seenPresent: (system) => system === 'dom:/cart::checkOut' }).neverShown).toBeUndefined();
  });

  it('is not told so for an element the coverage does not list, nor for the same key on another page', () => {
    expect(elementUseOf(page(), 'checkOut', false, {}).neverShown).toBeUndefined();
    expect(elementUseOf(page(), 'checkOut', false, { neverShown: [{ route: '/orders', key: 'checkOut' }] }).neverShown).toBeUndefined();
  });
});
