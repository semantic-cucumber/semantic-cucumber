import { Window } from 'happy-dom';
import { afterEach, describe, expect, it } from 'vitest';
import type { CheckResult } from '../../../../../../src/model/check';
import { buildReportModel, type ReportModel } from '../../../../../../src/model/judgements/project/model';
import type { PageEntry } from '../../../../../../src/model/facts/project/pages';
import { renderFromModel } from '../../../../../../src/report/pages/run-report/document/render-report';
import { scenarioKey } from '../../../../../../src/vocabulary/scenario-identity';

const board = {
  feature: 'features/board.feature',
  scenario: 'A user reads the board',
  line: 3,
  key: scenarioKey('features/board.feature', 3, 'A user reads the board'),
  actors: ['user'],
  actions: [],
  outcomes: [],
  entities: [],
  facts: [],
  roles: [],
  rolesExplicit: false,
  scope: [],
  scopeExplicit: false,
  scopeKind: null,
  authentications: [],
  writes: [],
  dependencies: [],
  steps: 1,
  semanticSteps: 1,
};
const result = { models: [board], actions: [], featureFiles: 1, stepFiles: 1 } as unknown as CheckResult;
const boardPage: PageEntry = { variable: 'BoardPage', kind: 'page', route: '/board', description: 'the board', role: 'CONTENT', access: 'authenticated', regions: [], targets: [], scenarios: [board.key] };
const frontModel = (): ReportModel => ({ ...buildReportModel(result), project: 'board-front', pages: [boardPage] });

const windows: Window[] = [];
afterEach(async () => {
  await Promise.all(windows.splice(0).map((window) => window.happyDOM.close()));
});

const run = {
  summary: { passed: 1, failed: 0, pending: 0, skipped: 0, other: 0, total: 1, variants: 0, durationMs: 1 },
  byScenario: { [board.key]: { status: 'passed', durationMs: 1 } },
};

async function frontReport(model: ReportModel = frontModel()) {
  const window = new Window({ url: 'http://localhost/report.html' });
  windows.push(window);
  window.document.write(renderFromModel({ ...model, scenariosWithOneAct: model.scenarios }));
  await window.happyDOM.waitUntilComplete();
  const document = window.document;
  const openTab = (panel: string) => (document.querySelector(`.tab[data-panel="${panel}"]`) as unknown as { click(): void }).click();
  return { document, openTab };
}

describe('the front report', () => {
  it('titles its Summary with the project, as the back one does', async () => {
    const { document } = await frontReport();

    expect(document.querySelector('#fhBody .fh-title')?.textContent).toBe('board-front');
  });

  it('heads Pages, Elements and Scenarios like the explorer views', async () => {
    const { document, openTab } = await frontReport();
    openTab('p-front-pages');
    openTab('p-front-el');
    openTab('p-front-scn');

    expect(['p-front-pages', 'p-front-el', 'p-front-scn'].map((panel) => document.querySelector(`#${panel} .view-title`)?.textContent)).toEqual(['Pages', 'Elements', 'Scenarios']);
  });

  it('reads its health on the gauges of the back, a fraction under each percentage and a bar under each measure', async () => {
    const { document } = await frontReport({ ...frontModel(), execution: run } as never);
    const gauges = [...document.querySelectorAll('#fhBody .hh-stat')].map((gauge) => [gauge.querySelector('.hh-label')?.textContent, gauge.querySelector('.hh-pct')?.textContent, gauge.querySelector('.hh-frac')?.textContent]);

    expect(gauges[0]).toEqual(['Green scenarios', '100%', '1/1 scenario']);
    expect(document.querySelectorAll('#fhBody .hh-stat .meter-fill').length).toBe(gauges.filter(([, percent]) => percent !== undefined).length);
  });

  it('lays what to improve in the band of cards of the back, each a button opening its sheet', async () => {
    const { document } = await frontReport({ ...frontModel(), execution: run } as never);
    const cards = [...document.querySelectorAll('#fhBody .home-cta-card')];

    expect(cards.length).toBeGreaterThan(0);
    expect(cards.every((card) => card.querySelector('.home-cta-verb')?.textContent && card.getAttribute('aria-haspopup') === 'dialog')).toBe(true);
  });
});

