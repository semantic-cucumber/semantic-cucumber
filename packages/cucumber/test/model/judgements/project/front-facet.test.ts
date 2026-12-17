import type { WayCoverage } from '../../../../src/model/judgements/project/coverage/way-coverage';
import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import type { PageCase } from '../../../../src/model/judgements/project/front-facet';
import { readersOf } from '../../../../src/model/judgements/project/element-use';
import { namedContainer } from '../../../../src/model/judgements/project/coverage/declarations/page-declarations';
import { actionLabel, refusalsOn, cardsByType, cssOfLocator, pageElementCards, stackCards, undeclaredCards, elementCatalog, elementGesture, frontSynthesis, isFrontCorpus, pageLabel, pageSections, rightsTested, cardRuns, envelopeOf, roundedPath } from '../../../../src/model/judgements/project/front-facet';
import { synthesisChecks } from '../../../../src/model/judgements/project/front/front-checks';
import { translatorOf } from '../../../../src/report/shell/start/page-context';

// The French catalog keeps these assertions readable as the report shows them in French.
const fr = createTranslator(CATALOGS.fr, 'fr');

const PAGES = [
  { kind: 'layout', description: 'Chrome' },
  { kind: 'page', route: '/tasks', description: "L'onglet des tâches" },
];

describe('isFrontCorpus', () => {
  it('recognises a front corpus by its declared pages', () => {
    expect(isFrontCorpus(PAGES)).toBe(true);
  });

  it('leaves a back corpus, without pages, in its action facet', () => {
    expect(isFrontCorpus([])).toBe(false);
  });

  it('does not count a layout alone as a page', () => {
    expect(isFrontCorpus([{ kind: 'layout' }])).toBe(false);
  });
});

describe('pageLabel', () => {
  it('names a route by the description of its page', () => {
    expect(pageLabel('/tasks', PAGES)).toBe("L'onglet des tâches");
  });

  it('keeps the route of an undeclared page', () => {
    expect(pageLabel('/settings', PAGES)).toBe('/settings');
  });
});

describe('cssOfLocator', () => {
  it('translates a testId into an attribute selector', () => {
    expect(cssOfLocator("UI.by.testId('new-task')")).toBe('[data-testid="new-task"]');
  });

  it('translates the locators too', () => {
    expect(cssOfLocator("UI.by.testId('new-task')")).toBe('[data-testid="new-task"]');
    expect(cssOfLocator("UI.by.css('.toast')")).toBe('.toast');
  });

  it('takes as is the CSS of a UI.components.css', () => {
    expect(cssOfLocator('UI.by.css(".toolbar > button")')).toBe('.toolbar > button');
  });

  it('does not guess a role locator, which the capture cannot resolve', () => {
    expect(cssOfLocator("UI.by.role('link', { name: 'Me connecter' })")).toBeUndefined();
  });
});

describe('readersOf', () => {
  it('finds the scenarios with a step reading the region', () => {
    const scenarios = [
      { name: 'a', gherkin: [{ systems: [{ key: 'dom:/tasks::dialog' }] }] },
      { name: 'b', gherkin: [{ systems: [{ key: 'dom:/tasks::taskList' }] }, {}] },
    ];
    expect(readersOf('dom:/tasks::dialog', scenarios).map((s) => s.name)).toEqual(['a']);
  });
});

describe('frontSynthesis', () => {
  const pages = [
    { kind: 'layout', regions: [{ key: 'toasts' }] },
    { kind: 'page', route: '/tasks', role: 'CONTENT', regions: [{ key: 'list' }, { key: 'dialog' }], targets: [{ key: 'save' }], scenarios: ['a', 'b'] },
    { kind: 'page', route: '/forbidden', role: 'FORBIDDEN', regions: [{ key: 'notice' }], scenarios: ['c'] },
    { kind: 'page', route: '/unauthorized', role: 'UNAUTHENTICATED', regions: [], scenarios: [] },
  ];
  const scenarios = [
    { key: 'a', actors: ['member'], domain: 'tasks', gherkin: [{ systems: [{ key: 'dom:/tasks::list' }] }] },
    { key: 'b', actors: ['admin'], domain: 'tasks', gherkin: [] },
    { key: 'c', actors: ['member'], domain: 'access', gherkin: [{ systems: [{ key: 'dom:/forbidden::notice' }] }] },
  ];
  const synthesis = frontSynthesis(pages, scenarios, (s) => (s.key === 'b' ? 'failed' : 'passed'), scenarios);

  it('knows a run took place as soon as a scenario has a status', () => {
    expect(synthesis.executed).toBe(true);
    expect(frontSynthesis(pages, scenarios, () => undefined, scenarios).executed).toBe(false);
  });

  it('counts the green scenarios and the pages, layout aside', () => {
    expect([synthesis.passed, synthesis.total, synthesis.pages]).toEqual([2, 3, 3]);
  });

  it('counts the layout elements once, and says how many all pages share', () => {
    expect(synthesis.elements).toEqual({ total: 5, shared: 1 });
  });

  it('notes the pages no scenario crosses', () => {
    expect(synthesis.unvisitedPages).toEqual(['/unauthorized']);
  });

  it('says for each access outcome whether a scenario reaches it, or whether no page declares it', () => {
    expect(synthesis.access).toEqual([
      { role: 'UNAUTHENTICATED', route: '/unauthorized', tested: false },
      { role: 'FORBIDDEN', route: '/forbidden', tested: true },
      { role: 'NOT_FOUND', tested: false },
    ]);
  });

  // A front of public pages can answer neither "sign in" nor "you may not": it was asked a page for both.
  it('owes a page to the refusals its pages can give: the 404 always, the 401 once a page asks to sign in, the 403 once one is restricted', () => {
    const owedBy = (...accesses: readonly ('public' | 'authenticated' | 'restricted')[]) =>
      frontSynthesis(accesses.map((access, index) => ({ kind: 'page', route: `/page-${index}`, role: 'CONTENT', access, regions: [], scenarios: [] })), [], () => undefined, []).access.map((outcome) => outcome.role);

    expect([owedBy('public'), owedBy('public', 'authenticated'), owedBy('authenticated', 'restricted')]).toEqual([
      ['NOT_FOUND'],
      ['UNAUTHENTICATED', 'NOT_FOUND'],
      ['UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND'],
    ]);
  });

  it('still owes a refusal the project declares a page for, though none of its pages can give it: the page stays to reach', () => {
    const publicFront = [
      { kind: 'page', route: '/catalog', role: 'CONTENT', access: 'public' as const, regions: [], scenarios: [] },
      { kind: 'page', route: '/forbidden', role: 'FORBIDDEN', regions: [], scenarios: [] },
    ];

    expect(frontSynthesis(publicFront, [], () => undefined, []).access).toEqual([{ role: 'FORBIDDEN', route: '/forbidden', tested: false }, { role: 'NOT_FOUND', tested: false }]);
  });

  it('crosses access contexts and pages by the number of scenarios going through', () => {
    expect(synthesis.matrix.contexts).toEqual([{ actor: 'admin', roles: [] }, { actor: 'member', roles: [] }]);
    expect(synthesis.matrix.rows.map((row) => [row.route, row.cells.map((cell) => cell.reached)])).toEqual([['/tasks', [1, 1]]]);
  });

});

