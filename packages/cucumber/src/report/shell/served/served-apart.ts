/// <reference path="./report-client-bundle.d.ts" />
import { createHash } from 'node:crypto';
import type { Locale } from '../../../i18n/locale';
import SERVER_PAGE_CLIENT_BUNDLE from 'virtual:server-page-client-bundle';
import { dictionaryAddress, dictionaryAt } from '../translation/dictionary';

/** Its address changes with its content: a browser may keep it for good. */
export const SERVED_APART_CACHE = 'public, max-age=31536000, immutable';

/** A script the server's pages load apart, once for all of them: a route of the server, a file of a published site. */
export interface ServedApart {
  readonly address: string;
  readonly body: string;
  readonly contentType: string;
}

const SCRIPT = 'text/javascript; charset=utf-8';
const COMPONENTS_ROUTE = '/__semantic-cucumber/components/';

let componentsAddress: string | undefined;

/** The address of the components' script of the server's pages. */
export function serverPagesScriptAddress(): string {
  componentsAddress ??= `${COMPONENTS_ROUTE}server-pages.${createHash('sha256').update(SERVER_PAGE_CLIENT_BUNDLE).digest('hex').slice(0, 12)}.js`;
  return componentsAddress;
}

/** What is served apart at `route`, none where nothing is. */
export function servedApartAt(route: string): ServedApart | undefined {
  if (route === serverPagesScriptAddress()) return { address: route, body: SERVER_PAGE_CLIENT_BUNDLE, contentType: SCRIPT };
  const dictionary = dictionaryAt(route);
  return dictionary === undefined ? undefined : { address: route, body: dictionary, contentType: SCRIPT };
}

/**
 * The page with the digest of each script it loads apart: a browser keeps them for good, one planted by a program that
 * held the port meanwhile included, and runs none that differs. Not on a published site, whose pages open from files,
 * where a browser checks no digest and refuses the script.
 */
export function withServedApartVerified(html: string): string {
  return html.replace(/<script src="([^"]+)"><\/script>/g, (script, address: string) => {
    const served = servedApartAt(address);
    return served === undefined ? script : `<script src="${address}" integrity="sha256-${createHash('sha256').update(served.body).digest('base64')}"></script>`;
  });
}

/** What a site published in `locale` writes beside its pages: the dictionary of its language, then the components' script. */
export function servedApartFiles(locale: Locale): ServedApart[] {
  return [dictionaryAddress(locale), serverPagesScriptAddress()].flatMap((address) => servedApartAt(address) ?? []);
}