describe('a protected page, on the Pages of a front', () => {
  // Signed out (401) and signed in (403) are told on the page, not by two sections a page could only sit in one of.
  it('sits among the protected pages and tells on its card the refusals tested there', async () => {
    const model = frontModel();
    const refused = { ...model, scenarios: model.scenarios.map((scenario) => ({ ...scenario, acts: [{ actor: 'user', authenticated: true }], access: [{ target: '/board', landed: '/forbidden', outcome: 'FORBIDDEN' }] })) };
    const { document, openTab } = await frontReport({ ...refused, execution: run } as never);
    openTab('p-front-pages');

    expect(document.querySelector('#fpGrid .fp-section-protected .fp-section-h')?.firstChild?.textContent).toBe('Protected pages');
    expect(document.querySelector('#fpGrid .fp-section-protected .fp-refusals')?.textContent).toBe('Refusal testedeven signed in (403)');
  });

  it('keeps the sections no page falls in, each saying what the absence means', async () => {
    const { document, openTab } = await frontReport({ ...frontModel(), execution: run } as never);
    openTab('p-front-pages');

    expect(Array.from(document.querySelectorAll('#fpGrid .fp-section-h')).map((title) => title.firstChild?.textContent)).toEqual(['Public pages', 'Protected pages', 'Refusal pages']);
    expect(document.querySelector('#fpGrid .fp-section-empty.fp-section-public .fp-section-sub')?.textContent).toBe('No page declared public.');
  });
});

describe('the filters of the Scenarios of a front', () => {
  // « Statut » read as an actor's, beside Actor: what is filtered is how the scenario ended in the run.
  it('filters by the result of the run, named as such', async () => {
    const { document, openTab } = await frontReport({ ...frontModel(), execution: run } as never);
    openTab('p-front-scn');

    const field = document.getElementById('fsTreeStatus')?.closest('.uc-field');
    expect(field?.querySelector('.uc-field-h')?.textContent).toBe('Run result');
    expect([...(field?.querySelectorAll('option') ?? [])].map((option) => option.textContent)).toEqual(['All results', 'Passed']);
  });
});

describe('the access outcomes left to do, on the front report (d29)', () => {
  const forbiddenPage: PageEntry = { variable: 'ForbiddenPage', kind: 'page', route: '/forbidden', description: 'access denied', role: 'FORBIDDEN', regions: [], targets: [], scenarios: [board.key] };
  const sentenceOf = (document: Document, title: string) => {
    const card = Array.from(document.querySelectorAll('#fhBody .home-cta-card')).find((each) => each.querySelector('.home-cta-verb')?.textContent === title);
    return `${card?.querySelector('.home-cta-n')?.textContent} ${card?.querySelector('.home-cta-u')?.textContent}`;
  };

  it('names only the outcomes no declared page recognises, not every one', async () => {
    const { document } = await frontReport({ ...frontModel(), pages: [boardPage, forbiddenPage], execution: run } as never);

    expect(sentenceOf(document as unknown as Document, 'Declare the refusal pages')).toBe('2 refusal pages not declared (401, 404): the report does not recognise the refusals leading to them');
  });

  it('names the 401 and the 404 when none is declared and a page asks to sign in, no 403 while none is restricted', async () => {
    const { document } = await frontReport({ ...frontModel(), execution: run } as never);

    expect(sentenceOf(document as unknown as Document, 'Declare the refusal pages')).toBe('2 refusal pages not declared (401, 404): the report does not recognise the refusals leading to them');
  });

  it('names the three when none is declared and a page is restricted', async () => {
    const { document } = await frontReport({ ...frontModel(), pages: [{ ...boardPage, access: 'restricted' }], execution: run } as never);

    expect(sentenceOf(document as unknown as Document, 'Declare the refusal pages')).toBe('3 refusal pages not declared (401, 403, 404): the report does not recognise the refusals leading to them');
  });
});

describe('what the page sends on its socket, in the Box', () => {
  const sending = (): ReportModel => {
    const model = frontModel();
    const [scenario] = model.scenarios;
    return {
      ...model,
      scenarios: [{ ...scenario!, effects: [{ system: 'live', family: 'push', label: 'Real-time push' }] }],
      execution: {
        ...run,
        byScenario: { [board.key]: { status: 'passed', durationMs: 1, observedEffects: [{ system: 'live:mute', systemKey: 'live:mute', change: { kind: 'entries', count: 1 }, samples: ['{"orderId":"o-1"}'] }] } },
      },
    } as never;
  };
  const openBox = async () => {
    const { document, openTab } = await frontReport(sending());
    openTab('p-front-scn');
    (document.querySelector('#usecaseBox .view-missing button') as unknown as { click(): void }).click();
    return document;
  };

  it('names the tile by the message sent, under its channel', async () => {
    const document = await openBox();
    const tile = document.querySelector('#p-front-scn .uc-card[data-system="live"]');

    expect(tile?.querySelector('.uc-card-name')?.textContent).toBe('mute');
    expect(tile?.querySelector('.uc-card-view')?.textContent).toBe('live');
  });

  it('says the page sent it, not that it was pushed to the page', async () => {
    const document = await openBox();

    expect(document.querySelector('#p-front-scn .uc-card[data-system="live"] .uc-card-lbl')?.textContent).toBe('Sent by the page');
  });
});