describe('frontSynthesis — rights', () => {
  const pages = [
    { kind: 'page', route: '/admin', role: 'CONTENT', access: 'restricted' as const, scenarios: ['admin'] },
    { kind: 'page', route: '/tasks', role: 'CONTENT', access: 'restricted' as const, scenarios: ['member'] },
    { kind: 'page', route: '/forbidden', role: 'FORBIDDEN', scenarios: ['denied'] },
  ];
  const scenarios = [
    { key: 'admin', actors: ['member'], rolesByActor: { member: ['admin'] }, domain: 'access', access: [{ target: '/admin', outcome: 'reached' }] },
    { key: 'denied', actors: ['member'], domain: 'access', access: [{ target: '/admin', outcome: 'FORBIDDEN' }] },
    { key: 'member', actors: ['member'], domain: 'tasks' },
    { key: 'anonymous', actors: ['visitor'], domain: 'access', access: [{ target: '/tasks', outcome: 'UNAUTHENTICATED' }] },
  ];
  const synthesis = frontSynthesis(pages, scenarios, () => 'passed', scenarios);
  const cells = (route: string) => synthesis.matrix.rows.find((row) => row.route === route)?.cells;

  it('opens one column per actor and per role set on purpose', () => {
    expect(synthesis.matrix.contexts).toEqual([
      { actor: 'member', roles: [] },
      { actor: 'member', roles: ['admin'] },
      { actor: 'visitor', roles: [] },
    ]);
  });

  it('shows, page by page, the access seen and the refusal seen', () => {
    expect(cells('/admin')).toEqual([
      { reached: 0, refused: ['FORBIDDEN'] },
      { reached: 1, refused: [] },
      { reached: 0, refused: [] },
    ]);
    expect(cells('/tasks')?.[2]).toEqual({ reached: 0, refused: ['UNAUTHENTICATED'] });
  });

  it('makes no row of an access outcome page, which only serves to see the refusal', () => {
    expect(synthesis.matrix.rows.map((row) => row.route)).toEqual(['/admin', '/tasks']);
  });

  // The grid of a use case of the same access: a signed-in user gets in, a signed-out one is refused (401), and a
  // signed-in one too (403) where the page asks for a right, whichever role it is.
  it('expects of a page asking for a right the cases such a use case expects, each proven or not', () => {
    expect(synthesis.matrix.rows.find((row) => row.route === '/admin')?.cases).toEqual([
      { kind: 'nominal', proven: true },
      { kind: 'unauthenticated', proven: false },
      { kind: 'forbidden', proven: true },
    ]);
    expect(synthesis.matrix.rows.find((row) => row.route === '/tasks')?.cases).toEqual([
      { kind: 'nominal', proven: true },
      { kind: 'unauthenticated', proven: true },
      { kind: 'forbidden', proven: false },
    ]);
  });

  it('notes, on a page asking for a right, the signed-in cases nothing proves, without naming the role refused', () => {
    expect(synthesis.untestedOnReserved).toEqual([{ route: '/tasks', missing: 'forbidden' }]);
  });

  it('notes the pages whose signed-out case nothing proves', () => {
    expect(synthesis.untestedAnonymous).toEqual([]);
  });
});

describe('frontSynthesis — measured anonymity', () => {
  const pages = [
    { kind: 'page', route: '/tasks', role: 'CONTENT', access: 'authenticated' as const, scenarios: ['member'] },
    { kind: 'page', route: '/account', role: 'CONTENT', access: 'authenticated' as const, scenarios: ['member'] },
    { kind: 'page', route: '/unauthorized', role: 'UNAUTHENTICATED', scenarios: ['visitor', 'signed-out'] },
  ];
  const scenarios = [
    { key: 'member', actors: ['member'], domain: 'tasks', acts: [{ actor: 'member', authenticated: true }] },
    {
      key: 'visitor',
      actors: ['visitor'],
      domain: 'access',
      access: [{ target: '/tasks', outcome: 'UNAUTHENTICATED' }],
      acts: [{ actor: 'visitor', authenticated: false }],
    },
    {
      key: 'signed-out',
      actors: ['member'],
      domain: 'access',
      access: [{ target: '/tasks', outcome: 'UNAUTHENTICATED' }],
      acts: [{ actor: 'member', authenticated: false }],
    },
  ];
  const synthesis = frontSynthesis(pages, scenarios, () => 'passed', scenarios);

  it('puts every act without credentials in a single "Anonymous" column, whatever the actor', () => {
    expect(synthesis.matrix.contexts).toEqual([
      { actor: '', roles: [], anonymous: true },
      { actor: 'member', roles: [] },
    ]);
  });

  it('carries there the refusal seen for a visitor as for a signed-out member', () => {
    const tasks = synthesis.matrix.rows.find((row) => row.route === '/tasks');
    expect(tasks?.cells[0]).toEqual({ reached: 0, refused: ['UNAUTHENTICATED'] });
  });

  it('notes the pages no anonymous act asks for', () => {
    expect(synthesis.untestedAnonymous).toEqual(['/account']);
    expect(synthesis.anonymityMeasured).toBe(true);
  });

  it('counts, at the foot of the column, the pages tested per context', () => {
    expect(synthesis.matrix.tested).toEqual([1, 2]);
  });

  it('counts the gaps: the cells where the context neither got in nor was refused', () => {
    expect(synthesis.matrix.holes).toBe(1);
  });

  // A scenario skipped by a hook of the project keeps its actors and its pages, and asked for none of them.
  it('takes no column, no arrival and no gap from a scenario the run skipped', () => {
    const skipped = { key: 'skipped', actors: ['stranger'], domain: 'access' };
    const throughTheSkipped = pages.map((page) => (page.route === '/tasks' ? { ...page, scenarios: [...page.scenarios, 'skipped'] } : page));
    const statusOf = (scenario: { readonly key: string }) => (scenario.key === 'skipped' ? 'skipped' : 'passed');
    const withTheSkipped = frontSynthesis(throughTheSkipped, [...scenarios, skipped], statusOf, [...scenarios, skipped]);

    expect(withTheSkipped.matrix.contexts).toEqual(synthesis.matrix.contexts);
    expect(withTheSkipped.matrix.rows).toEqual(synthesis.matrix.rows);
    expect(withTheSkipped.matrix.holes).toBe(synthesis.matrix.holes);
  });

  it('keeps a scenario the run played whose acts it did not measure, as one of plain steps', () => {
    const plain = { key: 'plain', actors: ['stranger'], domain: 'access' };
    const throughThePlain = pages.map((page) => (page.route === '/tasks' ? { ...page, scenarios: [...page.scenarios, 'plain'] } : page));

    expect(frontSynthesis(throughThePlain, [...scenarios, plain], () => 'passed', [...scenarios, plain]).matrix.contexts.map((context) => context.actor)).toContain('stranger');
  });

  it('says nothing of anonymity without a run that measured it', () => {
    const unmeasured = frontSynthesis(pages, scenarios.map(({ acts: _acts, ...scenario }) => scenario), () => 'passed', scenarios.map(({ acts: _acts, ...scenario }) => scenario));
    expect(unmeasured.anonymityMeasured).toBe(false);
    expect(unmeasured.untestedAnonymous).toEqual([]);
    expect(unmeasured.matrix.contexts.some((context) => context.anonymous === true)).toBe(false);
  });

  describe('when every act measured was signed in', () => {
    const signedInOnly = frontSynthesis(pages, scenarios.filter((scenario) => scenario.key === 'member'), () => 'passed', scenarios.filter((scenario) => scenario.key === 'member'));

    it('keeps an empty anonymous column, to be tested, rather than dropping it', () => {
      expect(signedInOnly.matrix.contexts[0]).toEqual({ actor: '', roles: [], anonymous: true });
      expect(signedInOnly.matrix.rows.map((row) => row.cells[0])).toEqual([
        { reached: 0, refused: [] },
        { reached: 0, refused: [] },
      ]);
    });

    it('leaves the rights gauge short of the anonymous cases nobody played', () => {
      const { done, total } = rightsTested(signedInOnly);
      expect(done).toBeLessThan(total);
    });
  });
});

describe('frontSynthesis — invalid credentials', () => {
  const pages = [
    { kind: 'page', route: '/tasks', role: 'CONTENT', scenarios: ['member'] },
    { kind: 'page', route: '/unauthorized', role: 'UNAUTHENTICATED', scenarios: ['expired'] },
  ];
  const scenarios = [
    { key: 'member', actors: ['member'], domain: 'tasks', acts: [{ actor: 'member', authenticated: true }] },
    {
      key: 'expired',
      actors: ['member'],
      domain: 'access',
      access: [{ target: '/tasks', outcome: 'UNAUTHENTICATED' }],
      acts: [{ actor: 'member', authenticated: true, invalid: 'expired session' }],
    },
  ];
  const synthesis = frontSynthesis(pages, scenarios, () => 'passed', scenarios);

  it('opens, under the actor, one sub-column per measured kind of invalid credentials', () => {
    expect(synthesis.matrix.contexts).toEqual([
      { actor: '', roles: [], anonymous: true },
      { actor: 'member', roles: [] },
      { actor: 'member', roles: [], invalid: 'expired session' },
    ]);
  });

  it('carries there the refusal seen, apart from the access of the same actor signed in', () => {
    expect(synthesis.matrix.rows[0]?.cells).toEqual([
      { reached: 0, refused: [] },
      { reached: 1, refused: [] },
      { reached: 0, refused: ['UNAUTHENTICATED'] },
    ]);
  });
});

