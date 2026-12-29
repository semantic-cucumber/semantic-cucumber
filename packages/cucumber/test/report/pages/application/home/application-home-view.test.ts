import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { describe, expect, it } from 'vitest';
import type { ApplicationGlance } from '../../../../../src/model/judgements/application/application-glance';
import type { ApplicationService } from '../../../../../src/report/pages/application/home/application-home-page';
import { applicationGaugesOf, applicationSayOf, gaugesNoteOf, serviceRowOf as serviceRowInKeys } from '../../../../../src/report/pages/application/home/application-home-view';
import { translatorOf } from '../../../../../src/report/shell/start/page-context';
import { sentencePartsOf, type TileSentence } from '../../../../../src/report/pages/server-home/tile-sentence';
import { textsInEnglish } from '../../../texts-in-english';

const translateKey = createTranslator(CATALOGS.en, 'en');
/** A text of the view as an English reader reads it. */
const translate = translatorOf(translateKey as (key: string, params?: Readonly<Record<string, unknown>>) => string, 'en');
/** A sentence of the view as the page writes it, in parts, its figure in bold. */
const sentence = (parts: TileSentence) => sentencePartsOf(parts, translate);
const serviceRowOf = (...row: Parameters<typeof serviceRowInKeys>) => {
  const read = serviceRowInKeys(...row);
  return { ...read, said: sentence(read.said) };
};
const momentOf = (at: Date) => `at ${at.toISOString().slice(0, 16)}`;

const glance: ApplicationGlance = {
  services: 4,
  scenarios: 45,
  failing: ['orders', 'shipping'],
  gauges: [
    { key: 'cases', percent: 49, covered: 49, total: 100 },
    { key: 'routes', percent: 50 },
    { key: 'quality', percent: 80, covered: 4, total: 5 },
    { key: 'semantic', percent: 79 },
  ],
};

describe('the sentence that opens an application', () => {
  it('says its size, then in bold the services that failed', () => {
    expect([
      sentence(applicationSayOf(glance)),
      sentence(applicationSayOf({ ...glance, failing: [] })),
      sentence(applicationSayOf({ ...glance, services: 1, scenarios: 1, failing: ['orders'] })),
    ]).toEqual([
      [{ text: '4 services, 45 scenarios.' }, { text: ' ' }, { text: '2 services failed at their last run: orders, shipping.', bold: true }],
      [{ text: '4 services, 45 scenarios.' }],
      [{ text: '1 service, 1 scenarios.' }, { text: ' ' }, { text: 'orders failed at its last run.', bold: true }],
    ]);
  });
});

describe('the gauges of an application', () => {
  it('tells each gauge, its tier, and whether it opens the history', () => {
    expect(textsInEnglish([applicationGaugesOf(glance, ['cases', 'quality', 'scenarios']), applicationGaugesOf({ ...glance, services: 1, gauges: [] }, undefined)])).toEqual([
      {
        gauges: [
          { key: 'cases', label: 'Case coverage', percent: 49, fraction: '49/100', tier: 'low', opens: true },
          { key: 'routes', label: 'Covered routes', percent: 50, tier: 'mid', opens: false },
          { key: 'quality', label: 'Semantic rating', percent: 80, fraction: '4/5', tier: 'high', opens: true },
          { key: 'semantic', label: 'Semantic scenarios', percent: 79, tier: 'mid', opens: false },
        ],
        scenarios: { count: 45, across: 'in 4 services', opens: true },
      },
      {
        gauges: [],
        scenarios: { count: 45, across: 'in 1 service', opens: false },
      },
    ]);
  });
});

