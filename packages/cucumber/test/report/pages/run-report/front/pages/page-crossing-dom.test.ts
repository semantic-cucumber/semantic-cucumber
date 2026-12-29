// @vitest-environment happy-dom
import { h, render } from 'preact';
import { afterEach, describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../../src/i18n';
import { PageContextRoot, pageContextOf } from '../../../../../../src/report/shell/start/page-context';
import { PageCrossing } from '../../../../../../src/report/pages/run-report/front/pages/PageCrossing';
import { pageCrossingOf } from '../../../../../../src/report/pages/run-report/front/pages/page-crossing';

const translate = createTranslator(CATALOGS.en, 'en');
const action = (name: string, touched: boolean, useCases: string[] = []) => ({ role: 'button', name, copies: 1, touched, useCases });

const CART = {
  useCases: ['Place the order'],
  actions: [action('Check out', true, ['Place the order']), action('Quantity', true), action('Coupon', false)],
  declared: { touched: 1, total: 1 },
  undeclared: { touched: 1, total: 2 },
};

function drawn(opened: string[] = [], uncounted: Parameters<typeof pageCrossingOf>[2] = {}, page: { readonly of: Parameters<typeof pageCrossingOf>[0] } = { of: CART }): HTMLElement {
  document.body.innerHTML = '<div id="page"></div>';
  const body = document.getElementById('page')!;
  const leads = pageCrossingOf(page.of, (shown) => `button ${shown.name}`, uncounted)!;
  render(h(PageContextRoot.Provider, { value: pageContextOf('en', translate as never) }, h(PageCrossing, { leads, onUseCase: (name) => void opened.push(name) })), body);
  return body;
}

const clean = (value: string | null | undefined) => (value ?? '').replace(/\s+/g, ' ').trim();

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the use cases crossing a page, drawn', () => {
  it('names the use cases crossing the page, each opening its sheet', () => {
    const opened: string[] = [];
    const body = drawn(opened);

    expect(clean(body.querySelector('.fp-crossed')?.textContent)).toBe('Crossed by Place the order');
    (body.querySelector('.fp-crossed a') as HTMLElement).click();
    expect(opened).toEqual(['Place the order']);
  });

  it('heads the page with its two counts, each explained on hover, the second said estimated', () => {
    const counts = Array.from(drawn().querySelectorAll('.fp-counts .fp-count')) as HTMLElement[];

    expect(counts.map((count) => clean(count.textContent))).toEqual(['Declared actions: 1 / 1 touched', 'Undeclared actions: 1 / 2 touched, estimated figure']);
    expect(counts.map((count) => count.title.split('.')[0])).toEqual([
      'The second number counts the actions seen on screen and declared in the page',
      'Undeclared actions are collected from the screens captured during the tests',
    ]);
  });

  it('lists under their count the undeclared actions always disabled, the undeclared in bold and why the report cannot track them on hover, and what the screen showed outside every scope with how to have it counted', () => {
    const body = drawn([], {
      seenOnlyDisabled: [{ role: 'button', name: 'Download the archive' }],
      outsideScopes: [
        { role: 'button', name: 'Accept cookies', declared: false },
        { role: 'button', name: 'Save', declared: true },
      ],
    });
    const [, , disabled, outside] = Array.from(body.querySelectorAll('details.fp-lead')) as HTMLDetailsElement[];

    const summary = disabled!.querySelector('summary')!;
    expect([clean(summary.textContent), summary.querySelector('strong')?.textContent, summary.title.split('.')[0], Array.from(disabled!.querySelectorAll('li')).map((line) => clean(line.textContent))]).toEqual([
      "1 undeclared action, always disabled during the tests (outside the report's tracking)",
      'undeclared',
      'These actions are declared in no page',
      ['button Download the archive'],
    ]);
    expect([clean(outside!.querySelector('summary')?.textContent), Array.from(outside!.querySelectorAll('li')).map((line) => clean(line.textContent))]).toEqual(['2 elements seen outside every scope', ['button Accept cookies', 'button Save declared']]);
    expect(clean(outside!.querySelector('.fp-lead-note')?.textContent)).toContain('declare in the page or the layout the dialog or the menu that holds them, or widen the scope');
  });

  it('says nothing of the use cases of a page whose scope held no action, beside what its screen showed outside every scope', () => {
    const body = drawn([], { outsideScopes: [{ role: 'button', name: 'Accept cookies', declared: false }] }, { of: undefined });

    expect([body.querySelector('.fp-crossed'), body.querySelector('.fp-counts'), body.querySelectorAll('details.fp-lead').length]).toEqual([null, null, 1]);
  });

  it('folds each lead under its count, closed until the reader opens it', () => {
    const body = drawn();
    const leads = Array.from(body.querySelectorAll('details.fp-lead')) as HTMLDetailsElement[];

    expect(leads.map((lead) => [lead.open, clean(lead.querySelector('summary')?.textContent), Array.from(lead.querySelectorAll('li')).map((line) => clean(line.textContent))])).toEqual([
      [false, '1 action touched only outside a use case', ['button Quantity']],
      [false, '1 action never touched, though a use case crosses the page', ['button Coupon']],
    ]);
  });
});
