import { describe, expect, it } from 'vitest';
import {
  actionIdentity,
  buildActionCoverage as coverageOfScopedPages,
  LAYOUT_ROUTE,
  rankToStrengthen,
  type CoveragePage,
  type CoverageRun,
} from '../../../../../src/model/judgements/project/coverage/action-coverage';
import { declaresAction } from '../../../../../src/model/judgements/project/coverage/declarations/page-declarations';
import { readPages } from '../../../../../src/analysis/declarations/pages';

const APP = 'http://localhost:4300';
const PAGES: CoveragePage[] = [
  { kind: 'page', route: '/tasks', targets: [{ serialized: { kind: 'role', role: 'button', name: 'New task' } }], regions: [] },
  { kind: 'page', route: '/settings', targets: [], regions: [] },
  { kind: 'layout', targets: [], regions: [] },
];

type Element = { role: string; name: string; scopes?: Record<string, number>; overlay?: { role: string; name: string }; container?: string; structure?: string; testId?: string; inside?: string[]; selectedBy?: string[]; choiceOf?: string; chain?: string; rows?: number[]; cells?: number[]; entry?: true; disabled?: true; acted?: true; nodeId?: number; box?: { x: number; y: number; width: number; height: number } };
const frame = (path: string, interactives: Element[], verb?: string) => ({
  url: `${APP}${path}`,
  interactives,
  ...(verb !== undefined ? { gesture: { verb, target: {} } } : {}),
});
const button = (name: string, extra: Partial<Element> = {}): Element => ({ role: 'button', name, ...extra });
const run = (key: string, ...frames: (ReturnType<typeof frame> & { useCase?: string })[]): CoverageRun => ({ key, frames });
const pageOf = (coverage: ReturnType<typeof buildActionCoverage>, route: string) => coverage.pages.find((page) => page.route === route);

// Unless a test says otherwise, each page is shown in `main`, the layout in `header`, and every element seen in `main`.
const IN_MAIN = { main: 1 };
const IN_HEADER = { header: 1 };
const scoped = (pages: readonly CoveragePage[]): CoveragePage[] =>
  pages.map((page) => (page.scope !== undefined ? page : { ...page, scope: { roots: [page.kind === 'layout' ? 'header' : 'main'] } }));
const seenInScopes = (runs: readonly CoverageRun[]): CoverageRun[] =>
  runs.map((played) => ({
    ...played,
    frames: played.frames.map((shown) =>
      shown.interactives === undefined ? shown : { ...shown, interactives: shown.interactives.map((element) => (element.scopes !== undefined ? element : { ...element, scopes: IN_MAIN })) },
    ),
  }));
function buildActionCoverage(pages: readonly CoveragePage[], runs: readonly CoverageRun[], captures?: Parameters<typeof coverageOfScopedPages>[2]) {
  return coverageOfScopedPages(scoped(pages), seenInScopes(runs), captures);
}

describe('the groupings of the actions of one page or of the layout', () => {
  const tasksAndSettings: CoveragePage[] = [PAGES[0]!, PAGES[1]!, PAGES[2]!];

  it('group the numbers of one name on a page whatever another page shows together', () => {
    const box = (count: string): Element => ({ role: 'button', name: `Box ${count}`, structure: 'main>button#0' });
    const coverage = buildActionCoverage(tasksAndSettings, [run('s1', frame('/tasks', [box('1')]), frame('/tasks', [box('2')]), frame('/settings', [box('1'), box('2')]))]);
    expect(pageOf(coverage, '/tasks')!.actions.map(({ name }) => name)).toEqual(['Box ‹…›']);
    expect(pageOf(coverage, '/settings')!.actions.map(({ name }) => name)).toEqual(['Box 1', 'Box 2']);
  });

  it('take nothing from a screen no page declares, though it shows the numbers together', () => {
    const box = (count: string): Element => ({ role: 'button', name: `Box ${count}`, structure: 'main>button#0' });
    const coverage = buildActionCoverage(tasksAndSettings, [run('s1', frame('/tasks', [box('1')]), frame('/tasks', [box('2')]), frame('/elsewhere', [box('1'), box('2')]))]);
    expect(pageOf(coverage, '/tasks')!.actions.map(({ name }) => name)).toEqual(['Box ‹…›']);
  });

  it('prove the copies of the layout on a screen no page declares too, where its scope shows them together', () => {
    const box = (count: string): Element => ({ role: 'button', name: `Box ${count}`, structure: 'header>button#0', scopes: IN_HEADER });
    const coverage = buildActionCoverage(tasksAndSettings, [run('s1', frame('/tasks', [box('1')]), frame('/tasks', [box('2')]), frame('/elsewhere', [box('1'), box('2')]))]);
    expect(pageOf(coverage, LAYOUT_ROUTE)!.actions.map(({ name }) => name)).toEqual(['Box 1', 'Box 2']);
  });
});

describe('the counts of a page', () => {
  it('tell the actions a declaration designates from the others, each touched or not', () => {
    const coverage = buildActionCoverage(PAGES, [
      run('s1', frame('/tasks', [button('New task', { acted: true }), { role: 'link', name: 'Help' }, button('Archive')], 'click')),
    ]);
    expect(pageOf(coverage, '/tasks')).toMatchObject({ touched: 1, total: 3, declared: { touched: 1, total: 1 }, undeclared: { touched: 0, total: 2 } });
  });
});

