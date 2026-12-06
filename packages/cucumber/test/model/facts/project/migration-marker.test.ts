import { describe, expect, it } from 'vitest';
import { migrationMarker, parserOf } from '../../../../src/model/facts/project/migration-marker';

describe('marking a scenario as migrated from its tags', () => {
  it('marks the scenarios the stack expression selects, whatever the corpus names its tag', () => {
    const mark = migrationMarker('@on-rabbit');
    expect(mark?.(['@on-rabbit', '@orders'])).toEqual({ tags: '@on-rabbit', marked: true });
    expect(mark?.(['@orders'])).toEqual({ tags: '@on-rabbit', marked: false });
  });

  it('evaluates a full expression, as Cucumber would to filter', () => {
    const mark = migrationMarker('@migrated and not @flaky');
    expect(mark?.(['@migrated'])?.marked).toBe(true);
    expect(mark?.(['@migrated', '@flaky'])?.marked).toBe(false);
  });

  it('marks nothing outside --all-scenarios', () => {
    expect(migrationMarker(undefined)).toBeUndefined();
    expect(migrationMarker('')).toBeUndefined();
  });
});

describe('finding the tag parser in the copy the corpus resolves', () => {
  const parse = (expression: string) => ({ evaluate: (tags: string[]) => tags.includes(expression) });

  it('reads a named export (tag-expressions 8 and later)', () => {
    expect(parserOf({ parse, default: parse })).toBe(parse);
  });

  it('reads a default export, wrapped once more by the CommonJS bundle (tag-expressions 6)', () => {
    expect(parserOf({ default: { default: parse } })).toBe(parse);
  });

  it('says so when the package exposes no parser', () => {
    expect(() => parserOf({})).toThrow(/no parse function/);
  });
});
