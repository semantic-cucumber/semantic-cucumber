import { Window } from '../../page-window';
import { afterEach, describe, expect, it } from 'vitest';
import type { CheckResult } from '../../../../src/model/check';
import { buildReportModel } from '../../../../src/model/judgements/project/model';
import { renderServerHome } from '../../../../src/report/pages/server-home/server-home-page';
import { renderProjectHome } from '../../../../src/report/pages/project/project-home-page';
import { renderFromModel } from '../../../../src/report/pages/run-report/document/render-report';
import { asServedAt } from '../../../entry-points/server/served-page-fixture';
import { storedProjectPath } from '../../../../src/workspace/registry/identity/project-identity';

const result = { models: [], actions: [], featureFiles: 1, stepFiles: 1 } as unknown as CheckResult;

const windows: Window[] = [];

/** A server that never answers the page's presence: the page waits, without beating again and again. */
function quietServer(window: Window): void {
  (window as unknown as { fetch: unknown }).fetch = () => new Promise(() => undefined);
}
afterEach(async () => {
  await Promise.all(windows.splice(0).map((window) => window.happyDOM.close()));
});

describe('the header of a report on one service', () => {
  it('shows no caret: its title chooses nothing', async () => {
    const window = new Window({ url: 'http://localhost/report.html' });
    windows.push(window);
    window.document.write(asServedAt(window.location.href, renderFromModel({ ...buildReportModel(result), project: 'acme-orders' })));
    await window.happyDOM.waitUntilComplete();
    const caret = window.document.getElementById('rptCaret');
    if (caret === null) throw new Error('the header has no caret');

    expect(caret.hasAttribute('hidden')).toBe(true);
    expect(window.getComputedStyle(caret).display).toBe('none');
    expect(window.document.getElementById('rptTitle')?.classList.contains('rpt-title-switch')).toBe(false);
  });
});

describe('the header of a report when the registry holds several projects', () => {
  const projects = [
    { id: 'acme-orders', name: 'acme-orders', path: '/work/back', report: '/work/back/reports/semantic-report.html', current: true },
    { id: 'acme-storefront', name: 'acme-storefront', path: '/work/my front', report: '/work/my front/reports/semantic-report.html', current: false },
    { id: 'demo-shop', name: 'demo-shop', path: '/work/shop', current: false },
  ];

  /** `byAnotherServer`: the report file as any web server answers it, without the server's mark. */
  async function open(url: string, byAnotherServer = false) {
    const window = new Window({ url });
    windows.push(window);
    const page = renderFromModel({ ...buildReportModel(result), project: 'acme-orders' }, { projects });
    window.document.write(byAnotherServer ? page : asServedAt(window.location.href, page));
    await window.happyDOM.waitUntilComplete();
    const items = [...window.document.querySelectorAll('#rptMenu .rpt-menu-item')];
    return { window, items };
  }

  it('makes the title a switch of projects, the project without a run greyed', async () => {
    const { window, items } = await open('http://localhost:4242/');

    expect(window.document.getElementById('rptTitle')?.classList.contains('rpt-title-switch')).toBe(true);
    const caret = window.document.getElementById('rptCaret');
    if (caret === null) throw new Error('the header has no caret');
    expect(window.getComputedStyle(caret).display).not.toBe('none');
    expect(items.map((item) => item.textContent)).toEqual(['acme-orders', 'acme-storefront', 'demo-shopno run yet']);
    expect(items[0]?.classList.contains('on')).toBe(true);
    expect(items[2]?.classList.contains('off')).toBe(true);
  });

  it('writes the project in the address of a served page, the view kept', async () => {
    const { window } = await open('http://localhost:4242/execution#tab=rights');

    expect(window.location.pathname).toBe('/projects/acme-orders/execution');
    expect(window.location.hash).toBe('#tab=rights');
  });

  it('leads to another project by its route when served, by its report file when written', async () => {
    const served = await open('http://localhost:4242/projects/acme-orders/');
    (served.items[1] as unknown as { click(): void }).click();
    expect(served.window.location.href).toBe('http://localhost:4242/projects/acme-storefront/#lang=en');

    const written = await open('file:///work/back/reports/semantic-report.html');
    expect(written.window.location.pathname).toBe('/work/back/reports/semantic-report.html');
    expect(written.window.document.querySelector('#rptMenu .rpt-menu-note')).toBeNull();
  });

  it('keeps its own address when another web server serves the report file, so a reload finds it again', async () => {
    const { window } = await open('http://localhost:8766/semantic-report.html#tab=rights', true);

    expect(window.location.pathname).toBe('/semantic-report.html');
    expect(window.location.hash).toBe('#tab=rights');
  });

  it('greys the other projects when another web server serves the report file, and says what opens them', async () => {
    const { window, items } = await open('http://localhost:8766/semantic-report.html', true);

    expect(items.map((item) => item.textContent)).toEqual(['acme-orders', 'acme-storefront', 'demo-shopno run yet']);
    expect(items[1]?.classList.contains('off')).toBe(true);
    (items[1] as unknown as { click(): void }).click();
    expect(window.location.pathname).toBe('/semantic-report.html');
    const note = window.document.querySelector('#rptMenu .rpt-menu-note');
    expect(note?.textContent).toContain('semantic-cucumber report');
    expect(note?.querySelector('code')?.textContent).toBe('semantic-cucumber report');
  });
});

