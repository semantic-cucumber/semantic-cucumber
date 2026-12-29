// @vitest-environment happy-dom
import { CATALOGS, createTranslator } from '../../../../../../../../src/i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReportModel } from '../../../../../../../../src/model/judgements/project/model';
import { NO_NAVIGATION } from '../../../../../../../../src/report/shell/navigation/page-link';
import { pageContextOf } from '../../../../../../../../src/report/shell/start/page-context';
import { takeOverScreens } from '../../../../../../../../src/report/shell/start/take-over';
import { SystemsScreen } from '../../../../../../../../src/report/pages/run-report/back/explorer/screens/systems/SystemsScreen';

const translate = createTranslator(CATALOGS.en, 'en');

const model = {
  scenarios: [],
  scenariosWithOneAct: [],
  execution: null,
  pages: [],
  systems: [
    { name: 'payments', family: 'partner', observed: true },
    { name: 'outbox', family: 'mail', observed: false },
  ],
} as unknown as ReportModel;

function openSystems(given: ReportModel = model): ReturnType<typeof vi.fn> {
  const openSystem = vi.fn();
  document.body.innerHTML = '<div id="exploreSystems" data-screen="systems" data-screen-model></div>';
  takeOverScreens(
    { systems: SystemsScreen as never },
    document,
    pageContextOf('en', translate as never, {}, undefined, { navigation: NO_NAVIGATION, commands: { openSystem } }),
    given,
  );
  return openSystem;
}

const element = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const cards = () => Array.from(document.querySelectorAll<HTMLElement>('.system-card')).map((card) => decodeURIComponent(card.dataset.system ?? ''));
const typed = (text: string) => {
  (element('#systemText') as HTMLInputElement).value = text;
};
const chosen = (family: string) => {
  (element('#systemNature') as HTMLSelectElement).value = family;
};

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the cards of the systems in components', () => {
  it('offers every nature, and all of them first', () => {
    openSystems();

    expect(Array.from(document.querySelectorAll<HTMLOptionElement>('#systemNature option')).map((option) => option.value)).toEqual(['', 'mail', 'partner']);
  });

  it('reads both filters whichever of them the reader changed', () => {
    openSystems();

    typed('pay');
    element('#systemText').dispatchEvent(new Event('input'));
    expect(cards()).toEqual(['payments']);
    typed('');
    chosen('mail');
    element('#systemNature').dispatchEvent(new Event('change'));
    expect(cards()).toEqual(['outbox']);
  });

  it('says so when no system matches', () => {
    openSystems();

    typed('nothing like it');
    element('#systemText').dispatchEvent(new Event('change'));

    expect(element('#systemCards .muted').textContent).toBe(translate('systems.none'));
  });

  it('marks a third party no scenario ever observed', () => {
    openSystems();

    expect(
      Array.from(document.querySelectorAll<HTMLElement>('.system-card .system-card__badge--never-observed')).map((badge) => badge.closest<HTMLElement>('.system-card')!.dataset.system),
    ).toEqual(['outbox']);
  });

  it('greys a figure at zero: a system no scenario touches counts nothing', () => {
    openSystems();

    expect(Array.from(document.querySelectorAll('.system-card[data-system="payments"] .system-card__stats > div')).map((figure) => figure.className)).toEqual([
      'system-card__stat system-card__stat--zero',
      'system-card__stat system-card__stat--zero',
      'system-card__stat system-card__stat--zero',
      'system-card__stat system-card__stat--zero',
    ]);
  });

  it('opens the sheet of a system on a click, on Enter and on Space, not on another key', () => {
    const openSystem = openSystems();
    const card = element('.system-card[data-system="payments"]');

    card.click();
    for (const key of ['Enter', ' ', 'a']) card.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));

    expect(openSystem.mock.calls).toEqual([['payments'], ['payments'], ['payments']]);
  });

  it('leaves on its container the cards it shows, for the guard to read', () => {
    openSystems();
    typed('pay');
    element('#systemText').dispatchEvent(new Event('input'));

    expect((element('#exploreSystems') as HTMLElement & { shownView?: { count: unknown } }).shownView?.count).toEqual({
      key: 'systems.found',
      params: { count: 1 },
    });
  });
});

describe("a front's report", () => {
  it('keeps the head of the view, no nature to choose, and no card', () => {
    openSystems({ ...model, pages: [{ kind: 'page', name: 'Cart' }] } as unknown as ReportModel);

    expect(document.querySelectorAll('#systemNature option')).toHaveLength(0);
    expect(element('#systemCards').children).toHaveLength(0);
    expect(element('#systemCount').textContent).toBe('');
  });
});
