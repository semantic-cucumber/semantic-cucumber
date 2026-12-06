import { describe, expect, it } from 'vitest';
import { sameLocator, withoutChosenRow } from '../../../../src/model/facts/project/locator-identity';

describe('the identity of a locator', () => {
  it('holds two locators saying the same thing the same, whatever the order of their keys at any depth', () => {
    const a = { kind: 'css', value: '.more', within: { kind: 'css', value: 'li', has: [{ select: '.name', text: 'Desk lamp' }] } };
    const b = { within: { has: [{ text: 'Desk lamp', select: '.name' }], value: 'li', kind: 'css' }, value: '.more', kind: 'css' };

    expect(sameLocator(a, b)).toBe(true);
  });

  it('tells apart two locators searched inside different elements', () => {
    expect(sameLocator({ kind: 'css', value: '.more', within: { kind: 'css', value: 'li' } }, { kind: 'css', value: '.more' })).toBe(false);
  });
});

describe('a gesture target, as its list declares it', () => {
  it('forgets the row the scenario chose and keeps the list it was chosen in', () => {
    const onRow = { kind: 'css', value: '.more', within: { kind: 'css', value: 'li', has: [{ select: '.name', text: 'Desk lamp' }] } };

    expect(withoutChosenRow(onRow)).toEqual({ kind: 'css', value: '.more', within: { kind: 'css', value: 'li' } });
  });

  it('leaves as is a target searched inside an element that chooses no row', () => {
    const inDialog = { kind: 'role', role: 'button', name: 'Confirm', within: { kind: 'role', role: 'dialog' } };

    expect(withoutChosenRow(inDialog)).toBe(inDialog);
  });
});