describe('the title menu when projects declare their application', () => {
  it('heads each application, the projects of none under "Other projects", as the rail groups them', async () => {
    const window = new Window({ url: 'http://localhost:4242/' });
    windows.push(window);
    const projects = [
      { id: 'tool', name: 'tool', path: '/work/tool', live: true, current: false },
      { id: 'orders', name: 'orders', path: '/work/shop/orders', application: 'demo-shop', live: true, current: false },
      { id: 'acme-orders', name: 'acme-orders', path: '/work/back', application: 'Acme', live: true, current: true },
    ];
    window.document.write(asServedAt(window.location.href, renderFromModel({ ...buildReportModel(result), project: 'acme-orders' }, { projects })));
    await window.happyDOM.waitUntilComplete();

    const lines = [...window.document.querySelectorAll('#rptMenu > div')].map((line) => `${line.className.includes('group') ? '# ' : ''}${line.textContent}`);
    expect(lines).toEqual(['# Acme', 'acme-orders', '# demo-shop', 'orders', '# Other projects', 'tool']);
  });
});

describe('the home page of the server', () => {
  it('stays at /, the entry of the server, not the address of a project', async () => {
    const window = new Window({ url: 'http://localhost:4242/?lang=fr' });
    windows.push(window);
    quietServer(window);
    window.document.write(asServedAt(window.location.href, renderProjectHome({ hasRun: true, project: 'acme-orders', canRun: true, locale: 'en' })));
    await window.happyDOM.waitUntilComplete();

    expect(window.location.pathname).toBe('/');
  });
});

