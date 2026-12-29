// @vitest-environment happy-dom
import { CATALOGS, createTranslator } from '../../../../../../../../src/i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IncompleteScreen } from '../../../../../../../../src/report/pages/run-report/back/explorer/screens/incomplete/IncompleteScreen';
import type { ReportModel } from '../../../../../../../../src/model/judgements/project/model';
import type { PageCommands, ReportAddress } from '../../../../../../../../src/report/shell/navigation/page-link';
import { pageContextOf } from '../../../../../../../../src/report/shell/start/page-context';
import { takeOverScreens } from '../../../../../../../../src/report/shell/start/take-over';

const PLACE = 'order/place.feature:5|Places an order';
const READ = 'order/read.feature:3|Reads an order';
const PING = 'ping.feature:1|Pings';

const step = (line: number, keyword: string, text: string) => ({ line, keyword, text, role: 'context' });

const model = {
  incompleteness: {
    measuredWithRun: true,
    total: 4,
    complete: 1,
    semantic: 1,
    counts: { noUseCase: 0, classicGiven: 2, classicThen: 1, undefinedStep: 0, severalActs: 0, unassertedEffect: 1, uncalledMock: 0, missedOutage: 0, unmockedQuery: 0, earlyEmptiness: 0 },
    scenarios: [
      {
        key: PLACE,
        problems: [
          { kind: 'classicGiven', line: 6, text: 'a cart holds a book' },
          { kind: 'classicGiven', line: 7, text: 'the customer places an order' },
        ],
      },
      { key: READ, problems: [{ kind: 'unassertedEffect', line: 4, detail: 'mailbox' }] },
      {
        key: PING,
        problems: [
          { kind: 'classicThen', line: 3, text: 'the answer is pong' },
          { kind: 'classicGiven', line: 2, text: 'a ping' },
        ],
      },
    ],
  },
  scenarios: [
    {
      key: PLACE,
      label: 'places an order',
      feature: 'features/order/place.feature',
      line: 5,
      domain: 'order',
      gherkin: [step(6, 'Given', 'a cart holds a book'), step(7, 'When', 'the customer places an order')],
    },
    {
      key: READ,
      label: 'reads an order',
      feature: 'features/order/read.feature',
      line: 3,
      domain: 'order',
      gherkin: [step(4, 'When', 'the customer reads an order')],
    },
    {
      key: PING,
      label: 'pings',
      feature: 'features/ping.feature',
      line: 1,
      domain: 'ping',
      gherkin: [step(2, 'Given', 'a ping'), step(3, 'Then', 'the answer is pong')],
    },
  ],
  execution: { summary: {}, byScenario: { [READ]: { silentEffects: [{ system: 'mailbox', samples: [{ to: 'ada@example.com' }] }] } } },
} as unknown as ReportModel;

interface Opened {
  readonly actions: Record<string, ReturnType<typeof vi.fn>>;
  readonly commands: PageCommands;
  readonly recorded: boolean[];
  readonly described: () => ReportAddress;
  readonly apply: (address: ReportAddress) => void;
}

function openIncomplete(given: ReportModel = model, shown = true): Opened {
  const actions = { showProblemExample: vi.fn(), showPayload: vi.fn(), openScenarioBox: vi.fn() };
  const commands: PageCommands = { showPayload: actions.showPayload, showProblemExample: actions.showProblemExample, openScenarioBox: actions.openScenarioBox };
  const recorded: boolean[] = [];
  const describers: (() => ReportAddress)[] = [];
  const appliers: ((address: ReportAddress) => void)[] = [];
  const navigation = {
    describe: (describer: () => ReportAddress) => describers.push(describer),
    onApply: (applier: (address: ReportAddress) => void) => appliers.push(applier),
    record: (push: boolean) => recorded.push(push),
  };
  const context = pageContextOf('en', createTranslator(CATALOGS.en, 'en') as never, actions, undefined, { navigation, commands });
  document.body.innerHTML = `<div id="exploreIncomplete" data-screen="incomplete" data-screen-model${shown ? '' : ' hidden'}></div>`;
  takeOverScreens({ incomplete: IncompleteScreen as never }, document, context, given);
  return {
    actions,
    commands,
    recorded,
    described: () => Object.assign({}, ...describers.map((describe) => describe())),
    apply: (address) => appliers.forEach((applyOne) => applyOne(address)),
  };
}

