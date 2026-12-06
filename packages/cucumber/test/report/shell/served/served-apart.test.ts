import { describe, expect, it } from 'vitest';
import { dictionaryAddress, dictionaryAt } from '../../../../src/report/shell/translation/dictionary';
import { SERVED_APART_CACHE, servedApartAt, serverPagesScriptAddress, servedApartFiles } from '../../../../src/report/shell/served/served-apart';
import { serverPageClient } from '../../../../src/report/shell/served/server-page-client';
import { clientScript } from '../../../../src/report/shell/served/client-script';

describe("the components' script of the server's pages, served apart", () => {
  it('is loaded by its address, which changes with it, and never written in the page', () => {
    const address = serverPagesScriptAddress();
    const script = servedApartAt(address)?.body ?? '';

    expect(address).toMatch(/^\/__semantic-cucumber\/components\/server-pages\.[0-9a-f]{12}\.js$/);
    expect(script.length).toBeGreaterThan(1000);
    expect(serverPageClient('en')).toContain(`<script src="${address}"></script>`);
    expect(serverPageClient('en')).not.toContain(script.slice(0, 200));
  });

  it("is loaded after the dictionary and the bridge, which the screens' take-over reads", () => {
    const client = serverPageClient('fr');

    expect(client.indexOf(dictionaryAddress('fr'))).toBeLessThan(client.indexOf('__reportPage'));
    expect(client.indexOf('__reportPage')).toBeLessThan(client.indexOf(serverPagesScriptAddress()));
  });

  it("carries the rail, which the report's own script no longer carries: a report alone never shows one", () => {
    const railMark = 'rail-hint-go';

    expect(servedApartAt(serverPagesScriptAddress())?.body).toContain(railMark);
    expect(clientScript()).not.toContain(railMark);
  });

  it('is answered at its address only, as a script a browser may keep for good, beside the dictionaries', () => {
    const address = serverPagesScriptAddress();

    expect(servedApartAt(address)?.contentType).toBe('text/javascript; charset=utf-8');
    expect(servedApartAt(address.replace(/\.[0-9a-f]{12}\.js$/, '.000000000000.js'))).toBeUndefined();
    expect(servedApartAt(dictionaryAddress('en'))?.body).toBe(dictionaryAt(dictionaryAddress('en')));
    expect(SERVED_APART_CACHE).toBe('public, max-age=31536000, immutable');
  });

  it('is written for a published site with the dictionary of its language, at the addresses its pages ask', () => {
    expect(servedApartFiles('fr').map((file) => file.address)).toEqual([dictionaryAddress('fr'), serverPagesScriptAddress()]);
    expect(servedApartFiles('fr').map((file) => file.body)).toEqual([dictionaryAt(dictionaryAddress('fr')), servedApartAt(serverPagesScriptAddress())?.body]);
  });
});