describe('the projects of the rail on the home page', () => {
  const projects = [
    { id: 'acme-orders', name: 'acme-orders', path: '/work/back', report: '/work/back/reports/semantic-exec.html', lastRun: '2026-10-05T08:00:00Z', current: false },
    { id: 'acme-front', name: 'acme-front', path: '/work/front', live: true, current: true },
    { id: 'demo-shop', name: 'demo-shop', path: '/work/shop', current: false },
  ];

  async function rail(choices: readonly (Omit<(typeof projects)[number], 'report' | 'lastRun' | 'live'> & { report?: string; lastRun?: string; live?: boolean; application?: string; front?: true })[]) {
    const window = new Window({ url: 'http://localhost:4242/' });
    windows.push(window);
    quietServer(window);
    window.document.write(asServedAt(window.location.href, renderProjectHome({ hasRun: true, project: 'acme-front', projectPath: '/work/front', canRun: true, locale: 'fr', projects: choices })));
    await window.happyDOM.waitUntilComplete();
    return window.document;
  }

  it('lists every project in the registry order, the current one marked where it stands', async () => {
    const document = await rail(projects);
    const entries = [...document.querySelectorAll('#projects .rail-project')];

    expect(entries.map((entry) => entry.querySelector('.rail-name')?.textContent)).toEqual(['acme-orders', 'acme-front', 'demo-shop']);
    expect(entries.map((entry) => entry.getAttribute('aria-current'))).toEqual([null, 'page', null]);
    expect(document.querySelectorAll('#projects .rail-current').length).toBe(1);
  });

  it('shows a project by its name without its npm scope, said whole over it', async () => {
    const document = await rail([{ ...projects[0]!, name: '@acme/orders' }, projects[1]!, projects[2]!]);
    const [orders] = [...document.querySelectorAll('#projects .rail-project')];

    expect(orders?.querySelector('.rail-name')?.textContent).toBe('orders');
    expect(orders?.getAttribute('title')).toBe(`@acme/orders — ${projects[0]!.path}`);
  });

  it('marks a front with a screen on its mark, said in its title', async () => {
    const document = await rail([projects[0]!, { ...projects[1]!, front: true as const }, projects[2]!]);
    const [, front] = [...document.querySelectorAll('#projects .rail-project')];

    expect(front?.querySelector('.rail-mark .rail-front')).not.toBeNull();
    expect(front?.querySelector('.rail-mark')?.getAttribute('title')).toBe('front : là où entrent les utilisateurs de son application');
    expect(document.querySelectorAll('#projects .rail-front')).toHaveLength(1);
  });

  it('leads each project to its page, one without a run greyed', async () => {
    const document = await rail(projects);
    const [back, front, shop] = [...document.querySelectorAll('#projects .rail-project')];

    expect(back?.getAttribute('href')).toBe('/projects/acme-orders/');
    expect(back?.querySelector('.rail-run')?.textContent).toMatch(/dernier run le 2026-10-05 \d{2}:\d{2}/);
    expect(front?.getAttribute('href')).toBe('/projects/acme-front/home');
    expect(shop?.classList.contains('disabled')).toBe(true);
    expect(shop?.querySelector('.rail-run')?.textContent).toBe('pas encore de run');
  });

  it('groups the projects by application, the current one’s first, the others of none under their own heading', async () => {
    const document = await rail([
      { ...projects[0]!, application: 'Acme' },
      { ...projects[1]!, application: 'Acme' },
      { ...projects[2]!, application: 'demo-shop' },
      { id: 'tutorial', name: 'tutorial', path: '/work/tutorial', current: false },
    ]);
    const groups = [...document.querySelectorAll('#projects .rail-app')];

    expect(groups.map((group) => [group.querySelector('.rail-app-name')?.textContent, group.querySelector('.rail-app-count')?.textContent])).toEqual([
      ['Acme', '2 projets'],
      ['demo-shop', '1 projet'],
    ]);
    expect([...groups[0]!.querySelectorAll('.rail-name')].map((name) => name.textContent)).toEqual(['acme-orders', 'acme-front']);
    expect(groups[0]!.classList.contains('current')).toBe(true);
    // A colleague read the applications as projects in capitals: they are named for what they are, as the others are.
    expect([...document.querySelectorAll('#projects h2')].map((heading) => heading.textContent)).toEqual(['Applications', 'Autres projets']);
    expect(document.querySelector('#projects h2 + .rail-app .rail-app-name')?.textContent).toBe('Acme');
    expect(document.querySelector('#projects h2 + .rail-list .rail-name')?.textContent).toBe('tutorial');
  });

  it('keeps one list, under "My projects", when no project declares an application', async () => {
    const document = await rail(projects);

    expect(document.querySelectorAll('#projects .rail-app')).toHaveLength(0);
    expect(document.querySelector('#projects h2')?.textContent).toBe('Mes projets');
  });

  // The rail lists every project of the machine; the applications other than the page's start folded.
  it('starts the other applications folded, keeps the one the reader opened from a page to the next — never folds the current one’s', async () => {
    const grouped = [{ ...projects[0]!, application: 'Acme' }, { ...projects[1]!, application: 'Acme' }, { ...projects[2]!, application: 'demo-shop' }];
    const first = await rail(grouped);
    const shop = first.querySelector('[data-application="demo-shop"]')!;

    expect(shop.classList.contains('closed')).toBe(true);
    expect(shop.querySelector('.rail-fold')?.getAttribute('aria-expanded')).toBe('false');
    (shop.querySelector('.rail-fold') as unknown as HTMLElement).click();
    (first.querySelector('[data-application="Acme"] .rail-fold') as unknown as HTMLElement).click();
    expect(shop.classList.contains('closed')).toBe(false);
    const storage = first.defaultView!.localStorage;
    const kept = { folded: storage.getItem('semantic-cucumber.folded'), opened: storage.getItem('semantic-cucumber.opened') };

    const window = new Window({ url: 'http://localhost:4242/' });
    windows.push(window);
    quietServer(window);
    window.localStorage.setItem('semantic-cucumber.folded', kept.folded!);
    window.localStorage.setItem('semantic-cucumber.opened', kept.opened!);
    window.document.write(asServedAt(window.location.href, renderProjectHome({ hasRun: true, project: 'acme-front', projectPath: '/work/front', canRun: true, locale: 'fr', projects: grouped })));
    await window.happyDOM.waitUntilComplete();

    expect(window.document.querySelector('[data-application="demo-shop"]')?.classList.contains('closed')).toBe(false);
    expect(window.document.querySelector('[data-application="Acme"]')?.classList.contains('closed')).toBe(false);
  });

  it('folds nothing by itself where no application is the page’s', async () => {
    const window = new Window({ url: 'http://localhost:4242/' });
    windows.push(window);
    quietServer(window);
    const grouped = [{ ...projects[0]!, application: 'Acme' }, { ...projects[2]!, application: 'demo-shop' }];
    window.document.write(asServedAt(window.location.href, renderProjectHome({ hasRun: true, project: 'elsewhere', projectPath: '/work/elsewhere', canRun: true, locale: 'fr', projects: grouped })));
    await window.happyDOM.waitUntilComplete();

    expect([...window.document.querySelectorAll('.rail-app.closed')]).toHaveLength(0);
  });

  it('shows the current project alone when the registry holds no other', async () => {
    const document = await rail([]);

    expect([...document.querySelectorAll('#projects .rail-name')].map((name) => name.textContent)).toEqual(['acme-front']);
  });
});