describe('the page a scenario crosses, in a side sheet', () => {
  const OTHER = 'A user empties the board';
  const crossing = (): ReportModel => {
    const model = frontModel();
    const [scenario] = model.scenarios;
    const other = { ...scenario!, scenario: OTHER, label: OTHER, line: 9, key: scenarioKey('features/board.feature', 9, OTHER) };
    return { ...model, scenarios: [{ ...scenario!, journey: ['/board'] }, { ...other, journey: ['/board'] }], pages: [{ ...boardPage, scenarios: [board.key, other.key] }] } as never;
  };
  const openSheet = async () => {
    const report = await frontReport(crossing());
    report.openTab('p-front-scn');
    (report.document.querySelector('#fsHead .fs-chip.cl') as unknown as { click(): void }).click();
    return report;
  };
  const click = (element: unknown) => (element as { click(): void }).click();

  it('opens the page beside the scenario, which stays on screen', async () => {
    const { document } = await openSheet();

    expect((document.getElementById('pageSheet') as unknown as { open: boolean }).open).toBe(true);
    expect(document.querySelector('#pageSheet .uc-dlg-h')?.textContent).toBe('The board');
    expect(document.querySelector('#p-front-scn')?.classList.contains('active')).toBe(true);
  });

  it('shows a scenario crossing the page inside the sheet, under a trail back to the page', async () => {
    const { document } = await openSheet();
    const scenarios = [...document.querySelectorAll('#pageSheet .ps-scn')];

    expect(scenarios.map((scenario) => scenario.textContent?.trim())).toEqual(['A user reads the board', OTHER]);
    click(scenarios[1]);
    expect((document.getElementById('pageSheet') as unknown as { open: boolean }).open).toBe(true);
    expect(document.querySelector('#pageSheet .trail-crumbs')?.textContent).toContain(`The board›${OTHER}`);
    expect(document.querySelector('#pageSheet .trail-level #fsHead h2')?.textContent).toBe(OTHER);
  });

  it('goes back to the page from the trail, and gives the scenario back to the Scenarios view', async () => {
    const { document } = await openSheet();
    click(document.querySelectorAll('#pageSheet .ps-scn')[1]);
    click(document.querySelector('#pageSheet .trail-crumbs .trail-step'));

    expect(document.querySelector('#pageSheet .trail-level')).toBeNull();
    expect((document.querySelector('#pageSheet .trail-root') as unknown as { hidden: boolean }).hidden).toBe(false);
    expect(document.querySelector('#fsDetail #fsHead h2')?.textContent).toBe('A user reads the board');
  });

  it('opens a scenario shown in the sheet in place of the current one only when asked', async () => {
    const { document } = await openSheet();
    click(document.querySelectorAll('#pageSheet .ps-scn')[1]);
    click(document.querySelector('#pageSheet .trail-leave'));

    expect((document.getElementById('pageSheet') as unknown as { open: boolean }).open).toBe(false);
    expect(document.querySelector('#fsDetail #fsHead h2')?.textContent).toBe(OTHER);
  });

  it('leads to the whole page in Pages', async () => {
    const { document } = await openSheet();
    click(document.getElementById('pageSheetOpen'));

    expect(document.querySelector('#p-front-pages')?.classList.contains('active')).toBe(true);
    expect((document.getElementById('fpPage') as unknown as { hidden: boolean } | null)?.hidden).toBe(false);
  });
});

