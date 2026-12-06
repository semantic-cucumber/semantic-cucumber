import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { describe, expect, it } from 'vitest';
import { toldCasesNews, toldChanges } from '../../../../../src/report/pages/shared/hub/what-changed-text';

const english = createTranslator(CATALOGS.en, 'en');
const french = createTranslator(CATALOGS.fr, 'fr');

describe('what changed, in sentences', () => {
  it('gives each change its figure, what it measures, and what explains it', () => {
    const told = toldChanges(
      [
        { kind: 'cases', from: { covered: 4, total: 10 }, to: { covered: 6, total: 10 }, gained: [{ action: 'Place an order', cases: ['forbidden', 'notFound'] }, { action: 'Refund', cases: ['nominal'] }], lost: [] },
        { kind: 'scenarios', from: 20, to: 26, domains: [{ domain: 'billing', change: 5 }, { domain: 'ordering', change: 1 }] },
        { kind: 'duration', from: 30, to: 33 },
      ],
      english,
    );

    expect(told).toEqual([
      { figure: '+2 cases', title: 'Case coverage: 40% → 60%', detail: 'Place an order: forbidden, resource not found — and 1 other use case', down: false },
      { figure: '+6', title: 'Scenarios: 20 → 26', detail: 'mostly billing (+5)', down: false },
      { figure: '+3 s', title: 'Scenario duration: 30 s → 33 s', down: true },
    ]);
  });

  it('never says a run lasted 0 s', () => {
    expect(toldChanges([{ kind: 'duration', from: 0, to: 0.2 }], english)[0]?.title).toBe('Scenario duration: < 0.1 s → 0.2 s');
  });

  it('says in amber an action that came without its cases', () => {
    expect(toldChanges([{ kind: 'bare', action: 'Cancel an order', domain: 'ordering', covered: 0, expected: 5 }], english)).toEqual([
      { figure: '0/5', title: 'New use case', detail: 'Cancel an order came without all its cases', down: true },
    ]);
  });

  it('says a change of one point in the singular', () => {
    const [told] = toldChanges([{ kind: 'green', from: 40, to: 41 }], english);

    expect(told?.figure).toBe('+1 pt');
  });

  it("speaks the project's language", () => {
    const told = toldChanges([{ kind: 'routes', from: { covered: 3, total: 5 }, to: { covered: 4, total: 5 }, covered: ['GET /refunds'], uncovered: [] }], french);

    expect(told[0]).toEqual({ figure: '+1 route', title: 'Routes couvertes : 3 → 4', detail: 'GET /refunds couverte', down: false });
  });

  it('names in amber the routes no longer covered', () => {
    const told = toldChanges([{ kind: 'routes', from: { covered: 4, total: 5 }, to: { covered: 2, total: 5 }, covered: [], uncovered: ['GET /refunds', 'POST /refunds'] }], english);

    expect(told[0]).toEqual({ figure: '−2 routes', title: 'Covered routes: 4 → 2', detail: 'GET /refunds no longer covered and 1 more', down: true });
  });

  it('tells apart the routes attached, from the routes covered', () => {
    const told = toldChanges([{ kind: 'attachedRoutes', from: 2, to: 3, attached: ['POST /refunds'], detached: [] }], french);

    expect(told[0]).toEqual({ figure: '+1 route rattachée', title: 'Routes rattachées : 2 → 3', detail: 'POST /refunds rattachée', down: false });
  });

  it('names in amber the routes no longer attached', () => {
    const told = toldChanges([{ kind: 'attachedRoutes', from: 3, to: 1, attached: [], detached: ['POST /refunds', 'GET /refunds'] }], english);

    expect(told[0]).toEqual({ figure: '−2 attached routes', title: 'Attached routes: 3 → 1', detail: 'POST /refunds no longer attached and 1 more', down: true });
  });
});

describe('the cases a repository brings, as the line to fetch it tells them', () => {
  it('names each action with its cases, the lost ones first', () => {
    const told = toldCasesNews(
      [{ project: 'orders', gained: [{ action: 'Release the stock', cases: ['nominal', 'forbidden'] }], lost: [{ action: 'Cancel an order', cases: ['forbidden'] }] }],
      english,
    );

    expect(told).toEqual([
      {
        project: 'orders',
        moves: [
          { said: 'Cancel an order lost forbidden', down: true },
          { said: 'Release the stock: nominal, forbidden', down: false },
        ],
      },
    ]);
  });
});

describe('what changed, in French', () => {
  it('writes the tenths of points and of seconds as French writes a decimal', () => {
    const told = toldChanges(
      [
        { kind: 'quality', from: 61.8, to: 74.3, domains: [] },
        { kind: 'duration', from: 0, to: 30.5 },
      ],
      french,
    );

    expect(told.map((change) => [change.figure, change.title])).toEqual([
      ['+12,5 pts', 'Note sémantique : 61,8 % → 74,3 %'],
      ['+30,5 s', 'Durée des scénarios : < 0,1 s → 30,5 s'],
    ]);
  });
});

