import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { HistoryDirectory } from '../../../../src/workspace/history/history-directory';
import { trackLine, homeTrendsOf } from '../../../../src/workspace/history/trends/home-trends';
import type { ProjectSnapshot } from '../../../../src/workspace/history/trends/project-snapshot';
import { snapshot } from '../history-fixtures';

const now = new Date('2026-10-20T12:00:00Z');
const daysAgo = (days: number): string => new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
const point = (days: number, scenarios: number, covered: number, semanticPercent = 50): ProjectSnapshot =>
  snapshot({ at: daysAgo(days), measures: { scenarios, cases: { covered, total: 20 }, semanticPercent } });

describe('how the home gauges moved lately', () => {
  it('draws the last two weeks, from the value they started at', () => {
    const trends = homeTrendsOf([point(30, 10, 2), point(20, 12, 4), point(10, 14, 8), point(1, 16, 10)], now);

    expect(trends?.gauges.cases).toEqual({ values: [20, 40, 50], change: 30 });
  });

  it('counts the scenarios gained since a week ago', () => {
    expect(homeTrendsOf([point(20, 12, 4), point(8, 14, 8), point(1, 17, 10)], now)?.scenarios).toBe(3);
  });

  it('says nothing of a gauge the project does not have', () => {
    const front = [point(5, 10, 0), point(1, 12, 0)].map((line) => ({ ...line, measures: { scenarios: line.measures.scenarios, semanticPercent: 40 } }));

    expect(homeTrendsOf(front, now)?.gauges).toEqual({ quality: { values: [40, 40], change: 0, from: daysAgo(5) } });
  });

  it('says from when it moved when its history is younger than the window', () => {
    const trends = homeTrendsOf([point(2, 10, 2), point(1, 13, 4)], now);

    expect(trends?.gauges.cases).toEqual({ values: [10, 20], change: 10, from: daysAgo(2) });
    expect(trends?.scenarios).toBe(3);
    expect(trends?.scenariosFrom).toBe(daysAgo(2));
  });

  it('has nothing to draw from a single point', () => {
    expect(homeTrendsOf([point(1, 10, 2)], now)).toBeUndefined();
  });

  it('has no curve when nothing was measured in two weeks, only the last value', () => {
    expect(homeTrendsOf([point(40, 10, 2), point(30, 10, 4)], now)?.gauges.cases).toBeUndefined();
  });
});

describe('the curve of a track', () => {
  const history = (): HistoryDirectory => new HistoryDirectory(fs.mkdtempSync(path.join(os.tmpdir(), 'trends-')));

  it("continues back with main's snapshots from before its first one", () => {
    const directory = history();
    directory.record('shop', snapshot({ at: daysAgo(10) }, { commit: 'm1' }));
    directory.record('shop', snapshot({ at: daysAgo(3) }, { commit: 'm2' }));
    directory.record('shop', snapshot({ at: daysAgo(5) }, { commit: 'b1', branch: 'feat/x' }));
    directory.record('shop', snapshot({ at: daysAgo(1) }, { commit: 'b2', branch: 'feat/x' }));

    expect(trackLine(directory, 'shop', 'feat/x', '').map((line) => line.revision.commit)).toEqual(['m1', 'b1', 'b2']);
  });

  it("parts from main where git says the branch left it, not at the branch's first run", () => {
    const directory = history();
    directory.record('shop', snapshot({ at: daysAgo(10) }, { commit: 'm1' }));
    directory.record('shop', snapshot({ at: daysAgo(6) }, { commit: 'm2' }));
    directory.record('shop', snapshot({ at: daysAgo(3) }, { commit: 'b1', branch: 'feat/x' }));

    expect(trackLine(directory, 'shop', 'feat/x', '', daysAgo(8)).map((line) => line.revision.commit)).toEqual(['m1', 'b1']);
  });

  // Two stacks of one suite on one curve drew a fall of 69 points that never happened.
  it("is one stack's, main's points before it included", () => {
    const directory = history();
    directory.record('shop', snapshot({ at: daysAgo(10), played: { stack: 'mysql + kafka' } }, { commit: 'm1' }));
    directory.record('shop', snapshot({ at: daysAgo(9), played: { stack: 'postgres + rabbit' } }, { commit: 'm1' }));
    directory.record('shop', snapshot({ at: daysAgo(2), played: { stack: 'mysql + kafka' } }, { commit: 'b1', branch: 'feat/x' }));
    directory.record('shop', snapshot({ at: daysAgo(1), played: { stack: 'postgres + rabbit' } }, { commit: 'b1', branch: 'feat/x' }));

    expect(trackLine(directory, 'shop', 'feat/x', 'postgres + rabbit').map((line) => line.at)).toEqual([daysAgo(9), daysAgo(1)]);
    expect(trackLine(directory, 'shop', 'main', 'mysql + kafka').map((line) => line.at)).toEqual([daysAgo(10)]);
  });

  it("is main's own on main", () => {
    const directory = history();
    directory.record('shop', snapshot({ at: daysAgo(3) }, { commit: 'm1' }));

    expect(trackLine(directory, 'shop', 'main', '').map((line) => line.revision.commit)).toEqual(['m1']);
  });
});

describe('how the scenarios read whole moved lately', () => {
  it('draws their share from the snapshots that kept them, none before', () => {
    const counted = (days: number, semantic: number) => snapshot({ at: daysAgo(days), measures: { scenarios: 20, semanticPercent: 50, semantic: { covered: semantic, total: 20 } } });
    const trends = homeTrendsOf([point(10, 20, 4), counted(5, 10), counted(1, 15)], now);

    expect(trends?.gauges.semantic).toEqual({ values: [50, 75], change: 25, from: daysAgo(5) });
  });
});
