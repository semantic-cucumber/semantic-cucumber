import { describe, expect, it } from 'vitest';

import { homeTracks, shownTracks, uncoveredCases } from '../../../../../../../src/report/pages/run-report/back/home/guidance/home-tracks';

describe('the ways forward of a project home', () => {
  it('offer the expected cases left untested, the failures of a dependency or an event included', () => {
    expect(homeTracks({ cases: uncoveredCases({ coveredCases: 7, totalCases: 10 }) })).toEqual([{ kind: 'cases', n: 3, defect: false }]);
  });

  it('come in their written order, whatever each counts: a defect first, then the cases, before the routes', () => {
    expect(homeTracks({ routes: 40, cases: 2, holes: 5, broken: 1, shallow: 9 }).map((track) => track.kind)).toEqual(['broken', 'cases', 'holes', 'routes', 'shallow']);
  });

  it('leave out what counts nothing', () => {
    expect(homeTracks({ cases: 0, routes: 0 })).toEqual([]);
  });

  it('show three and fold the others rather than cut them without a word', () => {
    expect(shownTracks(['a', 'b', 'c', 'd', 'e'])).toEqual({ shown: ['a', 'b', 'c'], folded: ['d', 'e'] });
  });

  it('offer only the expected cases no scenario writes: a case written but not played here is no case to write', () => {
    expect(uncoveredCases({ coveredCases: 18, totalCases: 24, writtenCases: 20 })).toBe(4);
  });

  it('count no case where a project has no score', () => {
    expect(uncoveredCases(undefined)).toBe(0);
  });
});