describe('frontSynthesis — a visitor signed in by the form', () => {
  const pages = [
    { kind: 'page', route: '/login', role: 'CONTENT', access: 'public' as const, scenarios: ['signs-in'] },
    { kind: 'page', route: '/albums', role: 'CONTENT', access: 'authenticated' as const, scenarios: ['signs-in'] },
  ];
  const anonymous = { actor: 'visitor', authenticated: false };
  const throughSignIn = { actor: 'visitor', authenticated: true, throughSignIn: true as const };
  // The model keeps no visit of a page reached once signed in through the form: the journey still has it.
  const signsIn = {
    key: 'signs-in',
    actors: ['visitor'],
    domain: 'access',
    acts: [anonymous],
    visits: [{ route: '/login', act: anonymous }],
  };
  const synthesis = frontSynthesis(pages, [signsIn], () => 'passed', [signsIn]);
  const cellsOf = (route: string) => synthesis.matrix.rows.find((row) => row.route === route)?.cells;

  it('opens no column for a visitor signed in through the form, an identity nobody declared', () => {
    expect(synthesis.matrix.contexts).toEqual([{ actor: '', roles: [], anonymous: true }]);
  });

  it('counts a page in the state its actor arrived in, never as anonymous once signed in', () => {
    expect(cellsOf('/login')).toEqual([{ reached: 1, refused: [] }]);
    expect(cellsOf('/albums')).toEqual([{ reached: 0, refused: [] }]);
  });

  it('leaves the signed-out case of a reserved page to prove when an anonymous act reached it only after signing in', () => {
    expect(synthesis.untestedAnonymous).toContain('/albums');
  });

  it('counts a refusal in the state of the actor who asked for the page, and none asked once signed in through the form', () => {
    const refused = {
      ...signsIn,
      key: 'refused',
      access: [
        { target: '/albums', outcome: 'UNAUTHENTICATED', act: anonymous },
        { target: '/login', outcome: 'FORBIDDEN', act: throughSignIn },
      ],
    };
    const withRefusal = frontSynthesis(pages, [signsIn, refused], () => 'passed', [signsIn, refused]);

    expect(withRefusal.matrix.rows.find((row) => row.route === '/albums')?.cells).toEqual([{ reached: 0, refused: ['UNAUTHENTICATED'] }]);
    expect(withRefusal.matrix.rows.find((row) => row.route === '/login')?.cells).toEqual([{ reached: 1, refused: [] }]);
  });

  // A model written before the measure has no visits: its scenarios count in every context they had, as they did.
  it('keeps counting a scenario without visits in all its contexts', () => {
    const { visits: _visits, ...unmeasured } = signsIn;
    const old = frontSynthesis(pages, [unmeasured], () => 'passed', [unmeasured]);
    expect(old.matrix.rows.find((row) => row.route === '/albums')?.cells).toEqual([{ reached: 1, refused: [] }]);
  });
});

describe('frontSynthesis — a page that asks for a right', () => {
  const member = { actor: 'member', authenticated: true };
  const pages = [
    { kind: 'page', route: '/account', role: 'CONTENT', access: 'authenticated' as const, scenarios: ['refused'] },
    { kind: 'page', route: '/admin', role: 'CONTENT', access: 'restricted' as const, scenarios: ['refused'] },
  ];
  const scenarios = [
    {
      key: 'refused',
      actors: ['member'],
      domain: 'admin',
      acts: [member],
      access: [
        { target: '/account', outcome: 'FORBIDDEN', act: member },
        { target: '/admin', outcome: 'FORBIDDEN', act: member },
      ],
    },
  ];
  const synthesis = frontSynthesis(pages, scenarios, () => 'passed', scenarios);
  const rowOf = (route: string) => synthesis.matrix.rows.find((row) => row.route === route);

  it('owes the refusal of a signed-in user only to a page that asks for a right', () => {
    expect(rowOf('/account')?.cases.map((entry) => entry.kind)).toEqual(['nominal', 'unauthenticated']);
    expect(rowOf('/admin')?.cases.map((entry) => entry.kind)).toEqual(['nominal', 'unauthenticated', 'forbidden']);
  });

  it('says that a page any signed-in user may see refused a signed-in one: it asks for a right it does not declare', () => {
    expect(rowOf('/account')?.contradiction).toEqual({ refusals: ['FORBIDDEN'], contexts: [1] });
    expect(rowOf('/admin')?.contradiction).toBeUndefined();
  });

  it('shows a page that asks for a right among the reserved ones, and counts its refusals left to prove', () => {
    const reached = [{ key: 'reached', actors: ['member'], domain: 'admin', acts: [member], access: [{ target: '/admin', outcome: 'reached', act: member }] }];

    expect(pageSections(pages, synthesis).find((section) => section.kind === 'protected')?.routes).toEqual(['/account', '/admin']);
    expect(frontSynthesis(pages, reached, () => 'passed', reached).untestedOnReserved).toContainEqual({ route: '/admin', missing: 'forbidden' });
  });
});

describe('frontSynthesis — a page that contradicts its declaration', () => {
  const pages = [
    { kind: 'page', route: '/albums', role: 'CONTENT', access: 'public' as const, scenarios: ['refused', 'member'] },
    { kind: 'page', route: '/account', role: 'CONTENT', access: 'authenticated' as const, scenarios: ['refused'] },
    { kind: 'page', route: '/unauthorized', role: 'UNAUTHENTICATED', scenarios: [] },
  ];
  const anonymous = { actor: 'visitor', authenticated: false };
  const scenarios = [
    {
      key: 'refused',
      actors: ['visitor'],
      domain: 'access',
      acts: [anonymous],
      access: [
        { target: '/albums', outcome: 'UNAUTHENTICATED', act: anonymous },
        { target: '/account', outcome: 'UNAUTHENTICATED', act: anonymous },
      ],
    },
    { key: 'member', actors: ['member'], domain: 'albums', acts: [{ actor: 'member', authenticated: true }] },
  ];
  const synthesis = frontSynthesis(pages, scenarios, () => 'passed', scenarios);
  const rowOf = (route: string) => synthesis.matrix.rows.find((row) => row.route === route);

  // Measured, so said: a page declared public whose application refused someone is declared wrong, or guarded by mistake.
  it('says that a page declared public was refused, with the refusals and the contexts they were met in', () => {
    expect(rowOf('/albums')?.contradiction).toEqual({ refusals: ['UNAUTHENTICATED'], contexts: [0] });
  });

  it('finds no contradiction in a reserved page refusing a signed-out user: it is what it declares', () => {
    expect(rowOf('/account')?.contradiction).toBeUndefined();
  });

  it('lists the pages that contradict their declaration, which the home checks read', () => {
    expect(synthesis.contradictions).toEqual([{ route: '/albums', refusals: ['UNAUTHENTICATED'] }]);
    expect(synthesisChecks(synthesis, null).todo).toContainEqual({ key: 'access-contradictions', missing: 1 });
  });

  // A page reached says nothing of its content: the leak is the use case's, which a signed-out actor played.
  it('tells the use cases a signed-out actor played though they ask for a signed-in one, and holds nothing without one', () => {
    expect(synthesisChecks(synthesis, null, [], ['Browse the albums']).todo).toContainEqual({ key: 'anonymous-admitted', missing: 1 });
    expect(synthesisChecks(synthesis, null, [], []).held).not.toContain('anonymous-admitted');
  });

  it('holds the check once no page contradicts its declaration', () => {
    const consistent = frontSynthesis(pages, scenarios.filter((scenario) => scenario.key === 'member'), () => 'passed', scenarios.filter((scenario) => scenario.key === 'member'));
    expect(synthesisChecks(consistent, null).held).toContain('access-contradictions');
  });
});