describe('the element sheet keeps its context', () => {
  const OTHER = 'A user empties the board';
  const withElement = (): ReportModel => {
    const model = frontModel();
    const [scenario] = model.scenarios;
    const other = { ...scenario!, scenario: OTHER, label: OTHER, line: 9, key: scenarioKey('features/board.feature', 9, OTHER) };
    const page = { ...boardPage, regions: [{ key: 'tasks', kind: 'LIST', description: 'the tasks', selector: '[data-testid="tasks"]' }], elements: [{ key: 'tasks', scenarios: [board.key, other.key] }], scenarios: [board.key, other.key] };
    return { ...model, scenarios: [{ ...scenario!, journey: ['/board'] }, { ...other, journey: ['/board'] }], pages: [page], execution: { ...run, byScenario: { [board.key]: { status: 'passed', durationMs: 1 }, [other.key]: { status: 'passed', durationMs: 1 } } } } as never;
  };
  const click = (element: unknown) => (element as { click(): void }).click();
  const openElementSheet = async () => {
    const report = await frontReport(withElement());
    report.openTab('p-front-el');
    click(report.document.querySelector('#feBody .fe-card'));
    return report.document;
  };
  const isOpen = (document: { getElementById(id: string): unknown }) => (document.getElementById('feDlg') as { open: boolean }).open;

  it('shows a scenario that reads the element inside the sheet, under a trail back to the element', async () => {
    const document = await openElementSheet();
    click(document.querySelectorAll('#feDlg .fe-scn')[1]);

    expect(isOpen(document)).toBe(true);
    expect(document.querySelector('#feDlg .trail-crumbs')?.textContent).toContain(`›${OTHER}`);
    expect(document.querySelector('#feDlg .trail-level #fsHead h2')?.textContent).toBe(OTHER);
    expect(document.querySelector('#p-front-el')?.classList.contains('active')).toBe(true);
  });

  it('shows the page of the element inside the sheet', async () => {
    const document = await openElementSheet();
    click(document.getElementById('feToPage'));

    expect(isOpen(document)).toBe(true);
    expect(document.querySelector('#feDlg .trail-crumbs')?.textContent).toContain('›The board');
    expect(document.querySelectorAll('#feDlg .trail-level .ps-scn')).toHaveLength(2);
  });

  it('steps through elements only while the element itself is shown', async () => {
    const document = await openElementSheet();
    const before = document.getElementById('feCount')?.textContent;
    click(document.querySelectorAll('#feDlg .fe-scn')[1]);
    const window = document.defaultView as unknown as { KeyboardEvent: new (type: string, init: object) => Event };
    (document.getElementById('feDlg') as unknown as { dispatchEvent(event: unknown): boolean }).dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));

    expect(document.getElementById('feCount')?.textContent).toBe(before);
    expect(document.querySelector('#feDlg .trail-level')).not.toBeNull();
  });
});

