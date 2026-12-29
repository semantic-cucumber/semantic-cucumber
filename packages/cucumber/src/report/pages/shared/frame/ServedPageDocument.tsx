import { CATALOGS } from '../../../../i18n/catalogs';
import type { Locale } from '../../../../i18n/locale';
import { createTranslator } from '../../../../i18n/translate';
import { embedJsonInScript } from '../../../../support/script-json';
import { render } from 'preact-render-to-string';
import { presenceScript } from '../../../shell/served/presence-script';
import { serverPageClient } from '../../../shell/served/server-page-client';
import { htmlDocumentOf } from '../../../ui/components/html-document';
import { RawMarkup, withRawMarkup } from '../../../ui/components/raw-markup';
import { ScreenContainer } from '../../../ui/components/screen-container';

/** The desk of a page: the screen Node drew, and the view the page takes it over from when the screen does not carry it. */
export interface ServedDesk {
  readonly screen: string;
  readonly id?: string;
  readonly class: string;
  readonly written: string;
  readonly view?: unknown;
}

/** What a page the server serves holds besides the frame every such page shares. */
export interface ServedPage {
  readonly locale: Locale;
  readonly title: string;
  readonly style: string;
  readonly rail: string;
  /** None for a page drawn without the bar: the guide to the CI. */
  readonly frameBar?: string;
  readonly desk: ServedDesk;
}

function Desk({ desk, locale }: { readonly desk: ServedDesk; readonly locale: Locale }) {
  return (
    <>
      <ScreenContainer
        tag="main"
        class={desk.class}
        {...(desk.id !== undefined ? { id: desk.id } : {})}
        screen={desk.screen}
        fromModel={false}
        locale={locale}
        written={desk.written}
      />
      {desk.view !== undefined && (
        <script type="application/json" data-view="" id={`${desk.screen}View`} dangerouslySetInnerHTML={{ __html: embedJsonInScript(desk.view) }} />
      )}
    </>
  );
}

function ServedBody({ page }: { readonly page: ServedPage }) {
  const desk = <Desk desk={page.desk} locale={page.locale} />;
  return (
    <div class="shell">
      <RawMarkup name="rail" />
      {page.frameBar === undefined ? (
        desk
      ) : (
        <div class="frame-main">
          <RawMarkup name="frameBar" />
          {desk}
        </div>
      )}
    </div>
  );
}

/** A page of the server, written whole by Node: the rail, the bar, the desk its screen takes over, the scripts that follow the server. */
export function servedPageDocumentOf(page: ServedPage): string {
  const translate = createTranslator(CATALOGS[page.locale], page.locale);
  const body = withRawMarkup(render(<ServedBody page={page} />), { rail: page.rail, frameBar: page.frameBar ?? '' });
  return htmlDocumentOf(
    { locale: page.locale, title: page.title, style: page.style },
    ['<body>', body, serverPageClient(page.locale), presenceScript({ waiting: translate('presence.waiting'), reopen: translate('presence.reopen') }, false), '</body>'].join('\n'),
  );
}
