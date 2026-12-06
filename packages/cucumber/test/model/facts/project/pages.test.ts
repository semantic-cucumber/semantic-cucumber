import { describe, expect, it } from 'vitest';
import { accessAttemptsOf, buildPages, captureOf, elementsOf, journeyOf, routeMatches, routeOfUrl, visitedUrls, visitsOf } from '../../../../src/model/facts/project/pages';
import type { PageDeclaration } from '../../../../src/analysis/declarations/pages';

const ROUTES = ['/', '/tasks', '/tasks/:id', '/tasks/new', '/login'];

describe('routeMatches', () => {
  it('recognises a literal path', () => {
    expect(routeMatches('/tasks', '/tasks')).toBe(true);
  });

  it('lets a route parameter take any segment', () => {
    expect(routeMatches('/tasks/:id', '/tasks/42')).toBe(true);
  });

  it('refuses a path longer or shorter than the route', () => {
    expect(routeMatches('/tasks/:id', '/tasks')).toBe(false);
    expect(routeMatches('/tasks', '/tasks/42')).toBe(false);
  });

  it('tells the root apart from the other pages', () => {
    expect(routeMatches('/', '/')).toBe(true);
    expect(routeMatches('/', '/login')).toBe(false);
  });
});

describe('routeOfUrl', () => {
  it('gives the declared route of a full URL, without the query', () => {
    expect(routeOfUrl('http://localhost:4300/tasks/42?tab=2#top', ROUTES)).toBe('/tasks/:id');
  });

  it('prefers the literal route to the parameterised route that covers it too', () => {
    expect(routeOfUrl('http://localhost:4300/tasks/new', ROUTES)).toBe('/tasks/new');
  });

  it('keeps as is a path no page declares', () => {
    expect(routeOfUrl('http://localhost:4300/settings', ROUTES)).toBe('/settings');
  });

  it('ties a sub-route to the most precise parent page, which shows it', () => {
    const routes = ['warehouse/:warehouseId', '/'];
    expect(routeOfUrl('http://h/warehouse/9999-0002/stocked-products/sku-j4', routes)).toBe('warehouse/:warehouseId');
  });

  it('does not take the home for the parent of every page', () => {
    expect(routeOfUrl('http://h/settings/profile', ['/'])).toBe('/settings/profile');
  });
});

describe('journeyOf', () => {
  it('gives the pages crossed in order, without repeating a page one stays on', () => {
    const urls = [
      'http://localhost:4300/',
      'http://localhost:4300/login',
      'http://localhost:4300/login',
      'http://localhost:4300/tasks',
      'http://localhost:4300/tasks/7',
    ];
    expect(journeyOf(urls, ROUTES)).toEqual(['/', '/login', '/tasks', '/tasks/:id']);
  });

  it('lists again a page one comes back to after leaving it', () => {
    const urls = ['http://h/tasks', 'http://h/tasks/1', 'http://h/tasks'];
    expect(journeyOf(urls, ROUTES)).toEqual(['/tasks', '/tasks/:id', '/tasks']);
  });

  it('gives an empty journey for a scenario without frames', () => {
    expect(journeyOf([], ROUTES)).toEqual([]);
  });
});

describe('buildPages', () => {
  const page = (variable: string, route?: string): PageDeclaration => ({
    variable,
    kind: route === undefined ? 'layout' : 'page',
    ...(route === undefined ? {} : { route }),
    role: 'CONTENT',
    regions: [],
    targets: [],
  });

  it('ties to a page the scenarios whose journey goes through it', () => {
    const pages = buildPages(
      [page('TasksPage', '/tasks'), page('LoginPage', '/login')],
      [
        { key: 'a|créer', journey: ['/', '/tasks'] },
        { key: 'b|se connecter', journey: ['/login', '/tasks'] },
      ],
    );
    expect(pages.map((p) => [p.variable, p.scenarios])).toEqual([
      ['TasksPage', ['a|créer', 'b|se connecter']],
      ['LoginPage', ['b|se connecter']],
    ]);
  });

  it('ties no scenario to the layout, present on every route', () => {
    const [layout] = buildPages([page('Layout')], [{ key: 'a|x', journey: ['/tasks'] }]);
    expect(layout?.scenarios).toEqual([]);
  });

  it('still measures the use of the layout elements, read on any page', () => {
    const layout = { ...page('Layout'), regions: [{ key: 'toasts', kind: 'TOASTER' }] };
    const runs = [
      {
        key: 'a|x',
        gherkin: [{ systems: [{ key: 'dom:layout::toasts' }] }],
        frames: [{ url: 'http://h/tasks', moment: 'outcome', step: 0, highlights: [{ box: { x: 0, y: 0, width: 5, height: 5 }, matched: true }] }],
      },
    ];
    const [built] = buildPages([layout], [{ key: 'a|x', journey: ['/tasks'] }], runs);
    expect(built?.elements).toEqual([{ key: 'toasts', scenarios: ['a|x'], shot: { scenario: 'a|x', frame: 0, box: { x: 0, y: 0, width: 5, height: 5 } } }]);
  });
});

