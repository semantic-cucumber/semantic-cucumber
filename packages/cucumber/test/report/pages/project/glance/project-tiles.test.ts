// @vitest-environment happy-dom
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { h, render } from 'preact';
import { describe, expect, it } from 'vitest';
import { ProjectTiles } from '../../../../../src/report/pages/project/glance/ProjectTiles';
import { PageContextRoot, pageContextOf } from '../../../../../src/report/shell/start/page-context';

const context = pageContextOf('en', createTranslator(CATALOGS.en, 'en') as never);
const report = { kind: 'execution', href: 'report.html', title: 'Report', blurb: 'The last run', go: 'Open' };
const run = { title: 'Run', blurb: 'Play the suite', go: 'Start' };

describe('the tile that starts a run', () => {
  it('is a button, reached at the keyboard and pressed as one', () => {
    const container = document.createElement('div');
    let started = 0;
    render(h(PageContextRoot.Provider, { value: context }, h(ProjectTiles, { report: report as never, run: run as never, hidden: false, onRun: () => started++ })), container);
    const tile = container.querySelector<HTMLButtonElement>('#runTile')!;

    tile.click();

    expect([tile.tagName, tile.type, started]).toEqual(['BUTTON', 'button', 1]);
  });
});