describe('the coverage of actions per page', () => {
  // What a page shows of the intentions crossing it, beside the actions only gestures touch..
  it('tells the use cases of the screen that crossed a page, from the frames taken while one played', () => {
    const coverage = buildActionCoverage(PAGES, [
      run('s1', { ...frame('/tasks', [button('New task', { acted: true })], 'click'), useCase: 'Create a task' }),
      run('s2', frame('/tasks', [button('New task')]), { ...frame('/settings', [button('Save')]), useCase: 'Change a setting' }),
    ]);

    expect(pageOf(coverage, '/tasks')!.useCases).toEqual(['Create a task']);
    expect(pageOf(coverage, '/settings')!.useCases).toEqual(['Change a setting']);
  });

  it('leaves a use case out of the page it leaves: the frame of a navigation shows the page being left, the next one where it lands', () => {
    const coverage = buildActionCoverage(PAGES, [
      run(
        's1',
        { ...frame('/tasks', [button('New task')], 'navigate'), useCase: 'Change a setting' },
        { ...frame('/settings', [button('Save', { acted: true })], 'click'), useCase: 'Change a setting' },
      ),
    ]);

    expect(pageOf(coverage, '/tasks')!.useCases).toEqual([]);
    expect(pageOf(coverage, '/settings')!.useCases).toEqual(['Change a setting']);
  });

  describe('a page whose element a Then reads after a use case', () => {
    const asked = { ...frame('/tasks', [button('New task')], 'navigate'), useCase: 'Create a task' };
    const clicked = { ...frame('/tasks', [button('New task', { acted: true })], 'click'), useCase: 'Create a task' };
    const read = (path: string) => ({ ...frame(path, [button('Save')]), moment: 'outcome' as const, step: 1 });
    const reading = (key: string, absent?: true) => [{ systems: [] }, { systems: [{ key, ...(absent ? { absent } : {}) }] }];
    const listed = (settings: Partial<CoverageRun>, page: Partial<CoveragePage> = {}) =>
      pageOf(buildActionCoverage([PAGES[0]!, { ...PAGES[1]!, ...page }, PAGES[2]!], [{ key: 's1', passed: true, frames: [clicked, read('/settings')], gherkin: reading('dom:/settings::title'), ...settings }]), '/settings')!.useCases;

    it('lists the use case, a gesture of which led there or a mere opening', () => {
      expect(listed({})).toEqual(['Create a task']);
      expect(listed({ frames: [asked, read('/settings')] })).toEqual(['Create a task']);
    });

    it('lists none for an element of the layout, of another page, or checked absent', () => {
      expect(listed({ gherkin: reading('dom:layout::toasts') })).toEqual([]);
      expect(listed({ gherkin: reading('dom:/tasks::title') })).toEqual([]);
      expect(listed({ gherkin: reading('dom:/settings::title', true) })).toEqual([]);
    });

    it('lists none on a refusal page, nor for a scenario that failed', () => {
      expect(listed({}, { role: 'FORBIDDEN' })).toEqual([]);
      expect(listed({ passed: false })).toEqual([]);
    });

    it('lists only the last use case played before the Then', () => {
      expect(listed({ frames: [clicked, { ...clicked, useCase: 'Close a task' }, read('/settings')] })).toEqual(['Close a task']);
    });

    it('lists none read once an event was received', () => {
      expect(listed({ frames: [clicked, frame('/settings', [button('Save')], 'receive'), read('/settings')] })).toEqual([]);
    });

    it('lists none read before the use case', () => {
      expect(listed({ frames: [read('/settings'), clicked] })).toEqual([]);
    });

    it('lists none read after a gesture made outside it', () => {
      expect(listed({ frames: [clicked, frame('/settings', [button('Save', { acted: true })], 'click'), read('/settings')] })).toEqual([]);
    });
  });

  it('tells for each action the use cases whose gestures touched it, none when only gestures outside one did', () => {
    const coverage = buildActionCoverage(PAGES, [
      run('s1', { ...frame('/tasks', [button('New task', { acted: true }), button('Archive')], 'click'), useCase: 'Create a task' }),
      run('s2', frame('/tasks', [button('New task'), button('Archive', { acted: true })], 'click')),
    ]);
    const actions = pageOf(coverage, '/tasks')!.actions;

    expect(actions.find((action) => action.name === 'New task')!.useCases).toEqual(['Create a task']);
    expect(actions.find((action) => action.name === 'Archive')).toMatchObject({ touched: true, useCases: [] });
  });

  it('identifies an action by its role, its name and its container', () => {
    expect(actionIdentity(button('Save', { container: 'dialog « Edit task »' }), undefined)).not.toBe(actionIdentity(button('Save'), undefined));
    expect(actionIdentity(button('Save'), undefined)).not.toBe(actionIdentity({ role: 'link', name: 'Save' }, undefined));
    expect(actionIdentity(button('Save'), undefined)).toBe(actionIdentity(button('Save'), undefined));
  });

  it('identifies the copies of a repeated action by their structure, not their data', () => {
    expect(actionIdentity(button('Edit Ship v1', { structure: 'row' }), 'row')).toBe(actionIdentity(button('Edit Relire', { structure: 'row' }), 'row'));
  });

  it('makes a single action of the copies of a repeated row, whatever their data', () => {
    const coverage = buildActionCoverage(PAGES, [
      run('s1', frame('/tasks', [button('Edit Ship v1', { structure: 'row', rows: [1] }), button('Edit Relire', { structure: 'row', rows: [1] }), button('New task', { structure: 'bar' })])),
    ]);
    const tasks = pageOf(coverage, '/tasks')!;
    expect(tasks.total).toBe(2);
    expect(tasks.actions.find((action) => action.copies > 1)).toMatchObject({ name: 'Edit Ship v1', copies: 2 });
  });

  it('ties a copy alone on screen to its group once another screen of the page proved the repetition', () => {
    const coverage = buildActionCoverage(PAGES, [
      run('s1', frame('/tasks', [button('Edit Ship v1', { structure: 'row', rows: [1] }), button('Edit Relire', { structure: 'row', rows: [1] })])),
      run('s2', frame('/tasks', [button('Edit Archiver', { structure: 'row', acted: true })], 'click')),
    ]);
    expect(pageOf(coverage, '/tasks')).toMatchObject({ touched: 1, total: 1 });
  });

  it('makes two actions of the first buttons of two blocks of a row, sharing a structure', () => {
    const line = (product: string, extra: Partial<Element> = {}) => [
      button(`Decrease ${product}`, { structure: 'li>div>button#0', chain: `ul.l${product.length}.step`, rows: [1], cells: [2] }),
      button(`Save ${product} for later`, { structure: 'li>div>button#0', chain: `ul.l${product.length}.acts`, rows: [1], cells: [2], ...extra }),
    ];
    const coverage = buildActionCoverage(PAGES, [run('s1', frame('/tasks', [...line('Desk lamp'), ...line('Chair', { acted: true })], 'click'))]);

    expect(pageOf(coverage, '/tasks')!.actions.map(({ name, touched, copies }) => ({ name, touched, copies }))).toEqual([
      { name: 'Decrease Desk lamp', touched: false, copies: 2 },
      { name: 'Save Desk lamp for later', touched: true, copies: 2 },
    ]);
  });

  it('gives a row seen alone on a screen the identity its copies proved on another screen of the page, its block included', () => {
    const first = (name: string, block: string, extra: Partial<Element> = {}) => button(name, { structure: 'li>div>button#0', chain: `ul.l.${block}`, ...extra });
    const coverage = buildActionCoverage(PAGES, [
      run('s1', frame('/tasks', [first('Decrease Desk lamp', 'step', { rows: [1], cells: [2] }), first('Save Desk lamp', 'acts', { rows: [1], cells: [2] }), first('Decrease Chair', 'step', { rows: [1], cells: [2] })])),
      run('s2', frame('/tasks', [first('Decrease Lamp', 'step', { acted: true }), first('Save Lamp', 'acts')], 'click')),
    ]);
    expect(pageOf(coverage, '/tasks')!.actions.map(({ name, touched }) => ({ name, touched }))).toEqual([
      { name: 'Save Desk lamp', touched: false },
      { name: 'Decrease Desk lamp', touched: true },
    ]);
  });

  it('names the entries of a menu by their name, though their place holds rows on another screen', () => {
    const entry = (name: string, extra: Partial<Element> = {}) => ({ role: 'link', name, structure: 'ul>li>a#0', ...extra });
    const coverage = buildActionCoverage(PAGES, [
      run('s1', frame('/tasks', [entry('Catalog', { entry: true }), entry('My orders', { entry: true, acted: true })], 'click')),
      run('s2', frame('/tasks', [entry('Order o-1001', { rows: [1] }), entry('Order o-1002', { rows: [1] })])),
    ]);
    expect(pageOf(coverage, '/tasks')!.actions.map(({ name, touched }) => ({ name, touched }))).toEqual([
      { name: 'Catalog', touched: false },
      { name: 'Order o-1001', touched: false },
      { name: 'My orders', touched: true },
    ]);
  });

  it('names a lone element by its name when no screen showed it repeated', () => {
    const coverage = buildActionCoverage(PAGES, [run('s1', frame('/tasks', [button('Edit Ship v1', { structure: 'row' })]), frame('/tasks', [button('Edit Relire', { structure: 'row' })]))]);
    expect(pageOf(coverage, '/tasks')!.total).toBe(2);
  });

  describe('elements without an accessible name', () => {
    const unnamed = (structure: string, extra: Partial<Element> = {}) => button('', { structure, ...extra });
    const shown = (coverage: ReturnType<typeof buildActionCoverage>, route: string) =>
      pageOf(coverage, route)!.actions.map(({ structure, touched, copies }) => ({ structure, touched, copies }));

    it('makes an action of each unnamed button standing at its own place, touched only when a gesture reached it', () => {
      const coverage = buildActionCoverage(PAGES, [
        run('s1', frame('/tasks', [unnamed('header>button#0', { acted: true }), unnamed('main>button#0'), unnamed('main>button#1')], 'click')),
      ]);
      expect(pageOf(coverage, '/tasks')).toMatchObject({ touched: 1, total: 3 });
      expect(shown(coverage, '/tasks')).toEqual([
        { structure: 'main>button#0', touched: false, copies: 1 },
        { structure: 'main>button#1', touched: false, copies: 1 },
        { structure: 'header>button#0', touched: true, copies: 1 },
      ]);
    });

    it('makes a single action of an unnamed button seen at the same place on two screens of the page', () => {
      const coverage = buildActionCoverage(PAGES, [
        run('s1', frame('/tasks', [unnamed('main>button#0'), button('New task')])),
        run('s2', frame('/tasks', [unnamed('main>button#0', { acted: true })], 'click')),
      ]);
      expect(pageOf(coverage, '/tasks')).toMatchObject({ touched: 1, total: 2 });
    });

    it('keeps as copies of one action the unnamed buttons sharing a place, which nothing tells apart', () => {
      const wrapped = (block: string, extra: Partial<Element> = {}) => unnamed('div>span>button#0', { chain: `div.${block}`, entry: true, ...extra });
      const coverage = buildActionCoverage(PAGES, [run('s1', frame('/tasks', [wrapped('s'), wrapped('s1', { acted: true }), wrapped('s2')], 'click'))]);
      expect(shown(coverage, '/tasks')).toEqual([{ structure: 'div>span>button#0', touched: true, copies: 3 }]);
    });

    it('keeps as one action the unnamed copies of a proven row', () => {
      const coverage = buildActionCoverage(PAGES, [run('s1', frame('/tasks', [unnamed('li>button#0', { rows: [1] }), unnamed('li>button#0', { rows: [1] }), unnamed('header>button#0')]))]);
      expect(pageOf(coverage, '/tasks')!.total).toBe(2);
    });

    it('reports an unnamed button a test id declares, always disabled though another unnamed button of the page is enabled, with its image', () => {
      const box = { x: 4, y: 8, width: 24, height: 24 };
      const pages: CoveragePage[] = [{ kind: 'page', route: '/tasks', targets: [{ serialized: { kind: 'testId', value: 'archive' } }], regions: [] }];
      const coverage = buildActionCoverage(pages, [run('s1', frame('/tasks', [unnamed('main>button#0'), unnamed('main>button#1', { disabled: true, box, testId: 'archive' })]))]);
      expect(pageOf(coverage, '/tasks')!.total).toBe(1);
      expect(coverage.neverEnabled).toEqual([{ route: '/tasks', role: 'button', name: '', structure: 'main>button#1', shot: { scenario: 's1', frame: 0, box } }]);
    });

    it('declares by a test id only the unnamed button bearing it', () => {
      const pages: CoveragePage[] = [{ kind: 'page', route: '/tasks', targets: [{ serialized: { kind: 'testId', value: 'archive' } }], regions: [] }];
      const coverage = buildActionCoverage(pages, [run('s1', frame('/tasks', [unnamed('main>button#0', { testId: 'archive' }), unnamed('main>button#1')]))]);
      expect(pageOf(coverage, '/tasks')!.actions.map(({ structure, declared }) => ({ structure, declared }))).toEqual([
        { structure: 'main>button#0', declared: true },
        { structure: 'main>button#1', declared: false },
      ]);
    });

    it('declares every unnamed button by a role without a name', () => {
      const pages: CoveragePage[] = [{ kind: 'page', route: '/tasks', targets: [{ serialized: { kind: 'role', role: 'button' } }], regions: [] }];
      const coverage = buildActionCoverage(pages, [run('s1', frame('/tasks', [unnamed('main>button#0'), unnamed('main>button#1')]))]);
      expect(pageOf(coverage, '/tasks')!.actions.map((action) => action.declared)).toEqual([true, true]);
    });

    it('counts on the layout the unnamed button of its scope seen on two pages, and leaves to its page the one of the page\'s', () => {
      const coverage = buildActionCoverage(PAGES, [
        run('s1', frame('/tasks', [unnamed('header>button#0', { scopes: IN_HEADER }), unnamed('main>button#0')])),
        run('s2', frame('/settings', [unnamed('header>button#0', { scopes: IN_HEADER })])),
      ]);
      expect(shown(coverage, LAYOUT_ROUTE)).toEqual([{ structure: 'header>button#0', touched: false, copies: 1 }]);
      expect(shown(coverage, '/tasks')).toEqual([{ structure: 'main>button#0', touched: false, copies: 1 }]);
      expect(pageOf(coverage, '/settings')).toBeUndefined();
    });
  });

  it('covers a group of copies as soon as a gesture touches one', () => {
    const coverage = buildActionCoverage(PAGES, [
      run('s1', frame('/tasks', [button('Edit Ship v1', { structure: 'row', rows: [1] }), button('Edit Relire', { structure: 'row', rows: [1], acted: true })], 'click')),
    ]);
    expect(pageOf(coverage, '/tasks')).toMatchObject({ touched: 1, total: 1, percent: 100 });
    expect(pageOf(coverage, '/tasks')!.actions[0]!.scenarios).toEqual(['s1']);
  });

  it('does not count as touched an action marked on a frame that precedes no action gesture: a hover, a focus given', () => {
    for (const verb of ['hover', 'focus']) {
      const coverage = buildActionCoverage(PAGES, [run('s1', frame('/tasks', [button('Save', { acted: true })], verb))]);
      expect(pageOf(coverage, '/tasks')!.touched, verb).toBe(0);
    }
  });

  describe('an element whose name holds a number that changes from screen to screen', () => {
    const counter = (count: string, extra: Partial<Element> = {}): Element => ({ role: 'link', name: `Orders to handle ${count}`, container: 'navigation', structure: 'nav>a#2', ...extra });
    const actionsOf = (coverage: ReturnType<typeof buildActionCoverage>, route: string) => pageOf(coverage, route)!.actions.map(({ name, touched }) => ({ name, touched }));

    it('is one action, named without its number, touched when a scenario followed it under any number', () => {
      const coverage = buildActionCoverage(PAGES, [
        run('s1', frame('/tasks', [counter('1', { acted: true })], 'click')),
        run('s2', frame('/tasks', [counter('3')])),
      ]);
      expect(actionsOf(coverage, '/tasks')).toEqual([{ name: 'Orders to handle ‹…›', touched: true }]);
    });

    it('is one action of the layout when seen in its scope on two pages, under two numbers', () => {
      const coverage = buildActionCoverage(PAGES, [run('s1', frame('/tasks', [counter('1', { scopes: IN_HEADER })]), frame('/settings', [counter('3', { scopes: IN_HEADER })]))]);
      expect(actionsOf(coverage, LAYOUT_ROUTE)).toEqual([{ name: 'Orders to handle ‹…›', touched: false }]);
      expect(pageOf(coverage, '/tasks')).toBeUndefined();
    });

    it('keeps its name on a page that saw it under one number only', () => {
      const coverage = buildActionCoverage(PAGES, [run('s1', frame('/tasks', [counter('1')]), frame('/tasks', [counter('1')]))]);
      expect(actionsOf(coverage, '/tasks')).toEqual([{ name: 'Orders to handle 1', touched: false }]);
    });

    it('reads a number written with a separator of thousands as one number', () => {
      const coverage = buildActionCoverage(PAGES, [run('s1', frame('/tasks', [counter('999')]), frame('/tasks', [counter('1 000')]))]);
      expect(pageOf(coverage, '/tasks')!.total).toBe(1);
    });

    it('is named without its number when the number is glued to the words', () => {
      const glued = (count: string): Element => ({ role: 'link', name: `Inbox(${count})`, structure: 'nav>a#1' });
      const coverage = buildActionCoverage(PAGES, [run('s1', frame('/tasks', [glued('12')]), frame('/tasks', [glued('3')]))]);
      expect(pageOf(coverage, '/tasks')!.actions.map((action) => action.name)).toEqual(['Inbox(‹…›)']);
    });

    it('is one action when its name is nothing but its number, a badge alone', () => {
      const badge = (count: string): Element => ({ role: 'link', name: count, structure: 'header>a#0' });
      const coverage = buildActionCoverage(PAGES, [run('s1', frame('/tasks', [badge('2')]), frame('/tasks', [badge('5')]))]);
      expect(pageOf(coverage, '/tasks')!.actions.map((action) => action.name)).toEqual(['‹…›']);
    });

    it('leaves the options of a choice to their choice, whatever their numbers', () => {
      const option = (name: string): Element => ({ role: 'option', name, structure: 'ul>li#0', choiceOf: 'order-field' });
      const coverage = buildActionCoverage(PAGES, [run('s1', frame('/tasks', [option('Order 1001'), option('Track')]), frame('/tasks', [option('Order 1002')]))]);
      expect(pageOf(coverage, '/tasks')!.total).toBe(1);
    });

    it('stays apart from an element of the same name pattern at another place', () => {
      const coverage = buildActionCoverage(PAGES, [run('s1', frame('/tasks', [counter('1')]), frame('/tasks', [counter('3', { structure: 'main>a#0' })]))]);
      expect(pageOf(coverage, '/tasks')!.total).toBe(2);
    });

    it('does not merge names a single screen shows together at that place: the numbers of a pagination are distinct commands', () => {
      const page = (name: string): Element => ({ role: 'link', name, structure: 'nav>ul>li>a#0' });
      const coverage = buildActionCoverage(PAGES, [run('s1', frame('/tasks', [page('1'), page('2'), page('3')]), frame('/tasks', [page('4')]))]);
      expect(pageOf(coverage, '/tasks')!.actions.map((action) => action.name).sort()).toEqual(['1', '2', '3', '4']);
    });

    it('leaves the copies of a repeated row to their row, a screen showing a single row included', () => {
      const coverage = buildActionCoverage(PAGES, [
        run('s1', frame('/tasks', [button('Show the 5', { structure: 'li>button#0', rows: [1] }), button('Show the 5', { structure: 'li>button#0', rows: [1] })])),
        run('s2', frame('/tasks', [button('Show the 4', { structure: 'li>button#0' })])),
      ]);
      expect(pageOf(coverage, '/tasks')!.actions.map((action) => action.name)).toEqual(['Show the 5']);
    });

    it('is declared by a target naming it under one of its numbers, apart from the other numbers that target does not designate', () => {
      const pages: CoveragePage[] = [{ kind: 'page', route: '/tasks', targets: [{ serialized: { kind: 'role', role: 'link', name: 'Orders to handle 1' } }], regions: [] }, PAGES[1]!, PAGES[2]!];
      const coverage = buildActionCoverage(pages, [run('s1', frame('/tasks', [counter('1')]), frame('/tasks', [counter('3')]))]);
      expect(pageOf(coverage, '/tasks')!.actions.map(({ name, declared }) => ({ name, declared }))).toEqual([
        { name: 'Orders to handle 1', declared: true },
        { name: 'Orders to handle 3', declared: false },
      ]);
    });

    it('is one action declared by a target naming it by the words around its number', () => {
      const pages: CoveragePage[] = [{ kind: 'page', route: '/tasks', targets: [{ serialized: { kind: 'role', role: 'link', name: 'Orders to handle', exact: false } }], regions: [] }, PAGES[1]!, PAGES[2]!];
      const coverage = buildActionCoverage(pages, [run('s1', frame('/tasks', [counter('1')]), frame('/tasks', [counter('3')]))]);
      expect(pageOf(coverage, '/tasks')!.actions.map(({ name, declared }) => ({ name, declared }))).toEqual([{ name: 'Orders to handle ‹…›', declared: true }]);
    });

    it('is reported never enabled under the first of its names in order, declared by its test id', () => {
      const pages: CoveragePage[] = [{ kind: 'page', route: '/tasks', targets: [{ serialized: { kind: 'testId', value: 'to-handle' } }], regions: [] }];
      const coverage = buildActionCoverage(pages, [run('s1', frame('/tasks', [counter('3', { disabled: true, testId: 'to-handle' })]), frame('/tasks', [counter('1', { disabled: true, testId: 'to-handle' })]))]);
      expect(coverage.neverEnabled).toEqual([{ route: '/tasks', role: 'link', name: 'Orders to handle 1', container: 'navigation', structure: 'nav>a#2' }]);
    });
  });

  describe('the numbers of a pagination', () => {
    const page = (name: string, extra: Partial<Element> = {}): Element => ({ role: 'link', name, structure: 'nav>ul>li>a#0', choiceOf: 'pages:n.u:#', ...extra });

    it('are one action, touched by a click on any number, named without its numbers', () => {
      const coverage = buildActionCoverage(PAGES, [run('s1', frame('/tasks', [page('1'), page('2', { acted: true }), page('3'), button('Next')], 'click'))]);
      expect(pageOf(coverage, '/tasks')!.actions.map(({ name, touched, copies }) => ({ name, touched, copies }))).toEqual([
        { name: 'Next', touched: false, copies: 1 },
        { name: '‹…›', touched: true, copies: 3 },
      ]);
    });

    it('are named by what their names say around the number', () => {
      const coverage = buildActionCoverage(PAGES, [run('s1', frame('/tasks', [page('Page 1', { choiceOf: 'pages:n.u:Page #' }), page('Page 2', { choiceOf: 'pages:n.u:Page #' })]))]);
      expect(pageOf(coverage, '/tasks')!.actions.map((action) => action.name)).toEqual(['Page ‹…›']);
    });

    it('stay one action of the layout, the number a target of the layout names apart, a screen showing it alone included', () => {
      const pages: CoveragePage[] = [PAGES[0]!, PAGES[1]!, { kind: 'layout', targets: [{ serialized: { kind: 'role', role: 'link', name: '1' } }], regions: [] }];
      const coverage = buildActionCoverage(pages, [
        run('s1', frame('/tasks', [page('1', { scopes: IN_HEADER }), page('2', { scopes: IN_HEADER }), page('3', { scopes: IN_HEADER })])),
        run('s2', frame('/tasks', [{ role: 'link', name: '1', structure: 'nav>ul>li>a#0', scopes: IN_HEADER }])),
      ]);
      expect(pageOf(coverage, LAYOUT_ROUTE)!.actions.map(({ name, declared }) => ({ name, declared }))).toEqual([
        { name: '‹…›', declared: false },
        { name: '1', declared: true },
      ]);
      expect(pageOf(coverage, '/tasks')).toBeUndefined();
    });

    it('take in no number seen alone on another page', () => {
      const coverage = buildActionCoverage(PAGES, [
        run('s1', frame('/tasks', [page('1'), page('2')])),
        run('s2', frame('/settings', [{ role: 'link', name: '1', structure: 'nav>ul>li>a#0' }])),
      ]);
      expect(pageOf(coverage, '/settings')!.actions.map((action) => action.name)).toEqual(['1']);
    });

    it('take in a number seen alone at their place on another screen of the page', () => {
      const coverage = buildActionCoverage(PAGES, [
        run('s1', frame('/tasks', [page('1'), page('2'), page('3')])),
        run('s2', frame('/tasks', [{ role: 'link', name: '1', structure: 'nav>ul>li>a#0', acted: true }], 'click')),
      ]);
      expect(pageOf(coverage, '/tasks')).toMatchObject({ total: 1, touched: 1 });
    });
  });

  describe('a key pressed on the element that has the focus', () => {
    const pressing = (key: string, focused: Element) => ({ url: `${APP}/tasks`, interactives: [{ ...focused, acted: true as const }], gesture: { verb: 'press', target: {}, value: key } });
    const touchedBy = (key: string, focused: Element) => pageOf(buildActionCoverage(PAGES, [run('s1', pressing(key, focused))]), '/tasks')!.touched;

    it('touches a link or a button activated by Enter', () => {
      expect(touchedBy('Enter', { role: 'link', name: 'Catalog' })).toBe(1);
      expect(touchedBy('Enter', button('Save'))).toBe(1);
    });

    it('touches a button, a box, a radio, a switch, a tab or a menu entry activated by Space', () => {
      for (const role of ['button', 'checkbox', 'radio', 'switch', 'tab', 'menuitem']) {
        expect(touchedBy(' ', { role, name: 'Gift wrap' }), role).toBe(1);
        expect(touchedBy('Space', { role, name: 'Gift wrap' }), role).toBe(1);
      }
    });

    it('touches a tab or a menu entry activated by Enter', () => {
      expect(touchedBy('Enter', { role: 'tab', name: 'Reviews' })).toBe(1);
      expect(touchedBy('Enter', { role: 'menuitem', name: 'My orders' })).toBe(1);
    });

    it('does not touch a link by Space: a browser scrolls the page instead', () => {
      expect(touchedBy(' ', { role: 'link', name: 'Catalog' })).toBe(0);
    });

    it('does not touch a field by Enter: the form it sends was not given the gesture', () => {
      expect(touchedBy('Enter', { role: 'textbox', name: 'E-mail' })).toBe(0);
    });

    it('does not touch the focused element by a key that moves or closes, nor by a key held with a modifier', () => {
      for (const key of ['Tab', 'Escape', 'ArrowDown', 'Shift+Enter', 'Control+Enter', 'toString']) expect(touchedBy(key, button('Save')), key).toBe(0);
    });
  });

  // Alike on two pages proves nothing: the scope alone says an action is the layout's.
  it('leaves to each page an action seen identical on two pages within their own scopes', () => {
    const coverage = buildActionCoverage(PAGES, [
      run('s1', frame('/tasks', [{ role: 'link', name: 'Home' }, button('New task')])),
      run('s2', frame('/settings', [{ role: 'link', name: 'Home' }, button('Reset')])),
    ]);
    expect(pageOf(coverage, LAYOUT_ROUTE)).toBeUndefined();
    expect(pageOf(coverage, '/tasks')!.actions.map((action) => action.name)).toEqual(['New task', 'Home']);
    expect(pageOf(coverage, '/settings')!.actions.map((action) => action.name)).toEqual(['Reset', 'Home']);
  });

  it('leaves to each page a field of the same name set at another place of each page', () => {
    const coverage = buildActionCoverage(PAGES, [
      run('s1', frame('/tasks', [{ role: 'textbox', name: 'E-mail', structure: 'form>input' }])),
      run('s2', frame('/settings', [{ role: 'textbox', name: 'E-mail', structure: 'main>section>input' }])),
    ]);
    expect(pageOf(coverage, LAYOUT_ROUTE)).toBeUndefined();
    expect(pageOf(coverage, '/tasks')!.actions.map((action) => action.name)).toEqual(['E-mail']);
    expect(pageOf(coverage, '/settings')!.actions.map((action) => action.name)).toEqual(['E-mail']);
  });

  it('counts on the layout the copies seen in its scope, and leaves to its page the one seen in the page\'s', () => {
    const pages: CoveragePage[] = [...PAGES, { kind: 'page', route: '/orders', targets: [], regions: [] }];
    const catalog = (structure: string, scopes: Record<string, number> = IN_MAIN) => ({ role: 'link', name: 'Catalog', structure, scopes });
    const coverage = buildActionCoverage(pages, [
      run('s1', frame('/tasks', [catalog('nav>a', IN_HEADER)])),
      run('s2', frame('/settings', [catalog('nav>a', IN_HEADER)])),
      run('s3', frame('/orders', [catalog('main>p>a')])),
    ]);
    expect(pageOf(coverage, LAYOUT_ROUTE)!.actions.map((action) => action.name)).toEqual(['Catalog']);
    expect(pageOf(coverage, '/orders')!.actions.map((action) => action.name)).toEqual(['Catalog']);
    expect(pageOf(coverage, '/tasks')).toBeUndefined();
  });

  it('counts apart the copies of an action seen on the layout and the one of the same name on a page, and frames each at its own place', () => {
    const menuCatalog = { role: 'link', name: 'Catalog', structure: 'nav>a', scopes: IN_HEADER };
    const coverage = buildActionCoverage(
      PAGES,
      [
        run('s1', frame('/tasks', [{ ...menuCatalog, nodeId: 1 }, { role: 'link', name: 'Catalog', structure: 'main>p>a', nodeId: 2 }])),
        run('s2', frame('/settings', [menuCatalog])),
      ],
      new Map([['/tasks', { scenario: 's1', frame: 0 }]]),
    );
    expect(pageOf(coverage, LAYOUT_ROUTE)!.actions.map(({ name, copies }) => ({ name, copies }))).toEqual([{ name: 'Catalog', copies: 1 }]);
    expect(pageOf(coverage, '/tasks')!.actions.map(({ name, copies, onCapture }) => ({ name, copies, onCapture }))).toEqual([{ name: 'Catalog', copies: 1, onCapture: [2] }]);
  });

  it('leaves to its page an action seen on a single page', () => {
    const coverage = buildActionCoverage(PAGES, [run('s1', frame('/tasks', [{ role: 'link', name: 'Home' }]), frame('/settings', [button('Reset')]))]);
    expect(pageOf(coverage, LAYOUT_ROUTE)).toBeUndefined();
    expect(pageOf(coverage, '/tasks')!.total).toBe(1);
  });

  it('leaves out of the coverage an action always seen disabled, and reports it when a declaration designates it', () => {
    const pages: CoveragePage[] = [{ kind: 'page', route: '/tasks', targets: [{ serialized: { kind: 'role', role: 'button', name: 'Save' } }], regions: [] }];
    const coverage = buildActionCoverage(pages, [run('s1', frame('/tasks', [button('Save', { disabled: true }), button('Cancel')]))]);
    expect(pageOf(coverage, '/tasks')!.actions.map((action) => action.name)).toEqual(['Cancel']);
    expect(coverage.neverEnabled).toEqual([{ route: '/tasks', role: 'button', name: 'Save' }]);
    expect(coverage.seenOnlyDisabled).toEqual([]);
  });

  it('reports no action always seen disabled that no declaration designates, told apart and left out of the counts', () => {
    const coverage = buildActionCoverage(PAGES, [run('s1', frame('/tasks', [button('Save', { disabled: true }), button('Cancel')]))]);
    expect(coverage.neverEnabled).toEqual([]);
    expect(coverage.seenOnlyDisabled).toEqual([{ route: '/tasks', role: 'button', name: 'Save' }]);
    expect(pageOf(coverage, '/tasks')).toMatchObject({ total: 1, undeclared: { touched: 0, total: 1 } });
  });

  it('tells apart as seen only disabled the action a broad declaration alone designates', () => {
    const pages: CoveragePage[] = [{ kind: 'page', route: '/tasks', targets: [{ serialized: { kind: 'role', role: 'button', name: 'Sav', exact: false } }], regions: [] }];
    const coverage = buildActionCoverage(pages, [run('s1', frame('/tasks', [button('Save', { disabled: true })]))]);
    expect(coverage.neverEnabled).toEqual([]);
    expect(coverage.seenOnlyDisabled).toEqual([{ route: '/tasks', role: 'button', name: 'Save' }]);
  });

  it('tells nothing apart as seen only disabled for an action outside every scope', () => {
    const coverage = buildActionCoverage(PAGES, [run('s1', frame('/tasks', [button('Accept', { disabled: true, scopes: {} })]))]);
    expect(coverage.seenOnlyDisabled).toEqual([]);
  });

  it('counts an action seen disabled then enabled, without a warning', () => {
    const coverage = buildActionCoverage(PAGES, [
      run('s1', frame('/tasks', [button('Save', { disabled: true })])),
      run('s2', frame('/tasks', [button('Save')])),
    ]);
    expect(pageOf(coverage, '/tasks')!.total).toBe(1);
    expect(coverage.neverEnabled).toEqual([]);
  });

  it('counts on the layout an action of its scope seen on a declared page, a screen no page declares making no page', () => {
    const catalog = { role: 'link', name: 'Catalog', structure: 'nav>a', scopes: IN_HEADER };
    const coverage = buildActionCoverage(PAGES, [run('s1', frame('/tasks', [catalog, button('New task')]), frame('/checkout/thank-you', [catalog]))]);
    expect(pageOf(coverage, LAYOUT_ROUTE)!.actions.map((action) => action.name)).toEqual(['Catalog']);
    expect(pageOf(coverage, '/tasks')!.actions.map((action) => action.name)).toEqual(['New task']);
    expect(coverage.pages.map((page) => page.route)).not.toContain('/checkout/thank-you');
  });

  it('counts on the layout an action of its scope seen and touched only on a screen no page declares', () => {
    const receipt = { role: 'button', name: 'Print the receipt', structure: 'footer>button', scopes: IN_HEADER, acted: true as const };
    const coverage = buildActionCoverage(PAGES, [run('s1', frame('/checkout/thank-you', [receipt], 'click'))]);
    expect(pageOf(coverage, LAYOUT_ROUTE)!.actions.map(({ name, touched, scenarios }) => ({ name, touched, scenarios }))).toEqual([{ name: 'Print the receipt', touched: true, scenarios: ['s1'] }]);
  });

  it('leaves aside what a screen no page declares shows outside the scope of the layout, counted for nobody and not apart', () => {
    const coverage = buildActionCoverage(PAGES, [run('s1', frame('/checkout/thank-you', [button('Rate the shop'), button('Accept cookies', { scopes: {} })]))]);
    expect(coverage.pages).toEqual([]);
    expect(coverage.outsideScopes).toEqual([]);
  });

  it('keeps sure a declaration of the layout whose name the content of a screen no page declares shows too', () => {
    const pages: CoveragePage[] = [PAGES[0]!, { kind: 'layout', targets: [{ key: 'openMenu', serialized: { kind: 'role', role: 'button', name: 'Menu' } }], regions: [] }];
    const inHeader = button('Menu', { disabled: true, structure: 'header>button', scopes: IN_HEADER });
    const coverage = buildActionCoverage(pages, [run('s1', frame('/tasks', [inHeader]), frame('/checkout/thank-you', [inHeader, button('Menu', { structure: 'main>button' })]))]);
    expect(coverage.neverEnabled.map(({ route, name }) => ({ route, name }))).toEqual([{ route: LAYOUT_ROUTE, name: 'Menu' }]);
  });

  it('counts on the layout an action seen in its scope, though on a single page, and on the page the one seen in the page\'s', () => {
    const pages: CoveragePage[] = [
      { kind: 'page', route: '/tasks', targets: [], regions: [] },
      { kind: 'layout', targets: [{ key: 'openMenu', serialized: { kind: 'role', role: 'button', name: 'Menu' } }], regions: [] },
    ];
    const coverage = buildActionCoverage(pages, [run('s1', frame('/tasks', [button('Menu', { structure: 'header>button', scopes: IN_HEADER }), button('New task')]))]);
    expect(pageOf(coverage, LAYOUT_ROUTE)!.actions.map(({ name, declaredAs }) => ({ name, declaredAs }))).toEqual([{ name: 'Menu', declaredAs: { route: LAYOUT_ROUTE, key: 'openMenu' } }]);
    expect(pageOf(coverage, '/tasks')!.actions.map((action) => action.name)).toEqual(['New task']);
  });

  it('leaves to its page an action of the content that bears the role and name of a target of the layout, seen at another place', () => {
    const pages: CoveragePage[] = [PAGES[0]!, PAGES[1]!, { kind: 'layout', targets: [{ key: 'help', serialized: { kind: 'role', role: 'link', name: 'Help' } }], regions: [] }];
    const coverage = buildActionCoverage(pages, [
      run('s1', frame('/tasks', [{ role: 'link', name: 'Help', structure: 'main>p>a', acted: true }], 'click')),
      run('s2', frame('/settings', [{ role: 'link', name: 'Help', structure: 'footer>a' }])),
    ]);
    expect(pageOf(coverage, LAYOUT_ROUTE)).toBeUndefined();
    expect(pageOf(coverage, '/tasks')!.actions.map(({ name, touched }) => ({ name, touched }))).toEqual([{ name: 'Help', touched: true }]);
  });

  // The scope alone tells whose an action is: a declaration of the layout reaching an element of the page's moves nothing.
  it('counts an action a gesture reached through a target of the layout for the page whose scope holds it', () => {
    const menu = { kind: 'role' as const, role: 'button', name: 'Menu' };
    const pages: CoveragePage[] = [PAGES[0]!, PAGES[1]!, { kind: 'layout', targets: [{ key: 'openMenu', serialized: menu }], regions: [] }];
    const opened = { ...frame('/tasks', [{ role: 'button', name: 'Menu', structure: 'main>button', acted: true }], 'click'), gesture: { verb: 'click', target: {}, targetLocator: menu } };
    const coverage = buildActionCoverage(pages, [run('s1', opened)]);
    expect(pageOf(coverage, LAYOUT_ROUTE)).toBeUndefined();
    expect(pageOf(coverage, '/tasks')!.actions.map(({ name, touched }) => ({ name, touched }))).toEqual([{ name: 'Menu', touched: true }]);
  });

  // The tab that declares it would split it tab by tab: on another tab, nothing would identify it.
  it('counts once, for a page of a parent route, an action of its own scope seen on its tabs, a tab declaring it or not', () => {
    const pages: CoveragePage[] = [
      { kind: 'page', route: '/account', scope: { roots: ['.account'] }, targets: [], regions: [] },
      { kind: 'page', route: '/account/orders', scope: { roots: ['.tab'] }, targets: [{ key: 'signOut', serialized: { kind: 'role', role: 'button', name: 'Sign out' } }], regions: [] },
      { kind: 'page', route: '/account/profile', scope: { roots: ['.tab'] }, targets: [], regions: [] },
      PAGES[2]!,
    ];
    const signOut = button('Sign out', { structure: 'div>button#0', scopes: { '.account': 2 } });
    const coverage = buildActionCoverage(pages, [run('s1', frame('/account/orders', [signOut])), run('s2', frame('/account/profile', [signOut]))]);
    expect(pageOf(coverage, '/account')!.actions.map(({ name }) => name)).toEqual(['Sign out']);
  });

  it('counts apart, for the screen it was seen on, what stands outside every scope and in no overlay declared', () => {
    const coverage = buildActionCoverage(PAGES, [run('s1', frame('/tasks', [button('Accept cookies', { scopes: {}, acted: true }), button('New task')], 'click'))]);
    expect(pageOf(coverage, '/tasks')!.actions.map((action) => action.name)).toEqual(['New task']);
    expect(coverage.outsideScopes.map(({ route, actions }) => ({ route, actions: actions.map(({ name, touched }) => ({ name, touched })) }))).toEqual([
      { route: '/tasks', actions: [{ name: 'Accept cookies', touched: true }] },
    ]);
  });

  it('keeps declared an action seen outside every scope that the page on screen declares', () => {
    const coverage = buildActionCoverage(PAGES, [run('s1', frame('/tasks', [button('New task', { scopes: {} })]))]);
    expect(coverage.outsideScopes.flatMap(({ actions }) => actions.map(({ name, declared }) => ({ name, declared })))).toEqual([{ name: 'New task', declared: true }]);
  });

  it('counts for the page the buttons of a dialog it declares, shown outside its scope', () => {
    const pages: CoveragePage[] = [{ kind: 'page', route: '/tasks', targets: [], regions: [{ key: 'editDialog', kind: 'DIALOG', serialized: { kind: 'role', role: 'dialog', name: 'Edit task' } }] }, PAGES[2]!];
    const coverage = buildActionCoverage(pages, [run('s1', frame('/tasks', [button('Save', { scopes: {}, container: 'dialog « Edit task »', overlay: { role: 'dialog', name: 'Edit task' } })]))]);
    expect(pageOf(coverage, '/tasks')!.actions.map((action) => action.name)).toEqual(['Save']);
    expect(coverage.outsideScopes).toEqual([]);
  });

  it('measures only the declared pages', () => {
    const coverage = buildActionCoverage(PAGES, [run('s1', frame('/unknown/42', [button('Go')]))]);
    expect(coverage.pages).toEqual([]);
  });

  it('says how many scenarios are not measured, for lack of a Journey', () => {
    const coverage = buildActionCoverage(PAGES, [run('s1', frame('/tasks', [button('Go')])), run('s2'), { key: 's3', frames: [{ url: `${APP}/tasks` }] }]);
    expect(coverage).toMatchObject({ measuredScenarios: 1, unmeasuredScenarios: 2 });
  });

  it('counts the gestures whose target escapes the inventory', () => {
    const coverage = buildActionCoverage(PAGES, [
      run('s1', frame('/tasks', [button('Save')], 'click'), frame('/tasks', [button('Save', { acted: true })], 'click'), frame('/tasks', [button('Save')], 'hover'), frame('/tasks', [button('Save')], 'focus')),
    ]);
    expect(coverage.untracedGestures).toBe(1);
  });

  it('says whether a page declaration designates the action', () => {
    const coverage = buildActionCoverage(PAGES, [run('s1', frame('/tasks', [button('New task'), button('Archive')]))]);
    expect(pageOf(coverage, '/tasks')!.actions.map(({ name, declared }) => ({ name, declared }))).toEqual([
      { name: 'Archive', declared: false },
      { name: 'New task', declared: true },
    ]);
  });

  it('keeps which page element designates the action, the one of its own page first', () => {
    const pages: CoveragePage[] = [
      { kind: 'page', route: '/tasks', targets: [{ key: 'newTask', serialized: { kind: 'role', role: 'button', name: 'New task' } }], regions: [] },
      { kind: 'layout', targets: [{ key: 'newTaskShortcut', serialized: { kind: 'role', role: 'button', name: 'New task' } }], regions: [] },
    ];
    const coverage = buildActionCoverage(pages, [run('s1', frame('/tasks', [button('New task')]))]);
    expect(pageOf(coverage, '/tasks')!.actions[0]).toMatchObject({ declared: true, declaredAs: { route: '/tasks', key: 'newTask' } });
  });

  it('recognises the element of a CSS target by the gesture that touched it through that target', () => {
    const css = { kind: 'css' as const, value: '#view-stocked-products' };
    const pages: CoveragePage[] = [{ kind: 'page', route: '/tasks', targets: [{ key: 'stockedProductsDetails', serialized: css }], regions: [] }];
    const touched = { ...frame('/tasks', [button('Details', { acted: true })], 'click'), gesture: { verb: 'click', target: {}, targetLocator: css } };
    const coverage = buildActionCoverage(pages, [run('s1', touched)]);
    expect(pageOf(coverage, '/tasks')!.actions[0]).toMatchObject({ declared: true, declaredAs: { route: '/tasks', key: 'stockedProductsDetails' } });
  });

  it('recognises the action a list declares for its rows by a gesture on one row, whichever it chose', () => {
    const declared = { kind: 'css' as const, value: '.product-actions', within: { kind: 'css' as const, value: 'app-product-row' } };
    const pages: CoveragePage[] = [{ kind: 'page', route: '/tasks', targets: [{ key: 'products.more', serialized: declared }], regions: [] }];
    const onRow = { kind: 'css' as const, value: '.product-actions', within: { kind: 'css' as const, value: 'app-product-row', has: [{ select: '.name', text: 'Desk lamp' }] } };
    const touched = { ...frame('/tasks', [button('More', { acted: true })], 'click'), gesture: { verb: 'click', target: {}, targetLocator: onRow } };
    const coverage = buildActionCoverage(pages, [run('s1', touched)]);
    expect(pageOf(coverage, '/tasks')!.actions[0]).toMatchObject({ declared: true, declaredAs: { route: '/tasks', key: 'products.more' } });
  });

  it('ties a gesture on a row to the action its list declares, not to a button of the same name outside the list', () => {
    const inRows = { kind: 'role' as const, role: 'button', name: 'Withdraw', within: { kind: 'css' as const, value: 'li' } };
    const pages: CoveragePage[] = [
      {
        kind: 'page',
        route: '/tasks',
        targets: [
          { key: 'withdrawAll', serialized: { kind: 'role', role: 'button', name: 'Withdraw' } },
          { key: 'accesses.withdraw', serialized: inRows },
        ],
        regions: [],
      },
    ];
    const onRow = { ...inRows, within: { kind: 'css' as const, value: 'li', has: [{ select: 'strong', text: 'Alice' }] } };
    const touched = { ...frame('/tasks', [button('Withdraw', { acted: true })], 'click'), gesture: { verb: 'click', target: {}, targetLocator: onRow } };
    const coverage = buildActionCoverage(pages, [run('s1', touched)]);
    expect(pageOf(coverage, '/tasks')!.actions[0]).toMatchObject({ declared: true, declaredAs: { route: '/tasks', key: 'accesses.withdraw' } });
  });

  it('ties to no page element the button a modal declares for itself', () => {
    const pages: CoveragePage[] = [
      { kind: 'page', route: '/tasks', targets: [], regions: [{ key: 'editDialog', serialized: { kind: 'role', role: 'dialog', name: 'Edit task' }, confirm: { kind: 'role', role: 'button', name: 'Save' } }] },
    ];
    const coverage = buildActionCoverage(pages, [run('s1', frame('/tasks', [button('Save', { container: 'dialog « Edit task »' })]))]);
    const save = pageOf(coverage, '/tasks')!.actions[0]!;
    expect(save.declared).toBe(true);
    expect(save.declaredAs).toBeUndefined();
  });

  it('holds as declared the confirm and dismiss buttons a modal names, in that modal only', () => {
    const pages: CoveragePage[] = [
      { kind: 'page', route: '/tasks', targets: [], regions: [{ serialized: { kind: 'role', role: 'dialog', name: 'Edit task' }, confirm: { kind: 'role', role: 'button', name: 'Save' }, dismiss: { kind: 'role', role: 'button', name: 'Cancel' } }] },
    ];
    const coverage = buildActionCoverage(pages, [
      run('s1', frame('/tasks', [button('Save', { container: 'dialog « Edit task »' }), button('Cancel', { container: 'dialog « Edit task »' }), button('Save', { container: 'dialog « New task »' })])),
    ]);
    expect(pageOf(coverage, '/tasks')!.actions.map(({ name, container, declared }) => ({ name, container, declared }))).toEqual([
      { name: 'Cancel', container: 'dialog « Edit task »', declared: true },
      { name: 'Save', container: 'dialog « Edit task »', declared: true },
      { name: 'Save', container: 'dialog « New task »', declared: false },
    ]);
  });

  describe('the options of a list', () => {
    const option = (name: string, structure: string, extra: Partial<Element> = {}): Element => ({ role: 'option', name, container: 'listbox « Suggestions »', structure, choiceOf: 'list-1', ...extra });
    const choices = (coverage: ReturnType<typeof buildActionCoverage>) => pageOf(coverage, '/tasks')!.actions.filter((action) => action.role === 'option');

    it('are one action of the page, its copies the most options one screen showed', () => {
      const coverage = buildActionCoverage(PAGES, [
        run('s1', frame('/tasks', [option('Desk lamp', 'a1'), option('Desk lamp mini', 'a2'), option('Floor lamp', 'a3')]), frame('/tasks', [option('Floor lamp', 'a1')])),
      ]);

      expect(choices(coverage).map(({ container, copies, touched }) => ({ container, copies, touched }))).toEqual([{ container: 'listbox « Suggestions »', copies: 3, touched: false }]);
    });

    it('are touched as soon as a gesture chose one of them', () => {
      const coverage = buildActionCoverage(PAGES, [run('s1', frame('/tasks', [option('Desk lamp', 'a1'), option('Floor lamp', 'a2', { acted: true })], 'click'))]);

      expect(choices(coverage).map(({ copies, touched, scenarios }) => ({ copies, touched, scenarios }))).toEqual([{ copies: 2, touched: true, scenarios: ['s1'] }]);
    });

    it('stay apart from those of another list of the page, though neither list has a name', () => {
      const unnamed = (name: string, structure: string, choiceOf: string): Element => ({ role: 'option', name, container: 'listbox', structure, choiceOf });
      const coverage = buildActionCoverage(PAGES, [
        run('s1', frame('/tasks', [unnamed('Standard', 'a1', 'carrier-field'), unnamed('Express', 'a2', 'carrier-field')]), frame('/tasks', [unnamed('Paris', 'a1', 'city-field'), unnamed('Lyon', 'a2', 'city-field')])),
      ]);

      expect(choices(coverage).map(({ copies }) => copies)).toEqual([2, 2]);
    });

    it('stay one action each when the page does not tell their list apart from another', () => {
      const unknown = (name: string, structure: string, extra: Partial<Element> = {}): Element => ({ role: 'option', name, container: 'listbox', structure, ...extra });
      const coverage = buildActionCoverage(PAGES, [
        run('s1', frame('/tasks', [unknown('Standard', 'a1'), unknown('Express', 'a2', { acted: true })], 'click'), frame('/tasks', [unknown('Paris', 'a1'), unknown('Lyon', 'a2')])),
      ]);

      expect(choices(coverage).map(({ name, copies, touched }) => ({ name, copies, touched }))).toEqual([
        { name: 'Lyon', copies: 1, touched: false },
        { name: 'Paris', copies: 1, touched: false },
        { name: 'Standard', copies: 1, touched: false },
        { name: 'Express', copies: 1, touched: true },
      ]);
    });

    it('are one action of each page that shows the list in its scope', () => {
      const coverage = buildActionCoverage(PAGES, [
        run('s1', frame('/tasks', [option('Desk lamp', 'a1'), option('Floor lamp', 'a2')]), frame('/settings', [option('Wall lamp', 'a1'), option('Desk lamp', 'a2'), option('Floor lamp', 'a3')])),
      ]);
      const optionCopiesOn = (route: string) => pageOf(coverage, route)!.actions.filter((action) => action.role === 'option').map(({ copies }) => copies);

      expect([optionCopiesOn('/tasks'), optionCopiesOn('/settings')]).toEqual([[2], [3]]);
      expect(pageOf(coverage, LAYOUT_ROUTE)).toBeUndefined();
    });

    it('leave the commands of a menu one action each', () => {
      const command = (name: string, structure: string): Element => ({ role: 'menuitem', name, container: 'menu « Your account »', structure });
      const coverage = buildActionCoverage(PAGES, [run('s1', frame('/tasks', [command('My orders', 'm1'), command('Sign out', 'm2')]))]);

      expect(pageOf(coverage, '/tasks')!.actions.filter((action) => action.role === 'menuitem').map(({ name, copies }) => ({ name, copies }))).toEqual([
        { name: 'My orders', copies: 1 },
        { name: 'Sign out', copies: 1 },
      ]);
    });

    it('leave apart the option a target names, declared, from the others', () => {
      const pages: CoveragePage[] = [{ kind: 'page', route: '/tasks', targets: [{ key: 'floorLamp', serialized: { kind: 'role', role: 'option', name: 'Floor lamp' } }], regions: [] }];
      const coverage = buildActionCoverage(pages, [run('s1', frame('/tasks', [option('Desk lamp', 'a1'), option('Floor lamp', 'a2')]))]);

      expect(choices(coverage).map(({ name, copies, declared }) => ({ name, copies, declared }))).toEqual([
        { name: 'Desk lamp', copies: 1, declared: false },
        { name: 'Floor lamp', copies: 1, declared: true },
      ]);
    });
  });

  it('holds as declared the action a list names for its rows, where the browser saw it inside a row', () => {
    const pages: CoveragePage[] = [
      { kind: 'page', route: '/orders', targets: [{ key: 'orders.cancel', serialized: { kind: 'role', role: 'button', name: 'Cancel', within: { kind: 'css', value: 'li.order' } } }], regions: [{ key: 'orders', serialized: { kind: 'css', value: 'li.order' } }] },
    ];
    const coverage = buildActionCoverage(pages, [
      run('s1', frame('/orders', [button('Cancel', { inside: ['li.order'] }), button('Cancel', { container: 'dialog « Filters »', inside: [] })])),
    ]);
    expect(pageOf(coverage, '/orders')!.actions.map(({ name, container, declared }) => ({ name, container, declared }))).toEqual([
      { name: 'Cancel', container: undefined, declared: true },
      { name: 'Cancel', container: 'dialog « Filters »', declared: false },
    ]);
  });

  it('holds as declared the confirm a modal designates by a test id, in that modal only', () => {
    const cancelDialog = { kind: 'role' as const, role: 'dialog', name: 'Cancel this order?' };
    const pages: CoveragePage[] = [{ kind: 'page', route: '/orders', targets: [], regions: [{ serialized: cancelDialog, confirm: { kind: 'testId', value: 'confirm-cancel' } }] }];
    const coverage = buildActionCoverage(pages, [
      run(
        's1',
        frame('/orders', [
          button('Yes, cancel it', { container: 'dialog « Cancel this order? »', testId: 'confirm-cancel' }),
          button('Yes, remove it', { container: 'dialog « Remove this product? »', testId: 'confirm-cancel' }),
        ]),
      ),
    ]);
    expect(pageOf(coverage, '/orders')!.actions.map(({ name, declared }) => ({ name, declared }))).toEqual([
      { name: 'Yes, cancel it', declared: true },
      { name: 'Yes, remove it', declared: false },
    ]);
  });

  it('counts as touched the handle a drag grabs, without counting the dragged card outside the inventory', () => {
    const coverage = buildActionCoverage(PAGES, [
      run('s1', frame('/tasks', [button('Déplacer Ship v1', { acted: true })], 'dragTo'), frame('/tasks', [button('Other')], 'dragTo')),
    ]);
    expect(pageOf(coverage, '/tasks')!.actions.find((action) => action.name === 'Déplacer Ship v1')!.touched).toBe(true);
    expect(coverage.untracedGestures).toBe(0);
  });

  it('places each action on the capture of its page, to frame it there', () => {
    const coverage = buildActionCoverage(
      PAGES,
      [run('s1', frame('/tasks', [button('New task', { nodeId: 12, box: { x: 0, y: 0, width: 10, height: 10 } })]), frame('/tasks', [button('Archive', { nodeId: 30 })]))],
      new Map([['/tasks', { scenario: 's1', frame: 0 }]]),
    );
    const actions = pageOf(coverage, '/tasks')!.actions;
    expect(actions.find((action) => action.name === 'New task')).toMatchObject({ onCapture: [12], shot: { scenario: 's1', frame: 0, nodeIds: [12] } });
    expect(actions.find((action) => action.name === 'Archive')!.onCapture).toBeUndefined();
  });
});

