// @vitest-environment happy-dom
import { h, render } from 'preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../../src/i18n';
import { PageContextRoot, pageContextOf } from '../../../../../../src/report/shell/start/page-context';
import { FrontUseCaseSheet } from '../../../../../../src/report/pages/run-report/front/use-cases/FrontUseCaseSheet';
import type { FrontUseCaseSheetScreen } from '../../../../../../src/report/pages/run-report/front/use-cases/front-use-case-sheet';

const translate = createTranslator(CATALOGS.en, 'en');

const sheet: FrontUseCaseSheetScreen = {
  name: 'Cancel an order',
  eyebrow: { key: 'action.dialog.eyebrow', params: { domain: 'Orders' } },
  figures: [],
  cases: [
    {
      tone: '',
      label: { key: 'case.nominal' },
      status: { tone: 'ok', text: { key: 'common.covered' } },
      outcomes: [],
      facts: [],
      authentications: [],
      scenarios: '2',
    },
    {
      tone: 'row-miss',
      label: { key: 'case.outage' },
      status: { tone: 'miss', text: { key: 'common.untested' } },
      outcomes: [],
      facts: [],
      authentications: [],
      scenarios: '',
    },
  ],
  dependencies: null,
  rights: [],
  effects: [],
  genericNote: null,
  undeclared: null,
  unverified: null,
  startsOn: { key: 'front.useCase.startsOn' as const, params: { pages: { list: ['/orders/:orderId'], as: 'comma' as const } } },
  played: [{ key: 'orders/cancel.feature:3|A customer cancels an order', scenario: 'A customer cancels an order' }],
};

function drawn(onScenario: (key: string) => void = () => undefined): HTMLElement {
  document.body.innerHTML = '<div id="detailBody"></div>';
  const body = document.getElementById('detailBody')!;
  render(h(PageContextRoot.Provider, { value: pageContextOf('en', translate as never) }, h(FrontUseCaseSheet, { sheet, onScenario })), body);
  return body;
}

const clean = (value: string | null | undefined) => (value ?? '').replace(/\s+/g, ' ').trim();
const texts = (root: Element, selector: string) => Array.from(root.querySelectorAll(selector)).map((element) => clean(element.textContent));

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the sheet of a use case of the screen, drawn', () => {
  it('names the use case under its domain, and the page it starts on in place of a constant', () => {
    const body = drawn();

    expect([clean(body.querySelector('.eyebrow')?.textContent), body.querySelector('h3.uc-dlg-h')?.textContent, clean(body.querySelector('.sheet-meta')?.textContent)]).toEqual([
      'Use case · Orders',
      'Cancel an order',
      'Starts on /orders/:orderId',
    ]);
  });

  it('lists its cases with their status and scenarios, without a column of codes', () => {
    const body = drawn();

    expect(texts(body, 'table.cases th')).toEqual(['Case', 'Status', 'Scen.']);
    expect(Array.from(body.querySelectorAll('table.cases tbody tr')).map((row) => texts(row, 'td'))).toEqual([
      ['nominal', '✓ covered', '2'],
      ['API down', 'Not tested', ''],
    ]);
  });

  it('opens a scenario that plays it among the scenarios', () => {
    const onScenario = vi.fn();
    const body = drawn(onScenario);

    body.querySelector<HTMLElement>('.uc-played a')?.click();

    expect(texts(body, '.uc-played a')).toEqual(['A customer cancels an order']);
    expect(onScenario).toHaveBeenCalledWith('orders/cancel.feature:3|A customer cancels an order');
  });
});
