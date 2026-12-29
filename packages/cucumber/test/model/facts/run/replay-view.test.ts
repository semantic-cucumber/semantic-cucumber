import { describe, expect, it } from 'vitest';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { buildExecution, type ReplayKeyframe } from '../../../../src/model/facts/run/execution';
import { restoreKeyframe } from '@semantic-cucumber/replay/internal';
import { ReplayProjector } from '../../../../src/model/facts/run/replay-view';

/** A frame's snapshot as the page rebuilds it, from the projector's node table. */
const drawn = (projector: ReplayProjector, frame: ReplayKeyframe): string => JSON.stringify(restoreKeyframe(frame, projector.nodeTable()).snapshot);

const b64 = (text: string) => Buffer.from(text).toString('base64');

const ASSETS: Adapters.ReplayAssets = {
  byUrl: {
    'http://localhost:4300/assets/logo.svg': 'logo',
    'http://127.0.0.1:4300/assets/remote.css': 'sheet',
    'http://127.0.0.1:4300/assets/fonts/bold.woff2': 'font',
    'http://localhost:4300/unused.png': 'unused',
  },
  contents: {
    logo: { contentType: 'image/svg+xml', base64: b64('<svg/>') },
    sheet: { contentType: 'text/css; charset=utf-8', base64: b64('@font-face { src: url(fonts/bold.woff2) }') },
    font: { contentType: 'font/woff2', base64: b64('woff2') },
    unused: { contentType: 'image/png', base64: b64('png') },
    c55a: { contentType: 'text/css', base64: b64('body { font: url(http://127.0.0.1:4300/assets/fonts/bold.woff2) }') },
  },
  missing: [],
};

const frameShowing = (...childNodes: unknown[]): ReplayKeyframe => ({
  moment: 'outcome',
  step: 3,
  role: 'outcome',
  url: 'http://localhost:4300/tasks',
  viewport: { width: 1280, height: 720 },
  scroll: { x: 0, y: 0 },
  snapshot: { type: 0, childNodes },
});
const img = (src: string) => ({ type: 2, tagName: 'img', attributes: { src }, childNodes: [] });
const sheet = (href: string) => ({ type: 2, tagName: 'link', attributes: { rel: 'stylesheet', href }, childNodes: [] });

describe('ReplayProjector', () => {
  it('points the images at the run store, never at the app', () => {
    const projector = new ReplayProjector(ASSETS);
    const view = projector.view([frameShowing(img('/assets/logo.svg'))]);
    expect(drawn(projector, view.frames[0]!)).toContain('replay-asset:logo');
    expect(drawn(projector, view.frames[0]!)).not.toContain('localhost');
  });

  it('reports a referenced resource the run did not store', () => {
    const view = new ReplayProjector(ASSETS).view([frameShowing(img('/assets/logo.svg'), img('/lost.png'))]);
    expect(view.missing).toEqual(['http://localhost:4300/lost.png']);
  });

  it('keeps only the assets used, once each', () => {
    const projector = new ReplayProjector(ASSETS);
    projector.view([frameShowing(img('/assets/logo.svg')), frameShowing(img('/assets/logo.svg'))]);
    expect(Object.keys(projector.assetTable())).toEqual(['logo']);
  });

  it('keeps a stylesheet as text, pointed at the fonts it declares, and embeds those fonts', () => {
    const projector = new ReplayProjector(ASSETS);
    projector.view([frameShowing(sheet('http://127.0.0.1:4300/assets/remote.css'))]);
    const table = projector.assetTable();

    expect(table['sheet']).toEqual({ contentType: 'text/css; charset=utf-8', css: '@font-face { src: url("replay-asset:font") }' });
    expect(table['font']).toEqual({ contentType: 'font/woff2', base64: b64('woff2') });
  });

  it('embeds once the inlined stylesheet a snapshot references, and the fonts it declares', () => {
    const projector = new ReplayProjector(ASSETS);
    const inlined = { type: 2, tagName: 'link', attributes: { rel: 'stylesheet', _cssText: 'replay-css:c55a' }, childNodes: [] };
    const view = projector.view([frameShowing(inlined), frameShowing(inlined)]);

    expect(view.missing).toEqual([]);
    expect(drawn(projector, view.frames[0]!)).toContain('replay-css:c55a');
    const table = projector.assetTable();
    expect(table['c55a']).toEqual({ contentType: 'text/css', css: 'body { font: url("replay-asset:font") }' });
    expect(Object.keys(table).sort()).toEqual(['c55a', 'font']);
  });

  it('reports an inlined stylesheet the run did not store', () => {
    const lost = { type: 2, tagName: 'style', attributes: {}, childNodes: [{ type: 3, isStyle: true, textContent: 'replay-css:dead' }] };
    expect(new ReplayProjector(ASSETS).view([frameShowing(lost)]).missing).toEqual(['inline-stylesheet:dead']);
  });

  it('keeps once what the snapshots of every scenario share', () => {
    const projector = new ReplayProjector(ASSETS);
    projector.view([frameShowing(img('/assets/logo.svg'))]);
    const alone = Object.keys(projector.nodeTable()).length;

    const view = projector.view([frameShowing(img('/assets/logo.svg')), frameShowing(img('/assets/logo.svg'))]);

    expect(Object.keys(projector.nodeTable())).toHaveLength(alone);
    expect(view.frames[0]!.snapshot).toEqual({ shared: expect.any(String) });
  });

  it('reports everything as missing when the run has no store', () => {
    const view = new ReplayProjector(undefined).view([frameShowing(img('/assets/logo.svg'))]);
    expect(view.missing).toEqual(['http://localhost:4300/assets/logo.svg']);
  });
});

describe('buildExecution — replay', () => {
  it('projects the journey of a scenario and joins the assets to the run', () => {
    const execution = buildExecution(
      [{ feature: 'a.feature', scenario: 'crée', line: 3, status: 'passed', durationMs: 1, replay: [frameShowing(img('/assets/logo.svg'))] }],
      ASSETS,
    );
    expect(execution.byScenario['a.feature:3|crée']?.replay?.frames).toHaveLength(1);
    expect(Object.keys(execution.replayAssets ?? {})).toEqual(['logo']);
  });

  it('adds neither journey nor assets to a run without capture', () => {
    const execution = buildExecution([{ feature: 'a.feature', scenario: 's', line: 3, status: 'passed', durationMs: 1 }], ASSETS);
    expect(execution.byScenario['a.feature:3|s']).not.toHaveProperty('replay');
    expect(execution).not.toHaveProperty('replayAssets');
  });
});