describe('the pages to strengthen', () => {
  const page = (route: string, touched: number, total: number) => ({ route, touched, total, percent: Math.round((100 * touched) / total) });

  it('ranks the measurable pages first by rising coverage, then the small ones by untouched actions', () => {
    expect(
      rankToStrengthen([page('/small-2', 0, 2), page('/half', 5, 10), page('/tenth', 1, 10), page('/small-4', 1, 4)]),
    ).toEqual(['/tenth', '/half', '/small-4', '/small-2']);
  });

  it('breaks a tie between two pages at the same percentage by the number of untouched actions', () => {
    expect(rankToStrengthen([page('/a', 5, 10), page('/b', 10, 20)])).toEqual(['/b', '/a']);
  });

  it('leaves out a fully covered page', () => {
    expect(rankToStrengthen([page('/done', 6, 6), page('/open', 5, 6)])).toEqual(['/open']);
  });
});

describe('the declarations an action of a page is held declared by', () => {
  const PRODUCTS_AND_ADMIN: CoveragePage[] = [
    { kind: 'page', route: '/products', targets: [{ key: 'category', serialized: { kind: 'role', role: 'combobox', name: 'Category' } }], regions: [] },
    { kind: 'page', route: '/admin', targets: [], regions: [] },
    { kind: 'page', route: '/', targets: [{ key: 'search', serialized: { kind: 'role', role: 'searchbox', name: 'Search' } }], regions: [] },
    { kind: 'page', route: '/orders', targets: [{ key: 'backToOrders', serialized: { kind: 'role', role: 'link', name: 'All orders' } }], regions: [] },
    { kind: 'page', route: '/orders/:orderId', targets: [], regions: [] },
    { kind: 'page', route: '/cart', targets: [{ key: 'cartLink', serialized: { kind: 'role', role: 'link', name: 'Cart' } }], regions: [] },
    { kind: 'layout', targets: [], regions: [] },
  ];
  const category = (structure: string, extra: Partial<Element> = {}): Element => ({ role: 'combobox', name: 'Category', structure, ...extra });
  const declarationOn = (coverage: ReturnType<typeof buildActionCoverage>, route: string, name: string) => {
    const action = pageOf(coverage, route)!.actions.find((candidate) => candidate.name === name)!;
    return { declared: action.declared, declaredAs: action.declaredAs };
  };

  it('are those of its page, not those of another page showing an action of the same role and name', () => {
    const coverage = buildActionCoverage(PRODUCTS_AND_ADMIN, [run('s1', frame('/products', [category('main>select')])), run('s2', frame('/admin', [category('form>select')]))]);
    expect(declarationOn(coverage, '/products', 'Category')).toEqual({ declared: true, declaredAs: { route: '/products', key: 'category' } });
    expect(declarationOn(coverage, '/admin', 'Category')).toEqual({ declared: false, declaredAs: undefined });
  });

  it('include those of its parent page, whose screen a child page shows, but not those of the home page', () => {
    const coverage = buildActionCoverage(PRODUCTS_AND_ADMIN, [
      run('s1', frame('/orders/O-1001', [{ role: 'link', name: 'All orders', structure: 'aside>a' }, { role: 'searchbox', name: 'Search', structure: 'header>input' }])),
    ]);
    expect(declarationOn(coverage, '/orders/:orderId', 'All orders')).toEqual({ declared: true, declaredAs: { route: '/orders', key: 'backToOrders' } });
    expect(declarationOn(coverage, '/orders/:orderId', 'Search').declared).toBe(false);
  });

  it('hold an action of the layout by the declaration of a page it was seen on', () => {
    const cart = { role: 'link', name: 'Cart', structure: 'nav>a', scopes: IN_HEADER };
    const coverage = buildActionCoverage(PRODUCTS_AND_ADMIN, [run('s1', frame('/cart', [cart])), run('s2', frame('/admin', [cart]))]);
    expect(declarationOn(coverage, LAYOUT_ROUTE, 'Cart')).toEqual({ declared: true, declaredAs: { route: '/cart', key: 'cartLink' } });
  });

  it('hold the tabs of a declared bar and the entries of a declared menu declared, an entry of a menu the layout declares being the layout’s', () => {
    const CHROME: CoveragePage[] = [
      { kind: 'page', route: '/cart', targets: [], regions: [] },
      {
        kind: 'layout',
        targets: [],
        regions: [
          { key: 'tabs', serialized: { kind: 'css', value: 'header nav' }, choiceRole: 'link' },
          { key: 'accountMenu', kind: 'MENU', serialized: { kind: 'testId', value: 'signed-in-as' }, choiceRole: 'menuitem' },
        ],
      },
    ];
    const coverage = buildActionCoverage(CHROME, [
      run(
        's1',
        frame('/cart', [
          { role: 'link', name: 'Orders', structure: 'header>nav>a#0', inside: ['header nav'], scopes: IN_HEADER },
          { role: 'menuitem', name: 'Catalog management', container: 'menu « Your account »', structure: 'div>ul>li#0', inside: ['[data-testid="signed-in-as"]'], scopes: {} },
          { role: 'link', name: 'Find something you like', structure: 'main>a#0', inside: [] },
        ]),
      ),
    ]);
    expect(declarationOn(coverage, LAYOUT_ROUTE, 'Orders')).toEqual({ declared: true, declaredAs: undefined });
    expect(declarationOn(coverage, LAYOUT_ROUTE, 'Catalog management')).toEqual({ declared: true, declaredAs: undefined });
    expect(declarationOn(coverage, '/cart', 'Find something you like').declared).toBe(false);
  });

  it('hold an action of a row declared by CSS declared though no gesture went through it, only inside its rows and on its page', () => {
    const ROWS: CoveragePage[] = [
      {
        kind: 'page',
        route: '/rows',
        targets: [{ key: 'rows.count', serialized: { kind: 'css', value: '.count', within: { kind: 'css', value: 'li.row' } } }],
        regions: [{ key: 'rows', serialized: { kind: 'css', value: 'li.row' } }],
      },
      { kind: 'page', route: '/stock', targets: [], regions: [] },
      { kind: 'layout', targets: [], regions: [] },
    ];
    const count = { role: 'button', name: 'Stock unknown', structure: 'li>button#0', inside: ['li.row'], selectedBy: ['.count'] };
    const outsideTheRows = { role: 'button', name: 'Stock outside', structure: 'aside>button#0', inside: [], selectedBy: ['.count'] };
    const onAnotherPage = { role: 'button', name: 'Stock elsewhere', structure: 'main>li>button#0', inside: ['li.row'], selectedBy: ['.count'] };
    const coverage = buildActionCoverage(ROWS, [run('s1', frame('/rows', [count, outsideTheRows]), frame('/stock', [onAnotherPage]))]);
    expect(declarationOn(coverage, '/rows', 'Stock unknown')).toEqual({ declared: true, declaredAs: { route: '/rows', key: 'rows.count' } });
    expect(declarationOn(coverage, '/rows', 'Stock outside').declared).toBe(false);
    expect(declarationOn(coverage, '/stock', 'Stock elsewhere').declared).toBe(false);
  });

  it('give way to the declaration a gesture went through, whatever page declares it', () => {
    const touched = { ...frame('/admin', [category('form>select', { acted: true })], 'select'), gesture: { verb: 'select', target: {}, targetLocator: { kind: 'role', role: 'combobox', name: 'Category' } } };
    const coverage = buildActionCoverage(PRODUCTS_AND_ADMIN, [run('s1', touched)]);
    expect(declarationOn(coverage, '/admin', 'Category')).toEqual({ declared: true, declaredAs: { route: '/products', key: 'category' } });
  });
});

