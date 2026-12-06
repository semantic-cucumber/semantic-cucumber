import { useState } from 'preact/hooks';
import type { JSX } from 'preact';
import type { DomainRoutes, HomeDomainsView } from './home-domains-view';
import type { CatalogText } from '../../../../../../support/view-text';
import { usePageContext } from '../../../../../shell/start/page-context';
import { Gauge } from '../../../../../ui/components/Gauge';
import { shownAt } from '../../../../../ui/text/shown';
import { Text } from '../../../../../ui/components/Text';
import { DomainCases } from './DomainCases';
import { DomainTagChoice } from './DomainTagChoice';
import { useDomainLabel } from '../../../../../ui/text/domain-label';

/** The coverage by domain, depth (cases) by breadth (routes); a row opens its use cases against the cases they expect. */
export function HomeDomains({ domains }: { readonly domains: HomeDomainsView }) {
  const { translateKey } = usePageContext();
  const domainLabel = useDomainLabel();
  const [opened, setOpened] = useState<readonly number[]>([]);
  // A row's cases are drawn at its first opening, and kept while it is folded.
  const [drawn, setDrawn] = useState<readonly number[]>([]);
  const toggle = (at: number) => {
    setOpened(opened.includes(at) ? opened.filter((other) => other !== at) : [...opened, at]);
    if (!drawn.includes(at)) setDrawn([...drawn, at]);
  };
  const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[character]!);
  return (
    <div id="homeDomains">
      {domains.orphans.length > 0 && (
        <div
          class="home-dom-orphans"
          {...shownAt('domains.orphans')}
          dangerouslySetInnerHTML={{
            __html: translateKey('home.domain.orphans', { count: domains.orphans.length, names: domains.orphans.map(escapeHtml).join(', ') }),
          }}
        />
      )}
      {domains.rows.length === 0 ? (
        <div class="uc-empty">{translateKey('home.domain.none')}</div>
      ) : (
        <>
          <div class="home-dom-head">
            <span>{translateKey('home.domain.head.domain')}</span>
            <span>{translateKey('home.domain.head.cases')}</span>
            <span>{translateKey('home.domain.head.routes')}</span>
            <span></span>
          </div>
          {domains.rows.map((row, at) => (
            <div class="home-dom-wrap">
              <div
                class={`home-dom${opened.includes(at) ? ' open' : ''}`}
                data-domain={encodeURIComponent(row.domain)}
                data-row={at}
                onClick={() => toggle(at)}
              >
                <span class="home-dom-name" {...shownAt(`domains.rows.${at}.domain`)}>
                  {domainLabel(row.domain)}
                </span>
                <span class="home-dom-depth">
                  {row.cases ? (
                    <>
                      <Text said={row.cases.text} path={`domains.rows.${at}.cases.text`} />
                      <Gauge percent={row.cases.percent} tier={row.cases.tier} />
                    </>
                  ) : (
                    <span class="muted">{translateKey('home.domain.withoutUseCase')}</span>
                  )}
                </span>
                <span class="home-dom-route">
                  <RouteCell domain={row.domain} routes={row.routes} path={`domains.rows.${at}.routes`} />
                </span>
                <span class="home-dom-caret">▾</span>
              </div>
              <div class="home-dom-matrix" hidden={!opened.includes(at)}>
                {drawn.includes(at) && <DomainCases matrix={row.matrix} path={`domains.rows.${at}.matrix`} />}
              </div>
            </div>
          ))}
        </>
      )}
      <p class="home-dom-note" dangerouslySetInnerHTML={{ __html: translateKey(domains.flat ? 'home.domain.flat' : 'home.domain.source') }} />
    </div>
  );
}

/** A domain's routes: measured, or why not; a domain without a tag takes one in a served report. */
function RouteCell({ domain, routes, path }: { readonly domain: string; readonly routes: DomainRoutes; readonly path: string }) {
  const { translate, place } = usePageContext();
  const hinted = (hint: string, field = 'hint') => ({ title: hint, 'data-shown-title': `${path}.${field}` });
  const noted = (cell: JSX.Element, note: CatalogText | undefined) => (note === undefined ? cell : <span {...hinted(translate(note), 'note')}>{cell}</span>);
  switch (routes.state) {
    case 'none':
      return null;
    case 'unmeasured':
      return (
        <span class="muted" {...hinted(translate(routes.hint))}>
          —
        </span>
      );
    case 'noTag':
      return place.tagsAddress !== null && routes.choices.length > 0 ? (
        <DomainTagChoice domain={domain} hint={routes.hint} choices={routes.choices} path={path} />
      ) : (
        <span class="muted" {...hinted(routes.hint.map(translate).join(' '))}>
          -
        </span>
      );
    case 'tagWithoutRoute':
      return noted(
        <span class="muted" {...(routes.hint ? hinted(translate(routes.hint)) : {})}>
          —
        </span>,
        routes.note,
      );
    case 'measured':
      return noted(<Text class={routes.full ? 'home-dom-full' : ''} said={routes.text} path={`${path}.text`} />, routes.note);
  }
}