const element = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const all = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector));
const pressedFilters = () => all('#incFilters .inc-filter[aria-pressed="true"]').map((button) => button.dataset.family ?? `kind ${button.dataset.kind}`);
const rowsShown = () => all('#incRows .inc-row').map((row) => decodeURIComponent(row.dataset.key ?? ''));

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the filters of the incomplete screen in components', () => {
  it('opens on every scenario, the filter of all of them pressed', () => {
    openIncomplete();

    expect(pressedFilters()).toEqual(['']);
    expect(rowsShown().sort()).toEqual([PLACE, PING, READ].sort());
  });

  it('presses the family chosen alone, shows its scenarios only, and records a new entry of the history', () => {
    const page = openIncomplete();

    element('#incFilters .inc-filter[data-family="testGaps"]').click();

    expect(pressedFilters()).toEqual(['testGaps']);
    expect(rowsShown()).toEqual([READ]);
    expect(page.recorded).toEqual([true]);
  });

  it('opens the menu of a family, and closes it on Escape or on a click outside, not on a click inside', () => {
    openIncomplete();
    const opener = element('#incFilters .inc-family-open[data-family="outOfCoverage"]');
    const menu = () => element('#incFilters .inc-family-menu[data-family="outOfCoverage"]');

    opener.click();
    expect([menu().hidden, opener.getAttribute('aria-expanded')]).toEqual([false, 'true']);
    menu().dispatchEvent(new Event('click', { bubbles: true }));
    expect(menu().hidden).toBe(false);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect([menu().hidden, opener.getAttribute('aria-expanded')]).toEqual([true, 'false']);

    opener.click();
    element('#incRows').click();
    expect(menu().hidden).toBe(true);
  });

  it('chooses a kind from the menu: the kind pressed, the menu closed, the rows of that kind only', () => {
    openIncomplete();

    element('#incFilters .inc-family-open[data-family="outOfCoverage"]').click();
    element('#incFilters .inc-filter[data-kind="classicThen"]').click();

    expect(pressedFilters()).toEqual(['outOfCoverage', 'kind classicThen']);
    expect(element('#incFilters .inc-family-menu[data-family="outOfCoverage"]').hidden).toBe(true);
    expect(rowsShown()).toEqual([PING]);
  });

  it('is filtered by the page through the command it lends', () => {
    const page = openIncomplete();

    page.commands.filterIncomplete!('outOfCoverage', 'classicThen');

    expect(rowsShown()).toEqual([PING]);
  });

  it('orders the rows as the reader asks, the rows with the fewest problems first once asked', () => {
    openIncomplete();
    const order = element('#incOrder') as HTMLSelectElement;
    const ordersRows = () => all('section.inc-group[data-domain="order"] .inc-row').map((row) => decodeURIComponent(row.dataset.key ?? ''));
    expect(ordersRows()).toEqual([PLACE, READ]);

    order.value = 'problemsAsc';
    order.dispatchEvent(new Event('change'));

    expect(ordersRows()).toEqual([READ, PLACE]);
  });
});

describe('the address of the incomplete screen', () => {
  it('names the problem chosen while the view is shown, nothing before a choice', () => {
    const page = openIncomplete();
    expect(page.described()).toEqual({});

    element('#incFilters .inc-filter[data-family="testGaps"]').click();

    expect(page.described()).toEqual({ problem: 'testGaps' });
  });

  it('names nothing while the view is hidden', () => {
    const page = openIncomplete(model, false);

    page.commands.filterIncomplete!('testGaps');

    expect(page.described()).toEqual({});
  });

  it('shows again the problem an address names, and every scenario for an address of another view', () => {
    const page = openIncomplete();

    page.apply({ explore: 'incomplete', problem: 'classicThen' });
    expect(rowsShown()).toEqual([PING]);
    page.apply({ explore: 'actions' });
    expect(pressedFilters()).toEqual(['']);
  });
});