describe('the action a precise declaration designates', () => {
  const ORDERS: CoveragePage[] = [
    {
      kind: 'page',
      route: '/orders',
      targets: [
        { key: 'orders.cancel', serialized: { kind: 'testId', value: 'cancel-order', within: { kind: 'css', value: 'article.order' } } },
        { key: 'orders.follow', serialized: { kind: 'testId', value: 'follow-order', within: { kind: 'css', value: 'article.order' } } },
      ],
      regions: [{ key: 'orders', serialized: { kind: 'css', value: 'article.order' }, kind: 'LIST' }],
    },
    { kind: 'layout', targets: [], regions: [] },
  ];
  const command = (name: string, testId: string, extra: Partial<Element> = {}): Element => ({
    role: 'button',
    name,
    testId,
    structure: 'article>div>button#0',
    rows: [1],
    inside: ['article.order'],
    ...extra,
  });
  const actionsOn = (coverage: ReturnType<typeof buildActionCoverage>, route: string) =>
    pageOf(coverage, route)!.actions.map(({ name, copies, declared, declaredAs, touched }) => ({ name, copies, declared, declaredAs, touched }));

  it('is one action per declaration, though two declarations find buttons at the same place of a row', () => {
    const coverage = buildActionCoverage(ORDERS, [run('s1', frame('/orders', [command('Cancel', 'cancel-order', { acted: true }), command('Follow', 'follow-order'), command('Cancel', 'cancel-order')], 'click'))]);

    expect(actionsOn(coverage, '/orders')).toEqual([
      { name: 'Follow', copies: 1, declared: true, declaredAs: { route: '/orders', key: 'orders.follow' }, touched: false },
      { name: 'Cancel', copies: 2, declared: true, declaredAs: { route: '/orders', key: 'orders.cancel' }, touched: true },
    ]);
  });

  it('is one action whatever name it shows from screen to screen, named by the first of its names in order', () => {
    const ACCOUNT: CoveragePage[] = [{ kind: 'page', route: '/account', targets: [{ key: 'account', serialized: { kind: 'testId', value: 'signed-in-as' } }], regions: [] }];
    const signedInAs = (name: string): Element => ({ role: 'button', name, testId: 'signed-in-as', structure: 'main>button#0' });
    const coverage = buildActionCoverage(ACCOUNT, [run('s2', frame('/account', [signedInAs('zoe@example.com')])), run('s1', frame('/account', [signedInAs('adam@example.com')]))]);

    expect(actionsOn(coverage, '/account')).toEqual([{ name: 'adam@example.com', copies: 1, declared: true, declaredAs: { route: '/account', key: 'account' }, touched: false }]);
  });

  // Designating several elements of a screen outside the rows of a list, it does not say which command each one is.
  it('leaves to their place the elements a declaration finds several of on one screen, outside the copies of a row', () => {
    const TOOLBAR: CoveragePage[] = [{ kind: 'page', route: '/editor', targets: [{ key: 'tools', serialized: { kind: 'css', value: '.toolbar button' } }], regions: [] }];
    const tool = (name: string, rank: number): Element => ({ role: 'button', name, structure: `div>button#${rank}`, selectedBy: ['.toolbar button'] });
    const coverage = buildActionCoverage(TOOLBAR, [run('s1', frame('/editor', [tool('Bold', 0), tool('Italic', 1), tool('Underline', 2)]))]);

    expect(actionsOn(coverage, '/editor').map(({ name, declared }) => ({ name, declared }))).toEqual([
      { name: 'Bold', declared: true },
      { name: 'Italic', declared: true },
      { name: 'Underline', declared: true },
    ]);
  });

  it('leaves to their place the elements a part of a label finds', () => {
    const GIFTS: CoveragePage[] = [{ kind: 'page', route: '/cart', targets: [{ key: 'giftWrap', serialized: { kind: 'label', value: 'Gift wrapping' } }], regions: [] }];
    const wrapping = (price: string, rank: number): Element => ({ role: 'checkbox', name: `Gift wrapping ${price} per parcel`, structure: `form>label>input#${rank}` });
    const coverage = buildActionCoverage(GIFTS, [run('s1', frame('/cart', [wrapping('€4.00', 0)])), run('s2', frame('/cart', [wrapping('€5.00', 1)]))]);

    expect(actionsOn(coverage, '/cart').map(({ name, declared }) => ({ name, declared }))).toEqual([
      { name: 'Gift wrapping €4.00 per parcel', declared: true },
      { name: 'Gift wrapping €5.00 per parcel', declared: true },
    ]);
  });

  it('gathers the elements a whole label finds', () => {
    const CODES: CoveragePage[] = [{ kind: 'page', route: '/checkout', targets: [{ key: 'code', serialized: { kind: 'label', value: 'Code', exact: true } }], regions: [] }];
    const code = (structure: string): Element => ({ role: 'textbox', name: 'Code', structure });
    const coverage = buildActionCoverage(CODES, [run('s1', frame('/checkout', [code('form>input#0')])), run('s2', frame('/checkout', [code('aside>form>input#0')]))]);

    expect(actionsOn(coverage, '/checkout').map(({ name, copies, declaredAs }) => ({ name, copies, declaredAs }))).toEqual([{ name: 'Code', copies: 1, declaredAs: { route: '/checkout', key: 'code' } }]);
  });

  // A region is read, not acted on: finding a button, it does not make the button its own.
  it('leaves to their place the elements a region the page reads designates', () => {
    const READ: CoveragePage[] = [{ kind: 'page', route: '/account', targets: [], regions: [{ key: 'identity', serialized: { kind: 'testId', value: 'signed-in-as' }, kind: 'ELEMENT' }] }];
    const signedInAs = (name: string, rank: number): Element => ({ role: 'button', name, testId: 'signed-in-as', structure: `main>button#${rank}` });
    const coverage = buildActionCoverage(READ, [run('s1', frame('/account', [signedInAs('adam@example.com', 0)])), run('s2', frame('/account', [signedInAs('zoe@example.com', 1)]))]);

    expect(actionsOn(coverage, '/account').map(({ name, declared }) => ({ name, declared }))).toEqual([
      { name: 'adam@example.com', declared: true },
      { name: 'zoe@example.com', declared: true },
    ]);
  });

  // Judged on every screen, the declaration gives an element one identity whatever a screen shows beside it.
  it('leaves to their place, on every screen, the elements of a declaration that finds several on one screen', () => {
    const SAVE: CoveragePage[] = [{ kind: 'page', route: '/tasks', targets: [{ key: 'save', serialized: { kind: 'role', role: 'button', name: 'Save' } }], regions: [] }];
    const form = (extra: Partial<Element> = {}): Element => ({ role: 'button', name: 'Save', structure: 'form>button#0', ...extra });
    const inTheDialog: Element = { role: 'button', name: 'Save', container: 'dialog « Rename »', structure: 'div>button#0' };
    const coverage = buildActionCoverage(SAVE, [
      run('s1', frame('/tasks', [form({ disabled: true })])),
      run('s2', frame('/tasks', [form({ acted: true }), inTheDialog], 'click')),
    ]);

    expect(actionsOn(coverage, '/tasks').map(({ name, touched }) => ({ name, touched }))).toEqual([
      { name: 'Save', touched: false },
      { name: 'Save', touched: true },
    ]);
    expect(coverage.neverEnabled).toEqual([]);
  });

  it('is named by the declaration a gesture went through, before the one that gave it its identity', () => {
    const TWICE: CoveragePage[] = [
      {
        kind: 'page',
        route: '/tasks',
        targets: [
          { key: 'byId', serialized: { kind: 'testId', value: 'save' } },
          { key: 'byName', serialized: { kind: 'role', role: 'button', name: 'Save' } },
        ],
        regions: [],
      },
    ];
    const clicked = { ...frame('/tasks', [{ role: 'button', name: 'Save', testId: 'save', structure: 'form>button#0', acted: true }], 'click'), gesture: { verb: 'click', target: {}, targetLocator: { kind: 'role', role: 'button', name: 'Save' } } };
    const coverage = buildActionCoverage(TWICE, [run('s1', clicked)]);

    expect(actionsOn(coverage, '/tasks').map(({ declaredAs }) => declaredAs)).toEqual([{ route: '/tasks', key: 'byName' }]);
  });

  it('takes the declaration looked up in a container before the one of the page, and a parent page after its own', () => {
    const NESTED: CoveragePage[] = [
      { kind: 'page', route: '/orders', targets: [{ key: 'pay', serialized: { kind: 'testId', value: 'pay' } }], regions: [] },
      {
        kind: 'page',
        route: '/orders/:id',
        targets: [
          { key: 'payAnywhere', serialized: { kind: 'testId', value: 'pay' } },
          { key: 'lines.pay', serialized: { kind: 'testId', value: 'pay', within: { kind: 'css', value: 'li.line' } } },
        ],
        regions: [],
      },
    ];
    const pay: Element = { role: 'button', name: 'Pay', testId: 'pay', structure: 'li>button#0', inside: ['li.line'] };
    const coverage = buildActionCoverage(NESTED, [run('s1', frame('/orders/O-1', [pay]))]);

    expect(actionsOn(coverage, '/orders/:id').map(({ declaredAs }) => declaredAs)).toEqual([{ route: '/orders/:id', key: 'lines.pay' }]);
  });

  it('takes the declaration of its own page before the one of the layout', () => {
    const BOTH: CoveragePage[] = [
      { kind: 'page', route: '/cart', targets: [{ key: 'checkout', serialized: { kind: 'testId', value: 'checkout' } }], regions: [] },
      { kind: 'layout', targets: [{ key: 'checkout', serialized: { kind: 'testId', value: 'checkout' } }], regions: [] },
    ];
    const coverage = buildActionCoverage(BOTH, [run('s1', frame('/cart', [{ role: 'button', name: 'Checkout', testId: 'checkout', structure: 'main>button#0' }]))]);

    expect(actionsOn(coverage, '/cart').map(({ declaredAs }) => declaredAs)).toEqual([{ route: '/cart', key: 'checkout' }]);
  });
});