describe('visitedUrls', () => {
  it('leaves out the frame of a navigation, which shows the page being left', () => {
    const frames = [
      { url: 'http://h/', gesture: { verb: 'navigate' } },
      { url: 'http://h/unauthorized' },
      { url: 'http://h/unauthorized', gesture: { verb: 'click' } },
      { url: 'http://h/login' },
    ];
    expect(visitedUrls(frames)).toEqual(['http://h/unauthorized', 'http://h/unauthorized', 'http://h/login']);
  });
});

describe('captureOf', () => {
  const runs = [
    { key: 'a|x', frames: [{ url: 'http://h/tasks', gesture: { verb: 'navigate' } }, { url: 'http://h/login' }] },
    { key: 'b|y', frames: [{ url: 'http://h/' }, { url: 'http://h/tasks/3' }, { url: 'http://h/tasks' }] },
  ];

  it('takes the first frame where the page is on screen, in corpus order', () => {
    expect(captureOf('/tasks', runs, ROUTES)).toEqual({ scenario: 'b|y', frame: 2 });
  });

  it('never takes the frame of a navigation, which shows the page being left', () => {
    expect(captureOf('/tasks', [runs[0]!], ROUTES)).toBeUndefined();
  });

  it('recognises a parameterised page by its path', () => {
    expect(captureOf('/tasks/:id', runs, ROUTES)).toEqual({ scenario: 'b|y', frame: 1 });
  });

  // The first frame was the arrival, the data not loaded yet, whatever the scenario became.
  const arrival = { url: 'http://h/tasks' };
  const beforeGesture = { url: 'http://h/tasks', moment: 'gesture', gesture: { verb: 'click' } };
  const checked = { url: 'http://h/tasks', moment: 'outcome', step: 3 };

  it('prefers a frame a Then checked to the arrival on the page', () => {
    expect(captureOf('/tasks', [{ key: 'a|x', frames: [arrival, beforeGesture, checked] }], ROUTES)).toEqual({ scenario: 'a|x', frame: 2 });
  });

  it('prefers a frame taken before a gesture to the arrival, without a check', () => {
    expect(captureOf('/tasks', [{ key: 'a|x', frames: [arrival, beforeGesture] }], ROUTES)).toEqual({ scenario: 'a|x', frame: 1 });
  });

  it('takes it from a scenario that passed rather than from one that failed, even later in the corpus', () => {
    const failed = { key: 'a|x', passed: false, frames: [arrival, checked] };
    const passed = { key: 'b|y', passed: true, frames: [arrival, beforeGesture] };
    expect(captureOf('/tasks', [failed, passed], ROUTES)).toEqual({ scenario: 'b|y', frame: 1 });
  });

  it('keeps a failed scenario when no other shows the page', () => {
    expect(captureOf('/tasks', [{ key: 'a|x', passed: false, frames: [arrival] }], ROUTES)).toEqual({ scenario: 'a|x', frame: 0 });
  });
});

