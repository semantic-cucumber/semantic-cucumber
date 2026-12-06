import { describe, expect, it } from 'vitest';
import { frontGuidanceSheetOf, type FrontGuidanceReading } from '../../../../../../src/report/pages/run-report/front/home/front-guidance';
import type { WayCoverage } from '../../../../../../src/model/judgements/project/coverage/way-coverage';

const run = (scenario: string, status?: string, way = '') => ({
  scenario,
  scenarioKey: `key:${scenario}`,
  key: way === '' ? `key:${scenario}` : `key:${scenario} · via ${way}`,
  ...(status === undefined ? {} : { status }),
});

const ways = [
  {
    step: 'the customer opens the cart',
    ways: [
      { way: 'by its address', isDefault: true, runs: [run('Empty cart', 'passed')] },
      { way: 'by the menu', isDefault: false, runs: [run('Empty cart', 'failed', 'by the menu'), run('Full cart', 'passed', 'by the menu')] },
      { way: 'by the badge', isDefault: false, runs: [] },
    ],
  },
] as unknown as WayCoverage[];

const reading: FrontGuidanceReading = {
  playedOutsideRun: false,
  ofAPart: false,
  synthesis: {
    unvisitedPages: ['/wishlist'],
    access: [
      { role: 'UNAUTHENTICATED', tested: false },
      { role: 'FORBIDDEN', route: '/forbidden', tested: false },
      { role: 'NOT_FOUND', route: '/404', tested: true },
    ],
    contradictions: [{ route: '/catalog', refusals: ['UNAUTHENTICATED'] }],
    untestedOnReserved: [{ route: '/account', missing: 'forbidden' }],
    untestedAnonymous: ['/catalog', '/account'],
    matrix: { rows: [{ route: '/catalog', access: 'public' }, { route: '/account', access: 'authenticated' }] },
  },
  openToAnonymous: ['Show the account'],
  coverage: {
    neverEnabled: [{ route: '/checkout', role: 'button', name: 'Pay' }],
    scopesNotFound: [
      { route: '/cart', roots: ['.cart-board'] },
      { route: '*', roots: ['footer', 'aside'] },
    ],
  },
  ways,
  pageName: (route) => `page ${route}`,
  actionLabel: (action) => `${action.role} ${action.name}`,
};

const sheet = (key: string) => frontGuidanceSheetOf(key, reading);

