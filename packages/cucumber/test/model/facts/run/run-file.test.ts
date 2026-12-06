import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ScenarioRun } from '../../../../src/model/facts/run/execution';
import { readRunAssets, readRunFile, readTestRunHookFailed, runsAsShared, writeRunFile } from '../../../../src/model/facts/run/run-file';

describe('run-file', () => {
  let dir: string;
  let target: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'run-file-'));
    target = path.join(dir, 'run.json');
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const runs: ScenarioRun[] = [
    { feature: 'a.feature', scenario: 'passe', line: 3, status: 'passed', durationMs: 12 },
    { feature: 'b.feature', scenario: 'échoue', line: 3, status: 'failed', durationMs: 34 },
  ];

  it('reads back exactly what it wrote', () => {
    writeRunFile(target, runs);
    expect(readRunFile(target)).toEqual(runs);
  });

  it('persists the shared assets of the journeys at the run level', () => {
    const assets = { byUrl: { 'http://a/logo.svg': 'h1' }, contents: { h1: { contentType: 'image/svg+xml', base64: 'PHN2Zy8+' } }, missing: [] };
    writeRunFile(target, runs, { assets });
    expect(JSON.parse(fs.readFileSync(target, 'utf8')).assets).toEqual(assets);
  });

  it('reads back the journey assets, and nothing for a run without any', () => {
    const assets = { byUrl: { 'http://a/x.png': 'h' }, contents: { h: { contentType: 'image/png', base64: 'AA==' } }, missing: [] };
    writeRunFile(target, runs, { assets });
    expect(readRunAssets(target)).toEqual(assets);

    writeRunFile(target, runs);
    expect(readRunAssets(target)).toBeUndefined();
  });

  it('keeps that a hook failed outside every scenario, and says nothing of it for a run whose hooks passed', () => {
    writeRunFile(target, runs, { testRunHookFailed: true });
    expect(readTestRunHookFailed(target)).toBe(true);

    writeRunFile(target, runs);
    expect(readTestRunHookFailed(target)).toBe(false);
    expect(JSON.parse(fs.readFileSync(target, 'utf8'))).not.toHaveProperty('testRunHookFailed');
  });

  it('writes no assets key for a run without journeys', () => {
    writeRunFile(target, runs);
    expect(JSON.parse(fs.readFileSync(target, 'utf8'))).not.toHaveProperty('assets');
  });

  it('writes the journeys sharing their subtrees, and reads them back rebuilt', () => {
    const body = (text: string, id: number) => ({ type: 0, id, childNodes: [{ type: 2, id: id + 1, tagName: 'p', attributes: {}, childNodes: [{ type: 3, id: id + 2, textContent: text }] }] });
    const frame = (snapshot: unknown, nodeId: number) => ({
      moment: 'gesture' as const,
      step: 0,
      url: 'http://a/',
      viewport: { width: 800, height: 600 },
      scroll: { x: 0, y: 0 },
      snapshot,
      gesture: { verb: 'click' as const, target: { nodeId } },
    });
    const replayed: ScenarioRun[] = [{ ...runs[0]!, replay: [frame(body('même page', 10), 11), frame(body('même page', 90), 91)] }];

    writeRunFile(target, replayed);
    const written = JSON.parse(fs.readFileSync(target, 'utf8'));
    const [first] = readRunFile(target);

    expect(Object.keys(written.replayNodes)).toHaveLength(3);
    expect(written.runs[0].replay[0].snapshot).toEqual(written.runs[0].replay[1].snapshot);
    expect(first!.replay![1]!.snapshot).toEqual(body('même page', 1));
    expect(first!.replay![1]!.gesture!.target.nodeId).toBe(2);
  });

  // A live report and one read back must point at the same nodes: an element shot framed on a
  // node id of the live capture would frame another node in the page the report shows.
  it('gives live runs the numbering of runs read back', () => {
    const snapshot = { type: 0, id: 40, childNodes: [{ type: 2, id: 41, tagName: 'button', attributes: {}, childNodes: [] }] };
    const replayed: ScenarioRun[] = [
      { ...runs[0]!, replay: [{ moment: 'gesture' as const, step: 0, url: 'http://a/', viewport: { width: 800, height: 600 }, scroll: { x: 0, y: 0 }, snapshot, gesture: { verb: 'click' as const, target: { nodeId: 41 } } }] },
    ];

    writeRunFile(target, replayed);

    expect(runsAsShared(replayed)).toEqual(readRunFile(target));
    expect(runsAsShared(replayed)[0]!.replay![0]!.gesture!.target.nodeId).toBe(2);
  });

  it('writes no subtree table for a run without journeys', () => {
    writeRunFile(target, runs);
    expect(JSON.parse(fs.readFileSync(target, 'utf8'))).not.toHaveProperty('replayNodes');
  });

  it('writes a versioned file', () => {
    writeRunFile(target, runs);
    expect(JSON.parse(fs.readFileSync(target, 'utf8')).version).toBe(2);
  });

  // Its replays tell no element's scope: read anyway, every page would look empty, and no number would say why.
  it('refuses a file written before the scopes of the pages were recorded, saying to run again', () => {
    fs.writeFileSync(target, JSON.stringify({ version: 1, runs: [{ feature: 'a', scenario: 's', line: 3, status: 'passed', durationMs: 1 }] }));
    expect(() => readRunFile(target)).toThrow(
      `The run file ${target} was written by an earlier version of semantic-cucumber (format 1, this one reads format 2). Run the scenarios again to write it anew.`,
    );
  });

  it('refuses an unknown status rather than letting it through', () => {
    fs.writeFileSync(
      target,
      JSON.stringify({ version: 2, runs: [{ feature: 'a', scenario: 's', line: 3, status: 'exploded', durationMs: 1 }] }),
    );
    expect(() => readRunFile(target)).toThrow(/Unreadable run file/);
  });

  it('refuses a file without a runs array', () => {
    fs.writeFileSync(target, JSON.stringify({ version: 2 }));
    expect(() => readRunFile(target)).toThrow(/Unreadable run file/);
  });

  it('refuses a run missing a field', () => {
    fs.writeFileSync(
      target,
      JSON.stringify({ version: 2, runs: [{ feature: 'a', scenario: 's', line: 3, status: 'passed' }] }),
    );
    expect(() => readRunFile(target)).toThrow(/Unreadable run file/);
  });
});
