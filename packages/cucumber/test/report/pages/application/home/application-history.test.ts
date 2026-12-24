import { Window } from '../../../page-window';
import { afterEach, describe, expect, it } from 'vitest';
import { applicationPanelOf } from '../../../../../src/workspace/history/trends/application-panel';
import { applicationTrendsOf } from '../../../../../src/workspace/history/trends/application-trends';
import type { MeasuredPoint } from '../../../../../src/workspace/history/trends/home-trends';
import type { ProjectChoice } from '../../../../../src/workspace/registry/applications/project-choices';
import { renderApplicationHome, type ApplicationService } from '../../../../../src/report/pages/application/home/application-home-page';
import { withServedScriptsInlined } from '../../../shell/served/served-scripts-inlined';

let window: Window;

afterEach(async () => {
  await window.happyDOM.close();
});

const now = new Date();
const daysAgo = (days: number): string => new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
const point = (days: number, scenarios: number, cases: [number, number], semanticPercent: number): MeasuredPoint => ({
  at: daysAgo(days),
  measures: { scenarios, cases: { covered: cases[0], total: cases[1] }, semanticPercent },
});
const services = [
  { name: 'api', points: [point(10, 100, [40, 100], 50), point(4, 110, [60, 100], 60)] },
  { name: 'front', points: [point(2, 12, [5, 10], 80)] },
];
const project = (id: string): ProjectChoice => ({ id, name: id, path: `/work/${id}`, live: true, current: false, application: 'Acme' });
const rows: ApplicationService[] = [
  { project: project('api'), glance: { scenarios: 110, gauges: [{ key: 'cases', percent: 60, covered: 60, total: 100 }, { key: 'quality', percent: 60 }] } },
  { project: project('front'), glance: { scenarios: 12, gauges: [{ key: 'cases', percent: 50, covered: 5, total: 10 }, { key: 'quality', percent: 80 }] } },
];

async function home(hash = '', given = services): Promise<Document> {
  window = new Window({ url: `http://localhost/applications/Acme/${hash}` });
  Object.assign(window, { fetch: () => new Promise(() => undefined) });
  const history = applicationPanelOf('Acme', given);
  const trends = applicationTrendsOf(given, now);
  window.document.write(withServedScriptsInlined(renderApplicationHome('Acme', rows.map((row) => row.project), rows, 'fr', now, { ...(trends ? { trends } : {}), ...(history ? { history } : {}) })));
  await window.happyDOM.waitUntilComplete();
  return window.document as unknown as Document;
}

const click = async (element: Element | null): Promise<void> => {
  (element as HTMLElement).click();
  window.dispatchEvent(new window.Event('hashchange'));
  await window.happyDOM.waitUntilComplete();
};

describe("an application's History panel, opened from its gauges", () => {
  it('opens in large on the measure of the gauge clicked, in place of the services', async () => {
    const document = await home();

    await click(document.querySelector('#applicationGauges .gauge[data-metric="cases"]'));

    expect(window.location.hash).toBe('#history/cases');
    expect((document.getElementById('history') as HTMLElement).hidden).toBe(false);
    expect((document.getElementById('services') as HTMLElement).hidden).toBe(true);
    expect(document.getElementById('hBack')?.textContent).toBe('← Acme');
  });

  it('marks on the curve each service joining it by a number and its name, nothing more', async () => {
    const document = await home('#history/cases');

    expect(Array.from(document.querySelectorAll('#hChart .join-mark')).map((mark) => `${mark.querySelector('.join-n')?.textContent} ${mark.querySelector('.join-name')?.textContent}`)).toEqual(['1 front']);
    expect(document.querySelector('#hChart')?.textContent).not.toContain('scénarios');
  });

  it('tells under the curve, for each join, its day and what the service brought to the measure shown', async () => {
    const document = await home('#history/cases');
    const joins = (): string[] => Array.from(document.querySelectorAll('#hJoins li')).map((item) => (item.textContent ?? '').replace(/\s+/g, ' ').trim());

    expect(joins()).toEqual([expect.stringMatching(/^1 front · \d+ \S+ · cas 5\/10$/)]);

    await click(document.querySelector('.metric[data-metric="scenarios"]'));

    expect(joins()).toEqual([expect.stringMatching(/^1 front · \d+ \S+ · \+12 scénarios$/)]);
  });

  it('leaves out of its list a join from before the curve of the measure shown begins', async () => {
    const unmeasured = (days: number, scenarios: number): MeasuredPoint => ({ at: daysAgo(days), measures: { scenarios, semanticPercent: 40 } });
    const later = [{ name: 'api', points: [unmeasured(10, 100), point(4, 110, [60, 100], 60)] }, { name: 'user', points: [unmeasured(8, 5)] }, services[1]!];
    const document = await home('#history/cases', later);
    const listed = (): string[] => Array.from(document.querySelectorAll('#hJoins li')).map((item) => item.textContent ?? '');

    expect(listed().map((text) => text.split(' · ')[0])).toEqual(['2 front']);

    await click(document.querySelector('.metric[data-metric="scenarios"]'));

    expect(listed().map((text) => text.split(' · ')[0])).toEqual(['1 user', '2 front']);
  });

  it('brings out the line of a join while its entry under the curve is hovered', async () => {
    const document = await home('#history/cases');

    document.querySelector('#hJoins li')?.dispatchEvent(new window.MouseEvent('mouseenter') as unknown as Event);

    expect(document.querySelector('#hChart .join-mark')?.classList.contains('on')).toBe(true);
  });

  it('writes the counts its percentages sum, under the tab and on hover', async () => {
    const document = await home('#history/cases');

    expect(document.querySelector('.metric[data-metric="cases"] small')?.textContent).toBe('65/110');
    const dots = document.querySelectorAll('#hChart .dot.own');
    dots[dots.length - 1]?.dispatchEvent(new window.MouseEvent('mouseenter') as unknown as Event);

    expect(document.getElementById('hTip')?.textContent).toContain('Couverture des cas 59,1% (65/110)');
  });

  it('keeps its dots shown while the curve has few points', async () => {
    const document = await home('#history/cases');

    expect(document.querySelector('#hChart')?.classList.contains('dense')).toBe(false);
  });

  it('leaves the jump of a service joining out of how far each measure moved', async () => {
    const document = await home('#history');

    const moved = Array.from(document.querySelectorAll('.metric')).map((tab) => `${tab.getAttribute('data-metric')} ${tab.querySelector('em')?.textContent}`);

    expect(moved).toEqual(['scenarios +10', 'cases +18,2 pts', 'quality +8,8 pts']);
  });

  it('says at the point where a service joined that it joined, rather than how far the curve moved', async () => {
    const document = await home('#history/cases');
    const dots = document.querySelectorAll('#hChart .dot.own');

    dots[dots.length - 1]?.dispatchEvent(new window.MouseEvent('mouseenter') as unknown as Event);

    expect(document.getElementById('hTip')?.textContent).toContain('front entre dans la courbe');
    expect(document.getElementById('hTip')?.textContent).not.toContain('précédent');
  });
});
