// @vitest-environment happy-dom
import { CATALOGS } from '../../../../src/i18n';
import { afterEach, describe, expect, it } from 'vitest';
import { pageFactsOf } from '../../../../src/report/pages/run-report/document/page-facts';
import { LOCALE_STORAGE_KEY, readerLocaleOf, startReportPage } from '../../../../src/report/shell/start/page-start';

// The start of a report's page (13·3): its language, its navigation and the bridge its screens read, from what Node
// wrote in it.
const known = (locale: string) => locale === 'en' || locale === 'fr';

afterEach(() => {
  delete (window as unknown as Record<string, unknown>)['__reportPage'];
  document.head.innerHTML = '';
  document.body.innerHTML = '';
  document.body.className = '';
  localStorage.clear();
  history.replaceState(null, '', '/');
});

function pageOf(facts: Parameters<typeof pageFactsOf>[0], model: object = {}, served = false): void {
  if (served) document.head.innerHTML = '<meta name="semantic-cucumber" content="served">';
  document.body.innerHTML = [
    `<script id="report" type="application/json">${JSON.stringify(model)}</script>`,
    `<script id="pageFacts" type="application/json">${JSON.stringify(pageFactsOf(facts))}</script>`,
    `<script id="catalogs" type="application/json">${JSON.stringify(CATALOGS)}</script>`,
  ].join('');
}

describe('the language a report reads in (13·3)', () => {
  it("is the run's when the reader named and kept none", () => {
    expect(readerLocaleOf({ besideRail: false, named: undefined, kept: null, run: 'fr', known })).toBe('fr');
  });

  it('is the one the address names, before the one kept from a previous visit', () => {
    expect([
      readerLocaleOf({ besideRail: false, named: 'en', kept: 'fr', run: 'fr', known }),
      readerLocaleOf({ besideRail: false, named: undefined, kept: 'en', run: 'fr', known }),
    ]).toEqual(['en', 'en']);
  });

  it("is the run's beside the rail, whatever the reader named, and ignores a language the page does not carry", () => {
    expect([
      readerLocaleOf({ besideRail: true, named: 'en', kept: 'en', run: 'fr', known }),
      readerLocaleOf({ besideRail: false, named: 'xx', kept: 'yy', run: 'fr', known }),
    ]).toEqual(['fr', 'fr']);
  });
});

describe('the start of a report page (13·3)', () => {
  it('reads in the language kept from a previous visit, and says it to the document', () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, 'fr');
    pageOf({ runLocale: 'en' });

    const bridge = startReportPage(window)!;

    expect([bridge.locale, document.documentElement.lang, document.title]).toEqual(['fr', 'fr', CATALOGS.fr['report.documentTitle']]);
  });

  it('gives the screens the model, the links between services, and the run as executed or not', () => {
    pageOf({ runLocale: 'en', crossLinks: [{ eventId: 'e' }] }, { execution: { byScenario: {} } });

    const bridge = startReportPage(window)!;

    expect([bridge.model, bridge.actions?.['crossLinks'], bridge.actions?.['executed'], bridge.actions?.['domainCoverage']]).toEqual([
      { execution: { byScenario: {} } },
      [{ eventId: 'e' }],
      true,
      false,
    ]);
  });

  it('lends the addresses that write to the server only to a page the server answers', () => {
    const facts = { runLocale: 'en', domainTagsAddress: '/tags', sequenceDeclarationAddress: '/declare' };
    pageOf(facts);
    const onFile = startReportPage(window)!;
    pageOf(facts, {}, true);
    const served = startReportPage(window)!;

    expect([onFile.place?.tagsAddress, (onFile.actions?.['sequenceSetup'] as { declarationAddress: unknown }).declarationAddress]).toEqual([null, null]);
    expect([
      served.place?.served,
      served.place?.tagsAddress,
      (served.actions?.['sequenceSetup'] as { declarationAddress: unknown }).declarationAddress,
    ]).toEqual([true, '/tags', '/declare']);
  });

  it('keeps the language the reader chooses for the next visit, and names it in the address', () => {
    pageOf({ runLocale: 'en' });
    const bridge = startReportPage(window)!;
    Object.defineProperty(window.location, 'reload', { configurable: true, value: () => undefined });

    (bridge.actions?.['switchLocale'] as (code: string) => void)('fr');

    expect([localStorage.getItem(LOCALE_STORAGE_KEY), new URLSearchParams(location.search).get('lang') ?? location.hash]).toEqual([
      'fr',
      expect.stringContaining('fr'),
    ]);
  });

  it('starts nothing on a page Node did not write', () => {
    document.body.innerHTML = '<section id="p-home"></section>';

    expect([startReportPage(window), (window as unknown as Record<string, unknown>)['__reportPage']]).toEqual([undefined, undefined]);
  });

  it('sets the bridge on the page, where the screens and the tools find it', () => {
    pageOf({ runLocale: 'en' });

    const bridge = startReportPage(window)!;

    expect((window as unknown as Record<string, unknown>)['__reportPage']).toBe(bridge);
  });
});
