import { describe, expect, it } from 'vitest';
import { foldsAfter, keepFolds, readerFolds, startsFolded } from '../../../../../src/report/pages/shared/rail/rail-folds';

function storageWith(entries: Record<string, string>): Storage {
  const kept = new Map(Object.entries(entries));
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  } as Storage;
}

describe('the applications of the rail, folded by the reader', () => {
  it('reads what the reader folded and opened by hand, nothing when nothing was kept', () => {
    expect(readerFolds(() => storageWith({ 'semantic-cucumber.folded': '["Shop"]', 'semantic-cucumber.opened': '["Stock"]' }))).toEqual({
      folded: ['Shop'],
      opened: ['Stock'],
    });
    expect(readerFolds(() => storageWith({}))).toEqual({ folded: [], opened: [] });
  });

  it('keeps what it could read when the rest cannot be read, and reads nothing from a browser that keeps nothing', () => {
    expect(readerFolds(() => storageWith({ 'semantic-cucumber.folded': '["Shop"]', 'semantic-cucumber.opened': '{' }))).toEqual({
      folded: ['Shop'],
      opened: [],
    });
    expect(
      readerFolds(() => {
        throw new Error('no storage');
      }),
    ).toEqual({ folded: [], opened: [] });
  });

  it('never folds the current application, folds one folded by hand, and the others when the page has one, unless opened by hand', () => {
    const folds = { folded: ['Billing'], opened: ['Stock'] };
    const application = (name: string, current = false) => ({ name, current });

    expect([
      startsFolded(application('Billing', true), true, folds),
      startsFolded(application('Billing'), false, folds),
      startsFolded(application('Shop'), true, folds),
      startsFolded(application('Shop'), false, folds),
      startsFolded(application('Stock'), true, folds),
    ]).toEqual([false, true, true, false, false]);
  });

  it('remembers a fold or an opening by hand last, in one list only', () => {
    const folds = { folded: ['Shop', 'Billing'], opened: ['Stock'] };

    expect(foldsAfter(folds, 'Shop', false)).toEqual({ folded: ['Billing'], opened: ['Stock', 'Shop'] });
    expect(foldsAfter(folds, 'Stock', true)).toEqual({ folded: ['Shop', 'Billing', 'Stock'], opened: [] });
  });

  it('keeps the folds for the next page, and folds the page shown all the same in a browser that keeps nothing', () => {
    const storage = storageWith({});
    keepFolds(() => storage, { folded: ['Shop'], opened: [] });

    expect(readerFolds(() => storage)).toEqual({ folded: ['Shop'], opened: [] });
    expect(() =>
      keepFolds(
        () => {
          throw new Error('no storage');
        },
        { folded: [], opened: [] },
      ),
    ).not.toThrow();
  });
});
