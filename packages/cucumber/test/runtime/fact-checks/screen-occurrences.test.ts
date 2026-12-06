import { describe, expect, it } from 'vitest';
import { occurrencesBetween } from '../../../src/runtime/fact-checks/screen-occurrences';

describe('occurrencesBetween', () => {
  it('finds a row shown at the check and not at the start of the When as new', () => {
    expect(occurrencesBetween([{ name: 'Alice' }], [{ name: 'Alice' }, { name: 'Bob' }])).toEqual({ appeared: [{ name: 'Bob' }], gone: [] });
  });

  it('finds a row shown at the start and no longer at the check as gone', () => {
    expect(occurrencesBetween([{ name: 'Alice' }, { name: 'Bob' }], [{ name: 'Alice' }])).toEqual({ appeared: [], gone: [{ name: 'Bob' }] });
  });

  it('tells a row by its content, whatever the order of its fields or of the rows', () => {
    expect(occurrencesBetween([{ a: 1, b: 2 }, { a: 3 }], [{ a: 3 }, { b: 2, a: 1 }])).toEqual({ appeared: [], gone: [] });
  });

  it('counts the same row twice when it is shown twice', () => {
    expect(occurrencesBetween([{ name: 'Alice' }], [{ name: 'Alice' }, { name: 'Alice' }])).toEqual({ appeared: [{ name: 'Alice' }], gone: [] });
  });

  it('takes a row whose text changed for one gone and one new', () => {
    expect(occurrencesBetween([{ status: 'pending' }], [{ status: 'paid' }])).toEqual({ appeared: [{ status: 'paid' }], gone: [{ status: 'pending' }] });
  });

  it('finds a dialog that opened as one new occurrence, and one that closed as one gone', () => {
    expect(occurrencesBetween([], [{ title: 'Confirm' }])).toEqual({ appeared: [{ title: 'Confirm' }], gone: [] });
    expect(occurrencesBetween([{ title: 'Confirm' }], [])).toEqual({ appeared: [], gone: [{ title: 'Confirm' }] });
  });
});
