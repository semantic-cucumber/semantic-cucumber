// @vitest-environment happy-dom
import { CATALOGS, createTranslator } from '../../../../../../../src/i18n';
import { h, render } from 'preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Ways } from '../../../../../../../src/report/pages/run-report/back/home/sections/Ways';
import { PageContextRoot, pageContextOf } from '../../../../../../../src/report/shell/start/page-context';
import type { WaysScreen } from '../../../../../../../src/report/pages/run-report/shared/way/way-view';

const translate = createTranslator(CATALOGS.en, 'en');

const ways: WaysScreen = {
  intro: [{ key: 'ways.intro' }],
  cards: [
    {
      step: 'the customer pays',
      failing: true,
      ways: [
        {
          name: 'by card',
          byDefault: null,
          dot: 'failed',
          count: { key: 'ways.failedOf', params: { failed: 1, total: 1 } },
          countFails: true,
          runs: [{ key: 'orders/pay.feature:3|Pay', way: 'by card', name: 'Pay', status: 'failed' }],
        },
      ],
    },
  ],
};

function drawn(shown: WaysScreen | null, actions: Record<string, unknown> = {}): void {
  document.body.innerHTML = '<div id="home"></div>';
  render(h(PageContextRoot.Provider, { value: pageContextOf('en', translate as never, actions) }, h(Ways, { ways: shown })), document.getElementById('home')!);
}

const element = (selector: string) => document.querySelector<HTMLElement>(selector);

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the ways of doing on the home of a run', () => {
  it('draws its cards by itself, with nothing lent by the page', () => {
    drawn(ways);

    expect(element('#homeWaysSec')?.hidden).toBe(false);
    expect(element('#homeWays .way-cards__card--failing .way-cards__step')?.textContent).toBe('the customer pays');
    expect(element('#homeWays .run-chip')?.textContent).toBe('Pay');
  });

  it('says what the ways are, then how they were played, folded', () => {
    drawn(ways);

    const intro = element('#homeWaysSub')!;
    expect(intro.dataset.shown).toBe('ways.intro');
    expect(intro.firstChild?.textContent).toBe(`${translate('ways.intro')} `);
    expect([element('#homeWaysSub details.fh-more summary')?.textContent, element('#homeWaysSub details.fh-more p')?.textContent]).toEqual([
      translate('front.more.howPlayed'),
      translate('ways.how'),
    ]);
  });

  it('opens the scenario of a run, as its way ran it', () => {
    const open = vi.fn();
    drawn(ways, { wayReport: { open } });

    element('#homeWays .run-chip')!.click();

    expect(open).toHaveBeenCalledWith('orders/pay.feature:3|Pay', 'by card');
  });

  it('hides the section, empty, when no step is done several ways', () => {
    drawn(null);

    expect([element('#homeWaysSec')?.hidden, element('#homeWaysSub')?.innerHTML, element('#homeWays')?.innerHTML]).toEqual([true, '', '']);
  });
});
