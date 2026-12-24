import { Window } from '../../../page-window';
import { afterEach, describe, expect, it } from 'vitest';
import type { ProjectChoice } from '../../../../../src/workspace/registry/applications/project-choices';
import { renderApplicationHome, type ApplicationExtras, type ApplicationService } from '../../../../../src/report/pages/application/home/application-home-page';
import type { ProjectGlance } from '../../../../../src/model/judgements/project/project-glance';
import { asServedAt } from '../../../../entry-points/server/served-page-fixture';

let window: Window;

afterEach(async () => {
  await window.happyDOM.close();
});

const now = new Date('2026-10-07T12:00:00Z');
const project = (id: string, application?: string): ProjectChoice => ({ id, name: id, path: `/work/${id}`, live: true, current: false, ...(application !== undefined ? { application } : {}) });
const glance = (failed: number, cases: [number, number], scenarios: number): ProjectGlance => ({
  scenarios,
  scenariosWithOneAct: scenarios,
  run: { passed: 10 - failed, failingTheRun: failed, failingByStatus: failed > 0 ? [{ status: 'failed' as const, count: failed }] : [], total: 10, executions: 10, variants: 0, durationMs: 1000, at: new Date('2026-10-06T19:57:00Z'), failing: [] },
  gauges: [
    { key: 'cases', percent: Math.round((100 * cases[0]) / cases[1]), covered: cases[0], total: cases[1] },
    { key: 'quality', percent: 50 },
  ],
});

const projects = [project('api', 'Acme'), project('front', 'Acme'), project('user', 'Acme'), project('orders', 'shop')];
const services: ApplicationService[] = [
  { project: projects[1]!, glance: glance(3, [2, 10], 15), move: { kind: 'failing', passed: 7, total: 10, failingTheRun: 3, failingByStatus: [{ status: 'failed' as const, count: 3 }], at: new Date('2026-10-06T19:57:00Z'), failing: [] } },
  { project: projects[0]!, glance: glance(0, [60, 100], 200), move: { kind: 'recent', passed: 10, total: 10, at: new Date('2026-10-06T19:57:00Z'), durationMs: 1000 }, trend: [40, 45, 50] },
  { project: projects[2]! },
];

async function page(served = true, extras: ApplicationExtras = {}): Promise<Document> {
  window = new Window({ url: served ? 'http://localhost/applications/Acme/' : 'file:///work/acme.html' });
  Object.assign(window, { fetch: () => new Promise(() => undefined) });
  window.document.write(asServedAt(window.location.href, renderApplicationHome('Acme', projects, services, 'fr', now, extras)));
  await window.happyDOM.waitUntilComplete();
  return window.document as unknown as Document;
}