describe('the note under the gauges', () => {
  it('says how they add up, then of the curves and the services that joined them, only where a curve is drawn', () => {
    const curve = { values: [1, 2], change: 1 };
    const joins = [
      { service: 'orders', at: '2026-10-21T12:00:00Z' },
      { service: 'catalog', at: '2026-10-24T12:00:00Z' },
    ];

    expect([
      translate(gaugesNoteOf(glance, undefined, 'en')),
      translate(gaugesNoteOf(glance, { gauges: { actions: curve } } as never, 'en')),
      translate(gaugesNoteOf(glance, { gauges: { cases: curve } } as never, 'en')),
      translate(gaugesNoteOf(glance, { gauges: { routes: curve }, joins: joins.slice(0, 1) } as never, 'en')),
      translate(gaugesNoteOf(glance, { gauges: { quality: curve }, joins } as never, 'en')),
    ]).toEqual([
      'Each gauge adds up its services: the cases they all cover over the cases they all expect. A service of 3 use cases does not weigh as much as one of 40.',
      'Each gauge adds up its services: the cases they all cover over the cases they all expect. A service of 3 use cases does not weigh as much as one of 40.',
      "Each gauge adds up its services: the cases they all cover over the cases they all expect. A service of 3 use cases does not weigh as much as one of 40. Each gauge's curve follows the application over time. At each date, it takes the last known run of each service, even if it is several days old, and adds its figures to the gauge's total.",
      "Each gauge adds up its services: the cases they all cover over the cases they all expect. A service of 3 use cases does not weigh as much as one of 40. Each gauge's curve follows the application over time. At each date, it takes the last known run of each service, even if it is several days old, and adds its figures to the gauge's total. orders joins the curves on October 21: the vertical line marks this jump, which the changes leave out.",
      "Each gauge adds up its services: the cases they all cover over the cases they all expect. A service of 3 use cases does not weigh as much as one of 40. Each gauge's curve follows the application over time. At each date, it takes the last known run of each service, even if it is several days old, and adds its figures to the gauge's total. Joining the curves: orders on October 21 and catalog on October 24. Each vertical line marks one of these jumps, which the changes leave out.",
    ]);
  });
});

const choice = (name: string) => ({ id: name, name, path: `/w/${name}`, current: false });
const run = (passed: number, total: number) => ({
  at: new Date('2026-10-30T09:00:00Z'),
  passed,
  failingTheRun: total - passed,
    failingByStatus: total - passed > 0 ? [{ status: 'failed' as const, count: total - passed }] : [],
  total,
  executions: total,
  variants: 0,
  durationMs: 1000,
  failing: [],
});
const measured = (passed: number, total: number, cases: number, routes: number, quality: number) => ({
  run: run(passed, total),
  scenarios: total,
  gauges: [
    { key: 'cases' as const, percent: cases },
    { key: 'routes' as const, percent: routes },
    { key: 'quality' as const, percent: quality },
  ],
});