describe('pageSections', () => {
  const pages = [
    { kind: 'page', route: '/', description: 'Accueil', role: 'CONTENT', access: 'public' as const, scenarios: ['home'] },
    { kind: 'page', route: '/tasks', description: 'Tâches', role: 'CONTENT', access: 'authenticated' as const, scenarios: ['member', 'signs-in', 'refused'] },
    { kind: 'page', route: '/account', description: 'Compte', role: 'CONTENT', access: 'authenticated' as const, scenarios: ['member'] },
    { kind: 'page', route: '/activity', description: 'Activité', role: 'CONTENT', access: 'authenticated' as const, scenarios: ['member'] },
    { kind: 'page', route: '/admin', description: 'Administration', role: 'CONTENT', access: 'authenticated' as const, scenarios: ['denied'] },
    { kind: 'page', route: '/help', description: 'Aide', role: 'CONTENT', access: 'public' as const, scenarios: [] },
    { kind: 'page', route: '/old', description: 'Ancienne', role: 'CONTENT', scenarios: ['member'] },
    { kind: 'page', route: '/unauthorized', description: 'Connexion requise', role: 'UNAUTHENTICATED', scenarios: ['refused'] },
    { kind: 'page', route: '/forbidden', description: 'Accès refusé', role: 'FORBIDDEN', scenarios: ['denied'] },
  ];
  const anonymous = { actor: 'visitor', authenticated: false };
  const signedIn = { actor: 'member', authenticated: true };
  const scenarios = [
    { key: 'home', actors: ['visitor'], domain: 'home', acts: [anonymous] },
    { key: 'signs-in', actors: ['visitor'], domain: 'account', acts: [anonymous] },
    { key: 'refused', actors: ['visitor'], domain: 'access', access: [{ target: '/tasks', outcome: 'UNAUTHENTICATED' }, { target: '/account', outcome: 'UNAUTHENTICATED' }], acts: [anonymous] },
    { key: 'member', actors: ['member'], domain: 'tasks', acts: [signedIn] },
    { key: 'denied', actors: ['member'], domain: 'access', access: [{ target: '/admin', outcome: 'FORBIDDEN' }], acts: [signedIn] },
  ];
  const synthesis = frontSynthesis(pages, scenarios, () => 'passed', scenarios);
  const sections = pageSections(pages, synthesis);
  const routesOf = (kind: string) => sections.find((section) => section.kind === kind)?.routes;

  // Declared, never deduced: an anonymous act reaching a page says nothing of who may see its content.
  it('puts among the public pages those that declare it, reached or not', () => {
    expect(routesOf('public')).toEqual(['/', '/help']);
  });

  it('puts among the protected pages those reserved to a signed-in user, refusal proven or not', () => {
    expect(routesOf('protected')).toEqual(['/tasks', '/activity', '/admin', '/account']);
  });

  it('never ranks a reserved page public because an anonymous act went through it', () => {
    expect(routesOf('public')).not.toContain('/tasks');
  });

  it('tells on each page the refusals seen there, whoever was refused', () => {
    expect(refusalsOn('/tasks', synthesis)).toEqual(['UNAUTHENTICATED']);
    expect(refusalsOn('/admin', synthesis)).toEqual(['FORBIDDEN']);
    expect(refusalsOn('/', synthesis)).toEqual([]);
  });

  // Only a model written before the pages declared their access has such a page.
  it('sets apart a page that does not declare who may see it', () => {
    expect(routesOf('unestablished')).toEqual(['/old']);
  });

  it('groups the access outcome pages apart', () => {
    expect(routesOf('outcome')).toEqual(['/forbidden', '/unauthorized']);
  });

  it('orders each section by descending number of scenarios, then by label', () => {
    expect(routesOf('protected')).toEqual(['/tasks', '/activity', '/admin', '/account']);
    expect(routesOf('outcome')).toEqual(['/forbidden', '/unauthorized']);
  });

  it('follows the order public, protected, refusal pages, then what does not say who may see it', () => {
    expect(sections.map((section) => section.kind)).toEqual(['public', 'protected', 'outcome', 'unestablished']);
  });

  it('notes the pages whose signed-out case nothing proves: reached on a public page, refused on a reserved one', () => {
    expect(synthesis.untestedAnonymous).toEqual(['/activity', '/admin', '/help']);
  });
});

describe('elementCatalog', () => {
  const pages = [
    { kind: 'layout', regions: [{ key: 'toasts', kind: 'TOASTER' }], elements: [{ key: 'toasts', scenarios: ['a', 'b'], shot: { scenario: 'a', frame: 0 } }] },
    {
      kind: 'page',
      route: '/tasks',
      regions: [
        { key: 'taskList', kind: 'LIST', description: 'La liste' },
        { key: 'suggestions', kind: 'LIST' },
        { key: 'status', kind: 'DROPDOWN' },
      ],
      targets: [
        { key: 'save', locator: "UI.components.button('Save')", type: 'button' },
        { key: 'title', locator: "UI.by.label('Title')", serialized: { kind: 'label' } },
        { key: 'logo', locator: "UI.by.testId('logo')", serialized: { kind: 'testId' } },
      ],
      elements: [{ key: 'taskList', scenarios: ['a'] }, { key: 'suggestions', scenarios: ['a', 'b', 'c'] }],
    },
  ];
  const catalog = elementCatalog(pages);

  it('groups the elements by type, what is read before what is touched', () => {
    expect(catalog.map((group) => [group.family, group.type])).toEqual([
      ['read', 'TOASTER'],
      ['read', 'LIST'],
      ['touch', 'DROPDOWN'],
      ['touch', 'button'],
      ['touch', 'field'],
      ['touch', 'untyped'],
    ]);
  });

  it('goes across the pages, layout included', () => {
    expect(catalog[0]?.elements).toEqual([{ route: '*', key: 'toasts', used: 2 }]);
  });

  it('puts the most used first in their type', () => {
    expect(catalog[1]?.elements.map((element) => [element.key, element.used])).toEqual([
      ['suggestions', 3],
      ['taskList', 1],
    ]);
  });

  it('says "field" of a target found by its label, and "without type" of the rest', () => {
    expect(catalog.find((group) => group.type === 'field')?.elements[0]?.key).toBe('title');
    expect(catalog.find((group) => group.type === 'untyped')?.elements[0]?.key).toBe('logo');
  });

});

