import { describe, expect, it } from 'vitest';
import type { Execution } from '../../../../../../../src/model/facts/run/execution';
import { migrationViewOf, questionsViewOf, stackMatrixViewOf, uncoveredViewOf, type HomeUncoveredFacts } from '../../../../../../../src/report/pages/run-report/back/home/sections/home-sections';
import type { HttpCoverage } from '../../../../../../../src/model/judgements/project/coverage/http-coverage';
import type { StackMatrix } from '../../../../../../../src/model/judgements/project/run/stack-matrix';
import { inEnglish } from '../in-english';

const run = (over: Partial<Execution> = {}): Execution =>
  ({
    summary: {
      passed: 1,
      failed: 0,
      pending: 0,
      skipped: 0,
      other: 0,
      total: 1,
      variants: 0,
      durationMs: 1,
    },
    byScenario: {},
    ...over,
  }) as Execution;

const matrix = (over: Partial<StackMatrix> = {}): StackMatrix => ({
  stacks: ['mysql', 'postgres'],
  scenarios: {
    'orders/a.feature:3|Sell a book': { mysql: 'passed', postgres: 'passed' },
    'orders/a.feature:9|Ship a parcel': { mysql: 'passed', postgres: 'failed' },
    'orders/b.feature:4|Refund a buyer': { mysql: 'undefined' },
  },
  divergent: ['orders/a.feature:9|Ship a parcel'],
  played: { mysql: 3, postgres: 2 },
  filters: {},
  ...over,
});

describe('the scenarios on each stack (home.matrix.reference, home.matrix.stack, home.matrix.row)', () => {
  it('names the reference stack, a column per stack, and a row per scenario, the divergent first', () => {
    expect(inEnglish(stackMatrixViewOf(run({ matrix: matrix() })))).toEqual({
      sub: 'The suite played on each stack, one run after the other. The rest of the report details the first one, mysql.',
      stacks: [
        { stack: 'mysql', cases: null },
        { stack: 'postgres', cases: null },
      ],
      rows: [
        {
          key: 'orders/a.feature:9|Ship a parcel',
          name: 'Ship a parcel',
          diverges: true,
          cells: [
            { stack: 'mysql', status: 'passed' },
            { stack: 'postgres', status: 'failed' },
          ],
        },
        {
          key: 'orders/a.feature:3|Sell a book',
          name: 'Sell a book',
          diverges: false,
          cells: [
            { stack: 'mysql', status: 'passed' },
            { stack: 'postgres', status: 'passed' },
          ],
        },
        {
          key: 'orders/b.feature:4|Refund a buyer',
          name: 'Refund a buyer',
          diverges: false,
          cells: [
            { stack: 'mysql', status: 'other' },
            { stack: 'postgres', status: null },
          ],
        },
      ],
    });
  });

  it('heads each column with the cases its stack proved, when they were measured', () => {
    const measured = matrix({
      coverage: {
        mysql: { covered: 18, total: 20 },
        postgres: { covered: 15, total: 20 },
      },
    });

    expect(
      (
        inEnglish(stackMatrixViewOf(run({ matrix: measured }))) as {
          stacks: unknown;
        }
      ).stacks,
    ).toEqual([
      { stack: 'mysql', cases: '18/20 cases proven' },
      { stack: 'postgres', cases: '15/20 cases proven' },
    ]);
  });

  it('has no matrix for a run on one stack', () => {
    expect(stackMatrixViewOf(run())).toEqual(null);
  });
});

describe('the migration (home.migration)', () => {
  it('titles it by its tags, tells the share marked on its stacks, and groups the scenarios the tests sort', () => {
    const migration = {
      tags: '@migrated',
      marked: 4,
      total: 9,
      regressions: ['a.feature:3|Sell a book'],
      ready: ['a.feature:9|Ship a parcel', 'b.feature:4|Refund a buyer'],
      pending: ['c.feature:2|Cancel'],
    };

    expect(inEnglish(migrationViewOf(run({ migration, stacks: ['postgres', 'rabbit'] })))).toEqual({
      title: 'Migration @migrated',
      sub: 'Every scenario played on postgres · rabbit, without its filter: 4 of 9 are marked @migrated. The results of this run show which scenarios can be marked next.',
      groups: [
        {
          kind: 'regressions',
          title: 'Regressions — marked, and failing on the new stack',
          scenarios: [{ key: 'a.feature:3|Sell a book', name: 'Sell a book' }],
        },
        {
          kind: 'ready',
          title: 'Ready to mark — passing already',
          scenarios: [
            { key: 'a.feature:9|Ship a parcel', name: 'Ship a parcel' },
            { key: 'b.feature:4|Refund a buyer', name: 'Refund a buyer' },
          ],
        },
        {
          kind: 'pending',
          title: 'Still to migrate — failing, as expected',
          scenarios: [{ key: 'c.feature:2|Cancel', name: 'Cancel' }],
        },
      ],
    });
  });

  it('leaves an empty group out', () => {
    const migration = {
      tags: '@migrated',
      marked: 9,
      total: 9,
      regressions: [],
      ready: [],
      pending: ['c.feature:2|Cancel'],
    };

    expect((inEnglish(migrationViewOf(run({ migration, stacks: ['postgres'] }))) as { groups: unknown }).groups).toEqual([
      {
        kind: 'pending',
        title: 'Still to migrate — failing, as expected',
        scenarios: [{ key: 'c.feature:2|Cancel', name: 'Cancel' }],
      },
    ]);
  });

  it('has none without a migration played', () => {
    expect(migrationViewOf(run())).toEqual(null);
  });
});

