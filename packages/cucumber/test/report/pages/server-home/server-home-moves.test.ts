import { Window } from '../../page-window';
import { afterEach, describe, expect, it } from 'vitest';
import type { ServerMoves } from '../../../../src/workspace/history/trends/project-moves';
import type { ProjectChoice } from '../../../../src/workspace/registry/applications/project-choices';
import { renderServerHome } from '../../../../src/report/pages/server-home/server-home-page';
import { withServedScriptsInlined } from '../../shell/served/served-scripts-inlined';

let window: Window;

afterEach(async () => {
  await window.happyDOM.close();
});

const now = new Date('2026-10-20T12:00:00Z');
const project = (name: string): ProjectChoice => ({ id: name, name, path: `/work/${name}`, live: true, current: false });
const projects = ['front', 'shop', 'catalog', 'stock'].map(project);

async function home(moves: ServerMoves<ProjectChoice> | undefined, locale: 'en' | 'fr' = 'en'): Promise<Document> {
  window = new Window({ url: 'http://localhost/' });
  Object.assign(window, { fetch: () => new Promise(() => undefined) });
  window.document.write(withServedScriptsInlined(renderServerHome(projects, locale, moves, now)));
  await window.happyDOM.waitUntilComplete();
  return window.document as unknown as Document;
}

const tiles = (document: Document, section: string): string[] =>
  Array.from(document.querySelectorAll(`#${section} .pt`)).map((tile) => `${tile.querySelector('.pt-name')?.textContent} | ${tile.querySelector('.pt-figure')?.textContent} | ${tile.querySelector('.pt-say')?.textContent}`);

const moves: ServerMoves<ProjectChoice> = {
  rising: [
    { project: projects[0]!, move: { kind: 'rise', gauge: 'quality', value: 40, change: 22, values: [18, 30, 40] } },
    { project: projects[1]!, move: { kind: 'grown', scenarios: 208, change: 6, values: [202, 208] } },
  ],
  watch: [
    { project: projects[2]!, move: { kind: 'failing', passed: 12, total: 15, failingTheRun: 3, failingByStatus: [{ status: 'failed' as const, count: 3 }], at: new Date('2026-10-19T19:57:00Z'), failing: ['A notification toast', 'A detached product', 'A third'] } },
    { project: projects[3]!, move: { kind: 'stale', at: new Date('2026-09-13T10:00:00Z'), passed: 186, total: 186 } },
  ],
  recent: [],
  withoutRun: 5,
};

describe("the server's home", () => {
  it('welcomes, then tells what rose, each tile with its figure and the change in bold', async () => {
    const document = await home(moves);

    expect(document.querySelector('h1')?.textContent).toBe('Welcome to your Semantic Cucumber server');
    expect(tiles(document, 'rising')).toEqual(['front | 40% | +22 pts of semantic rating in 2 weeks', 'shop | 208scenarios | +6 scenarios in 2 weeks']);
    expect(document.querySelector('#rising .pt-say b')?.textContent).toBe('+22 pts');
    expect(document.querySelectorAll('#rising .spark')).toHaveLength(2);
  });

  it('says a rise of one point in the singular', async () => {
    const document = await home({ ...moves, rising: [{ project: projects[0]!, move: { kind: 'rise', gauge: 'quality', value: 19, change: 1, values: [18, 19] } }] });

    expect(document.querySelector('#rising .pt-say b')?.textContent).toBe('+1 pt');
  });

  it('names a failing project’s failures, and dates a run that dates', async () => {
    const document = await home(moves);

    expect(tiles(document, 'watch')[0]).toMatch(/^catalog \| 12\/ 15 green \| 3 failing at the last run, /);
    expect(Array.from(document.querySelectorAll('#watch .pt-fails span')).map((name) => name.textContent)).toEqual(['A notification toast', 'A detached product', '+ 1 other']);
    expect(tiles(document, 'watch')[1]).toBe('stock | 37days | No run since September 13 — the last one was green');
  });

  it('names the application of a tile’s project under its name', async () => {
    const grouped: ServerMoves<ProjectChoice> = { ...moves, rising: [{ project: { ...projects[0]!, application: 'Acme' }, move: moves.rising[0]!.move }] };
    const document = await home(grouped);

    expect(document.querySelector('#rising .pt-app')?.textContent).toBe('Acme');
    expect(document.querySelectorAll('#watch .pt-app')).toHaveLength(0);
  });

  it('leads each tile to its project', async () => {
    const document = await home(moves);

    expect(document.querySelector('#rising .pt')?.getAttribute('href')).toBe('/projects/front/home');
  });

  it('counts the projects without a run rather than giving each an empty tile', async () => {
    expect((await home(moves)).querySelector('.moves-rest')?.textContent).toBe('5 other projects have no run yet: they are in the list.');
  });

  it('shows no section with nothing in it', async () => {
    const document = await home({ ...moves, watch: [] });

    expect(document.getElementById('watch')).toBeNull();
  });

  it('says from when a project moved when its history is younger than two weeks', async () => {
    const young: ServerMoves<ProjectChoice> = {
      rising: [
        { project: projects[0]!, move: { kind: 'rise', gauge: 'quality', value: 40, change: 22, values: [18, 40], from: '2026-10-18T10:00:00Z' } },
        { project: projects[1]!, move: { kind: 'grown', scenarios: 208, change: 6, values: [202, 208], from: '2026-10-18T10:00:00Z' } },
      ],
      watch: [],
      recent: [],
      withoutRun: 0,
    };

    expect(tiles(await home(young, 'fr'), 'rising')).toEqual(['front | 40% | +22 pts de note sémantique depuis le 18 octobre', 'shop | 208scénarios | +6 scénarios depuis le 18 octobre']);
  });

  it('promises the projects that rose the most, not one rise per project: the section keeps a few', async () => {
    expect((await home(moves)).querySelector('#rising .moves-head span')?.textContent).toBe('the projects rising the most, over 2 weeks');
    expect((await home(moves, 'fr')).querySelector('#rising .moves-head span')?.textContent).toBe('les projets qui progressent le plus, sur 2 semaines');
  });

  it('says no project rose, not that none moved, beside a project that fell', async () => {
    const fallen: ServerMoves<ProjectChoice> = {
      rising: [],
      watch: [{ project: projects[0]!, move: { kind: 'fall', gauge: 'cases', value: 25, change: -50, values: [75, 25] } }],
      recent: [{ project: projects[1]!, move: { kind: 'recent', at: new Date('2026-10-20T09:00:00Z'), passed: 42, total: 42, durationMs: 12_400 } }],
      withoutRun: 0,
    };

    expect((await home(fallen)).querySelector('#recent .moves-head span')?.textContent).toBe('no project rose over 2 weeks');
    expect((await home(fallen, 'fr')).querySelector('#recent .moves-head span')?.textContent).toBe("aucun projet n'a progressé en 2 semaines");
  });

  it('speaks the user’s language', async () => {
    const document = await home(moves, 'fr');

    expect(tiles(document, 'rising')[0]).toBe('front | 40% | +22 pts de note sémantique en 2 semaines');
    expect(document.querySelector('#watch h2')?.textContent).toBe('À surveiller');
  });
});