describe('the actions reported never enabled', () => {
  const disabled = { disabled: true as const };
  const reported = (pages: CoveragePage[], elements: Element[]) => buildActionCoverage(pages, [run('s1', frame('/settings', elements))]).neverEnabled.map((action) => action.name);
  const onSettings = (targets: CoveragePage['targets'], regions: CoveragePage['regions'] = []): CoveragePage[] => [{ kind: 'page', route: '/settings', targets, regions }];

  it('are the actions a precise declaration designates: a test id, a role and its whole name, a whole label, a CSS target', () => {
    const pages = onSettings([
      { serialized: { kind: 'testId', value: 'send' } },
      { serialized: { kind: 'role', role: 'button', name: 'Publish' } },
      { serialized: { kind: 'label', value: 'Code', exact: true } },
      { serialized: { kind: 'css', value: 'button.reset' } },
    ]);
    const elements = [
      button('Send', { ...disabled, testId: 'send' }),
      button('Publish', disabled),
      { role: 'textbox', name: 'Code', ...disabled },
      button('Reset', { ...disabled, selectedBy: ['button.reset'] }),
    ];

    expect(reported(pages, elements)).toEqual(['Send', 'Publish', 'Code', 'Reset']);
  });

  // A broad declaration may find another element than the one it means: a part of Code finds Promo code.
  it('are none a broad declaration alone designates: a part of a label, a part of a name, a role without a name, a text', () => {
    const pages = onSettings([
      { serialized: { kind: 'label', value: 'Code' } },
      { serialized: { kind: 'role', role: 'button', name: 'Pub', exact: false } },
      { serialized: { kind: 'role', role: 'link' } },
      { serialized: { kind: 'text', value: 'Export' } },
    ]);
    const elements = [{ role: 'textbox', name: 'Promo code', ...disabled }, button('Publish', disabled), { role: 'link', name: 'Help', ...disabled }, button('Export', disabled)];

    expect(reported(pages, elements)).toEqual([]);
  });

  it('are the choices of a declared group whose container the browser confirmed', () => {
    const pages = onSettings(
      [],
      [
        { key: 'region', serialized: { kind: 'role', role: 'radiogroup', name: 'Region' }, choiceRole: 'radio', kind: 'RADIOGROUP' },
        { key: 'views', serialized: { kind: 'css', value: 'nav.views' }, choiceRole: 'tab', kind: 'TABS' },
      ],
    );
    const elements = [
      { role: 'radio', name: 'North', container: 'radiogroup « Region »', ...disabled },
      { role: 'tab', name: 'Map', inside: ['nav.views'], ...disabled },
    ];

    expect(reported(pages, elements)).toEqual(['North', 'Map']);
  });

  it('are no choice of a group whose container the run did not look for', () => {
    const pages = onSettings([], [{ key: 'views', serialized: { kind: 'css', value: 'nav.views' }, choiceRole: 'tab', kind: 'TABS' }]);

    expect(reported(pages, [{ role: 'tab', name: 'Map', ...disabled }])).toEqual([]);
  });
});