const route = (method: string, path: string, tag?: string) => ({
  method,
  path,
  ...(tag === undefined ? {} : { tag }),
});

const http = (over: Partial<HttpCoverage> = {}): HttpCoverage => ({
  total: 12,
  covered: 4,
  percent: 33,
  excluded: 0,
  untested: [],
  routes: [],
  orphans: [],
  actionsWithoutRoute: 0,
  calls: {
    called: [route('get', '/v1/order/:id'), route('POST', '/v1/stock')],
    neverCalled: [],
  },
  ...over,
});

const uncovered = (over: Partial<HomeUncoveredFacts> = {}): HomeUncoveredFacts => ({
  domainCoverage: {
    untestedInTestedDomains: [route('GET', '/v1/order/:id', 'order'), route('DELETE', '/v1/order/:id', 'order')],
    untestedApi: [
      {
        tag: 'stock',
        routes: [route('POST', '/v1/stock', 'stock'), route('GET', '/v1/stock', 'stock')],
      },
      { routes: [route('GET', '/health')] },
    ],
    unknownTagKeys: [],
  },
  http: http(),
  execution: run(),
  ...over,
});

describe('the routes to cover (home.uncovered.*)', () => {
  it('says above the routes which key of domainTags names no domain, whether routes are left to cover or not', () => {
    const unknownTagKeys = [{ key: 'order', tags: ['Commandes', 'Paiements'], closest: 'orders' }];
    const said = 'The key "order" of domainTags names no folder of features/: its tags Commandes, Paiements stay without a domain. Did you mean "orders"?';
    const withRoutes = inEnglish(uncoveredViewOf(uncovered({ domainCoverage: { ...uncovered().domainCoverage!, unknownTagKeys } }))) as { misnamedKeys: string[] };
    const withoutRoutes = inEnglish(uncoveredViewOf(uncovered({ domainCoverage: { untestedInTestedDomains: [], untestedApi: [], unknownTagKeys } }))) as { misnamedKeys: string[] };

    expect([withRoutes.misnamedKeys, withoutRoutes.misnamedKeys]).toEqual([[said], [said]]);
  });

  it('shows no uncovered route to a front that reads no inventory, serving none', () => {
    expect(uncoveredViewOf(uncovered({ domainCoverage: null, http: null, routesUnsought: true }))).toBeNull();
  });

  it('lists the routes of the tested domains first, then each tag no domain claims, each split by the calls the run saw', () => {
    expect(inEnglish(uncoveredViewOf(uncovered()))).toEqual({
      state: 'groups',
      groups: [
        {
          name: 'The tags of your domains',
          routes: [
            { method: 'GET', path: '/v1/order/:id', called: true },
            { method: 'DELETE', path: '/v1/order/:id', called: false },
          ],
          split: ['1 called', '1 never called'],
        },
        {
          name: { tag: 'stock' },
          routes: [
            { method: 'POST', path: '/v1/stock', called: true },
            { method: 'GET', path: '/v1/stock', called: false },
          ],
          split: ['1 called', '1 never called'],
        },
        {
          name: '(no tag)',
          routes: [{ method: 'GET', path: '/health', called: false }],
          split: ['0 called', '1 never called'],
        },
      ],
      shownGroups: 3,
      more: null,
      note: [],
      misnamedKeys: [],
    });
  });

  it('shows four groups and folds the others, counting their routes', () => {
    const many = { tag: 'x', routes: [route('GET', '/x')] };
    const facts = uncovered({
      domainCoverage: {
        untestedInTestedDomains: [],
        untestedApi: [
          many,
          { ...many, tag: 'y' },
          { ...many, tag: 'z' },
          { ...many, tag: 'w' },
          { tag: 'v', routes: [route('GET', '/v1'), route('GET', '/v2')] },
          { ...many, tag: 'u' },
        ],
        unknownTagKeys: [],
      },
    });
    const view = inEnglish(uncoveredViewOf(facts)) as {
      shownGroups: unknown;
      more: unknown;
    };

    expect({ shownGroups: view.shownGroups, more: view.more }).toEqual({
      shownGroups: 4,
      more: 'See 2 more groups · 3 routes →',
    });
  });

  it('says without a run where the routes the tests already call will be marked, scenarios not migrated or not', () => {
    const { calls: _calls, ...unmeasured } = http();
    const view = inEnglish(
      uncoveredViewOf(
        uncovered({
          http: unmeasured as HttpCoverage,
          execution: null,
        }),
      ),
    ) as { groups: { split: unknown }[]; note: unknown };

    expect({ split: view.groups[0]?.split, note: view.note }).toEqual({
      split: [],
      note: ['Run the tests: the routes your tests already call will be marked “called”, and they are the first to declare in a use case.'],
    });
  });

  it('says, after a run that saw no call, how to let it see them', () => {
    const { calls: _calls, ...unmeasured } = http();

    expect((inEnglish(uncoveredViewOf(uncovered({ http: unmeasured as HttpCoverage }))) as { note: unknown }).note).toEqual([
      'The library saw no call to the application during the run. Declare its address in back({ baseUrl }), next to your send if you have one, so that it measures which of these routes your tests call.',
    ]);
  });

  it('says every route is attached when none is left', () => {
    expect(
      inEnglish(
        uncoveredViewOf(
          uncovered({
            domainCoverage: { untestedInTestedDomains: [], untestedApi: [], unknownTagKeys: [] },
          }),
        ),
      ),
    ).toEqual({ state: 'none', misnamedKeys: [] });
  });

  it('says the routes are not measured without an inventory', () => {
    expect(inEnglish(uncoveredViewOf(uncovered({ domainCoverage: null, http: null })))).toEqual({
      state: 'unmeasured',
      blind: {
        source: 'routeInventory',
        what: 'No route inventory found',
        effect: 'Cannot show the covered routes, the routes not attached and the coverage by domain.',
        fix: 'Searched: <code>httpRoutes</code> in <code>semantic-cucumber.json</code>, <code>src/routes.ts</code> (tsoa), <code>openapi</code> or <code>swagger</code> in json, yaml or yml at the root or in <code>docs/</code>, <code>dist/swagger.json</code>. Declare yours: <code>"httpRoutes": "docs/openapi.yaml"</code>',
      },
    });
  });
});