describe('elementsOf', () => {
  const page: PageDeclaration = {
    variable: 'TasksPage',
    kind: 'page',
    route: '/tasks',
    role: 'CONTENT',
    regions: [{ key: 'dialog', kind: 'DIALOG' }],
    targets: [
      { key: 'newTask', locator: "UI.by.role('button', { name: 'New task' })", serialized: { kind: 'role', role: 'button', name: 'New task' } },
      { key: 'computed', locator: 'UI.by.label(name)' },
    ],
  };
  const box = (x: number, y: number) => ({ x, y, width: 10, height: 10 });
  const runs = [
    {
      key: 'a|ouvrir',
      gherkin: [{}, { systems: [{ key: 'dom:/tasks::dialog' }] }],
      frames: [
        { url: 'http://h/tasks', moment: 'gesture', step: 0, gesture: { verb: 'click', target: { box: box(1, 1), nodeId: 7 }, targetLocator: { name: 'New task', kind: 'role', role: 'button' } } },
        { url: 'http://h/tasks', moment: 'outcome', step: 1, highlights: [{ box: box(0, 0), matched: false, nodeId: 1 }, { box: box(20, 30), matched: true, nodeId: 2 }, { box: box(40, 50), matched: true }] },
      ],
    },
    {
      key: 'b|autre',
      frames: [{ url: 'http://h/login', moment: 'gesture', step: 0, gesture: { verb: 'click', target: { box: box(5, 5) }, targetLocator: { kind: 'role', role: 'button', name: 'New task' } } }],
    },
  ];
  const [dialog, newTask, computed] = elementsOf(page, runs, ROUTES);

  it('finds a target by the gesture that used its locator, with the box actually touched', () => {
    expect(newTask).toEqual({ key: 'newTask', scenarios: ['a|ouvrir'], shot: { scenario: 'a|ouvrir', frame: 0, box: box(1, 1), nodeIds: [7] } });
  });

  it('counts apart the scenarios that waited for a target, which used it as a landmark without acting on it', () => {
    const checkout = { kind: 'role' as const, role: 'button', name: 'Check out' };
    const cartPage: PageDeclaration = { variable: 'CartPage', kind: 'page', route: '/tasks', role: 'CONTENT', regions: [], targets: [{ key: 'checkOut', locator: "UI.components.button('Check out')", serialized: checkout }] };
    const waited = { key: 'e|waited', frames: [], landmarks: [{ step: 0, locator: checkout, url: 'http://h/tasks' }] };
    const elsewhere = { key: 'f|elsewhere', frames: [], landmarks: [{ step: 0, locator: checkout, url: 'http://h/login' }] };

    expect(elementsOf(cartPage, [waited, elsewhere], ROUTES)).toEqual([{ key: 'checkOut', scenarios: [], landmarkFor: ['e|waited'] }]);
  });

  it('does not count a gesture made on another page', () => {
    expect(newTask?.scenarios).not.toContain('b|autre');
  });

  it('finds a region by the result frame of a step reading it, enclosing the elements kept', () => {
    expect(dialog).toEqual({ key: 'dialog', scenarios: ['a|ouvrir'], shot: { scenario: 'a|ouvrir', frame: 1, box: { x: 20, y: 30, width: 30, height: 30 }, nodeIds: [2] } });
  });

  it('counts the scenario whose Then read a region the screen did not show, without an image of it', () => {
    const actionsPage: PageDeclaration = { variable: 'ProductsPage', kind: 'page', route: '/tasks', role: 'CONTENT', regions: [{ key: 'lineActions', kind: 'LIST' }], targets: [] };
    const checkedAbsent = {
      key: 'c|absent',
      gherkin: [{}, { systems: [{ key: 'dom:/tasks::lineActions' }] }],
      frames: [{ url: 'http://h/tasks', moment: 'outcome', step: 1, highlights: [] }],
    };
    const failedBefore = { key: 'd|failed', passed: false, gherkin: [{}, { systems: [{ key: 'dom:/tasks::lineActions' }] }], frames: [{ url: 'http://h/tasks', moment: 'gesture', step: 0 }] };

    expect(elementsOf(actionsPage, [checkedAbsent, failedBefore], ROUTES)).toEqual([{ key: 'lineActions', scenarios: ['c|absent'] }]);
  });

  describe('an element that drew nothing on a frame, hidden there', () => {
    const navigationPage: PageDeclaration = { variable: 'ShopPage', kind: 'page', route: '/tasks', role: 'CONTENT', regions: [{ key: 'navigation', kind: 'NAVIGATION' }], targets: [] };
    const reads = { gherkin: [{}, { systems: [{ key: 'dom:/tasks::navigation' }] }] };
    const viewport = { width: 1280, height: 720 };
    const nothing = { x: 0, y: 0, width: 0, height: 0 };
    const tabs = { x: 300, y: 40, width: 600, height: 40 };
    const outcome = (highlights: object[]) => ({ url: 'http://h/tasks', moment: 'outcome', step: 1, viewport, highlights });

    it('is shown where it drew, not at the origin where it hid', () => {
      const onPhone = { key: 'a|phone', ...reads, frames: [outcome([{ box: nothing, matched: true, nodeId: 3 }])] };
      const onComputer = { key: 'b|computer', ...reads, frames: [outcome([{ box: tabs, matched: true, nodeId: 3 }])] };

      expect(elementsOf(navigationPage, [onPhone, onComputer], ROUTES)).toEqual([
        { key: 'navigation', scenarios: ['a|phone', 'b|computer'], shot: { scenario: 'b|computer', frame: 0, box: tabs, nodeIds: [3] } },
      ]);
    });

    it('stretches no box it encloses with others to the origin', () => {
      const mixed = { key: 'a|mixed', ...reads, frames: [outcome([{ box: nothing, matched: true, nodeId: 3 }, { box: tabs, matched: true, nodeId: 4 }])] };

      expect(elementsOf(navigationPage, [mixed], ROUTES)[0]?.shot).toEqual({ scenario: 'a|mixed', frame: 0, box: tabs, nodeIds: [4] });
    });

    it('is counted without an image when it drew nothing anywhere', () => {
      const hidden = { key: 'a|phone', ...reads, frames: [outcome([{ box: nothing, matched: true, nodeId: 3 }])] };

      expect(elementsOf(navigationPage, [hidden], ROUTES)).toEqual([{ key: 'navigation', scenarios: ['a|phone'] }]);
    });
  });

  describe('an action of a list, clicked on one of its rows', () => {
    const rowOf = (value: string, name: string) => ({ kind: 'css', value, has: [{ select: '.name', text: name }] });
    const products: PageDeclaration = {
      variable: 'ProductsPage',
      kind: 'page',
      route: '/tasks',
      role: 'CONTENT',
      regions: [{ key: 'lines', kind: 'LIST', serialized: { kind: 'css', value: 'app-product-row' } }],
      targets: [
        { key: 'products.more', locator: "UI.by.css('.row-menu')", serialized: { kind: 'css', value: '.row-menu', within: { kind: 'css', value: 'app-product-row' } } },
        { key: 'products.open', locator: "UI.components.button('Open')", serialized: { kind: 'role', role: 'button', name: 'Open', within: { kind: 'css', value: 'app-product-row' } } },
        { key: 'reviews.more', locator: "UI.by.css('.row-menu')", serialized: { kind: 'css', value: '.row-menu', within: { kind: 'css', value: 'app-review-row' } } },
        { key: 'more', locator: "UI.by.css('.row-menu')", serialized: { kind: 'css', value: '.row-menu' } },
      ],
    };
    const clicked = (key: string, targetLocator: { readonly kind: string; readonly within?: object; readonly [detail: string]: unknown }) => ({
      key,
      frames: [{ url: 'http://h/tasks', moment: 'gesture', step: 0, gesture: { verb: 'click', target: { box: box(1, 1) }, targetLocator } }],
    });
    const [list, more, open, reviewsMore, alone] = elementsOf(
      products,
      [
        clicked('a|more', { kind: 'css', value: '.row-menu', within: rowOf('app-product-row', 'Desk lamp') }),
        clicked('b|open', { within: rowOf('app-product-row', 'Floor lamp'), kind: 'role', role: 'button', name: 'Open' }),
      ],
      ROUTES,
    );

    it('counts for the action the list declares, whichever row the gesture chose', () => {
      expect([more?.scenarios, open?.scenarios]).toEqual([['a|more'], ['b|open']]);
    });

    it('counts for no action of another list declaring the same selector', () => {
      expect(reviewsMore?.scenarios).toEqual([]);
    });

    it('counts for no target outside a list with the same selector', () => {
      expect(alone?.scenarios).toEqual([]);
    });

    it('does not make the list read by the scenario that only clicked in it', () => {
      expect(list?.scenarios).toEqual([]);
    });
  });

  it('leaves without proof a target whose locator cannot be read without running', () => {
    expect(computed).toEqual({ key: 'computed', scenarios: [] });
  });

  it('shows an element as a passed scenario met it rather than a failed one, even met first', () => {
    const [failedFirst, passedLater] = runs.map((run, index) => ({ ...run, key: `${'xy'[index]}|run`, passed: index === 1, frames: runs[0]!.frames }));
    const shot = elementsOf(page, [failedFirst!, passedLater!], ROUTES)[1]?.shot;
    expect(shot?.scenario).toBe('y|run');
  });
});

