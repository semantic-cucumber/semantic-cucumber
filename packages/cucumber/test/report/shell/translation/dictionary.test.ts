import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { Window } from '../../page-window';
import { describe, expect, it } from 'vitest';
import { dictionaryAddress, dictionaryAt } from '../../../../src/report/shell/translation/dictionary';
import { serverPageClient } from '../../../../src/report/shell/served/server-page-client';
import { railScreenViewOf } from '../../../../src/report/pages/shared/rail/rail-screen-view';
import { SERVER_PAGE_MARK, STATIC_SITE_MARK } from '../../../../src/report/shell/served/served-page';
import type { PageBridge } from '../../../../src/report/shell/navigation/page-bridge';
import { withServedScriptsInlined } from '../served/served-scripts-inlined';

async function opened(mark: string, body: string, url = 'http://localhost/'): Promise<{ readonly window: Window; readonly bridge: PageBridge }> {
  const window = new Window({ url });
  window.document.write(`<!doctype html><html><head>${mark}</head><body>${withServedScriptsInlined(body)}</body></html>`);
  await window.happyDOM.waitUntilComplete();
  return { window, bridge: (window as unknown as { readonly __reportPage: PageBridge }).__reportPage };
}

describe('the dictionary of a language, served apart', () => {
  it('is asked for at an address of the server that names its language', () => {
    expect(dictionaryAddress('en')).toMatch(/^\/__semantic-cucumber\/dictionary\/en\.[0-9a-f]{12}\.js$/);
    expect(dictionaryAddress('fr')).toMatch(/^\/__semantic-cucumber\/dictionary\/fr\.[0-9a-f]{12}\.js$/);
  });

  it('changes address when its wordings change, so that a browser may keep it for good', () => {
    const digestOf = (address: string): string | undefined => /\.([0-9a-f]{12})\.js$/.exec(address)?.[1];

    expect(digestOf(dictionaryAddress('en'))).not.toBe(digestOf(dictionaryAddress('fr')));
    expect(dictionaryAddress('en')).toBe(dictionaryAddress('en'));
  });

  it('is answered at its address only', () => {
    const address = dictionaryAddress('fr');

    expect(dictionaryAt(address)).toBeDefined();
    expect(dictionaryAt(address.replace(/\.[0-9a-f]{12}\.js$/, '.000000000000.js'))).toBeUndefined();
    expect(dictionaryAt('/__semantic-cucumber/dictionary/de.000000000000.js')).toBeUndefined();
    expect(dictionaryAt('/')).toBeUndefined();
  });

  it('holds the catalog of its language, and no other', async () => {
    const window = new Window();
    window.document.write(`<!doctype html><html><body><script>${dictionaryAt(dictionaryAddress('fr'))}</script></body></html>`);
    await window.happyDOM.waitUntilComplete();

    const read = (window as unknown as { readonly __reportDictionary: Record<string, unknown> }).__reportDictionary;
    expect(Object.keys(read)).toEqual(['fr']);
    expect(read.fr).toEqual(CATALOGS.fr);
    await window.happyDOM.close();
  });

  it('can be written into a page without ending its script early', () => {
    expect(dictionaryAt(dictionaryAddress('en'))).not.toMatch(/<\/script/i);
  });
});

describe('a page of the server and its components', () => {
  it('asks for its dictionary before its components take its screens over', () => {
    const client = serverPageClient('fr');
    const dictionary = client.indexOf(`<script src="${dictionaryAddress('fr')}"></script>`);
    const bridge = client.indexOf('__reportPage');

    expect(dictionary).toBeGreaterThanOrEqual(0);
    expect(dictionary).toBeLessThan(bridge);
    expect(client.endsWith('</script>')).toBe(true);
  });

  it('lends its components the catalog of its language and the translator, through the bridge of the report', async () => {
    const { window, bridge } = await opened(SERVER_PAGE_MARK, serverPageClient('fr'));

    expect(bridge.locale).toBe('fr');
    expect(bridge.catalogs.fr).toEqual(CATALOGS.fr);
    expect(bridge.createTranslator(bridge.catalogs.fr, 'fr')('server.welcome')).toBe(createTranslator(CATALOGS.fr, 'fr')('server.welcome'));
    await window.happyDOM.close();
  });

  it('says where it is shown: served by the server', async () => {
    const { window, bridge } = await opened(SERVER_PAGE_MARK, serverPageClient('en'));

    expect(bridge.place).toEqual({ tagsAddress: null, served: true, site: false, file: false });
    await window.happyDOM.close();
  });

  it('says where it is shown: published on a site', async () => {
    const { window, bridge } = await opened(STATIC_SITE_MARK, serverPageClient('en'), 'https://pages.example/team/results/applications/shop/');

    expect(bridge.place).toEqual({ tagsAddress: null, served: false, site: true, file: false });
    await window.happyDOM.close();
  });

  it('has its screens said in its language, from its dictionary', async () => {
    const view = railScreenViewOf([{ id: 'orders', name: 'orders', path: '/work/orders', current: false, live: true }], 'fr');
    const rail = `<aside class="rail" data-screen="rail"></aside><script type="application/json" id="railView">${JSON.stringify(view)}</script>`;
    const { window } = await opened(SERVER_PAGE_MARK, `${rail}${serverPageClient('fr')}`);

    expect(window.document.querySelector('.rail-run')?.textContent).toBe(CATALOGS.fr['splash.noRunYet']);
    await window.happyDOM.close();
  });

  it("leaves the report's screens alone: its script takes over the screens of the server's pages only", async () => {
    const settings = `<div id="rptSettings" data-screen="settings"></div><script type="application/json" id="settingsView">${JSON.stringify({ locales: ['en', 'fr'], flags: {}, settings: null })}</script>`;
    const { window } = await opened(SERVER_PAGE_MARK, `${settings}${serverPageClient('fr')}`);

    expect(window.document.getElementById('rptSettings')?.innerHTML).toBe('');
    await window.happyDOM.close();
  });
});
