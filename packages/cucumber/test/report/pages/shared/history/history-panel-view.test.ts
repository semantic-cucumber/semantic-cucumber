import { Window } from '../../../page-window';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { historyPanelOf } from '../../../../../src/workspace/history/trends/history-panel';
import type { ProjectHistoryView } from '../../../../../src/workspace/history/trends/project-history-view';
import { projectAddresses, renderProjectHome } from '../../../../../src/report/pages/project/project-home-page';
import { snapshot } from '../../../../workspace/history/history-fixtures';
import { withServedScriptsInlined } from '../../../shell/served/served-scripts-inlined';

let window: Window;

afterEach(async () => {
  await window.happyDOM.close();
});

const DAY = 24 * 60 * 60 * 1000;
const now = Date.now();
const measured = (daysAgo: number, scenarios: number, covered: number, branch = 'main') =>
  snapshot(
    {
      at: new Date(now - daysAgo * DAY).toISOString(),
      measures: { scenarios, cases: { covered, total: 20 }, semanticPercent: 50 + scenarios },
      domains: [
        { domain: 'ordering', scenarios: scenarios - 4, cases: { covered: covered - 1, total: 12 }, semanticPercent: 60 },
        { domain: 'billing', scenarios: 4, cases: { covered: 1, total: 8 }, semanticPercent: 40 },
      ],
    },
    { commit: `c0ffee${daysAgo}`, branch, subject: `Measure ${daysAgo}` },
  );

const forkAt = new Date(now - 20 * DAY).toISOString();
const panel = historyPanelOf(
  [
    { name: 'feat/refund', snapshots: [measured(120, 8, 2), measured(40, 10, 4), measured(10, 12, 6, 'feat/refund'), measured(2, 14, 9, 'feat/refund')], forkAt, main: 'main' },
    { name: 'main', snapshots: [measured(120, 8, 2), measured(40, 10, 4), measured(5, 11, 5)] },
  ],
  'feat/refund',
)!;
// The same project on a second stack, which plays part of the suite.
const onTwoStacks = historyPanelOf(
  [
    { name: 'feat/refund', snapshots: [measured(40, 10, 4), measured(2, 14, 9, 'feat/refund')], forkAt, main: 'main' },
    { name: 'feat/refund · postgres', snapshots: [measured(39, 3, 1), measured(1, 3, 1, 'feat/refund')], forkAt, main: 'main · postgres', filter: '@migrated' },
    { name: 'main', snapshots: [measured(40, 10, 4), measured(5, 11, 5)] },
    { name: 'main · postgres', snapshots: [measured(39, 3, 1), measured(4, 3, 2)], filter: '@migrated' },
  ],
  'feat/refund',
)!;
const glance = {
  run: { passed: 14, failingTheRun: 0, failingByStatus: [], total: 14, executions: 14, variants: 0, durationMs: 900, at: new Date(now), failing: [] },
  gauges: [{ key: 'cases' as const, percent: 45, covered: 9, total: 20 }],
};

const asked: unknown[] = [];

async function home(hash = '', shown = panel): Promise<Document> {
  window = new Window({ url: `http://localhost/projects/shop/home${hash}` });
  asked.length = 0;
  // The page's heartbeat to the server never answers here: it would keep the page from settling.
  const fetch = (address: string, init?: { body?: string }): Promise<unknown> => {
    if (address !== '/changes') return new Promise(() => undefined);
    asked.push(JSON.parse(init?.body ?? 'null'));
    return Promise.resolve({ json: () => Promise.resolve([{ figure: '+4', title: 'Scenarios: 10 → 14', detail: 'mostly ordering (+3)', down: false }]) });
  };
  Object.assign(window, { fetch });
  const addresses = { ...projectAddresses('shop'), historyChanges: '/changes' };
  window.document.write(withServedScriptsInlined(renderProjectHome({ hasRun: true, project: 'shop', canRun: true, locale: 'en', glance, history: { panel: shown }, addresses })));
  await window.happyDOM.waitUntilComplete();
  return window.document as unknown as Document;
}