describe('the row of a service', () => {
  it('says the branch a service is read on', () => {
    const row = serviceRowOf({ project: choice('orders'), branch: 'feature/returns' }, 'en', momentOf);

    expect(row.branch === null ? null : translate(row.branch)).toBe('read on feature/returns');
    expect(serviceRowOf({ project: choice('orders') }, 'en', momentOf).branch).toBeNull();
  });

  it('says which folder is read when several hold the service', () => {
    const row = serviceRowOf({ project: choice('orders'), setAside: ['/exports/orders', '/old/orders'] }, 'en', momentOf);

    expect(row.copies === null ? null : translate(row.copies)).toBe(`Found in 3 folders. The application reads ${choice('orders').path}, the most recently run, and leaves /exports/orders, /old/orders aside.`);
  });

  // A scenario whose step has no definition fails the run of its service: said failing, it sent the reader after a failure.
  it('says of a service whose run fails what each scenario failing it is, as the page of the project does', () => {
    const service: ApplicationService = {
      project: choice('orders'),
      glance: measured(204, 212, 39, 40, 59),
      move: { kind: 'failing', passed: 204, total: 212, failingTheRun: 8, failingByStatus: [{ status: 'failed', count: 3 }, { status: 'undefined', count: 5 }], at: new Date('2026-10-30T10:00:00Z'), failing: [] },
    };

    expect(sentence(serviceRowOf(service, 'en', momentOf).said)).toEqual([{ text: '3 failing, 5 undefined', bold: true }, { text: ' of 212, at 2026-10-30T10:00' }]);
  });

  it('tones down the row of a service whose measure fell, as one that failed', () => {
    const fell: ApplicationService = {
      project: choice('orders'),
      glance: measured(10, 10, 60, 65, 70),
      move: { kind: 'fall', gauge: 'cases', value: 60, change: -5, values: [65, 60] },
    };

    expect(serviceRowOf(fell, 'en', momentOf).tone).toBe('down');
  });

  it('tones the row by what moved, and each measure by its percent', () => {
    const services: ApplicationService[] = [
      {
        project: choice('orders'),
        glance: measured(8, 10, 39, 40, 59),
        move: { kind: 'failing', passed: 8, total: 10, failingTheRun: 2, failingByStatus: [{ status: 'failed' as const, count: 2 }], at: new Date('2026-10-30T10:00:00Z'), failing: ['a'] },
        trend: [1, 2],
      },
      { project: choice('catalog'), glance: { ...measured(10, 10, 60, 100, 0), gauges: [{ key: 'routes', percent: 60 }] }, trend: [5] },
      { project: choice('shipping'), glance: measured(9, 10, 80, 50, 49), move: { kind: 'stale', at: new Date('2026-10-10T12:00:00Z'), passed: 9, total: 10 } },
      { project: choice('billing'), glance: measured(10, 10, 100, 100, 100), move: { kind: 'stale', at: new Date('2026-10-10T12:00:00Z'), passed: 10, total: 10 } },
      { project: choice('customers'), glance: measured(5, 5, 70, 70, 79), move: { kind: 'rise', gauge: 'cases', value: 70, change: 5, values: [65, 70] } },
      { project: choice('ledger') },
    ];

    expect(services.map((service) => serviceRowOf(service, 'en', momentOf))).toEqual([
      {
        tone: 'down',
        meters: [
          { percent: 39, tier: 'low' },
          { percent: 40, tier: 'low' },
          { percent: 59, tier: 'mid' },
        ],
        trend: [1, 2],
        said: [{ text: '2 failing', bold: true }, { text: ' of 10, at 2026-10-30T10:00' }],
        copies: null,
        branch: null,
      },
      {
        tone: 'quiet',
        meters: [null, { percent: 60, tier: 'mid' }, null],
        said: [{ text: '10 / 10 green, at 2026-10-30T09:00' }],
        copies: null,
        branch: null,
      },
      {
        tone: 'stale',
        meters: [
          { percent: 80, tier: 'high' },
          { percent: 50, tier: 'mid' },
          { percent: 49, tier: 'low' },
        ],
        said: [{ text: 'No run since October 10', bold: true }, { text: ' — it had 1 failure' }],
        copies: null,
        branch: null,
      },
      {
        tone: 'stale',
        meters: [
          { percent: 100, tier: 'high' },
          { percent: 100, tier: 'high' },
          { percent: 100, tier: 'high' },
        ],
        said: [{ text: 'No run since October 10', bold: true }, { text: ' — the last one was green' }],
        copies: null,
        branch: null,
      },
      {
        tone: 'plain',
        meters: [
          { percent: 70, tier: 'mid' },
          { percent: 70, tier: 'mid' },
          { percent: 79, tier: 'mid' },
        ],
        said: [{ text: '5 / 5 green, at 2026-10-30T09:00' }],
        copies: null,
        branch: null,
      },
      {
        tone: 'quiet',
        meters: [null, null, null],
        said: [{ text: 'No run yet: its measures come with the first' }],
        copies: null,
        branch: null,
      },
    ]);
  });

  it('says a fall with its figure in bold, then the last run', () => {
    const fall = (change: number, from?: string): ApplicationService => ({
      project: choice('catalog'),
      glance: measured(10, 10, 40, 61, 79),
      move: { kind: 'fall', gauge: 'cases', value: 40, change, values: [41, 40], ...(from === undefined ? {} : { from }) },
    });

    expect([serviceRowOf(fall(-1), 'en', momentOf).said, serviceRowOf(fall(-6, '2026-10-25'), 'en', momentOf).said]).toEqual([
      [{ text: '−1 pt', bold: true }, { text: ' of case coverage in 2 weeks · 10 / 10 green, at 2026-10-30T09:00' }],
      [{ text: '−6 pts', bold: true }, { text: ' of case coverage since October 25 · 10 / 10 green, at 2026-10-30T09:00' }],
    ]);
  });
});