describe('elementsOf — layout', () => {
  const layout: PageDeclaration = { variable: 'Layout', kind: 'layout', role: 'CONTENT', regions: [{ key: 'toasts', kind: 'TOASTER' }], targets: [] };
  const runs = [
    {
      key: 'a|x',
      gherkin: [{ systems: [{ key: 'dom:layout::toasts' }] }],
      frames: [{ url: 'http://h/tasks', moment: 'outcome', step: 0, highlights: [{ box: { x: 0, y: 0, width: 5, height: 5 }, matched: true }] }],
    },
  ];

  it('finds a layout region read on any page', () => {
    expect(elementsOf(layout, runs, ROUTES)[0]?.scenarios).toEqual(['a|x']);
  });
});

describe('elementsOf — an element used by one of its actions', () => {
  const page: PageDeclaration = {
    variable: 'P',
    kind: 'page',
    route: '/tasks',
    role: 'CONTENT',
    regions: [{ key: 'editDialog', kind: 'DIALOG', serialized: { kind: 'role', role: 'dialog', name: 'Edit task' } }],
    targets: [],
  };
  const runs = [
    {
      key: 'a|x',
      frames: [
        {
          url: 'http://h/tasks',
          moment: 'gesture',
          step: 0,
          gesture: {
            verb: 'click',
            target: { box: { x: 1, y: 1, width: 5, height: 5 }, nodeId: 9 },
            targetLocator: { kind: 'role', role: 'button', name: 'Save', within: { kind: 'role', role: 'dialog', name: 'Edit task' } },
          },
        },
      ],
    },
  ];
  const [dialog] = elementsOf(page, runs, ROUTES);

  it('counts the click on the action of a modal as a use of the modal', () => {
    expect(dialog?.scenarios).toEqual(['a|x']);
  });

  it('frames the modal holding the touched button, not the button', () => {
    expect(dialog?.shot).toMatchObject({ nodeIds: [9], enclosingRole: 'dialog' });
  });
});