describe('the use of a declared element, the same in every tab', () => {
  const page = {
    kind: 'page',
    route: '/cart',
    regions: [
      { key: 'lineActions', kind: 'LIST' },
      { key: 'lines', kind: 'LIST' },
      { key: 'tabs', kind: 'TABS' },
    ],
    targets: [{ key: 'more', locator: "UI.by.css('.more')", serialized: { kind: 'css' } }],
    elements: [
      { key: 'lineActions', scenarios: ['absent'] },
      { key: 'lines', scenarios: ['listed'], shot: { scenario: 'listed', frame: 1 } },
      { key: 'tabs', scenarios: ['tabbed'] },
    ],
  };
  const readsOf = (key: string, system: string) => ({ key, gherkin: [{}, { systems: [{ key: system }] }] });
  const run = {
    actions: [{ role: 'button', name: 'More', copies: 1, declared: true, declaredAs: { route: '/cart', key: 'more' }, scenarios: ['clicked'] }],
    scenarios: [readsOf('broke', 'dom:/cart::offers'), readsOf('replayless', 'dom:/cart::tabs')],
    played: (scenario: string) => scenario !== 'broke',
    seenPresent: (system: string) => system === 'dom:/cart::tabs',
  };
  const catalogOf = (key: string) => elementCatalog([page], run).flatMap((group) => group.elements).find((element) => element.key === key);
  const cardOf = (key: string) => pageElementCards(page, run.actions, run.scenarios, fr, run).find((card) => card.name === key);

  it('counts in both tabs the scenarios that waited for a target, a failed one included, since the target did show', () => {
    const waited = { ...page, targets: [{ key: 'checkOut', locator: "UI.components.button('Check out')", serialized: { kind: 'role', role: 'button', name: 'Check out' } }], elements: [{ key: 'checkOut', scenarios: [], landmarkFor: ['waited', 'broke'] }] };
    const catalogEntry = elementCatalog([waited], run).flatMap((group) => group.elements).find((element) => element.key === 'checkOut');
    const card = pageElementCards(waited, [], run.scenarios, fr, run).find((candidate) => candidate.name === 'checkOut');
    expect([catalogEntry, card]).toMatchObject([
      { used: 0, landmarks: 2 },
      { scenarios: [], landmarkFor: ['waited', 'broke'] },
    ]);
  });

  it('reads an element a Then checked absent, in both tabs, as read only absent', () => {
    expect([catalogOf('lineActions'), cardOf('lineActions')]).toMatchObject([
      { used: 1, onlyAbsent: true },
      { scenarios: ['absent'], onlyAbsent: true },
    ]);
  });

  it('says nothing of presence without a trace of the read: no frame of the replay, no read of the screen counted', () => {
    const replayless = { ...page, elements: [] };
    const read = { scenarios: [readsOf('passed', 'dom:/cart::lineActions')] };
    const absentCounted = { ...read, seenAbsent: (system: string) => system === 'dom:/cart::lineActions' };
    const useOf = (run: object) => elementCatalog([replayless], run).flatMap((group) => group.elements).find((element) => element.key === 'lineActions');
    expect([useOf(read)?.used, useOf(read)?.onlyAbsent, useOf(absentCounted)?.used, useOf(absentCounted)?.onlyAbsent]).toEqual([1, undefined, 1, true]);
  });

  it('holds an element seen present by its image or by what a read of the screen found', () => {
    expect([catalogOf('lines')?.onlyAbsent, catalogOf('tabs')?.onlyAbsent, cardOf('tabs')?.onlyAbsent]).toEqual([undefined, undefined, undefined]);
  });

  it('counts a reader the run played to its end, not a scenario that failed, wherever it stopped', () => {
    expect([catalogOf('lines')?.used, cardOf('lines')?.scenarios]).toEqual([1, ['listed']]);
    expect([catalogOf('tabs')?.used, cardOf('tabs')?.scenarios]).toEqual([2, ['tabbed', 'replayless']]);
  });

  it('counts in the Pages tab the actions of the run, as the Elements tab does', () => {
    const again = { role: 'button', name: 'More', copies: 1, declared: true, declaredAs: { route: '/cart', key: 'more' }, scenarios: ['again'], seenOn: '/cart' };
    const card = pageElementCards(page, [], run.scenarios, fr, { ...run, actions: [...run.actions, again] }).find((candidate) => candidate.name === 'more');
    expect(card?.scenarios).toEqual(['clicked', 'again']);
  });

  it('counts for a declaration only the actions seen on its own page, or on every page for the layout', () => {
    const elsewhere = { role: 'textbox', name: 'E-mail', copies: 1, declared: true, declaredAs: { route: '/cart', key: 'more' }, scenarios: ['alertSet'], seenOn: '*' };
    const catalog = elementCatalog([page], { ...run, actions: [...run.actions, elsewhere] }).flatMap((group) => group.elements);
    expect(catalog.find((element) => element.key === 'more')?.used).toBe(1);
  });

  it('holds a region seen present when gestures acted inside it, a dialog typed into before it closed', () => {
    const dialogPage = { kind: 'page', route: '/account', regions: [{ key: 'newAddress', kind: 'DIALOG', serialized: { kind: 'role', role: 'dialog', name: 'New address' } }], targets: [], elements: [{ key: 'newAddress', scenarios: ['closed'] }] };
    const typedIn = { role: 'textbox', name: 'Street', copies: 1, declared: false, container: 'dialog « New address »', scenarios: ['added'], seenOn: '/account' };
    const useOf = (actions: object[]) => elementCatalog([dialogPage], { actions: actions as never }).flatMap((group) => group.elements)[0];
    expect([useOf([])?.onlyAbsent, useOf([typedIn])?.onlyAbsent]).toEqual([true, undefined]);
  });

  it('counts for a layout declaration an action seen on a single page', () => {
    const layout = { kind: 'layout', regions: [], targets: [{ key: 'openMenu', locator: "UI.components.button('Menu')", type: 'button' }], elements: [] };
    const onHome = { role: 'button', name: 'Menu', copies: 1, declared: true, declaredAs: { route: '*', key: 'openMenu' }, scenarios: ['phone'], seenOn: '/' };
    expect(elementCatalog([layout], { actions: [onHome] }).flatMap((group) => group.elements)[0]?.used).toBe(1);
  });

  it('counts in both tabs the scenarios that acted on a target', () => {
    expect([catalogOf('more')?.used, cardOf('more')?.scenarios]).toEqual([1, ['clicked']]);
  });
});

describe('elementGesture', () => {
  const dialog = { kind: 'role', role: 'dialog', name: 'Edit task' };
  const cancelDialog = { kind: 'role', role: 'dialog', name: 'Cancel this order?' };
  const pages = [
    {
      regions: [
        { key: 'editDialog', kind: 'DIALOG', description: 'La modification', serialized: dialog, confirm: { kind: 'role', role: 'button', name: 'Save' }, dismiss: { kind: 'role', role: 'button', name: 'Cancel' } },
        { key: 'cancelDialog', kind: 'DIALOG', description: 'L’annulation', serialized: cancelDialog, confirm: { kind: 'testId', value: 'confirm-cancel' } },
        { key: 'tabs', kind: 'TABS', serialized: { kind: 'css', value: 'header nav' } },
        { key: 'summary', kind: 'DISCLOSURE', description: 'Le récapitulatif de la commande', serialized: { kind: 'css', value: 'app-order-summary header' } },
      ],
    },
  ];

  it('says "expands or collapses" of a click on the trigger of a declared disclosure', () => {
    expect(elementGesture({ kind: 'css', value: 'app-order-summary header' } as never, pages, fr)).toEqual({ verb: 'déplie ou replie', target: '« Le récapitulatif de la commande »' });
  });

  it('says "confirms the modal" of a click on the confirm action it declares', () => {
    expect(elementGesture({ kind: 'role', role: 'button', name: 'Save', within: { name: 'Edit task', role: 'dialog', kind: 'role' } }, pages, fr)).toEqual({
      verb: 'confirme',
      target: 'la modale « La modification »',
    });
  });

  it('says "confirms the modal" of a click on the confirm action it declares by a test id', () => {
    expect(elementGesture({ kind: 'testId', value: 'confirm-cancel', within: cancelDialog } as never, pages, fr)?.target).toBe('la modale « L’annulation »');
  });

  it('says "closes" of a click on its dismiss action', () => {
    expect(elementGesture({ kind: 'role', role: 'button', name: 'Cancel', within: dialog }, pages, fr)?.verb).toBe('ferme');
  });

  it('says "chooses the tab" of a click in a declared tab bar', () => {
    expect(elementGesture({ kind: 'role', role: 'link', name: 'Activité', within: { kind: 'css', value: 'header nav' } }, pages, fr)).toEqual({
      verb: 'choisit l’onglet',
      target: '« Activité »',
    });
  });

  it('says nothing of a gesture outside a declared element, nor of another button of the modal', () => {
    expect(elementGesture({ kind: 'role', role: 'button', name: 'Save' }, pages, fr)).toBeUndefined();
    expect(elementGesture({ kind: 'role', role: 'button', name: 'Aide', within: dialog }, pages, fr)).toBeUndefined();
  });
});

/** A text as a French reader reads it. */
const inFrench = (text: Parameters<ReturnType<typeof translatorOf>>[0]) => translatorOf(fr as never, 'fr')(text);