describe('the designation of an action by a declaration', () => {
  const action = { role: 'button', names: new Set(['Edit Ship v1']), testIds: new Set(['edit']) };

  it('recognises a locator by role, exact or partial', () => {
    expect(declaresAction({ kind: 'role', role: 'button', name: 'Edit Ship v1' }, action)).toBe(true);
    expect(declaresAction({ kind: 'role', role: 'button', name: 'Edit', exact: false }, action)).toBe(true);
    expect(declaresAction({ kind: 'role', role: 'button', name: 'Edit' }, action)).toBe(false);
    expect(declaresAction({ kind: 'role', role: 'link' }, action)).toBe(false);
  });

  it('recognises a test id, a label, a text', () => {
    expect(declaresAction({ kind: 'testId', value: 'edit' }, action)).toBe(true);
    expect(declaresAction({ kind: 'label', value: 'Edit Ship v1' }, action)).toBe(true);
    expect(declaresAction({ kind: 'text', value: 'Ship' }, action)).toBe(true);
  });

  // As the gestures find them: a part of a label by default, the whole of it when exact, a part whatever its case.
  it('recognises a label by a part of it, or whole when exact', () => {
    expect(declaresAction({ kind: 'label', value: 'Edit' }, action)).toBe(true);
    expect(declaresAction({ kind: 'label', value: 'edit ship' }, action)).toBe(true);
    expect(declaresAction({ kind: 'label', value: 'Edit Ship v1', exact: true }, action)).toBe(true);
    expect(declaresAction({ kind: 'label', value: 'Edit', exact: true }, action)).toBe(false);
  });

  it('recognises a part of a name or a text whatever its case', () => {
    expect(declaresAction({ kind: 'role', role: 'button', name: 'edit ship', exact: false }, action)).toBe(true);
    expect(declaresAction({ kind: 'text', value: 'ship' }, action)).toBe(true);
    expect(declaresAction({ kind: 'role', role: 'button', name: 'edit ship v1' }, action)).toBe(false);
  });

  it('recognises a locator searched in a named container only for the action acting in it', () => {
    const within = { kind: 'role' as const, role: 'dialog', name: 'Edit task' };
    expect(declaresAction({ kind: 'role', role: 'button', name: 'Edit Ship v1', within }, { ...action, container: 'dialog « Edit task »' })).toBe(true);
    expect(declaresAction({ kind: 'role', role: 'button', name: 'Edit Ship v1', within }, action)).toBe(false);
  });

  it('takes a locator searched in a CSS container only for an action the browser saw inside it, when it says so', () => {
    const inOrderRows = { kind: 'role' as const, role: 'button', name: 'Cancel', within: { kind: 'css' as const, value: 'li.order' } };
    const cancel = { role: 'button', names: new Set(['Cancel']), testIds: new Set<string>() };
    expect(declaresAction(inOrderRows, { ...cancel, inside: new Set(['li.order']) })).toBe(true);
    expect(declaresAction(inOrderRows, { ...cancel, inside: new Set(['[data-testid="filters"]']) })).toBe(false);
    expect(declaresAction(inOrderRows, cancel)).toBe(true);
  });

  it('takes the confirm of a dialog found by its test id only for the button the browser saw inside that dialog', () => {
    const confirm = { kind: 'testId' as const, value: 'confirm', within: { kind: 'testId' as const, value: 'cancel-dialog' } };
    const ofTheDialog = { role: 'button', names: new Set(['Yes']), testIds: new Set(['confirm']), inside: new Set(['[data-testid="cancel-dialog"]']) };
    expect(declaresAction(confirm, ofTheDialog)).toBe(true);
    expect(declaresAction(confirm, { ...ofTheDialog, inside: new Set<string>() })).toBe(false);
  });

  it('takes a choice of a bar, which names no element, only for one the browser saw inside the bar, never without that reading', () => {
    const tabOfTheNavigation = { kind: 'role' as const, role: 'link', within: { kind: 'css' as const, value: 'header nav' } };
    const orders = { role: 'link', names: new Set(['Orders']), testIds: new Set<string>() };
    expect(declaresAction(tabOfTheNavigation, { ...orders, inside: new Set(['header nav']) })).toBe(true);
    expect(declaresAction(tabOfTheNavigation, { ...orders, inside: new Set<string>() })).toBe(false);
    expect(declaresAction(tabOfTheNavigation, orders)).toBe(false);
    expect(declaresAction(tabOfTheNavigation, { ...orders, role: 'button', inside: new Set(['header nav']) })).toBe(false);
  });

  it('takes a choice of a bar found by its role and name only in that bar, and never in a bar its role alone finds', () => {
    const tabOfViews = { kind: 'role' as const, role: 'tab', within: { kind: 'role' as const, role: 'tablist', name: 'Views' } };
    const tabOfAnyBar = { kind: 'role' as const, role: 'tab', within: { kind: 'role' as const, role: 'tablist' } };
    const map = { role: 'tab', names: new Set(['Map']), testIds: new Set<string>() };
    expect(declaresAction(tabOfViews, { ...map, container: 'tablist « Views »' })).toBe(true);
    expect(declaresAction(tabOfViews, { ...map, container: 'tablist « Filters »' })).toBe(false);
    expect(declaresAction(tabOfAnyBar, { ...map, container: 'tablist « Views »', inside: new Set<string>() })).toBe(false);
  });

  it('takes a CSS selector only for an element the browser saw it select', () => {
    expect(declaresAction({ kind: 'css', value: 'button.edit' }, { ...action, selectedBy: new Set(['button.edit']) })).toBe(true);
    expect(declaresAction({ kind: 'css', value: 'button.edit' }, { ...action, selectedBy: new Set<string>() })).toBe(false);
    expect(declaresAction({ kind: 'css', value: 'button.edit' }, action)).toBe(false);
  });
});

