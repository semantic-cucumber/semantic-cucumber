import { describe, expect, it } from 'vitest';
import { asReleased, currentFormats, frozenAgain, frozenFormats, verdictOf, type FrozenFormat } from './frozen-formats';

describe('the files the library keeps from one version to the next', () => {
  it('have the shape frozen for their number: another shape takes another number, or is frozen on purpose', () => {
    const frozen = frozenFormats();
    const verdicts = Object.fromEntries(Object.entries(currentFormats()).map(([name, current]) => [name, verdictOf(frozen[name], current)]));

    expect(Object.fromEntries(Object.entries(verdicts).filter(([, verdict]) => verdict !== 'same')), 'npx tsx tools/persisted-formats/cli.ts write, or raise the number').toEqual({});
  }, 60_000);
});

// The names 1.0 gave up: a file kept with one of them is read by nobody who learnt the format.
const GIVEN_UP = ['version', 'formatVersion', 'library', 'clean', 'action', 'actions', 'suitePlayed', 'stackTags'];

describe('the names the files are written with', () => {
  it('are those of 1.0', () => {
    const fields = Object.entries(currentFormats()).flatMap(([file, { shape }]) =>
      Object.values(shape).flatMap((type) => (typeof type === 'string' ? [] : Object.keys(type).map((field) => `${file} ${field.replace('?', '')}`))),
    );

    expect(fields).toEqual(expect.arrayContaining(['run played', 'model useCases', 'model scenarioKey', 'historyLine measuredBy', 'historyLine libraryVersion', 'sequenceTrace format', 'holes scenarioKeys']));
    expect(fields.filter((field) => GIVEN_UP.includes(field.split(' ')[1]!))).toEqual([]);
  }, 60_000);
});

describe('a change of shape', () => {
  const published: FrozenFormat = { format: 1, released: 1, shape: { Run: { scenario: 'string', 'stack?': 'string' }, Status: '"passed" | "failed"' } };
  const withRun = (fields: Record<string, string>) => ({ ...published.shape, Run: fields });

  it.each([
    ['a field that goes', withRun({ scenario: 'string' })],
    ['a field of another type', withRun({ scenario: 'number', 'stack?': 'string' })],
    ['a new field always there', withRun({ scenario: 'string', 'stack?': 'string', line: 'number' })],
    ['a value more', { ...published.shape, Status: '"passed" | "failed" | "skipped"' }],
  ])('asks for another number once published: %s', (_change, shape) => {
    expect(verdictOf(published, { format: 1, shape })).toBe('raise-the-number');
    expect(frozenAgain({ run: published }, { run: { format: 1, shape } })).toEqual({ refused: ['run'] });
  });

  it('asks for another number from the publication of the version that writes this one', () => {
    const unpublished = { ...published, format: 2 };

    expect(verdictOf(asReleased({ run: unpublished })['run'], { format: 2, shape: withRun({ scenario: 'number' }) })).toBe('raise-the-number');
  });

  it('is only frozen again when it adds a field that may be absent, or when its number is not published yet', () => {
    const added = withRun({ scenario: 'string', 'stack?': 'string', 'line?': 'number' });
    const changed = withRun({ scenario: 'number' });

    expect(verdictOf(published, { format: 1, shape: added })).toBe('freeze-again');
    expect(verdictOf(published, { format: 2, shape: changed })).toBe('freeze-again');
    expect(verdictOf({ ...published, format: 2 }, { format: 2, shape: changed })).toBe('freeze-again');
    expect(frozenAgain({ run: published }, { run: { format: 2, shape: changed } })).toEqual({ formats: { run: { format: 2, released: 1, shape: changed } } });
  });
});