describe("an application's home", () => {
  it('names the application, its size, and the services that failed', async () => {
    const document = await page();

    expect(document.querySelector('h1')?.textContent).toBe('Acme');
    expect(document.querySelector('.app-say')?.textContent).toBe('3 services, 215 scénarios. front est en échec au dernier run.');
    expect(document.querySelectorAll('.desk-head .mark')).toHaveLength(3);
  });

  it('adds its services up in its gauges', async () => {
    const document = await page();

    expect(Array.from(document.querySelectorAll('#applicationGauges .gauge')).map((gauge) => `${gauge.querySelector('.gauge-n')?.textContent} ${gauge.querySelector('.gauge-f')?.textContent ?? ''}`.trim())).toEqual([
      '56,4% 62/110',
      '50%',
      '215 dans 3 services',
    ]);
  });

  it('draws under each gauge the curve of its services summed, and the scenarios a week added', async () => {
    const document = await page(true, { trends: { gauges: { cases: { values: [40, 50, 56], change: 16 } }, scenarios: 12 } });
    const gauges = Array.from(document.querySelectorAll('#applicationGauges .gauge'));

    expect(gauges[0]?.querySelector('.spark')).not.toBeNull();
    expect(gauges[0]?.querySelector('.trend')?.textContent).toContain('16');
    expect(gauges[1]?.querySelector('.spark')).toBeNull();
    expect(gauges[2]?.querySelector('.glance-grown')?.textContent).toContain('12');
  });

  it('writes under its scenarios the services they run in, and the scenarios a week added on a line of their own', async () => {
    const document = await page(true, { trends: { gauges: { cases: { values: [40, 50, 56], change: 16 } }, scenarios: 12 } });
    const scenarios = Array.from(document.querySelectorAll('#applicationGauges .gauge')).at(-1);

    expect(scenarios?.querySelector('.gauge-f')?.textContent).toBe('dans 3 services');
    const grown = scenarios?.querySelector('.glance-grown');
    expect([grown?.parentElement === scenarios, grown?.textContent]).toEqual([true, '+12 scénarios depuis la semaine dernière.']);
  });

  it('says nothing of curves it does not draw', async () => {
    const document = await page();

    expect(document.querySelector('.app-note')?.textContent).not.toContain('courbe');
  });

  it('names under its gauges the service that joined the curves, which the changes leave out', async () => {
    const trends = { gauges: { cases: { values: [40, 50, 56], change: 6, joins: [{ index: 2, services: ['user'] }] } }, joins: [{ at: '2026-10-05T10:00:00Z', service: 'user' }] };
    const document = await page(true, { trends });

    expect(document.querySelector('.app-note')?.textContent).toContain('reprend le dernier run connu de chaque service');
    expect(document.querySelector('.app-note')?.textContent).toContain('user entre dans les courbes le 5 octobre');
    expect(document.querySelector('#applicationGauges .spark-join-hit title')?.textContent).toBe('user entre dans la courbe');
  });

  it('names in one sentence the services that joined the curves on different days', async () => {
    const joins = [
      { at: '2026-10-03T10:00:00Z', service: 'user' },
      { at: '2026-10-05T10:00:00Z', service: 'front' },
    ];
    const document = await page(true, { trends: { gauges: { cases: { values: [40, 50, 56], change: 6 } }, joins } });

    expect(document.querySelector('.app-note')?.textContent).toContain(
      'Entrent dans les courbes : user le 3 octobre et front le 5 octobre. Chaque ligne verticale marque un de ces sauts, que les évolutions ne comptent pas.',
    );
  });

  it('says from when a gauge moved when its history is younger than two weeks', async () => {
    const document = await page(true, { trends: { gauges: { cases: { values: [40, 56], change: 16, from: '2026-10-05T10:00:00Z' } }, scenarios: 12, scenariosFrom: '2026-10-05T10:00:00Z' } });
    const gauges = Array.from(document.querySelectorAll('#applicationGauges .gauge'));

    expect(gauges[0]?.querySelector('.trend')?.textContent).toBe('+16 pts depuis le 5 octobre');
    expect(gauges[2]?.querySelector('.glance-grown')?.textContent).toBe('+12 scénarios depuis le 5 octobre.');
  });

  it('says from when a service fell when its history is younger than two weeks', async () => {
    window = new Window({ url: 'http://localhost/applications/Acme/' });
    Object.assign(window, { fetch: () => new Promise(() => undefined) });
    const falling: ApplicationService = { project: projects[0]!, glance: glance(0, [52, 100], 200), move: { kind: 'fall', gauge: 'cases', value: 52, change: -8, values: [60, 52], from: '2026-10-05T10:00:00Z' } };
    window.document.write(asServedAt(window.location.href, renderApplicationHome('Acme', projects, [falling], 'fr', now)));
    await window.happyDOM.waitUntilComplete();

    expect(window.document.body.textContent).toContain('−8 pts de couverture des cas depuis le 5 octobre');
  });

  it('says the last run of a service that fell, as of the others', async () => {
    window = new Window({ url: 'http://localhost/applications/Acme/' });
    Object.assign(window, { fetch: () => new Promise(() => undefined) });
    const falling: ApplicationService = { project: projects[0]!, glance: glance(0, [52, 100], 200), move: { kind: 'fall', gauge: 'cases', value: 52, change: -8, values: [60, 52] } };
    window.document.write(asServedAt(window.location.href, renderApplicationHome('Acme', projects, [falling], 'fr', now)));
    await window.happyDOM.waitUntilComplete();

    expect(window.document.querySelector('.svc-name small')?.textContent).toMatch(/^−8 pts de couverture des cas en 2 semaines · 10 \/ 10 verts, mardi 6 octobre à \d{2}:57 \(il y a 16 heures\)$/);
  });

  it('says a fall of one point in the singular, from the catalogue', async () => {
    window = new Window({ url: 'http://localhost/applications/Acme/' });
    Object.assign(window, { fetch: () => new Promise(() => undefined) });
    const falling: ApplicationService = { project: projects[0]!, glance: glance(0, [52, 100], 200), move: { kind: 'fall', gauge: 'cases', value: 52, change: -1, values: [53, 52], from: '2026-10-05T10:00:00Z' } };
    window.document.write(asServedAt(window.location.href, renderApplicationHome('Acme', projects, [falling], 'en', now)));
    await window.happyDOM.waitUntilComplete();

    expect(window.document.querySelector('b')?.textContent).toBe('−1 pt');
  });

  it('lists its services in the order given, each with its run, its gauges and its curve, leading to its home', async () => {
    const document = await page();
    const rows = Array.from(document.querySelectorAll('.svc:not(.svc-h)'));

    const said = rows.map((row) => `${row.querySelector('.svc-name')?.firstChild?.textContent} | ${row.querySelector('small')?.textContent}`);
    expect(said[0]).toMatch(/^front \| 3 en échec sur 10, mardi 6 octobre à \d{2}:57 /);
    expect(said[1]).toMatch(/^api \| 10 \/ 10 verts, mardi 6 octobre à \d{2}:57 /);
    expect(said[2]).toBe('user | Pas encore de run : ses mesures viendront avec le premier');
    expect(rows.map((row) => row.className)).toEqual(['svc down', 'svc', 'svc quiet']);
    expect(Array.from(rows[1]!.querySelectorAll('.svc-m')).map((meter) => meter.textContent)).toEqual(['60%', '—', '50%']);
    expect(rows[1]!.querySelector('.spark')).not.toBeNull();
    expect(rows[0]!.getAttribute('href')).toBe('/projects/front/home');
  });

  it('marks the application in the rail, its name leading to this page', async () => {
    const document = await page();
    const head = document.querySelector('[data-application="Acme"] .rail-app-name');

    expect(head?.getAttribute('href')).toBe('/applications/Acme/');
    expect(head?.getAttribute('aria-current')).toBe('page');
    expect(document.querySelector('[data-application="shop"] .rail-app-name')?.getAttribute('aria-current')).toBeNull();
  });

  it('offers to manage the application where the page can write, opening the dialog on it', async () => {
    const document = await page();
    const manage = document.getElementById('manageApplication') as HTMLElement;
    manage.click();

    expect(manage.hidden).toBe(false);
    expect((document.getElementById('arrangeName') as HTMLInputElement).value).toBe('Acme');
    expect(Array.from(document.querySelectorAll('.arr-row.on b')).map((name) => name.textContent)).toEqual(['api', 'front', 'user']);
  });

  // The offer of a shared repository came before what the reader came for.
  it('shows its gauges and its services before the offer of a shared repository', async () => {
    const document = await page(true, { hub: { owner: { kind: 'application', name: 'Acme' }, name: 'Acme', view: { conflicting: false, missing: [] } } });
    const offer = document.getElementById('hubOffer')!;
    const precedes = (element: Element | null) => element !== null && (element.compareDocumentPosition(offer) & 4) !== 0;

    expect(precedes(document.querySelector('.app-say'))).toBe(true);
    expect(precedes(document.getElementById('services'))).toBe(true);
  });

  // The offer is a solicitation the reader did not come for, but the repository once shared is a state of the application.
  it('says where its results are shared under its title, before its summary, its services and its map', async () => {
    const document = await page(true, {
      hub: { owner: { kind: 'application', name: 'Acme' }, name: 'Acme', view: { url: 'git@example.com:acme/results.git', conflicting: false, missing: [] } },
    });
    const line = document.getElementById('hubLine')!;
    const follows = (element: Element | null) => element !== null && (line.compareDocumentPosition(element) & 4) !== 0;

    expect(follows(document.querySelector('.app-say'))).toBe(true);
    expect(follows(document.getElementById('services'))).toBe(true);
  });

  it('does not offer to manage it from a file', async () => {
    const document = await page(false);

    expect((document.getElementById('manageApplication') as HTMLElement).hidden).toBe(true);
  });
});
