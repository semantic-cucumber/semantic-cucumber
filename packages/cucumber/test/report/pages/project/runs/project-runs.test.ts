// @vitest-environment happy-dom
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { h, render } from 'preact';
import { describe, expect, it } from 'vitest';
import { ProjectRuns } from '../../../../../src/report/pages/project/runs/ProjectRuns';
import { runsSectionOf } from '../../../../../src/report/pages/project/runs/branch-runs-view';
import { PageContextRoot, pageContextOf } from '../../../../../src/report/shell/start/page-context';

const context = pageContextOf('en', createTranslator(CATALOGS.en, 'en') as never);
const at = new Date('2026-11-04T10:00:00Z');
const ran = (track: string, stack: string) => ({ track, current: false, run: { at, tally: { passed: 4, failingTheRun: 0, failingByStatus: [], total: 4 }, href: `/execution/${track}/${stack}` } });
const runs = runsSectionOf(
  {
    shownStack: 'mysql',
    stacks: [
      { stack: 'mysql', leading: [ran('main', 'mysql')], others: [ran('feat-a', 'mysql')] },
      { stack: 'postgres', leading: [ran('main', 'postgres')], others: [] },
    ],
  },
  { ago: () => 'a day ago', exact: () => 'Tuesday' },
);

function shown(): HTMLElement {
  const container = document.createElement('div');
  render(h(PageContextRoot.Provider, { value: context }, h(ProjectRuns, { runs, hidden: false })), container);
  return container;
}

const visibleReports = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLElement>('.runs-of-stack'))
    .filter((group) => !group.hidden)
    .flatMap((group) => Array.from(group.querySelectorAll('a.branch-tile')).map((tile) => tile.getAttribute('href')));

describe('the section of the runs of each branch', () => {
  it('opens on the stack its pages show, the other branches folded', () => {
    const container = shown();

    expect(visibleReports(container)).toEqual(['/execution/main/mysql', '/execution/feat-a/mysql']);
    expect(container.querySelector('details.runs-others')?.hasAttribute('open')).toBe(false);
  });

  it('shows the runs of the stack chosen in its menu', async () => {
    const container = shown();
    const menu = container.querySelector<HTMLSelectElement>('#runsStack')!;

    menu.value = 'postgres';
    menu.dispatchEvent(new Event('change'));
    await new Promise((done) => setTimeout(done));

    expect(visibleReports(container)).toEqual(['/execution/main/postgres']);
  });
});