describe('the logo of every page', () => {
  it('is the drawn mark, in the report header and on the dark pages alike', () => {
    expect(renderFromModel(buildReportModel(result))).toContain('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" class="rpt-brand-mark"');
    expect(renderProjectHome({ hasRun: true, project: 'acme-orders' })).toContain('src="data:image/svg+xml,');
    expect(renderProjectHome({ hasRun: true, project: 'acme-orders' })).not.toContain('data:image/png');
  });
});

describe('the mark of the header', () => {
  async function brandOf(url: string) {
    const window = new Window({ url });
    windows.push(window);
    window.document.write(asServedAt(window.location.href, renderFromModel(buildReportModel(result))));
    await window.happyDOM.waitUntilComplete();
    return window.document.getElementById('rptBrand');
  }

  it('served, leads to the home page of the project shown', async () => {
    const brand = await brandOf('http://localhost:4242/projects/acme-orders/execution#tab=summary');

    expect(brand?.getAttribute('href')).toBe('/projects/acme-orders/home');
  });

  it('in a file, leads nowhere: there is no home page beside it', async () => {
    const brand = await brandOf('file:///work/reports/semantic-report.html');

    expect(brand?.hasAttribute('href')).toBe(false);
  });
});

describe('the head of a project home page', () => {
  async function headOf(page: string) {
    const window = new Window({ url: 'http://localhost:4242/projects/acme-orders/home' });
    windows.push(window);
    quietServer(window);
    window.document.write(asServedAt(window.location.href, page));
    await window.happyDOM.waitUntilComplete();
    return window.document.querySelector('header.desk-head');
  }

  it('titles the page with the project and its mark, the library signing the rail and leading to every project', async () => {
    const head = await headOf(renderProjectHome({ hasRun: true, project: 'acme-orders', projectPath: '/work/acme-orders', canRun: true, locale: 'en' }));

    expect(head?.querySelector('h1')?.textContent).toBe('acme-orders');
    expect(head?.querySelector('.mark')?.textContent).toBe('AO');
    expect(head?.querySelector('.project-where')?.textContent).toBe('/work/acme-orders');
    expect(head?.ownerDocument.querySelector('.rail-brand')?.getAttribute('href')).toBe('/');
    expect(head?.ownerDocument.querySelector('footer')).toBeNull();
  });

  it('names no folder for a project kept in the store alone: its inner name would tell the reader nothing', async () => {
    const head = await headOf(renderProjectHome({ hasRun: true, project: 'orders', projectPath: storedProjectPath('demo-shop-orders'), canRun: true, locale: 'en' }));

    expect(head?.querySelector('h1')?.textContent).toBe('orders');
    expect(head?.querySelector('.project-where')).toBeNull();
  });

  it('offers, after a run, its report and a new run, each tile ending on where it leads', async () => {
    const head = await headOf(renderProjectHome({ hasRun: true, project: 'acme-orders', canRun: true, locale: 'en' }));
    const tiles = [...(head?.ownerDocument.querySelectorAll('.tile') ?? [])];

    expect(tiles.map((tile) => tile.querySelector('.title')?.textContent)).toEqual(['See the execution report', 'Start a new run']);
    expect(tiles.map((tile) => tile.querySelector('.go')?.textContent)).toEqual(['Open the report→', 'Run them▶']);
    expect(tiles.at(-1)?.classList.contains('action')).toBe(true);
  });

  it('offers, before any run, the analysis and a first run, saying none was made', async () => {
    const head = await headOf(renderProjectHome({ hasRun: false, project: 'acme-orders', canRun: true, locale: 'en' }));
    const document = head?.ownerDocument;

    expect([...(document?.querySelectorAll('.tile .title') ?? [])].map((title) => title.textContent)).toEqual(['Read the analysis report', 'Start a run']);
    expect(document?.querySelector('.glance-run')?.textContent).toBe('No run has been made on this test suite yet.');
  });

  it('tells the last run in one sentence, when, how many scenarios passed, and how long', async () => {
    const at = new Date(Date.now() - 2 * 3_600_000);
    const glance = { run: { passed: 203, failingTheRun: 5, failingByStatus: [{ status: 'failed' as const, count: 5 }], total: 208, executions: 208, variants: 0, durationMs: 31_390, at, failing: [] }, gauges: [{ key: 'cases' as const, percent: 34, covered: 72, total: 210 }] };
    const head = await headOf(renderProjectHome({ hasRun: true, project: 'acme-orders', canRun: true, locale: 'en', glance }));
    const sentence = head?.ownerDocument.querySelector('.glance-run')?.textContent;

    expect(sentence).toMatch(/^Last run .+ \(2 hours ago\): 203 of 208 scenarios green; the scenarios took 31 s\. 5 failing\.$/);
    expect(head?.ownerDocument.querySelectorAll('.gauge').length).toBe(1);
  });

  it('counts green scenarios, and says apart how many executions were played and why', async () => {
    const at = new Date(Date.now() - 2 * 3_600_000);
    const glance = { run: { passed: 96, failingTheRun: 0, failingByStatus: [], total: 96, executions: 102, variants: 6, durationMs: 31_390, at, failing: [] }, gauges: [] };
    const head = await headOf(renderProjectHome({ hasRun: true, project: 'storefront', canRun: true, locale: 'en', glance }));

    expect(head?.ownerDocument.querySelector('.glance-run')?.textContent).toMatch(/: 96 of 96 scenarios green; the scenarios took 31 s\. 102 executions, 6 of them through another way\.$/);
  });

  it("draws each gauge's last two weeks under it, a fall in amber, and the scenarios gained since last week", async () => {
    const at = new Date(Date.now() - 2 * 3_600_000);
    const glance = {
      run: { passed: 16, failingTheRun: 0, failingByStatus: [], total: 16, executions: 16, variants: 0, durationMs: 800, at, failing: [] },
      gauges: [{ key: 'cases' as const, percent: 50, covered: 9, total: 18 }, { key: 'quality' as const, percent: 80 }],
    };
    const trends = { gauges: { cases: { values: [40, 45, 50], change: 10 }, quality: { values: [82, 80], change: -2 } }, scenarios: 3 };
    const head = await headOf(renderProjectHome({ hasRun: true, project: 'shop', canRun: true, locale: 'en', glance, history: { trends } }));
    const gauges = [...(head?.ownerDocument.querySelectorAll('.gauge') ?? [])];

    expect(gauges.map((gauge) => gauge.querySelector('.spark') !== null)).toEqual([true, true]);
    expect(gauges.map((gauge) => gauge.querySelector('.trend')?.textContent)).toEqual(['+10 pts in 2 weeks', '−2 pts in 2 weeks']);
    expect(gauges.map((gauge) => gauge.querySelector('.trend')?.classList.contains('down'))).toEqual([false, true]);
    expect(head?.ownerDocument.querySelector('.glance-grown')?.textContent).toBe('+3 scenarios since last week.');
  });

  it('draws no curve without a history', async () => {
    const glance = { run: { passed: 16, failingTheRun: 0, failingByStatus: [], total: 16, executions: 16, variants: 0, durationMs: 800, at: new Date(), failing: [] }, gauges: [{ key: 'quality' as const, percent: 80 }] };
    const head = await headOf(renderProjectHome({ hasRun: true, project: 'shop', canRun: true, locale: 'en', glance }));

    expect(head?.ownerDocument.querySelector('.spark')).toBeNull();
    expect(head?.ownerDocument.querySelector('.glance-grown')).toBeNull();
  });

  it('on the server home, has the library alone for title', async () => {
    const head = await headOf(renderServerHome([], 'en'));

    expect(head?.querySelector('h1')?.textContent).toBe('Semantic Cucumber');
    expect(head?.querySelector('a')).toBeNull();
  });
});