describe('actionLabel', () => {
  it('names an action by its role and its name', () => {
    expect(inFrench(actionLabel({ role: 'button', name: 'Save', copies: 1 }))).toBe('bouton « Save »');
  });

  it('tells the copies of a repeated action and the container it acts in', () => {
    expect(inFrench(actionLabel({ role: 'button', name: 'Edit Ship v1', container: 'dialog « Board »', copies: 3 }))).toBe('bouton « Edit Ship v1 » ×3 · dialog « Board »');
  });

  it('says an action has no name rather than showing it empty', () => {
    expect(inFrench(actionLabel({ role: 'link', name: '', copies: 1 }))).toBe('lien sans nom');
  });

  it('keeps the role as is when it has no French name', () => {
    expect(inFrench(actionLabel({ role: 'slider', name: 'Volume', copies: 1 }))).toBe('slider « Volume »');
  });

});

describe('pageElementCards', () => {
  const page = {
    kind: 'page',
    route: '/tasks',
    regions: [{ key: 'editDialog', kind: 'DIALOG', description: 'La modification', selector: '[role="dialog"]' }],
    targets: [
      { key: 'newTask', locator: "UI.components.button('New task')", type: 'button' },
      { key: 'title', locator: "UI.by.label('Title')", serialized: { kind: 'label' } },
      { key: 'archive', locator: "UI.by.css('.archive')", serialized: { kind: 'css' } },
    ],
    elements: [{ key: 'newTask', scenarios: ['s1'], shot: { scenario: 's1', frame: 0 } }],
  };
  const action = (name: string, extra: Record<string, unknown> = {}) => ({ role: 'button', name, copies: 1, scenarios: [] as string[], declared: false, ...extra });
  const scenarios = [{ key: 's2', gherkin: [{ systems: [{ key: 'dom:/tasks::editDialog' }] }] }];

  it('shows once a declared element the screen saw too, with the uses of both', () => {
    const cards = pageElementCards(page, [action('New task', { declared: true, declaredAs: { route: '/tasks', key: 'newTask' }, scenarios: ['s3'], onCapture: [12] })], scenarios, fr);
    expect(cards.filter((card) => card.name === 'newTask' || card.name === 'New task')).toHaveLength(1);
    expect(cards.find((card) => card.id === 'target:newTask')).toMatchObject({ type: 'button', scenarios: ['s1', 's3'], nodeIds: [12], declared: true });
  });

  it('counts as used a region a step reads', () => {
    expect(pageElementCards(page, [], scenarios, fr).find((card) => card.id === 'region:editDialog')).toMatchObject({ type: 'DIALOG', family: 'read', scenarios: ['s2'] });
  });

  it('types a target by its factory, a label as a field, otherwise by the role seen on screen', () => {
    const cards = pageElementCards(page, [action('Archive', { role: 'link', declared: true, declaredAs: { route: '/tasks', key: 'archive' } })], [], fr);
    expect(cards.filter((card) => card.id.startsWith('target:')).map((card) => card.type)).toEqual(['button', 'field', 'link']);
  });

  it('leaves without type a CSS target the screen did not recognise', () => {
    expect(pageElementCards(page, [], [], fr).find((card) => card.id === 'target:archive')!.type).toBe('untyped');
  });

  it('adds the actions no declaration of the page names, typed by their role', () => {
    const cards = pageElementCards(page, [action('Delete Ship v1', { copies: 3, container: 'region « Board »' }), action('', { role: 'textbox' })], [], fr);
    expect(cards.filter((card) => card.id.startsWith('action:'))).toEqual([
      { id: 'action:0', name: 'Delete Ship v1', description: 'region « Board » · ×3 copies', type: 'button', family: 'touch', declared: false, scenarios: [] },
      { id: 'action:1', name: '(champ sans nom)', type: 'field', family: 'touch', declared: false, scenarios: [] },
    ]);
  });

  it('keeps declared, without merging it, the action the modal names for itself', () => {
    const [card] = pageElementCards({ kind: 'page', route: '/tasks' }, [action('Save', { declared: true })], [], fr);
    expect(card).toMatchObject({ id: 'action:0', declared: true });
  });

});

describe('cardsByType', () => {
  it('puts what is read before what is handled, untyped last, and the cards by name', () => {
    const cards = [
      { type: 'untyped', name: 'z' },
      { type: 'button', name: 'b' },
      { type: 'button', name: 'a' },
      { type: 'DIALOG', name: 'd' },
    ];
    expect(cardsByType(cards).map((group) => [group.type, group.cards.map((card) => card.name)])).toEqual([
      ['DIALOG', ['d']],
      ['button', ['a', 'b']],
      ['untyped', ['z']],
    ]);
  });
});

describe('stackCards', () => {
  const card = (name: string, slot: string | undefined, extra: Record<string, unknown> = {}) => ({
    id: `action:${name}`,
    name,
    type: 'button',
    family: 'touch' as const,
    declared: false,
    scenarios: [] as string[],
    ...(slot !== undefined ? { slot } : {}),
    ...extra,
  });

  it('stacks the labels seen at one place, named by what they say before their data', () => {
    const [stack, other] = stackCards([
      card('Parcel 4410-0001-0003', 'button||s1', { scenarios: ['a'], nodeIds: [4] }),
      card('Settings', 'button||s2'),
      card('Parcel 4410-0002-0001', 'button||s1', { scenarios: ['b'] }),
    ], new Set(), fr);
    expect(stack).toMatchObject({ id: 'stack:button||s1', name: 'Parcel ‹…›', description: '2 libellés vus à cette place', scenarios: ['a', 'b'], nodeIds: [4] });
    expect(stack!.members).toHaveLength(2);
    expect(other!.name).toBe('Settings');
  });

  it('leaves alone the card of a place where a single label was seen, or with no known place', () => {
    expect(stackCards([card('Save', 'button||s1'), card('Aide', undefined), card('Aide bis', undefined)], new Set(), fr).map((c) => c.name)).toEqual(['Save', 'Aide', 'Aide bis']);
  });

  it('shows its cards instead of the stack that was unfolded', () => {
    const cards = [card('Parcel 1', 'button||s1'), card('Parcel 2', 'button||s1')];
    expect(stackCards(cards, new Set(['stack:button||s1']), fr).map((c) => c.name)).toEqual(['Parcel 1', 'Parcel 2']);
  });

  it('keeps together, in place of the stack, the labels that were unfolded', () => {
    const cards = [card('Alice', 'option||s1'), card('Delete', 'button||s2'), card('Alister', 'option||s1')];
    expect(stackCards(cards, new Set(['stack:option||s1']), fr).map((c) => c.name)).toEqual(['Alice', 'Alister', 'Delete']);
  });

  it('names a stack by what its labels say before and after their data', () => {
    expect(stackCards([card('Hide o-1001 from my history', 'button||s1'), card('Hide o-1002 from my history', 'button||s1')], new Set(), fr)[0]!.name).toBe('Hide ‹…› from my history');
  });

  it('keeps the first label when the labels share nothing', () => {
    expect(stackCards([card('Exporter', 'button||s1'), card('Importer', 'button||s1')], new Set(), fr)[0]!.name).toBe('Exporter ‹…›');
  });

});

describe('undeclaredCards', () => {
  const action = (name: string, extra: Record<string, unknown> = {}) => ({ role: 'button', name, copies: 1, scenarios: [] as string[], declared: false, structure: 's1', ...extra });

  it('keeps only the actions no declaration names, with their page', () => {
    const cards = undeclaredCards([{ route: '/a', actions: [action('Box 1'), action('New task', { declared: true })] }], fr);
    expect(cards.map((card) => [card.route, card.name])).toEqual([['/a', 'Box 1']]);
  });

  it('never stacks the labels of two pages, even at a place of the same shape', () => {
    const cards = undeclaredCards([
      { route: '/a', actions: [action('Box 1'), action('Box 2')] },
      { route: '/b', actions: [action('Box 3')] },
    ], fr);
    expect(stackCards(cards, new Set(), fr).map((card) => card.name)).toEqual(['Box ‹…›', 'Box 3']);
  });
});