describe('elementsOf — the place a drag drops on', () => {
  const page: PageDeclaration = {
    variable: 'CartPage',
    kind: 'page',
    route: '/cart',
    role: 'CONTENT',
    regions: [{ key: 'savedList', kind: 'LIST', serialized: { kind: 'testId', value: 'saved-list' } }],
    targets: [
      { key: 'laterZone', locator: "UI.by.testId('later-zone')", serialized: { kind: 'testId', value: 'later-zone' } },
      { key: 'cartZone', locator: "UI.by.testId('cart-zone')", serialized: { kind: 'testId', value: 'cart-zone' } },
    ],
  };
  const dragged = (key: string, destinationLocator: { readonly kind: string; readonly value: string }) => ({
    key,
    frames: [
      {
        url: 'http://h/cart',
        moment: 'gesture',
        step: 0,
        gesture: {
          verb: 'dragTo',
          target: { box: { x: 1, y: 1, width: 5, height: 5 }, nodeId: 3 },
          targetLocator: { kind: 'role', role: 'listitem', name: 'Floor lamp' },
          destination: { box: { x: 0, y: 40, width: 80, height: 20 }, nodeId: 12 },
          destinationLocator,
        },
      },
    ],
  });
  const [savedList, laterZone, cartZone] = elementsOf(
    page,
    [dragged('a|set aside', { kind: 'testId', value: 'later-zone' }), dragged('b|keep for later', { kind: 'testId', value: 'saved-list' }), dragged('c|elsewhere', { kind: 'testId', value: 'trash' })],
    ROUTES,
  );

  it('counts as used the target a drag drops on, framed where it dropped', () => {
    expect(laterZone).toEqual({ key: 'laterZone', scenarios: ['a|set aside'], shot: { scenario: 'a|set aside', frame: 0, box: { x: 0, y: 40, width: 80, height: 20 }, nodeIds: [12] } });
  });

  it('counts as used a region a drag drops on', () => {
    expect(savedList?.scenarios).toEqual(['b|keep for later']);
  });

  it('counts nothing for a drop on a place no page declares', () => {
    expect(cartZone?.scenarios).toEqual([]);
  });
});