describe('the questions (home.question, home.questions.none)', () => {
  it('words each question by its kind, with its tag and its detail', () => {
    const questions = [
      {
        action: 'Cancel an order',
        kind: 'dependency' as const,
        system: 'db:orders',
        family: 'database',
      },
      {
        action: 'Mail the receipt',
        kind: 'dependency' as const,
        system: 'mail:shop',
        family: 'mail',
      },
      {
        action: 'Refund an order',
        kind: 'case' as const,
        caseKind: 'unauthenticated' as const,
      },
      {
        action: 'Read an order',
        kind: 'case' as const,
        caseKind: 'notFound' as const,
        trigger: {
          name: 'by its number',
          routes: ['GET /v1/order/:id', 'GET /v2/order/:id'],
        },
      },
      {
        action: 'Sign in',
        kind: 'access' as const,
        signal: 'unauthenticatedOnPublic' as const,
        trigger: { name: 'by mail', routes: ['POST /sessions'] },
      },
    ];

    expect(inEnglish(questionsViewOf(questions))).toEqual([
      {
        wording: ['“Cancel an order” — what happens if db:orders is unavailable? Its failure is never tested.'],
        kind: 'dependency failure not tested',
        detail: 'db:orders failing',
      },
      {
        wording: ['“Mail the receipt” — what happens if the mail is not sent (mail:shop failing)? Never tested.'],
        kind: 'dependency failure not tested',
        detail: 'mail:shop failing',
      },
      {
        wording: ['“Refund an order” — what happens for an unauthenticated caller? The 401 is never tested.'],
        kind: 'expected case not covered',
        detail: 'unauthenticated',
      },
      {
        wording: [
          '“Read an order” — what does it answer when the resource does not exist? The 404 is never tested.',
          '(Through “by its number”: GET /v1/order/:id, GET /v2/order/:id.)',
        ],
        kind: 'expected case not covered',
        detail: 'resource not found',
      },
      {
        wording: ['“Sign in” is declared public, yet a signed-out caller was refused. Does it require a signed-in caller?', '(Through “by mail”: POST /sessions.)'],
        kind: 'access to check',
        detail: 'signed-out caller refused on a public access',
      },
    ]);
  });

  it('keeps the question of an older model as it was written', () => {
    expect(
      inEnglish(
        questionsViewOf([
          {
            kind: 'case',
            question: 'Que renvoie « Lire » sur une requête mal formée ?',
            detail: 'requête mal formée',
          },
        ]),
      ),
    ).toEqual([
      {
        wording: ['Que renvoie « Lire » sur une requête mal formée ?'],
        kind: 'expected case not covered',
        detail: 'requête mal formée',
      },
    ]);
  });

  it('has no question when none is open', () => {
    expect(questionsViewOf([])).toEqual([]);
  });
});