describe('searching the lists of a front', () => {
  const named = (scenario: string, feature: string, line: number) => ({ ...board, scenario, feature, line, key: scenarioKey(feature, line, scenario) });
  const scenarios = [named('An empty cart shows nothing', 'features/cart/empty-cart.feature', 3), named('A product is added to the cart', 'features/cart/add.feature', 3), named('A customer signs in', 'features/account/sign-in.feature', 3)];
  const shop: PageEntry = {
    variable: 'CartPage',
    kind: 'page',
    route: '/cart',
    description: 'the cart',
    role: 'PUBLIC',
    regions: [],
    targets: [
      { key: 'checkout', locator: "UI.by.testId('checkout')", type: 'button' },
      { key: 'emptyCart', locator: "UI.by.testId('empty-cart')", type: 'button' },
    ],
    scenarios: scenarios.map((scenario) => scenario.key),
  };
  const shopModel = (): ReportModel => ({ ...buildReportModel({ models: scenarios, actions: [], featureFiles: 3, stepFiles: 1 } as unknown as CheckResult), project: 'shop', pages: [shop] });
  const type = async (document: Document, id: string, text: string) => {
    const input = document.getElementById(id) as HTMLInputElement;
    input.value = text;
    input.dispatchEvent(new (document.defaultView as unknown as { Event: typeof Event }).Event('input'));
  };
  const press = (document: Document, id: string, key: string) =>
    document.getElementById(id)?.dispatchEvent(new (document.defaultView as unknown as { KeyboardEvent: typeof KeyboardEvent }).KeyboardEvent('keydown', { key }));
  const listed = (document: Document) => Array.from(document.querySelectorAll('#fsTree .tree-scn')).map((leaf) => leaf.textContent);
  const settled = async (document: Document) => {
    await new Promise((resolve) => (document.defaultView as unknown as Window).setTimeout(resolve, 0));
  };

  it('keeps the scenarios whose name holds the text typed, whatever its case, every node opened', async () => {
    const { document, openTab } = await frontReport(shopModel());
    openTab('p-front-scn');
    await type(document as unknown as Document, 'fsTreeFilter', 'EMPTY CART');
    await settled(document as unknown as Document);

    expect(listed(document as unknown as Document)).toEqual(['An empty cart shows nothing']);
  });

  it('keeps every scenario of a domain whose name the text holds', async () => {
    const { document, openTab } = await frontReport(shopModel());
    openTab('p-front-scn');
    await type(document as unknown as Document, 'fsTreeFilter', 'cart');
    await settled(document as unknown as Document);

    expect(listed(document as unknown as Document)).toEqual(['A product is added to the cart', 'An empty cart shows nothing']);
  });

  it('shows no scenario when nothing holds the text, and clears with Escape', async () => {
    const { document, openTab } = await frontReport(shopModel());
    openTab('p-front-scn');
    await type(document as unknown as Document, 'fsTreeFilter', 'refund');
    await settled(document as unknown as Document);

    expect(listed(document as unknown as Document)).toEqual([]);
    press(document as unknown as Document, 'fsTreeFilter', 'Escape');
    await settled(document as unknown as Document);
    expect((document.getElementById('fsTreeFilter') as unknown as HTMLInputElement).value).toBe('');
  });

  it('keeps the elements whose name, identifier or page holds the text, counted', async () => {
    const { document, openTab } = await frontReport(shopModel());
    openTab('p-front-el');
    await type(document as unknown as Document, 'feText', 'empty-cart');

    expect(document.getElementById('feTextCount')?.textContent).toBe('1 of 2');
    expect(Array.from(document.querySelectorAll('#feFamilies button')).map((family) => family.textContent)).toEqual(['Display0', 'Interaction1', 'Undeclared0']);
    (document.querySelector('#feFamilies [data-family="touch"]') as unknown as { click(): void }).click();
    expect(Array.from(document.querySelectorAll('#feBody .fe-name')).map((name) => name.textContent)).toEqual(['emptyCart']);
  });

  // Three families on one page made it a long scroll: the undeclared actions, the work to do, came last.
  it('shows one family of elements at a time, chosen beside the search and kept in the address', async () => {
    const { document, openTab } = await frontReport(shopModel());
    openTab('p-front-el');

    expect(document.querySelector('#feFamilies .on')?.getAttribute('data-family')).toBe('read');
    expect(document.querySelector('#feBody .fs-empty')?.textContent).toBe('No display region declared.');
    (document.querySelector('#feFamilies [data-family="touch"]') as unknown as { click(): void }).click();
    await (document.defaultView as unknown as { happyDOM: { waitUntilComplete(): Promise<void> } }).happyDOM.waitUntilComplete();

    expect(Array.from(document.querySelectorAll('#feBody .fe-name')).map((name) => name.textContent)).toEqual(['checkout', 'emptyCart']);
    expect((document.defaultView as unknown as { location: { hash: string } }).location.hash).toContain('family=touch');
  });
});

describe('where the capture of a page comes from', () => {
  const read = { ...board, gherkin: [{ role: 'context', text: 'the user is signed in' }, { role: 'act', text: 'the user opens the board' }, { role: 'outcome', text: 'the board shows 3 tasks' }] };
  const captured = (status: string, frame: Record<string, unknown>): ReportModel =>
    ({
      ...frontModel(),
      scenarios: [{ ...frontModel().scenarios[0]!, gherkin: read.gherkin, journey: ['/board'] }],
      pages: [{ ...boardPage, capture: { scenario: board.key, frame: 0 } }],
      execution: { ...run, byScenario: { [board.key]: { status, durationMs: 1, replay: { frames: [{ url: 'http://h/board', ...frame }] } } } },
    }) as never;
  const caption = async (model: ReportModel) => {
    const { document, openTab } = await frontReport(model);
    openTab('p-front-pages');
    return document.querySelector('#fpGrid .fp-origin')?.textContent?.replace(/\s+/gu, ' ').trim();
  };

  it('names the scenario and the check the capture was taken after', async () => {
    expect(await caption(captured('passed', { moment: 'outcome', step: 2 }))).toBe('A user reads the board · after “the board shows 3 tasks”');
  });

  it('says the capture comes from a failed scenario, and from the arrival when no step took it', async () => {
    expect(await caption(captured('failed', {}))).toBe('A user reads the board · on arriving at the page · failed scenario');
  });
});