describe('elementsOf — an element read and handled', () => {
  const page: PageDeclaration = {
    variable: 'P',
    kind: 'page',
    route: '/tasks',
    role: 'CONTENT',
    regions: [{ key: 'status', kind: 'DROPDOWN', serialized: { kind: 'label', value: 'Status' } }],
    targets: [],
  };
  const runs = [
    {
      key: 'a|x',
      frames: [{ url: 'http://h/tasks', moment: 'gesture', step: 0, gesture: { verb: 'select', target: { box: { x: 1, y: 1, width: 5, height: 5 } }, targetLocator: { kind: 'label', value: 'Status' } } }],
    },
  ];

  it('counts a gesture on a dropdown as its use', () => {
    expect(elementsOf(page, runs, ROUTES)[0]?.scenarios).toEqual(['a|x']);
  });
});

describe('elementsOf — the frame chosen', () => {
  const page: PageDeclaration = {
    variable: 'P',
    kind: 'page',
    route: '/tasks',
    role: 'CONTENT',
    regions: [],
    targets: [{ key: 'save', locator: "UI.by.testId('save')", serialized: { kind: 'testId', value: 'save' } }],
  };
  const click = (y: number) => ({
    url: 'http://h/tasks',
    moment: 'gesture',
    viewport: { width: 100, height: 100 },
    gesture: { verb: 'click', target: { box: { x: 10, y, width: 10, height: 10 } }, targetLocator: { kind: 'testId', value: 'save' } },
  });

  it('prefers a frame where the element is on screen to one where it is not yet', () => {
    const [save] = elementsOf(page, [{ key: 'a|x', frames: [click(-50), click(40)] }], ROUTES);
    expect(save?.shot?.frame).toBe(1);
  });

  it('keeps the first frame when none shows the element', () => {
    const [save] = elementsOf(page, [{ key: 'a|x', frames: [click(-50), click(300)] }], ROUTES);
    expect(save?.shot?.frame).toBe(0);
  });
});

describe('visitsOf', () => {
  const anonymous = { actor: 'visitor', authenticated: false };
  const signedIn = { actor: 'visitor', authenticated: true };
  const at = (path: string, act?: typeof anonymous) => ({ url: `http://h${path}`, ...(act === undefined ? {} : { act }) });

  it('tells each page reached with the state its actor was in on arrival, once each', () => {
    const frames = [at('/login', anonymous), at('/login', anonymous), at('/tasks', signedIn), at('/tasks', signedIn)];
    expect(visitsOf(frames, ROUTES)).toEqual([
      { route: '/login', act: anonymous },
      { route: '/tasks', act: signedIn },
    ]);
  });

  // Signed in by the sign-in under test, the actor is nobody the corpus declared: no access context to count it in.
  it('leaves out the pages reached once signed in through the form', () => {
    const throughSignIn = { ...signedIn, actor: 'visitor', throughSignIn: true as const };
    expect(visitsOf([at('/login', anonymous), { ...at('/tasks'), act: throughSignIn }], ROUTES)).toEqual([{ route: '/login', act: anonymous }]);
  });

  it('keeps a page reached in two states twice', () => {
    expect(visitsOf([at('/', anonymous), at('/', signedIn)], ROUTES)).toEqual([
      { route: '/', act: anonymous },
      { route: '/', act: signedIn },
    ]);
  });

  // A frame taken before any gesture says nothing of who was there: it counts nowhere rather than as anyone.
  it('leaves out the frames no act was measured on, and those of a navigation', () => {
    const navigate = { ...at('/', anonymous), gesture: { verb: 'navigate' } };
    expect(visitsOf([at('/'), navigate, at('/tasks', anonymous)], ROUTES)).toEqual([{ route: '/tasks', act: anonymous }]);
  });
});

