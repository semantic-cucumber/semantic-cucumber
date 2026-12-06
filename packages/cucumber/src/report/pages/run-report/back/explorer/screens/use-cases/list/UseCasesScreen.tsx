import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { effectLabelSaidOf, familySaidOf } from '../../../../../../../ui/text/case-labels';
import { readableLabel } from '../../../../../../../ui/text/labels';
import type { ReportModel } from '../../../../../../../../model/judgements/project/model';
import { usePageContext } from '../../../../../../../shell/start/page-context';
import { markupTranslatorOf } from '../../../../../../../shell/translation/markup-translation';
import {
  actorFacetOf,
  actorsAfterGroupToggleOf,
  useCasesInputOf,
  useCasesScreenOf,
  type UseCaseFilter,
  type UseCasesScreen as UseCasesView,
} from './use-case-view';
import { shownAt } from '../../../../../../../ui/text/shown';
import { ActorFacet, SingleFacet, type Facet } from './UseCaseFacets';
import { useOpenSheet } from '../sheet/open-sheet';
import { UseCaseCard } from './UseCaseCard';
import { escapeHtml } from '../../../../../../../../support/html-escape';

export const USE_CASE_LABELS = { familySaid: familySaidOf, effectLabelSaid: effectLabelSaidOf, readableLabel };

export const NOTHING_CHOSEN: UseCaseFilter = { actors: [], byEvent: false, api: '', domain: '', sendsMail: false, emitsEvent: false, text: '' };

/** The list of the use cases, fed by the model the page holds: computed again for each facet the reader sets. */
export function UseCasesScreen({ view: model }: { readonly view: ReportModel }) {
  const { translate, translateKey, actions, locale } = usePageContext();
  const input = useMemo(() => useCasesInputOf(model), [model]);
  const facet = useMemo(() => actorFacetOf(input.useCases, input.actorKinds), [input]);
  const [filter, setFilter] = useState(NOTHING_CHOSEN);
  const [openMenu, openOn] = useState<Facet | null>(null);
  const first = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLInputElement>(null);
  const mail = useRef<HTMLInputElement>(null);
  const event = useRef<HTMLInputElement>(null);
  const screen = useMemo(() => useCasesScreenOf(input.useCases, input.scenarios, filter, input.incompleteness, input.actorKinds, USE_CASE_LABELS), [input, filter]);
  useLayoutEffect(() => {
    const container = first.current?.parentElement;
    if (container) Object.assign(container, { shownView: screen });
  });
  useEffect(() => {
    const outside = (clicked: Event) => {
      const target = clicked.target as Node;
      openOn((now) => (now === null || document.getElementById(PICKERS[now])?.contains(target) ? now : null));
    };
    document.addEventListener('click', outside);
    return () => document.removeEventListener('click', outside);
  }, []);
  // The text and the two boxes are read on each change of any facet, as the page read them: a value set without its event still counts.
  const refilter = (change: Partial<UseCaseFilter> = {}) =>
    setFilter((now) => ({
      ...now,
      sendsMail: mail.current?.checked ?? false,
      emitsEvent: event.current?.checked ?? false,
      text: text.current?.value ?? '',
      ...change,
    }));
  const toggle = (menu: Facet) => openOn((now) => (now === menu ? null : menu));
  const openDetail = useOpenSheet();
  const openIncomplete = (clicked: MouseEvent) => {
    if (!(clicked.target as Element).closest('.no-use-case')) return;
    clicked.preventDefault();
    (actions['openIncomplete'] as ((kind: string) => void) | undefined)?.('noUseCase');
  };
  return (
    <>
      <div class="view-head" ref={first}>
        <div>
          <h2 class="view-title" data-i18n="explore.actions.title">
            {translateKey('explore.actions.title')}
          </h2>
          <p class="view-lede" data-i18n="explore.actions.sub">
            {translateKey('explore.actions.sub')}
          </p>
        </div>
        <div class="view-filter">
          <input
            ref={text}
            type="text"
            id="fText"
            data-i18n-placeholder="explore.facet.actionName"
            data-i18n-aria-label="explore.facet.freeText"
            aria-label={translateKey('explore.facet.freeText')}
            placeholder={translateKey('explore.facet.actionName')}
            onInput={() => refilter()}
            onChange={() => refilter()}
          />
          <span
            id="searchCount"
            {...shownAt('count')}
            onClick={openIncomplete}
            dangerouslySetInnerHTML={{ __html: countMarkup(screen, markupTranslatorOf(translateKey, locale), translate) }}
          />
        </div>
      </div>
      <div class="facets">
        <ActorFacet
          actors={screen.actors}
          open={openMenu === 'actor'}
          onToggle={() => toggle('actor')}
          gestures={{
            onGroup: (segment) => refilter({ actors: actorsAfterGroupToggleOf(facet, segment, filter.actors) }),
            onActor: (actor, checked) =>
              refilter({ actors: checked ? [...new Set([...filter.actors, actor])] : filter.actors.filter((other) => other !== actor) }),
            onByEvent: (checked) => refilter({ byEvent: checked }),
          }}
        />
        <SingleFacet
          facet="api"
          shown={screen.apis}
          open={openMenu === 'api'}
          onToggle={() => toggle('api')}
          onChoose={(api) => (openOn(null), refilter({ api }))}
        />
        <SingleFacet
          facet="domain"
          shown={screen.domains}
          open={openMenu === 'domain'}
          onToggle={() => toggle('domain')}
          onChoose={(domain) => (openOn(null), refilter({ domain }))}
        />
        <div class="facet-check">
          <input ref={mail} type="checkbox" id="fMail" onInput={() => refilter()} onChange={() => refilter()} />
          <label for="fMail" data-i18n="explore.facet.sendsMail">
            {translateKey('explore.facet.sendsMail')}
          </label>
        </div>
        <div class="facet-check">
          <input ref={event} type="checkbox" id="fKafka" onInput={() => refilter()} onChange={() => refilter()} />
          <label for="fKafka" data-i18n="explore.facet.emitsEvent">
            {translateKey('explore.facet.emitsEvent')}
          </label>
        </div>
      </div>
      <div id="searchResults">
        {screen.empty ? (
          <p class="muted" {...shownAt('empty')}>
            {translate(screen.empty)}
          </p>
        ) : (
          screen.groups.map((group, index) => (
            <>
              <div class="catalog-domain">
                <h2 {...shownAt(`groups.${index}.title`)}>{translate(group.title)}</h2>
                <span {...shownAt(`groups.${index}.count`)}>{translate(group.count)}</span>
              </div>
              <div class="catalog-cards">
                {group.cards.map((card, rank) => (
                  <UseCaseCard card={card} path={`groups.${index}.cards.${rank}`} onOpen={openDetail} />
                ))}
              </div>
            </>
          ))
        )}
      </div>
    </>
  );
}

const PICKERS: Readonly<Record<Facet, string>> = { actor: 'fActorPicker', api: 'fApiPicker', domain: 'fDomPicker' };

/** The count of the use cases found, in the catalog's markup, and the link to the scenarios no use case names. */
function countMarkup(screen: UseCasesView, markup: (text: UseCasesView['count']) => string, translate: (text: UseCasesView['count']) => string): string {
  const withoutUseCase = screen.withoutUseCase
    ? ` · <a href="#" class="no-use-case" data-shown="withoutUseCase">${escapeHtml(translate(screen.withoutUseCase))}</a>`
    : '';
  return `${markup(screen.count)}${withoutUseCase}`;
}