describe('synthesisChecks', () => {
  const synthesis = (overrides: Partial<Parameters<typeof synthesisChecks>[0]> = {}): Parameters<typeof synthesisChecks>[0] => ({
    executed: true,
    unvisitedPages: [],
    access: [{ role: 'UNAUTHENTICATED', route: '/401', tested: true }],
    matrix: { contexts: [{ actor: '', roles: [], anonymous: true }, { actor: 'member', roles: [] }], rows: [], tested: [], holes: 0 },
    untestedOnReserved: [],
    untestedAnonymous: [],
    anonymityMeasured: true,
    contradictions: [],
    ...overrides,
  });
  const coverage = { neverEnabled: [], scopesNotFound: [] };

  it('gives neither check to do nor guarantee held without a run, even when nothing seems missing', () => {
    const untested = synthesis({ executed: false, unvisitedPages: ['/a', '/b'], untestedOnReserved: [] });
    expect(synthesisChecks(untested, coverage, [])).toEqual({ todo: [], held: [] });
  });

  it('lists as held every guarantee the run measured and found complete', () => {
    const checks = synthesisChecks(synthesis(), coverage);
    expect(checks.todo).toEqual([]);
    expect(checks.held).toEqual(['unvisited-pages', 'access-outcomes', 'access-contradictions', 'reserved-rights', 'anonymous-access']);
  });

  it('counts the cases left to prove on reserved pages', () => {
    const checks = synthesisChecks(synthesis({ untestedOnReserved: [{ route: '/admin', missing: 'forbidden' }] }), null);
    expect(checks.todo).toEqual([{ key: 'reserved-rights', missing: 1 }]);
  });

  it('claims nothing about what the run could not measure', () => {
    const checks = synthesisChecks(synthesis({ anonymityMeasured: false }), null);
    expect(checks.held).not.toContain('anonymous-access');
  });

  it('reports the scopes that find no element, each root counted, and never lists their absence as a guarantee', () => {
    const notFound = synthesisChecks(synthesis(), { ...coverage, scopesNotFound: [{ route: '/cart', roots: ['.cart'] }, { route: '*', roots: ['footer', 'aside'] }] });
    expect(notFound.todo).toEqual([{ key: 'scope-not-found', missing: 3 }]);
    expect(synthesisChecks(synthesis(), coverage).held).not.toContain('scope-not-found');
  });

  it('reports actions never seen enabled, and never lists their absence as a guarantee', () => {
    const withDisabled = synthesisChecks(synthesis(), { ...coverage, neverEnabled: [{}, {}] });
    expect(withDisabled.todo).toEqual([{ key: 'never-enabled', missing: 2 }]);
    expect(synthesisChecks(synthesis(), coverage).held).not.toContain('never-enabled');
  });

  describe('the ways of doing', () => {
    const run = (status?: string) => ({ scenario: 's', scenarioKey: 'k', key: 'k', ...(status === undefined ? {} : { status }) });
    const step = (...runs: { status?: string }[][]) => ({
      step: 'the customer pays',
      ways: [
        { way: 'by card', isDefault: true, runs: [run('passed')] },
        ...runs.map((r, at) => ({ way: `way ${at}`, isDefault: false, runs: r.map((each) => run(each.status)) })),
      ],
    }) as unknown as WayCoverage;
    const held = { ...coverage, toStrengthen: [] };

    it('counts the other ways that failed somewhere, and those no run played', () => {
      const checks = synthesisChecks(synthesis(), held, [step([{ status: 'failed' }], [], [{ status: 'passed' }])]);
      expect(checks.todo).toEqual([{ key: 'failing-ways', missing: 1 }, { key: 'unproven-ways', missing: 1 }]);
    });

    it('counts a way whose run stopped before it among those never played, not those failing, as the back does', () => {
      const checks = synthesisChecks(synthesis(), held, [step([{ status: 'skipped' }])]);
      expect(checks.todo).toEqual([{ key: 'unproven-ways', missing: 1 }]);
    });

    it('holds every way proven once each ran green', () => {
      expect(synthesisChecks(synthesis(), held, [step([{ status: 'passed' }])]).held).toEqual(expect.arrayContaining(['failing-ways', 'unproven-ways']));
    });

    it('holds no guarantee on the ways never played while the run left a step out, whose ways it did not play', () => {
      const leftOut = { step: 'the customer opens the orders', ways: [{ way: 'by the address', isDefault: true, runs: [run()] }, { way: 'by the tab', isDefault: false, runs: [] }] } as unknown as WayCoverage;
      const checks = synthesisChecks(synthesis(), held, [step([{ status: 'passed' }]), leftOut]);

      expect(checks.todo).toEqual([]);
      expect(checks.held).toContain('failing-ways');
      expect(checks.held).not.toContain('unproven-ways');
    });

    it('says nothing of ways without a run, nor for a corpus without ways', () => {
      expect(synthesisChecks(synthesis(), null, [step([])]).todo).toEqual([]);
      expect(synthesisChecks(synthesis(), held).held).not.toContain('failing-ways');
    });
  });

  it('counts apart the access outcomes without a declared page: the run cannot recognise them, it did not miss them', () => {
    const checks = synthesisChecks(
      synthesis({ access: [{ role: 'UNAUTHENTICATED', route: '/login', tested: false }, { role: 'FORBIDDEN', tested: false }, { role: 'NOT_FOUND', route: '/404', tested: true }] }),
      null,
    );
    expect(checks.todo).toEqual([{ key: 'access-pages', missing: 1, codes: ['403'] }, { key: 'access-outcomes', missing: 1, codes: ['401'] }]);
  });

  it('never holds the access outcomes reached while one has no declared page', () => {
    const checks = synthesisChecks(synthesis({ access: [{ role: 'UNAUTHENTICATED', route: '/login', tested: true }, { role: 'FORBIDDEN', tested: false }] }), null);
    expect(checks.todo).toEqual([{ key: 'access-pages', missing: 1, codes: ['403'] }]);
    expect(checks.held).not.toContain('access-outcomes');
  });

  it('keeps the reading order: pages first, then actions, then access', () => {
    const checks = synthesisChecks(
      synthesis({ unvisitedPages: ['/x'], access: [{ role: 'FORBIDDEN', route: '/forbidden', tested: false }], untestedAnonymous: ['/x'] }),
      { neverEnabled: [{}], scopesNotFound: [{ route: '/x', roots: ['.x'] }] },
    );
    expect(checks.todo.map((check) => check.key)).toEqual(['unvisited-pages', 'scope-not-found', 'never-enabled', 'access-outcomes', 'anonymous-access']);
  });
});

describe('rightsTested', () => {
  const kase = (kind: PageCase, proven: boolean) => ({ kind, proven });
  const row = (route: string, cases: { kind: PageCase; proven: boolean }[]) => ({ route, role: 'CONTENT', cells: [], cases });

  it('counts the cases the declarations of the pages expect, and those the run proved', () => {
    const rows = [
      row('/', [kase('nominal', true)]),
      row('/admin', [kase('nominal', true), kase('unauthenticated', false), kase('forbidden', true)]),
    ];
    expect(rightsTested({ matrix: { contexts: [], rows, tested: [], holes: 0 } })).toEqual({ done: 3, total: 4 });
  });

  it('expects nothing of a page that does not say who may see it', () => {
    expect(rightsTested({ matrix: { contexts: [], rows: [row('/old', [])], tested: [], holes: 0 } })).toEqual({ done: 0, total: 0 });
  });
});

describe('cardRuns', () => {
  const card = (name: string, slot?: string) => ({ id: `action:${name}`, name, type: 'option', family: 'touch' as const, declared: false, scenarios: [] as string[], ...(slot !== undefined ? { slot } : {}) });

  it('frames the labels of an unfolded stack in a band named as the stack', () => {
    const runs = cardRuns([card('Save'), card('Alice', 'o||s1'), card('Alister', 'o||s1'), card('Delete')], new Set(['stack:o||s1']), fr);
    expect(runs.map((run) => ('band' in run ? `[${run.band.cards.map((c) => c.name).join(',')}]` : run.card.name))).toEqual(['Save', '[Alice,Alister]', 'Delete']);
    expect(runs[1]).toMatchObject({ band: { slot: 'o||s1', name: 'Alice ‹…›', description: '2 libellés vus à cette place' } });
  });

  it('leaves as lone cards what is not unfolded', () => {
    const runs = cardRuns([card('Alice', 'o||s1'), card('Save')], new Set(), fr);
    expect(runs).toEqual([{ card: card('Alice', 'o||s1') }, { card: card('Save') }]);
  });
});

