import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOGS, createTranslator } from '../../../../../../src/i18n';
import { Window } from 'happy-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReportModel } from '../../../../../../src/model/judgements/project/model';
import { reportDocumentOf } from '../../../../../../src/report/pages/run-report/document/ReportDocument';
import { reportPagePartsOf } from '../../../../../../src/report/pages/run-report/document/report-page-parts';
import { ScenarioTouches } from '../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/view-switch/ScenarioTouches';
import { HolesBack, HolesHead } from '../../../../../../src/report/pages/run-report/back/explorer/holes/HolesHeading';
import { NO_NAVIGATION } from '../../../../../../src/report/shell/navigation/page-link';
import { pageContextOf, type Translate } from '../../../../../../src/report/shell/start/page-context';
import type { Screen } from '../../../../../../src/report/shell/start/screen-root';
import { takeOverScreens } from '../../../../../../src/report/shell/start/take-over';

// The page's static texts (13·3): written by Node in the run's language, drawn again by their screens in the reader's.
const here = path.dirname(fileURLToPath(import.meta.url));
const model = JSON.parse(fs.readFileSync(path.join(here, '../../../..', 'screen-guards', 'models', 'demo-shop-orders.model.json'), 'utf8')) as ReportModel;
const STATIC_SCREENS = { scenarioTouches: ScenarioTouches, holesBack: HolesBack, holesHead: HolesHead } as Record<
  string,
  Screen<never>
>;

/** The page Node wrote in English, its static texts taken over in the reader's language. */
function pageReadIn(locale: 'en' | 'fr'): Document {
  const window = new Window({ settings: { disableJavaScriptEvaluation: true, disableJavaScriptFileLoading: true, disableCSSFileLoading: true } });
  window.document.write(reportDocumentOf(reportPagePartsOf(model, { locale: 'en' })));
  const document = window.document as unknown as Document;
  // Preact compares what it draws in with the document of the page.
  vi.stubGlobal('document', document);
  const context = pageContextOf(locale, createTranslator(CATALOGS[locale], locale) as Translate, {}, undefined, { navigation: NO_NAVIGATION, commands: {} });
  takeOverScreens(STATIC_SCREENS, document, context, model);
  return document;
}

afterEach(() => vi.unstubAllGlobals());

const text = (document: Document, selector: string) => (document.querySelector(selector)?.textContent ?? '').trim();

describe("the page's static texts (13·3)", () => {
  it("are drawn again in the reader's language, the page written in the run's", () => {
    const french = createTranslator(CATALOGS.fr, 'fr');

    const document = pageReadIn('fr');

    expect([
      text(document, '.scn-section-h'),
      text(document, '#holesOverlayClose span'),
      text(document, '#holesOverlay .view-title'),
    ]).toEqual([french('explore.scenario.touches'), french('holes.backHome'), french('holes.title')]);
  });

  it("close the holes' window by its way back", () => {
    const document = pageReadIn('en');
    const overlay = document.getElementById('holesOverlay') as HTMLDialogElement;
    overlay.showModal();

    (document.getElementById('holesOverlayClose') as HTMLElement).click();

    expect(overlay.open).toBe(false);
  });
});