describe('the rows of the incomplete screen', () => {
  it('folds a domain: its rows and its button to unfold them all hidden, then shown again', () => {
    openIncomplete();
    const group = () => element('section.inc-group[data-domain="ping"]');

    element('section.inc-group[data-domain="ping"] .inc-group-toggle').click();
    expect([group().querySelector<HTMLElement>('.inc-group-rows')!.hidden, group().querySelector<HTMLElement>('.inc-expand-all')!.hidden]).toEqual([
      true,
      true,
    ]);
    expect(group().querySelector('.inc-group-toggle')!.getAttribute('aria-expanded')).toBe('false');

    element('section.inc-group[data-domain="ping"] .inc-group-toggle').click();
    expect(group().querySelector<HTMLElement>('.inc-group-rows')!.hidden).toBe(false);
  });

  it('shows a scenario written out once expanded, its problems listed again once collapsed', () => {
    openIncomplete();
    const row = () => element(`.inc-row[data-key="${encodeURIComponent(PING)}"]`);

    row().querySelector<HTMLElement>('.inc-gherkin-toggle')!.click();
    expect(Array.from(row().querySelectorAll('.inc-step .inc-text')).map((text) => text.textContent)).toEqual(['a ping', 'the answer is pong']);
    expect(row().querySelector('.inc-problems')).toBeNull();

    row().querySelector<HTMLElement>('.inc-gherkin-toggle')!.click();
    expect(row().querySelectorAll('.inc-problems .inc-problem')).toHaveLength(2);
  });

  it('expands every scenario of a domain at once, and collapses them all once all are expanded', () => {
    openIncomplete();
    const expandedIn = () => all('section.inc-group[data-domain="order"] .inc-gherkin-toggle').map((toggle) => toggle.getAttribute('aria-expanded'));

    element('section.inc-group[data-domain="order"] .inc-expand-all').click();
    expect(expandedIn()).toEqual(['true', 'true']);
    element('section.inc-group[data-domain="order"] .inc-expand-all').click();
    expect(expandedIn()).toEqual(['false', 'false']);
  });

  it('expands every scenario of a domain when only some of them are expanded', () => {
    openIncomplete();
    element(`.inc-row[data-key="${encodeURIComponent(PLACE)}"] .inc-gherkin-toggle`).click();

    element('section.inc-group[data-domain="order"] .inc-expand-all').click();

    expect(all('section.inc-group[data-domain="order"] .inc-gherkin-toggle').map((toggle) => toggle.getAttribute('aria-expanded'))).toEqual(['true', 'true']);
  });

  it('builds the peek of a line only once the reader looks at it, the line of the problem marked', () => {
    openIncomplete();
    const at = () => element(`.inc-row[data-key="${encodeURIComponent(PLACE)}"] .inc-at`);
    expect(document.querySelector('.inc-peek')).toBeNull();

    at().dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));

    expect(Array.from(at().querySelectorAll('.inc-peek li')).map((line) => [line.className, line.querySelector('.inc-peek-n')!.textContent])).toEqual([
      ['inc-peek-on', '6'],
      ['', '7'],
    ]);
  });

  it('drops the peeks built once the list is drawn again', () => {
    openIncomplete();
    element(`.inc-row[data-key="${encodeURIComponent(PLACE)}"] .inc-at`).dispatchEvent(new FocusEvent('focusin', { bubbles: true }));

    element('section.inc-group[data-domain="ping"] .inc-group-toggle').click();

    expect(document.querySelector('.inc-peek')).toBeNull();
  });

  it('opens the payloads of an effect left unchecked, the Box of a scenario, through the page', () => {
    const page = openIncomplete();

    element(`.inc-row[data-key="${encodeURIComponent(READ)}"] .inc-text[data-pl]`).click();
    element(`.inc-row[data-key="${encodeURIComponent(PING)}"] .inc-box`).click();

    expect(page.actions.showPayload!).toHaveBeenCalledWith([{ system: 'mailbox', samples: [{ to: 'ada@example.com' }] }]);
    expect(page.actions.openScenarioBox!).toHaveBeenCalledWith(PING);
  });

  it('opens the example of a kind from its chip, offering to filter on it unless it is the kind chosen', () => {
    const page = openIncomplete();
    const chip = () => element(`.inc-row[data-key="${encodeURIComponent(PING)}"] .inc-kind[data-kind="classicThen"]`);

    chip().click();
    const [kind, filter] = page.actions.showProblemExample!.mock.calls[0]!;
    expect(kind).toBe('classicThen');
    (filter as () => void)();
    expect(rowsShown()).toEqual([PING]);

    chip().click();
    expect(page.actions.showProblemExample!.mock.calls[1]).toEqual(['classicThen', null]);
  });
});

describe('the incomplete screen and the guard of the page', () => {
  it('leaves on its container the screen it shows, for the guard to read', () => {
    openIncomplete();
    element('#incFilters .inc-filter[data-family="testGaps"]').click();

    const shown = (element('#exploreIncomplete') as HTMLElement & { shownView?: { filters: { pressed: boolean; family: string }[] } }).shownView;
    expect(shown?.filters.filter((filter) => filter.pressed).map((filter) => filter.family)).toEqual(['testGaps']);
  });
});

describe('a report without incomplete scenario', () => {
  it('keeps the frame of the view, empty, and lends the page no command', () => {
    const page = openIncomplete({ ...model, incompleteness: { ...model.incompleteness, total: 1, complete: 1, scenarios: [] } } as ReportModel);

    expect(element('#incRows').children).toHaveLength(0);
    expect(element('#incTitle').textContent).toBe('');
    expect(page.commands.filterIncomplete).toBeUndefined();
  });
});