describe('the icon of the tab', () => {
  it('is the mark of semantic-cucumber, on the report, a project home and the server home', () => {
    const pages = [renderFromModel(buildReportModel(result)), renderProjectHome({ hasRun: true, project: 'acme-orders' }), renderServerHome([], 'en')];

    for (const page of pages) expect(page).toMatch(/<head>[\s\S]*<link rel="icon" type="image\/svg\+xml" href="data:image\/svg\+xml,%3Csvg[\s\S]*<\/head>/);
  });
});

describe('the gear of the report', () => {
  const settings = { file: '/Users/ada/Library/Application Support/semantic-cucumber/config.json', port: 4300 };

  async function open(url: string) {
    const window = new Window({ url });
    windows.push(window);
    window.document.write(asServedAt(window.location.href, renderFromModel(buildReportModel(result), { settings })));
    await window.happyDOM.waitUntilComplete();
    const posted: unknown[] = [];
    (window as unknown as { fetch: unknown }).fetch = (_url: string, init: { body: string }) => {
      posted.push(JSON.parse(init.body));
      return Promise.resolve({ ok: true, text: () => Promise.resolve('') });
    };
    const element = (id: string) => window.document.getElementById(id) as unknown as HTMLElement & { value: string; click(): void };
    return { window, posted, element };
  }

  it('holds the language, which left the header', async () => {
    const { window, element } = await open('http://localhost:4242/');

    expect(window.document.getElementById('rptLocaleButton')).toBeNull();
    element('rptSettingsButton').click();
    expect(element('rptSettingsMenu').hidden).toBe(false);
    expect([...window.document.querySelectorAll('#rptLocaleMenu [data-locale]')].map((option) => option.getAttribute('data-locale'))).toEqual(['en', 'fr']);
  });

  it('served, writes the language chosen and the port, the port taken at the next launch', async () => {
    const { window, posted, element } = await open('http://localhost:4242/');
    element('rptSettingsButton').click();

    expect(element('rptPortSection').hidden).toBe(false);
    expect(element('rptPort').value).toBe('4300');
    element('rptPort').value = '4400';
    element('rptPortSave').click();
    (window.document.querySelector('[data-locale="fr"]') as unknown as { click(): void }).click();
    await new Promise((resolve) => window.setTimeout(resolve, 0));

    expect(posted).toEqual([{ key: 'port', value: '4400' }, { key: 'locale', value: 'fr' }]);
    expect(element('rptSettingsNote').textContent).toBe('Saved — applied at the next launch.');
  });

  it('changes the language again and again: the address keeps only the last one chosen', async () => {
    const { window, element } = await open('http://localhost:4242/projects/acme-orders/?locale=en#tab=rights&lang=en');
    let reloads = 0;
    window.location.reload = () => { reloads += 1; };
    element('rptSettingsButton').click();
    (window.document.querySelector('[data-locale="fr"]') as unknown as { click(): void }).click();
    await new Promise((resolve) => window.setTimeout(resolve, 0));

    expect(reloads).toBe(1);
    expect(window.document.querySelector('[data-locale="fr"]')?.classList.contains('busy')).toBe(true);
    expect(element('rptSettingsMenu').getAttribute('aria-busy')).toBe('true');
    expect(window.location.search).toBe('');
    expect(window.location.hash).toBe('#tab=rights&lang=fr');
  });

  it('in a file, shows where the settings are and how to change them, writing nothing', async () => {
    const { posted, element } = await open('file:///work/reports/semantic-report.html');

    expect(element('rptPortSection').hidden).toBe(true);
    expect(element('rptSettingsFile').textContent).toBe(`This report is a file: change your settings with semantic-cucumber config (${settings.file}).`);
    expect(posted).toEqual([]);
  });
});