describe('envelopeOf', () => {
  const card = (column: number, row: number) => ({ left: column * 10, top: row * 10, width: 10, height: 10 });

  it('frames a group held on one row with a single rectangle', () => {
    expect(envelopeOf([card(0, 0), card(1, 0), card(2, 0)])).toEqual([[[0, 0], [30, 0], [30, 10], [0, 10]]]);
  });

  it('follows the staircase of a group that wraps, without boxing it in a rectangle', () => {
    // One card alone on the last row, under the first of three: an L, not the box around both rows.
    expect(envelopeOf([card(0, 0), card(1, 0), card(2, 0), card(0, 1)])).toEqual([[[0, 0], [30, 0], [30, 10], [10, 10], [10, 20], [0, 20]]]);
  });

  it('draws a single staircase outline when the rows overlap', () => {
    const loops = envelopeOf([card(1, 0), card(2, 0), card(0, 1), card(1, 1)]);
    expect(loops).toHaveLength(1);
    expect(loops[0]).toEqual([[10, 0], [30, 0], [30, 10], [20, 10], [20, 20], [0, 20], [0, 10], [10, 10]]);
  });
});

describe('roundedPath', () => {
  it('rounds every corner, never past half of a short side', () => {
    expect(roundedPath([[0, 0], [10, 0], [10, 4], [0, 4]], 3)).toBe('M 2 0 L 8 0 Q 10 0 10 2 L 10 2 Q 10 4 8 4 L 2 4 Q 0 4 0 2 L 0 2 Q 0 0 2 0 Z');
  });

  it('draws nothing without corners', () => {
    expect(roundedPath([], 3)).toBe('');
  });
});

describe('a button or a link declared among the elements of a page', () => {
  const page = {
    kind: 'page',
    route: '/cart',
    regions: [
      { key: 'checkOut', kind: 'BUTTON', serialized: { kind: 'role', role: 'button', name: 'Check out' } },
      { key: 'help', kind: 'LINK', selector: 'a.help' },
      { key: 'lines', kind: 'LIST' },
    ],
    targets: [],
  };

  it('is listed as a button or a link, among what is acted on', () => {
    expect(elementCatalog([page]).map((group) => [group.family, group.type, group.elements.map((element) => element.key)])).toEqual([
      ['read', 'LIST', ['lines']],
      ['touch', 'button', ['checkOut']],
      ['touch', 'link', ['help']],
    ]);
  });

  it('shows on the page as a card of type button or link, among what is acted on, with its declaration as its locator', () => {
    const declared = { ...page, regions: [{ ...page.regions[0]!, locator: "UI.components.button('Check out')" }, ...page.regions.slice(1)] };

    expect(pageElementCards(declared, [], [], fr).map((card) => [card.id, card.type, card.family, card.locator])).toEqual([
      ['region:checkOut', 'button', 'touch', "UI.components.button('Check out')"],
      ['region:help', 'link', 'touch', 'a.help'],
      ['region:lines', 'LIST', 'read', undefined],
    ]);
  });

  it('holds no action of the screen as standing inside the button', () => {
    const inside = { role: 'button', name: 'Check out', container: namedContainer('button', 'Check out'), copies: 1, scenarios: ['s1'], declared: false };
    const run = { actions: [inside], scenarios: [], seenAbsent: () => true };

    expect(elementCatalog([page], run).flatMap((group) => group.elements).find((element) => element.key === 'checkOut')?.onlyAbsent).toBe(true);
  });
});

describe('a textbox declared among the elements of a page', () => {
  const page = {
    kind: 'page',
    route: '/sign-up',
    regions: [
      { key: 'email', kind: 'TEXTBOX', serialized: { kind: 'label', value: 'E-mail' }, locator: "UI.components.textbox('E-mail')" },
      { key: 'notice', kind: 'ALERT' },
    ],
    targets: [{ key: 'password', locator: "UI.by.label('Password')", serialized: { kind: 'label', value: 'Password' }, type: 'field' }],
  };

  it('is listed as a field, among what is acted on, beside a field its page only locates', () => {
    expect(elementCatalog([page]).map((group) => [group.family, group.type, group.elements.map((element) => element.key)])).toEqual([
      ['read', 'ALERT', ['notice']],
      ['touch', 'field', ['email', 'password']],
    ]);
  });

  it('holds no action of the screen as standing inside the field, found by its role and name', () => {
    const byRole = { ...page, regions: [{ key: 'email', kind: 'TEXTBOX', serialized: { kind: 'role', role: 'textbox', name: 'E-mail' } }] };
    const inside = { role: 'textbox', name: 'E-mail', container: namedContainer('textbox', 'E-mail'), copies: 1, scenarios: ['s1'], declared: false };
    const run = { actions: [inside], scenarios: [], seenAbsent: () => true };

    expect(elementCatalog([byRole], run).flatMap((group) => group.elements).find((element) => element.key === 'email')?.onlyAbsent).toBe(true);
  });
});

describe('a checkbox declared among the elements of a page', () => {
  const page = {
    kind: 'page',
    route: '/cart',
    regions: [
      { key: 'giftWrap', kind: 'CHECKBOX', serialized: { kind: 'label', value: 'Gift wrapping' }, locator: "UI.components.checkbox('Gift wrapping')" },
      { key: 'notice', kind: 'ALERT' },
    ],
    targets: [{ key: 'newsletter', locator: "UI.by.role('checkbox', 'Newsletter')", serialized: { kind: 'role' }, type: 'checkbox' }],
  };

  it('is listed as a checkbox, among what is acted on, beside a checkbox its page only locates', () => {
    expect(elementCatalog([page]).map((group) => [group.family, group.type, group.elements.map((element) => element.key)])).toEqual([
      ['read', 'ALERT', ['notice']],
      ['touch', 'checkbox', ['giftWrap', 'newsletter']],
    ]);
  });

  it('holds no action of the screen as standing inside the box, found by its role and name', () => {
    const byRole = { ...page, regions: [{ key: 'darkMode', kind: 'CHECKBOX', serialized: { kind: 'role', role: 'switch', name: 'Dark mode' } }] };
    const inside = { role: 'switch', name: 'Dark mode', container: namedContainer('switch', 'Dark mode'), copies: 1, scenarios: ['s1'], declared: false };
    const run = { actions: [inside], scenarios: [], seenAbsent: () => true };

    expect(elementCatalog([byRole], run).flatMap((group) => group.elements).find((element) => element.key === 'darkMode')?.onlyAbsent).toBe(true);
  });
});

describe('a radio group declared among the elements of a page', () => {
  const page = {
    kind: 'page',
    route: '/products/:sku',
    regions: [
      { key: 'rating', kind: 'RADIOGROUP', serialized: { kind: 'role', role: 'radiogroup', name: 'Your rating' }, locator: "UI.components.radioGroup('Your rating')" },
      { key: 'notice', kind: 'ALERT' },
    ],
    targets: [{ key: 'express', locator: "UI.by.role('radio', 'Express')", serialized: { kind: 'role' }, type: 'radio' }],
  };

  it('is listed with the radios, among what is acted on, beside a radio its page only locates', () => {
    expect(elementCatalog([page]).map((group) => [group.family, group.type, group.elements.map((element) => element.key)])).toEqual([
      ['read', 'ALERT', ['notice']],
      ['touch', 'radio', ['express', 'rating']],
    ]);
  });

  it('is seen on screen by a radio checked inside it, found by its role and name, unlike a box', () => {
    const inside = { role: 'radio', name: '4 stars', container: namedContainer('radiogroup', 'Your rating'), copies: 5, scenarios: ['s1'], declared: true };
    const run = { actions: [inside], scenarios: [], seenAbsent: () => true };

    expect(elementCatalog([page], run).flatMap((group) => group.elements).find((element) => element.key === 'rating')?.onlyAbsent).toBeUndefined();
  });
});