describe('the sheet of a card of a front', () => {
  it('names the card, explains it, and says how to lift it, in the texts of the card', () => {
    expect(sheet('unvisited-pages')).toMatchObject({
      title: { key: 'front.check.unvisitedPages.title' },
      explanation: { key: 'guide.unvisitedPages.explanation' },
      resolution: { key: 'guide.unvisitedPages.resolution' },
    });
  });

  it('lists nothing after a run of a part chosen by hand: its checks are measured across the suite', () => {
    const played = { ...reading, ofAPart: true };

    expect(['unvisited-pages', 'never-enabled'].map((key) => [sheet(key).items.length > 0, frontGuidanceSheetOf(key, played).items])).toEqual([
      [true, []],
      [true, []],
    ]);
  });

  it('lists the pages no scenario went through, each opening its page', () => {
    expect(sheet('unvisited-pages').items).toEqual([{ label: 'page /wishlist', detail: '/wishlist', opens: { kind: 'page', route: '/wishlist' } }]);
  });

  it('lists the scopes that find no element, each with its selector, the page opening and the layout not', () => {
    expect(sheet('scope-not-found').items).toEqual([
      { label: 'page /cart', detail: '.cart-board', opens: { kind: 'page', route: '/cart' } },
      { label: { key: 'front.allPages' }, detail: 'footer, aside', opens: null },
    ]);
  });

  it('lists the actions never seen enabled, by page', () => {
    expect(sheet('never-enabled').items).toEqual([{ label: 'button Pay', detail: 'page /checkout', opens: { kind: 'page', route: '/checkout' } }]);
  });

  describe('an action without a name', () => {
    const shot = { scenario: 's1', frame: 2, box: { x: 0, y: 0, width: 24, height: 24 } };
    const unnamed = (structure: string, extra: Record<string, unknown> = {}) => ({ role: 'button', name: '', copies: 1, structure, shot, ...extra });
    const withCoverage = (coverage: Partial<NonNullable<FrontGuidanceReading['coverage']>>) => ({ ...reading, coverage: { ...reading.coverage!, ...coverage } });

    it('shows the image of an unnamed action never seen enabled', () => {
      const neverEnabled = [{ route: '/checkout', ...unnamed('main>button#1') }];
      expect(frontGuidanceSheetOf('never-enabled', withCoverage({ neverEnabled })).items).toEqual([
        { label: 'button ', detail: 'page /checkout', opens: { kind: 'page', route: '/checkout' }, shots: [{ shot }] },
      ]);
    });
  });

  it('lists each code no refusal page declares, with the role that declares it', () => {
    expect(sheet('access-pages').items).toEqual([{ label: '401', detail: 'PageRole.UNAUTHENTICATED', opens: null }]);
  });

  it('lists the refusal pages declared and never reached, with their code', () => {
    expect(sheet('access-outcomes').items).toEqual([{ label: '403 · page /forbidden', detail: '/forbidden', opens: { kind: 'page', route: '/forbidden' } }]);
  });

  it('lists the public pages the application refused someone on, with the refusals', () => {
    expect(sheet('access-contradictions')).toMatchObject({
      items: [{ label: 'page /catalog', detail: { list: ['401'], as: 'comma' }, opens: { kind: 'page', route: '/catalog' } }],
      go: { label: { key: 'front.check.accessContradictions.go' }, to: { kind: 'section', id: 'fhRights' } },
    });
  });

  // The matrix is by page, and the access in question is the use case's: no button leads there.
  it('lists the use cases a signed-out actor passed, each aimed at its use case', () => {
    expect(sheet('anonymous-admitted')).toMatchObject({
      items: [{ label: 'Show the account', detail: { key: 'guide.anonymousAdmitted.item' }, opens: { kind: 'useCase', name: 'Show the account' } }],
      go: null,
    });
  });

  it('lists the reserved pages with the signed-in case they miss', () => {
    expect(sheet('reserved-rights').items).toEqual([
      { label: 'page /account', detail: { key: 'guide.reservedRights.forbidden' }, opens: { kind: 'page', route: '/account' } },
    ]);
  });

  it('lists the pages whose signed-out case is unproven, getting in on a public one, a refusal on a reserved one', () => {
    expect(sheet('anonymous-access').items.map((item) => item.detail)).toEqual([{ key: 'guide.anonymousAccess.getsIn' }, { key: 'guide.anonymousAccess.refused' }]);
  });

  it('lists the ways that failed with the scenarios they failed in, each opening the first of them through the way', () => {
    expect(sheet('failing-ways')).toMatchObject({
      items: [
        {
          label: { key: 'guide.way', params: { way: 'by the menu', step: 'the customer opens the cart' } },
          detail: { list: ['Empty cart'], as: 'comma' },
          opens: { kind: 'scenario', key: 'key:Empty cart', way: 'by the menu' },
        },
      ],
      go: { to: { kind: 'section', id: 'fhWays' } },
    });
  });

  it('lists the ways no run played, each with why', () => {
    expect(sheet('unproven-ways').items).toEqual([
      { label: { key: 'guide.way', params: { way: 'by the badge', step: 'the customer opens the cart' } }, detail: { key: 'guide.unprovenWays.cause.notReplayed' }, opens: null },
    ]);
  });

  it('says the command is why no way was played, for a run semantic-cucumber run did not play', () => {
    const outside = frontGuidanceSheetOf('unproven-ways', { ...reading, playedOutsideRun: true });

    expect([outside.explanation, outside.resolution, outside.items.map((item) => item.detail)]).toEqual([
      { key: 'guide.unprovenWays.outsideRun.explanation' },
      { key: 'guide.unprovenWays.outsideRun.resolution' },
      [{ key: 'guide.unprovenWays.cause.outsideRun' }],
    ]);
  });
});