describe('the coverage of an action declared as a button component among the elements of a page', () => {
  it('holds the action for declared, by the element', () => {
    const pages: CoveragePage[] = readPages(`const TasksPage = UI.page({ route: '/tasks', access: 'public', elements: { add: UI.components.button('New task') } });`);
    const coverage = buildActionCoverage(pages, [run('s1', frame('/tasks', [button('New task', { acted: true })], 'click'))]);

    expect(pageOf(coverage, '/tasks')!.actions.map((action) => [action.name, action.declared, action.declaredAs])).toEqual([['New task', true, { route: '/tasks', key: 'add' }]]);
  });
});

describe('the coverage of the radios of a radio group a page declares', () => {
  const productPage = (group: string) => readPages(`const ProductPage = UI.page({ route: '/products/:sku', access: 'public', elements: { rating: ${group} } });`) as CoveragePage[];
  const star = (name: string, rank: number, extra: Partial<Element> = {}): Element => ({
    role: 'radio',
    name,
    container: 'radiogroup « Your rating »',
    structure: `form>fieldset>label>input#${rank}`,
    choiceOf: 'radiogroup:stars',
    inside: [],
    ...extra,
  });
  const stars = (acted?: number) => [star('1 star', 0), star('2 stars', 1), star('3 stars', 2)].map((radio, rank) => (rank === acted ? { ...radio, acted: true as const } : radio));

  it('counts the radios as one action of the group, declared and touched by the radio checked', () => {
    const coverage = buildActionCoverage(productPage("UI.components.radioGroup('Your rating')"), [run('s1', frame('/products/lamp', stars(1), 'check'))]);

    expect(pageOf(coverage, '/products/:sku')!.actions.map((action) => [action.role, action.copies, action.declared, action.touched])).toEqual([['radio', 3, true, true]]);
  });

  it('holds radios undeclared when the page declares a group of another name', () => {
    const coverage = buildActionCoverage(productPage("UI.components.radioGroup('Delivery')"), [run('s1', frame('/products/lamp', stars()))]);

    expect(pageOf(coverage, '/products/:sku')!.actions.map((action) => action.declared)).toEqual([false]);
  });

  it('holds radios declared inside a group found by a test id, as the browser saw them stand in it', () => {
    const inside = stars().map((radio) => ({ ...radio, container: undefined, inside: ['[data-testid="rating"]'] }));
    const coverage = buildActionCoverage(productPage("UI.components.radioGroup(UI.by.testId('rating'))"), [run('s1', frame('/products/lamp', inside))]);

    expect(pageOf(coverage, '/products/:sku')!.actions.map((action) => action.declared)).toEqual([true]);
  });
});