describe('accessAttemptsOf', () => {
  const pages = [
    { route: '/tasks', role: 'CONTENT' },
    { route: '/admin', role: 'CONTENT' },
    { route: '/forbidden', role: 'FORBIDDEN' },
    { route: '/unauthorized', role: 'UNAUTHENTICATED' },
    { route: '/not-found', role: 'NOT_FOUND' },
  ];
  const routes = pages.map((page) => page.route);
  const go = (from: string, to: string) => ({ url: `http://h${from}`, gesture: { verb: 'navigate', value: `http://h${to}` } });
  const at = (url: string) => ({ url: `http://h${url}` });

  it('records the access when the app opens the page asked', () => {
    expect(accessAttemptsOf([go('/', '/admin'), at('/admin')], pages, routes)).toEqual([{ target: '/admin', landed: '/admin', outcome: 'reached' }]);
  });

  it('records a refusal when the app lands on a page whose role is an access outcome', () => {
    expect(accessAttemptsOf([go('/', '/admin'), at('/forbidden')], pages, routes)).toEqual([{ target: '/admin', landed: '/forbidden', outcome: 'FORBIDDEN' }]);
    expect(accessAttemptsOf([go('/', '/tasks'), at('/unauthorized')], pages, routes)[0]?.outcome).toBe('UNAUTHENTICATED');
  });

  it('tells the state of the actor who asked for the page', () => {
    const act = { actor: 'visitor', authenticated: false };
    expect(accessAttemptsOf([{ ...go('/', '/admin'), act }, at('/forbidden')], pages, routes)).toEqual([{ target: '/admin', landed: '/forbidden', outcome: 'FORBIDDEN', act }]);
  });

  // A guard that refuses without a page of its own: the Then.UI.AccessDenied that followed is what proves the refusal.
  it('takes the last page asked for refused when a Then.UI.AccessDenied confirmed it and the app took the actor elsewhere', () => {
    expect(accessAttemptsOf([go('/', '/tasks'), at('/'), go('/', '/admin'), at('/')], pages, routes, { kind: 'unauthenticated', atOpening: true })).toEqual([
      { target: '/tasks', landed: '/', outcome: 'redirected' },
      { target: '/admin', landed: '/', outcome: 'UNAUTHENTICATED' },
    ]);
    expect(accessAttemptsOf([go('/', '/admin'), at('/')], pages, routes, { kind: 'forbidden', atOpening: true })[0]?.outcome).toBe('FORBIDDEN');
  });

  // A hidden button, a wrong password: what was refused is a gesture tried on the page, which had opened.
  it('takes no page refused when the refusal met a gesture made after the page opened, whoever opened it', () => {
    const inUseCase = { ...go('/', '/tasks'), useCase: 'Sign in' };

    expect(accessAttemptsOf([go('/', '/tasks'), at('/tasks')], pages, routes, { kind: 'forbidden' })[0]?.outcome).toBe('reached');
    expect(accessAttemptsOf([go('/', '/admin'), at('/')], pages, routes, { kind: 'forbidden' })[0]?.outcome).toBe('redirected');
    expect(accessAttemptsOf([inUseCase, at('/tasks')], pages, routes, { kind: 'unauthenticated' })[0]?.outcome).toBe('reached');
  });

  it('records no access for the navigation of a sign-in, nor takes it for the page a confirmed refusal concerns', () => {
    const signingIn = { ...go('/', '/tasks'), signingIn: 'member' };
    const act = { actor: 'member', authenticated: true };

    expect(accessAttemptsOf([signingIn, { ...go('/tasks', '/admin'), act }, at('/forbidden')], pages, routes)).toEqual([
      { target: '/admin', landed: '/forbidden', outcome: 'FORBIDDEN', act },
    ]);
    expect(accessAttemptsOf([signingIn, at('/tasks')], pages, routes, { kind: 'forbidden', atOpening: true })).toEqual([]);
  });

  // The page itself said no as it opened, at its own address: whether a use case opened it changes nothing.
  it('takes a page reached for refused when the refusal came at its opening, a use case of the screen opening it or not', () => {
    const inUseCase = { ...go('/', '/tasks'), useCase: 'Manage the catalog' };
    expect(accessAttemptsOf([inUseCase, at('/tasks')], pages, routes, { kind: 'forbidden', atOpening: true })[0]?.outcome).toBe('FORBIDDEN');
    expect(accessAttemptsOf([go('/', '/tasks'), at('/tasks')], pages, routes, { kind: 'unauthenticated', atOpening: true })[0]?.outcome).toBe('UNAUTHENTICATED');
  });

  it('keeps the route asked even when no page declares it', () => {
    expect(accessAttemptsOf([go('/', '/no-such-page'), at('/not-found')], pages, routes)).toEqual([{ target: '/no-such-page', landed: '/not-found', outcome: 'NOT_FOUND' }]);
  });

  it('tells an ordinary redirect apart from a refusal', () => {
    expect(accessAttemptsOf([go('/', '/admin'), at('/tasks')], pages, routes)[0]?.outcome).toBe('redirected');
  });

  it('ignores a navigation whose arrival is never seen', () => {
    expect(accessAttemptsOf([at('/tasks'), go('/tasks', '/admin')], pages, routes)).toEqual([]);
  });
});
