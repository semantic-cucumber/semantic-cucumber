// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createReportAddress } from '../../../../src/report/shell/navigation/report-address';
import type { ReportAddress } from '../../../../src/report/shell/navigation/page-link';
import { createReportNavigation } from '../../../../src/report/shell/navigation/report-navigation';

const translate = (key: string, params?: Record<string, unknown>) => (params ? `${key} ${JSON.stringify(params)}` : key);

const flush = () => new Promise((resolve) => setTimeout(resolve));

function opened(hash: string, search = '') {
  history.replaceState(null, '', `/report.html${search}${hash}`);
  const navigation = createReportNavigation(window, createReportAddress(), () => translate);
  const applied: ReportAddress[] = [];
  let shown: ReportAddress = {};
  navigation.describe(() => shown);
  navigation.onApply((address) => applied.push(address));
  return { navigation, applied, show: (address: ReportAddress) => (shown = address) };
}

// Each test's navigation listens to the one window: the next test must not hear it rewrite the address.
const listening: [string, EventListenerOrEventListenerObject][] = [];
const listen = window.addEventListener.bind(window);

beforeEach(() => {
  document.body.innerHTML = '';
  window.addEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options?: AddEventListenerOptions) => {
    listening.push([type, listener]);
    listen(type, listener, options);
  }) as typeof window.addEventListener;
});

afterEach(() => {
  document.documentElement.removeAttribute('data-embed');
  listening.splice(0).forEach(([type, listener]) => window.removeEventListener(type, listener));
  window.addEventListener = listen;
});

describe("the report's navigation", () => {
  it('records nothing before it starts: the first renders leave the address the page was opened on', async () => {
    const { navigation, show } = opened('#tab=rights');

    show({ tab: 'explorer' });
    navigation.record(true);
    await flush();

    expect(location.hash).toBe('#tab=rights');
  });

  it('applies at its start the address the page was opened on, then writes back what the page shows', async () => {
    const { navigation, applied, show } = opened('#tab=rights&scenario=orders%2Fplace.feature%3A12');
    show({ tab: 'rights' });
    const entries = history.length;

    navigation.start();
    await flush();

    expect([applied, location.hash, history.length]).toEqual([[{ tab: 'rights', scenario: 'orders/place.feature:12' }], '#tab=rights', entries]);
  });

  it('writes back an address applied once the screens it changed are drawn again, not before', async () => {
    const { navigation, show } = opened('#tab=explorer&explore=incomplete&problem=unassertedEffect');
    show({ tab: 'explorer' });
    navigation.onApply((address) => {
      void Promise.resolve().then(() => show({ tab: 'explorer', explore: address.explore, problem: address.problem }));
    });

    navigation.start();
    await flush();

    expect(location.hash).toBe('#tab=explorer&explore=incomplete&problem=unassertedEffect');
  });

  it("makes one entry of the history of one gesture's several records, a new one if any of them asked", async () => {
    const { navigation, show } = opened('#tab=summary');
    show({ tab: 'summary' });
    navigation.start();
    const entries = history.length;

    show({ tab: 'explorer', explore: 'scenario' });
    navigation.record(false);
    navigation.record(true);
    navigation.record(false);
    await flush();

    expect([location.hash, history.length]).toEqual(['#tab=explorer&explore=scenario', entries + 1]);
  });

  it('forgets what was recorded while an address applied: a record right after it makes no entry of the history', async () => {
    const { navigation, show } = opened('#tab=summary');
    show({ tab: 'summary' });
    navigation.onApply(() => navigation.record(true));
    navigation.start();
    const entries = history.length;

    show({ tab: 'rights' });
    navigation.record(false);
    await flush();

    expect([location.hash, history.length]).toEqual(['#tab=rights', entries]);
  });

  it('keeps the language and the embedding the address was opened with', async () => {
    const { navigation, show } = opened('#tab=explorer&lang=fr');
    navigation.start();

    show({ tab: 'rights' });
    navigation.record(false);
    await flush();

    expect(location.hash).toBe('#tab=rights&lang=fr');
  });

  it('applies the address Back leads to, the reader brought back where they had scrolled', async () => {
    const { navigation, applied, show } = opened('#tab=summary');
    show({ tab: 'summary' });
    navigation.start();
    window.scrollTo(0, 420);
    window.dispatchEvent(new Event('scroll'));
    show({ tab: 'rights' });
    navigation.record(true);
    await flush();
    window.scrollTo(0, 0);

    history.replaceState(null, '', '#tab=summary');
    window.dispatchEvent(new PopStateEvent('popstate'));
    await new Promise((resolve) => requestAnimationFrame(resolve));

    expect([applied.at(-1), window.scrollY]).toEqual([{ tab: 'summary' }, 420]);
  });

  it('says what an address names that the report does not hold, in a banner the reader closes', () => {
    const { navigation } = opened('#scenario=orders%2Flost.feature%3A3');
    navigation.onApply((address) => {
      if (address.scenario) navigation.miss(address.scenario);
    });

    navigation.start();
    const said = document.getElementById('navMiss')?.firstChild?.textContent;
    document.querySelector<HTMLElement>('#navMiss button')!.click();

    expect([said, document.getElementById('navMiss')]).toEqual(['address.notFound {"what":"orders/lost.feature:3"}', null]);
  });

  it('takes the banner away once an address names nothing missing', () => {
    const { navigation } = opened('#scenario=orders%2Flost.feature%3A3');
    let missing = true;
    navigation.onApply((address) => {
      if (missing && address.scenario) navigation.miss(address.scenario);
    });
    navigation.start();

    missing = false;
    window.dispatchEvent(new PopStateEvent('popstate'));

    expect(document.getElementById('navMiss')).toBeNull();
  });

  it('reads the same location in another language', () => {
    const { navigation } = opened('#tab=rights', '?lang=en');

    expect(navigation.inLanguage('fr')).toEqual({ search: '', hash: '#tab=rights&lang=fr' });
  });
});

describe('the report embedded, its one view alone', () => {
  const page = () => {
    document.body.innerHTML = `<main><div id="boxFit"></div><div id="usecaseBox"><p>box</p></div><dialog id="ucPayloadDlg"></dialog></main>`;
  };

  it('shows the view embedded, the Box and its frame moved into a root of their own, the dialogs into the body', () => {
    page();
    const { navigation, applied, show } = opened('', '?embed=box&scenario=orders%2Fplace.feature%3A12');
    show({ scenario: 'orders/place.feature:12', view: 'box' });

    navigation.start();

    expect([
      applied[0]?.view,
      document.documentElement.dataset.embed,
      Array.from(document.getElementById('embedRoot')!.children).map((child) => child.id),
      document.getElementById('ucPayloadDlg')!.parentElement,
    ]).toEqual(['box', 'box', ['boxFit', 'usecaseBox'], document.body]);
  });

  it('says the scenario is not there when the address names none, or one the report lacks', () => {
    page();
    const { navigation } = opened('', '?embed=box');

    navigation.start();

    expect(document.querySelector('#embedRoot .embed-message')?.textContent).toBe('embed.noScenario {"scenario":"—"}');
  });

  it('says the scenario does not show the view embedded', () => {
    page();
    const { navigation, show } = opened('', '?embed=replay&scenario=orders%2Fplace.feature%3A12');
    show({ scenario: 'orders/place.feature:12', view: 'box' });

    navigation.start();

    expect(document.querySelector('#embedRoot .embed-message')?.textContent).toBe('embed.noView {"view":"view.replay","scenario":"orders/place.feature:12"}');
  });
});