describe('the declared actions no screen showed', () => {
  const exportButton = { key: 'export', kind: 'BUTTON', serialized: { kind: 'role' as const, role: 'button', name: 'Export' } };
  const onTasks = (regions: CoveragePage['regions'], targets: CoveragePage['targets'] = []): CoveragePage[] => [{ kind: 'page', route: '/tasks', targets, regions }, PAGES[2]!];
  const neverShown = (pages: CoveragePage[], ...frames: Parameters<typeof run>[1][]) => buildActionCoverage(pages, [run('s1', ...frames)]).neverShown;

  it('are the button, the link or the field a page declares by its name or its label, on none of its measured screens', () => {
    const pages = onTasks([exportButton, { key: 'terms', kind: 'LINK', serialized: { kind: 'role', role: 'link', name: 'Terms' } }, { key: 'code', kind: 'TEXTBOX', serialized: { kind: 'label', value: 'Code' } }]);
    expect(neverShown(pages, frame('/tasks', [button('New task')]))).toEqual([
      { route: '/tasks', key: 'export' },
      { route: '/tasks', key: 'terms' },
      { route: '/tasks', key: 'code' },
    ]);
  });

  it('are not a box, which a page may hide behind its label where the inventory does not list it', () => {
    const pages = onTasks([{ key: 'remember', kind: 'CHECKBOX', serialized: { kind: 'label', value: 'Remember me' } }]);
    expect(neverShown(pages, frame('/tasks', [button('New task')]))).toEqual([]);
  });

  it('are not those of a page seen only at an address under it that no page declares', () => {
    expect(neverShown(onTasks([exportButton]), frame('/tasks/42/history', [button('Back')]))).toEqual([]);
  });

  it('are not those whose name is too long for the inventory to keep whole', () => {
    const name = 'Export every task of the workspace with its history, its comments and its attachments';
    const pages = onTasks([{ key: 'export', kind: 'BUTTON', serialized: { kind: 'role', role: 'button', name } }]);
    expect(neverShown(pages, frame('/tasks', [button('New task')]))).toEqual([]);
  });

  it('are not those of a page one screen of which told that its inventory was cut, however many elements it kept', () => {
    const cut = { ...frame('/tasks', [button('New task')]), screen: { scopeRoots: [], cut: true as const } };
    const whole = Array.from({ length: 400 }, (_, index) => button(`Row ${index}`));

    expect(neverShown(onTasks([exportButton]), cut)).toEqual([]);
    expect(neverShown(onTasks([exportButton]), frame('/tasks', whole))).toEqual([{ route: '/tasks', key: 'export' }]);
  });

  it('are not those of a page one screen of which showed actions in a shadow root, where the inventory does not look', () => {
    const withAComponent = { ...frame('/tasks', [button('New task')]), screen: { scopeRoots: [], inShadow: 2 } };

    expect(neverShown(onTasks([exportButton]), withAComponent)).toEqual([]);
  });

  it('are not those a screen showed, enabled or disabled, touched or not, in the scope of the page or outside it', () => {
    expect(neverShown(onTasks([exportButton]), frame('/tasks', [button('Export')]))).toEqual([]);
    expect(neverShown(onTasks([exportButton]), frame('/tasks', [button('Export', { disabled: true })]))).toEqual([]);
    expect(neverShown(onTasks([exportButton]), frame('/tasks', [button('Export', { scopes: IN_HEADER })]))).toEqual([]);
  });

  it('are not those of a page no measured screen showed: never opened, or opened without an inventory', () => {
    expect(neverShown(onTasks([exportButton]), frame('/settings', [button('Reset')]))).toEqual([]);
    expect(buildActionCoverage(onTasks([exportButton]), [{ key: 's1', frames: [{ url: `${APP}/tasks` }] }]).neverShown).toEqual([]);
  });

  it('are not a group of choices, a dialog, an element only read, nor a locator without a kind', () => {
    const pages = onTasks(
      [
        { key: 'tabs', kind: 'TABS', serialized: { kind: 'role', role: 'tablist', name: 'Views' }, choiceRole: 'tab' },
        { key: 'plan', kind: 'RADIOGROUP', serialized: { kind: 'role', role: 'radiogroup', name: 'Plan' }, choiceRole: 'radio' },
        { key: 'edit', kind: 'DIALOG', serialized: { kind: 'role', role: 'dialog', name: 'Edit task' }, confirm: { kind: 'role', role: 'button', name: 'Save' } },
        { key: 'total', kind: 'ELEMENT', serialized: { kind: 'testId', value: 'total' } },
      ],
      [{ key: 'dropZone', serialized: { kind: 'role', role: 'button', name: 'Drop here' } }],
    );
    expect(neverShown(pages, frame('/tasks', [button('New task')]))).toEqual([]);
  });

  it('are not a button a test id or a selector declares, which may be an element the inventory does not list', () => {
    const pages = onTasks([
      { key: 'export', kind: 'BUTTON', serialized: { kind: 'testId', value: 'export' } },
      { key: 'print', kind: 'BUTTON', serialized: { kind: 'css', value: '.print' } },
    ]);
    expect(neverShown(pages, frame('/tasks', [button('New task')]))).toEqual([]);
  });

  it('take for a page of a parent route the screens of the pages under it, and for the layout every screen, a screen no page declares included', () => {
    const pages: CoveragePage[] = [
      { kind: 'page', route: '/tasks', targets: [], regions: [exportButton] },
      { kind: 'page', route: '/tasks/:taskId', targets: [], regions: [] },
      { kind: 'layout', targets: [], regions: [{ key: 'receipt', kind: 'BUTTON', serialized: { kind: 'role', role: 'button', name: 'Print the receipt' } }] },
    ];
    expect(neverShown(pages, frame('/tasks', [button('New task')]), frame('/tasks/42', [button('Export')]), frame('/thanks', [button('Print the receipt', { scopes: IN_HEADER })]))).toEqual([]);
    expect(neverShown(pages, frame('/tasks/42', [button('New task')]))).toEqual([{ route: LAYOUT_ROUTE, key: 'receipt' }]);
  });
});

describe('the scopes no screen of their page held', () => {
  const told = (path: string, scopeRoots: string[]) => ({ ...frame(path, [button('Go')]), screen: { scopeRoots } });
  const board: CoveragePage = { kind: 'page', route: '/tasks', scope: { roots: ['.board'] }, targets: [], regions: [] };
  const framed: CoveragePage = { kind: 'layout', scope: { roots: ['header', 'footer'] }, targets: [], regions: [] };
  const notFound = (pages: CoveragePage[], ...frames: Parameters<typeof run>[1][]) => coverageOfScopedPages(pages, seenInScopes([run('s1', ...frames)])).scopesNotFound;

  it('are the root of a page that none of its screens held', () => {
    expect(notFound([board], told('/tasks', ['header']), told('/tasks', []))).toEqual([{ route: '/tasks', roots: ['.board'] }]);
  });

  it('are not the root one screen of the page held, though another did not, a page still loading', () => {
    expect(notFound([board], told('/tasks', []), told('/tasks', ['.board']))).toEqual([]);
  });

  it('are not the root of a page shown under it held, where the page shows around its tab', () => {
    const tab: CoveragePage = { kind: 'page', route: '/tasks/:taskId', scope: { roots: ['.task'] }, targets: [], regions: [] };

    expect(notFound([board, tab], told('/tasks', []), told('/tasks/42', ['.board', '.task']))).toEqual([]);
  });

  it('say nothing of a page no screen of its own was measured for, nor of one whose screens told nothing of their roots', () => {
    expect(notFound([board], told('/settings', []))).toEqual([]);
    expect(notFound([board], frame('/tasks', [button('Go')]))).toEqual([]);
  });

  it('are each root of the layout no screen held, a screen no page declares included', () => {
    expect(notFound([board, framed], told('/tasks', ['.board', 'header']), told('/thanks', ['header']))).toEqual([{ route: LAYOUT_ROUTE, roots: ['footer'] }]);
    expect(notFound([board, framed], told('/tasks', ['.board', 'header']), told('/thanks', ['footer']))).toEqual([]);
  });

  it('say nothing of a page shown on the whole screen', () => {
    const whole: CoveragePage = { kind: 'page', route: '/tasks', scope: { wholeScreen: true }, targets: [], regions: [] };

    expect(notFound([whole], told('/tasks', []))).toEqual([]);
  });
});

describe('the actions a page shows in shadow roots', () => {
  const inShadow = (...frames: Parameters<typeof run>[1][]) => buildActionCoverage(PAGES, [run('s1', ...frames)]).inShadow;
  const withComponents = (path: string, count: number) => ({ ...frame(path, [button('Go')]), screen: { scopeRoots: [], inShadow: count } });

  it('are counted by page as the most one of its screens showed, the same button seen again being no other', () => {
    expect(inShadow(withComponents('/tasks', 2), withComponents('/tasks', 3), withComponents('/settings', 1), frame('/tasks', [button('Go')]))).toEqual([
      { route: '/settings', count: 1 },
      { route: '/tasks', count: 3 },
    ]);
  });

  it('are none for a front that shows no action in one', () => {
    expect(inShadow(frame('/tasks', [button('Go')]))).toEqual([]);
  });
});
