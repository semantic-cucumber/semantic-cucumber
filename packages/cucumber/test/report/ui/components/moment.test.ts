// @vitest-environment happy-dom
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { h } from 'preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderScreen } from '../../../../src/report/shell/start/render-screen';
import { pageContextOf } from '../../../../src/report/shell/start/page-context';
import { takeOverScreens } from '../../../../src/report/shell/start/take-over';
import { Moment } from '../../../../src/report/ui/components/Moment';

const AT = Date.UTC(2026, 9, 31, 20, 8);
const context = pageContextOf('en', createTranslator(CATALOGS.en, 'en') as never);

function RunEnd({ view }: { readonly view: { readonly at: number } }) {
  return h('p', null, h(Moment, { at: view.at, path: 'run.endedAt', class: 'hh-frac' }));
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('Moment', () => {
  it('writes a date as the template does, short, in the language of the page, and says it is a date', () => {
    const written = new Date(AT).toLocaleString('en', { dateStyle: 'short', timeStyle: 'short' });

    expect(renderScreen(RunEnd, { at: AT }, context)).toBe(`<p><span class="hh-frac" data-shown="run.endedAt" data-shown-as="date">${written}</span></p>`);
  });

  it('is written again by the browser, in the reader time zone, which Node could not know', () => {
    document.body.innerHTML = `<section data-screen="end">${renderScreen(RunEnd, { at: AT }, context)}</section><script type="application/json" id="endView">${JSON.stringify({ at: AT })}</script>`;
    vi.spyOn(Date.prototype, 'toLocaleString').mockReturnValue('as the reader reads it');

    takeOverScreens({ end: RunEnd }, document, context);

    expect(document.querySelector('[data-screen="end"] span')!.textContent).toBe('as the reader reads it');
  });
});
