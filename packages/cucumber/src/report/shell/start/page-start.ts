import { createTranslator } from '../../../i18n/translate';
import { createReportAddress } from '../navigation/report-address';
import { CATALOGS_ID, PAGE_FACTS_ID, type PageFacts } from '../../pages/run-report/document/page-facts';
import { BRIDGE_NAME, type PageBridge } from '../navigation/page-bridge';
import { createReportNavigation } from '../navigation/report-navigation';
import type { Translate } from './page-context';

export const LOCALE_STORAGE_KEY = 'semantic-cucumber.locale';

/**
 * The language the page reads in. Beside the rail, written by the server in the user's language and whose settings
 * change it, the run's own; otherwise the reader's choice wins over the run's, so that a shared report reads in each
 * reader's language: the one the address names, then the one kept from a previous visit.
 */
export function readerLocaleOf(reader: {
  readonly besideRail: boolean;
  readonly named: string | undefined;
  readonly kept: string | null;
  readonly run: string;
  readonly known: (locale: string) => boolean;
}): string {
  if (reader.besideRail) return reader.run;
  if (reader.named && reader.known(reader.named)) return reader.named;
  if (reader.kept && reader.known(reader.kept)) return reader.kept;
  return reader.run;
}

function dataOf<Data>(document: Document, id: string): Data {
  return JSON.parse(document.getElementById(id)?.textContent ?? 'null') as Data;
}

function keptLocale(window: Window): string | null {
  try {
    return window.localStorage.getItem(LOCALE_STORAGE_KEY);
  } catch {
    // A page whose storage is refused reads in the run's language.
    return null;
  }
}

/**
 * What the components' script sets up before it takes the screens over: the page's language, its navigation and the
 * bridge the screens read, all from what Node wrote in the page; nothing on a page Node did not write.
 */
export function startReportPage(window: Window): PageBridge | undefined {
  const { document, location } = window;
  const facts = dataOf<PageFacts | null>(document, PAGE_FACTS_ID);
  if (facts === null) return undefined;
  const catalogs = dataOf<Readonly<Record<string, unknown>>>(document, CATALOGS_ID);
  const model = dataOf<{ readonly domainCoverage?: unknown; readonly execution?: unknown }>(document, 'report');
  let translate: Translate = (key) => key;
  const navigation = createReportNavigation(window, createReportAddress(), () => translate);
  const locale = readerLocaleOf({
    besideRail: document.body.classList.contains('with-rail'),
    named: navigation.read().lang,
    kept: keptLocale(window),
    run: facts.runLocale,
    known: (candidate) => catalogs[candidate] !== undefined,
  });
  translate = createTranslator(catalogs[locale] as never, locale as never) as unknown as Translate;
  document.documentElement.lang = locale;
  document.title = translate('report.documentTitle');
  const served = document.querySelector('meta[name=semantic-cucumber][content=served]') !== null;
  const switchLocale = (code: string): void => {
    if (code === locale) return;
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, code);
    } catch {
      // A page whose storage is refused keeps the language in its address alone.
    }
    const { search, hash } = navigation.inLanguage(code);
    try {
      window.history.replaceState(null, '', location.pathname + search + hash);
    } catch {
      // A page whose history cannot be written reloads in the language it has.
    }
    location.reload();
  };
  const bridge: PageBridge = {
    locale,
    catalogs,
    createTranslator: createTranslator as unknown as PageBridge['createTranslator'],
    place: {
      tagsAddress: served && facts.domainTagsAddress ? facts.domainTagsAddress : null,
      served,
      site: document.querySelector('meta[name=semantic-cucumber][content=static]') !== null,
      file: location.protocol === 'file:',
    },
    navigation: { describe: navigation.describe, onApply: navigation.onApply, record: navigation.record, miss: navigation.miss, start: navigation.start },
    commands: {},
    model,
    actions: {
      switchLocale,
      crossLinks: facts.crossLinks,
      sequenceSetup: {
        diagnosis: facts.sequenceDiagnosis ?? null,
        declarationAddress: served && facts.sequenceDeclarationAddress ? facts.sequenceDeclarationAddress : null,
      },
      domainCoverage: Boolean(model.domainCoverage),
      executed: Boolean(model.execution),
    },
  };
  (window as unknown as Record<string, PageBridge>)[BRIDGE_NAME] = bridge;
  return bridge;
}