const byId = (document: Document, id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const hashChanged = async (): Promise<void> => {
  window.dispatchEvent(new window.Event('hashchange'));
  await window.happyDOM.waitUntilComplete();
};
const click = async (element: Element | null): Promise<void> => {
  (element as HTMLElement).click();
  await hashChanged();
};

describe('the History panel of a project', () => {
  it('shows a dot only under the hand once the curve has many points', async () => {
    const many = historyPanelOf([{ name: 'main', snapshots: Array.from({ length: 40 }, (_, index) => measured(80 - 2 * index, 8 + index, 2)) }], 'main')!;
    const document = await home('#history/scenarios', many);

    expect(document.querySelector('#hChart')?.classList.contains('dense')).toBe(true);
    expect(document.querySelectorAll('#hChart .dot.own')).toHaveLength(40);
  });

  it('stays closed on the desk, behind its button', async () => {
    const document = await home();

    expect(byId(document, 'history').hidden).toBe(true);
    expect(byId(document, 'historyOpen').textContent).toBe('History');
  });

  it('takes the place of the desk once opened, its state in the address', async () => {
    const document = await home();

    await click(byId(document, 'historyOpen'));

    expect(window.location.hash).toBe('#history');
    expect(byId(document, 'history').hidden).toBe(false);
    expect(byId(document, 'tiles').hidden).toBe(true);
    expect(document.querySelector('.h-summary')?.textContent).toMatch(/^3 measures on feat\/refund since /);
  });

  it('opens on the measure of the gauge clicked', async () => {
    const document = await home();

    await click(document.querySelector('.gauge[data-metric="cases"]'));

    expect(window.location.hash).toBe('#history/cases');
    expect(document.querySelector('.metric.on')?.getAttribute('data-metric')).toBe('cases');
  });

  it('makes each measure chosen an entry of the history, and none of a measure chosen again', async () => {
    const document = await home();

    await click(document.querySelector('.gauge[data-metric="cases"]'));
    const entries = window.history.length;
    await click(document.querySelector('#hMetrics [data-metric="scenarios"]'));
    await click(document.querySelector('#hMetrics [data-metric="scenarios"]'));

    expect([window.location.hash, window.history.length]).toEqual(['#history/scenarios', entries + 1]);
  });

  it('draws nothing again for a measure chosen again: what changed is not asked twice while the server answers', async () => {
    const document = await home();
    const waiting: string[] = [];
    Object.assign(window, { fetch: (address: string) => (waiting.push(address), new Promise(() => undefined)) });

    await click(document.querySelector('.gauge[data-metric="cases"]'));
    const asked = waiting.filter((address) => address === '/changes').length;
    (document.querySelector('#hMetrics [data-metric="cases"]') as HTMLElement).click();
    await window.happyDOM.waitUntilComplete();

    expect(waiting.filter((address) => address === '/changes').length).toBe(asked);
  });

  it('leaves an empty fragment in the address once closed, as setting it to nothing did', async () => {
    const document = await home('#history');

    await click(byId(document, 'hBack'));

    expect([window.location.href.endsWith('#'), byId(document, 'history').hidden]).toEqual([true, true]);
  });

  it('stays closed on an address that is not its own', async () => {
    for (const address of ['#history/Cases', '#history/', '#history/cases&tab=rights', '#elsewhere']) {
      const document = await home(address);

      expect(byId(document, 'history').hidden).toBe(true);
      await window.happyDOM.close();
    }
    window = new Window();
  });

  it('gives each measure its tab, its last value and how far it moved over the period', async () => {
    const document = await home('#history');

    const tabs = Array.from(document.querySelectorAll('.metric')).map((tab) => `${tab.querySelector('span')?.textContent} ${tab.querySelector('b')?.textContent} ${tab.querySelector('em')?.textContent}`);

    expect(tabs).toEqual(['Scenarios 14 +4', 'Case coverage 45% +25 pts', 'Semantic rating 64% +4 pts']);
  });

  it('never says a measured run lasted 0 s', async () => {
    const quick = (daysAgo: number, durationMs: number) => snapshot({ at: new Date(now - daysAgo * DAY).toISOString(), run: { passed: 3, failed: 0, total: 3, durationMs } });
    const document = await home('#history', historyPanelOf([{ name: 'main', snapshots: [quick(3, 210), quick(1, 16)] }], 'main')!);

    const duration = Array.from(document.querySelectorAll('.metric')).find((tab) => tab.querySelector('span')?.textContent === 'Scenario duration');
    expect(duration?.querySelector('b')?.textContent).toBe('< 0.1 s');
  });

  it('says a move of one point in the singular', async () => {
    const onePoint = historyPanelOf([{ name: 'main', snapshots: [measured(40, 10, 4), measured(5, 11, 4)] }], 'main')!;
    const document = await home('#history', onePoint);

    expect(document.querySelector('.metric[data-metric="quality"] em')?.textContent).toBe('+1 pt');
  });

  it('counts back from the last point over the period chosen', async () => {
    const document = await home('#history');

    await click(document.querySelector('[data-period="month"]'));
    expect(document.querySelector('.h-summary')?.textContent).toMatch(/^2 measures/);

    await click(document.querySelector('[data-period="all"]'));
    expect(document.querySelector('.h-summary')?.textContent).toMatch(/^4 measures/);
  });

  it('writes under a percentage its counts, as the gauge does, and on hover beside the value', async () => {
    const document = await home('#history/cases');

    expect(document.querySelector('.metric[data-metric="cases"] small')?.textContent).toBe('9/20');
    expect(document.querySelector('.metric[data-metric="scenarios"] small')).toBeNull();

    const dots = document.querySelectorAll('#hChart .dot.own');
    dots[dots.length - 1]?.dispatchEvent(new window.MouseEvent('mouseenter') as unknown as Event);

    expect(document.getElementById('hTip')?.textContent).toContain('Case coverage 45% (9/20)');
  });

  it('draws one point per measure, and tells on hover the commit it measured', async () => {
    const document = await home('#history/scenarios');
    const dots = document.querySelectorAll('#hChart .dot.own');

    dots[dots.length - 1]?.dispatchEvent(new window.MouseEvent('mouseenter') as unknown as Event);

    expect(dots.length).toBe(3);
    // From where the branch left main: its last point on main, then its own.
    expect(document.querySelectorAll('#hChart .dot.compare').length).toBe(2);
    expect(byId(document, 'hTip').hidden).toBe(false);
    expect(byId(document, 'hTip').textContent).toContain('Scenarios 14 (+2 since the previous one)');
    expect(byId(document, 'hTip').textContent).toContain('c0ffee2 Measure 2');
  });

  it("compares a branch with main by default, the branch's curve parting from main's where it left it", async () => {
    const document = await home('#history/scenarios');

    expect(Array.from(document.querySelectorAll('#hLegend .legend')).map((legend) => legend.textContent)).toEqual(['feat/refund', 'main']);
    expect(document.querySelectorAll('#hChart .curve')).toHaveLength(2);
    expect((byId(document, 'hCompare') as HTMLSelectElement).value).toBe('main');
    expect(document.querySelectorAll('#hChart .dot.own')).toHaveLength(3);
  });

  it('hides a curve from its legend, and shows it again', async () => {
    const document = await home('#history/scenarios');

    await click(document.querySelector('.legend.compare'));
    expect(document.querySelectorAll('#hChart .curve.compare')).toHaveLength(0);
    expect(document.querySelector('.legend.compare')?.getAttribute('aria-pressed')).toBe('false');

    await click(document.querySelector('.legend.compare'));
    expect(document.querySelectorAll('#hChart .curve.compare')).toHaveLength(1);
  });

  it('compares with nothing, the branch then drawn whole', async () => {
    const document = await home('#history/scenarios');
    const compare = byId(document, 'hCompare') as HTMLSelectElement;

    compare.value = '';
    compare.dispatchEvent(new window.Event('change') as unknown as Event);

    expect(byId(document, 'hLegend').hidden).toBe(true);
    expect(document.querySelectorAll('#hChart .curve')).toHaveLength(1);
  });

  it('compares main with nothing by default', async () => {
    const document = await home('#history');
    const picker = byId(document, 'hTrack') as HTMLSelectElement;

    picker.value = 'main';
    picker.dispatchEvent(new window.Event('change') as unknown as Event);

    expect((byId(document, 'hCompare') as HTMLSelectElement).value).toBe('');
    expect(document.querySelectorAll('#hChart .curve')).toHaveLength(1);
  });

  it('compares a branch on another stack with main on that stack, never with another stack', async () => {
    const document = await home('#history/scenarios', onTwoStacks);
    const picker = byId(document, 'hTrack') as HTMLSelectElement;

    picker.value = 'feat/refund · postgres';
    picker.dispatchEvent(new window.Event('change') as unknown as Event);

    expect((byId(document, 'hCompare') as HTMLSelectElement).value).toBe('main · postgres');
  });

  it('says in the name of a curve that its stack plays part of the suite', async () => {
    const document = await home('#history', onTwoStacks);

    expect(Array.from(byId(document, 'hTrack').querySelectorAll('option')).map((option) => option.textContent)).toEqual([
      'feat/refund',
      'feat/refund · postgres (plays @migrated only)',
      'main',
      'main · postgres (plays @migrated only)',
    ]);
  });

  it('switches to another track', async () => {
    const document = await home('#history');
    const picker = byId(document, 'hTrack') as HTMLSelectElement;

    picker.value = 'main';
    picker.dispatchEvent(new window.Event('change') as unknown as Event);

    expect(document.querySelector('.h-summary')?.textContent).toMatch(/^2 measures on main/);
  });

  it('shows each domain in small, sorted by change, and draws the one clicked alone', async () => {
    const document = await home('#history/cases');

    expect(Array.from(document.querySelectorAll('.dom b')).map((name) => name.textContent)).toEqual(['ordering', 'billing']);

    await click(document.querySelector('.dom[data-domain="ordering"]'));
    expect(byId(document, 'hDomain').hidden).toBe(false);
    expect(byId(document, 'hDomainName').textContent).toBe('ordering');

    await click(byId(document, 'hDomainClear'));
    expect(byId(document, 'hDomain').hidden).toBe(true);
  });

  it("tells what changed over the period, from the server's sentences", async () => {
    const document = await home('#history');

    expect(asked).toEqual([{ from: { track: 'feat/refund', at: panel.tracks[0]!.points[1]!.at }, to: { track: 'feat/refund', at: panel.tracks[0]!.points[3]!.at } }]);
    expect(byId(document, 'hRange').textContent).toMatch(/^Between .+ and .+, on feat\/refund · drag on the curve to choose$/);
    expect(document.querySelector('#hChanges li')?.textContent).toBe('+4mostly ordering (+3)Scenarios: 10 → 14');
  });

  it('tells what changed over the range dragged across the curve', async () => {
    const document = await home('#history/scenarios');
    const chart = byId(document, 'hChart');
    Object.defineProperty(chart, 'getBoundingClientRect', { value: () => ({ left: 0, top: 0, width: 960, height: 280 }) });

    chart.dispatchEvent(new window.MouseEvent('mousedown', { clientX: 959, bubbles: true }) as unknown as Event);
    window.dispatchEvent(new window.MouseEvent('mouseup', { clientX: 500 }));
    await window.happyDOM.waitUntilComplete();

    expect(document.querySelector('#hChart .sel')).not.toBeNull();
    expect(asked.at(-1)).toEqual({ from: { track: 'feat/refund', at: panel.tracks[0]!.points[2]!.at }, to: { track: 'feat/refund', at: panel.tracks[0]!.points[3]!.at } });
  });

  it("tells, against the compared track, what the branch's last point brings over main's", async () => {
    const document = await home('#history');

    await click(document.querySelector('[data-changes="versus"]'));

    expect(document.querySelector('[data-changes="versus"]')?.textContent).toBe('Against main');
    expect(asked.at(-1)).toEqual({ from: { track: 'main', at: panel.tracks[1]!.points[2]!.at }, to: { track: 'feat/refund', at: panel.tracks[0]!.points[3]!.at } });
    expect(byId(document, 'hRange').textContent).toMatch(/^feat\/refund on .+, against main on .+$/);
  });

  it('offers only the reading over time without a compared track', async () => {
    const document = await home('#history');
    const compare = byId(document, 'hCompare') as HTMLSelectElement;

    compare.value = '';
    compare.dispatchEvent(new window.Event('change') as unknown as Event);

    expect(byId(document, 'hChangesMode').hidden).toBe(true);
  });

  it('gives the desk back', async () => {
    const document = await home('#history');

    await click(byId(document, 'hBack'));

    expect(byId(document, 'history').hidden).toBe(true);
    expect(byId(document, 'tiles').hidden).toBe(false);
  });

  it('shows the scenarios read whole in place of the rating, opening their curve only once the history keeps them', async () => {
    const counted = { ...glance, gauges: [...glance.gauges, { key: 'quality' as const, percent: 87 }, { key: 'semantic' as const, percent: 29, covered: 61, total: 211 }] };
    const render = async (shown: typeof panel): Promise<Document> => {
      window = new Window({ url: 'http://localhost/projects/shop/home' });
      Object.assign(window, { fetch: () => new Promise(() => undefined) });
      window.document.write(withServedScriptsInlined(renderProjectHome({ hasRun: true, project: 'shop', canRun: true, locale: 'en', glance: counted, history: { panel: shown }, addresses: projectAddresses('shop') })));
      await window.happyDOM.waitUntilComplete();
      return window.document as unknown as Document;
    };
    const keeping = { ...panel, metrics: [...panel.metrics, 'semantic' as const] };

    const before = await render(panel);
    expect(Array.from(before.querySelectorAll('.gauge .gauge-l')).map((label) => label.textContent)).toEqual(['Case coverage', 'Semantic scenarios']);
    expect(Array.from(before.querySelectorAll('.gauge')).at(-1)?.querySelector('.gauge-f')?.textContent).toBe('61/211');
    expect(Array.from(before.querySelectorAll('.gauge[data-metric]')).map((gauge) => gauge.getAttribute('data-metric'))).toEqual(['cases']);
    await window.happyDOM.close();

    const after = await render(keeping);
    expect(Array.from(after.querySelectorAll('.gauge[data-metric]')).map((gauge) => gauge.getAttribute('data-metric'))).toEqual(['cases', 'semantic']);
  });

  it('is absent without a history', async () => {
    window = new Window({ url: 'http://localhost/' });
    Object.assign(window, { fetch: () => new Promise(() => undefined) });
    window.document.write(withServedScriptsInlined(renderProjectHome({ hasRun: true, project: 'shop', canRun: true, locale: 'en', glance })));
    await window.happyDOM.waitUntilComplete();

    expect(window.document.getElementById('historyOpen')).toBeNull();
    expect(window.document.querySelector('.gauge[data-metric]')).toBeNull();
  });
});

describe('the offer to rebuild the past', () => {
  async function homeWithout(history: ProjectHistoryView | undefined, statuses: unknown[]) {
    window = new Window({ url: 'http://localhost/projects/shop/home' });
    const posted: string[] = [];
    let reloaded = 0;
    const fetch = (address: string, init?: { method?: string }): Promise<unknown> => {
      if (address !== '/backfill') return new Promise(() => undefined);
      if (init?.method === 'POST') posted.push(address);
      const status = statuses.length > 1 ? statuses.shift() : statuses[0];
      return Promise.resolve({ json: () => Promise.resolve(status) });
    };
    Object.assign(window, { fetch });
    Object.defineProperty(window.location, 'reload', { value: () => (reloaded += 1), configurable: true });
    const addresses = { ...projectAddresses('shop'), backfill: '/backfill' };
    window.document.write(withServedScriptsInlined(renderProjectHome({ hasRun: true, project: 'shop', canRun: true, locale: 'en', glance, addresses, ...(history ? { history } : {}) })));
    await window.happyDOM.waitUntilComplete();
    return { document: window.document as unknown as Document, posted, reloaded: () => reloaded };
  }

  it('is made while the project has no history, and follows the rebuilding to the end', async () => {
    const { document, posted, reloaded } = await homeWithout(undefined, [{ state: 'idle', done: 0, total: 0 }, { state: 'idle' }, { state: 'running', done: 3, total: 58 }, { state: 'done', done: 58, total: 58 }]);

    expect(document.querySelector('.backfill-text')?.textContent).toMatch(/^No history yet for this project\. Rebuild the last 3 months from git/);
    (document.querySelector('.backfill-go') as HTMLElement).click();
    await window.happyDOM.waitUntilComplete();

    expect(posted).toEqual(['/backfill']);
    expect(document.querySelector('.backfill-text')?.textContent).toBe('Rebuilding the past from git… 3 / 58 commits');
    await new Promise((resolve) => setTimeout(resolve, 1100));
    await window.happyDOM.waitUntilComplete();
    expect(reloaded()).toBe(1);
  });

  it('says why the rebuilding failed, in the words of the command', async () => {
    const { document } = await homeWithout(undefined, [{ state: 'idle' }, { state: 'failed', done: 0, total: 0, reason: 'Unknown command: history' }]);

    (document.querySelector('.backfill-go') as HTMLElement).click();
    await window.happyDOM.waitUntilComplete();

    expect(document.querySelector('.backfill-text')?.textContent).toBe('The rebuilding failed: Unknown command: history');
    expect(document.getElementById('backfillOffer')?.classList.contains('failed')).toBe(true);
  });

  it('says a single run is recorded, not that there is no history', async () => {
    // The offer to rebuild lapses a month after the first run: the day is fixed, lest the test expire with the calendar.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-26T09:00:00.000Z') });
    try {
      const { document } = await homeWithout({ recorded: { runs: 1, since: '2026-10-24T18:30:00.000Z' } }, [{ state: 'idle' }]);

      expect(document.querySelector('.backfill-text')?.textContent).toMatch(/^Only one run recorded, on October 24: the curve starts with the next\. Rebuild the last 3 months/);
    } finally {
      vi.useRealTimers();
    }
  });

  it('says when the history starts while it is short', async () => {
    const young = historyPanelOf([{ name: 'main', snapshots: [measured(10, 8, 2), measured(2, 9, 3)] }], 'main')!;
    const { document } = await homeWithout({ panel: young, recorded: { runs: 2, since: young.tracks[0]!.points[0]!.at } }, [{ state: 'idle' }]);

    expect(document.querySelector('.backfill-text')?.textContent).toMatch(/^Its history starts on .+\. Rebuild the last 3 months/);
  });

  it('is no longer made once the past was rebuilt: what is short then is the project itself', async () => {
    const young = historyPanelOf([{ name: 'main', snapshots: [measured(10, 8, 2), measured(2, 9, 3)] }], 'main')!;
    const { document } = await homeWithout({ panel: young, recorded: { runs: 2, since: young.tracks[0]!.points[0]!.at }, rebuilt: true }, [{ state: 'idle' }]);

    expect(document.getElementById('backfillOffer')).toBeNull();
  });

  it('is no longer made once the history covers a month', async () => {
    // The panel of these tests starts 120 days ago.
    const { document } = await homeWithout({ panel, recorded: { runs: 4, since: panel.tracks[0]!.points[0]!.at } }, [{ state: 'idle' }]);

    expect(document.getElementById('backfillOffer')).toBeNull();
  });
});

