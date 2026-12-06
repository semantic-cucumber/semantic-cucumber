import type { Locale } from '../../../i18n/locale';
import { createTranslator } from '../../../i18n/translate';
import { SERVED_BY_SERVER } from './served-page';
import { inlinedScript } from './client-script';
import { DICTIONARY_NAME, dictionaryAddress } from '../translation/dictionary';
import { BRIDGE_NAME } from '../navigation/page-bridge';
import { serverPagesScriptAddress } from './served-apart';

const PUBLISHED_ON_SITE = "(document.querySelector('meta[name=semantic-cucumber][content=static]')!==null)";

/**
 * The foot of a page of the server: its dictionary, then the bridge the report's own script sets, then the components'
 * script, both loaded apart. A script element with a source holds the parser until it has run: the bridge finds the
 * dictionary loaded, the components the bridge set.
 */
export function serverPageClient(locale: Locale): string {
  const bridge = [
    `window.${BRIDGE_NAME} = {`,
    `  locale: ${JSON.stringify(locale)},`,
    `  catalogs: window.${DICTIONARY_NAME} || {},`,
    `  createTranslator: ${createTranslator.toString()},`,
    `  place: { tagsAddress: null, served: ${SERVED_BY_SERVER}, site: ${PUBLISHED_ON_SITE}, file: location.protocol === 'file:' },`,
    '  actions: {},',
    '};',
  ].join('\n');
  return `<script src="${dictionaryAddress(locale)}"></script><script>${inlinedScript(bridge)}</script><script src="${serverPagesScriptAddress()}"></script>`;
}
