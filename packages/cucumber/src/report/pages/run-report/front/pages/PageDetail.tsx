import { PageCrossing } from './PageCrossing';
import { useOpenSheet } from '../../back/explorer/screens/use-cases/sheet/open-sheet';
import { runKeyOf } from '../../../../../vocabulary/scenario-identity';
import { Fragment } from 'preact';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { PageElementCard } from '../../../../../model/judgements/project/front-facet';
import { undeclaredViewOf, type UndeclaredReading } from '../elements/front-elements-view';
import { captureLegendScreenOf, employedCardsOf, type PageElementCardScreen, type PageElementsScreen } from './front-pages-view';
import { usePageContext } from '../../../../shell/start/page-context';
import { shownAt } from '../../../../ui/text/shown';
import { pageElementsOf, type OpenedPage } from './front-pages-input';

import type { ElementShot, FrontCaptures, PageCapture } from '../captures';
import { useFrontOpeners } from '../front-openers';
import type { FrontPageLinks } from './page-links';
import { CaptureCaption } from './PagesGrid';

type Viewed = HTMLElement & { shownView?: unknown };

/** What the body of a page shows: the tab chosen, its stacks unfolded, each drawing counted. */
interface DetailState {
  readonly tab: string;
  readonly expanded: ReadonlySet<string>;
  readonly drawing: number;
}

/**
 * A page's capture, its element tabs and its scenarios, on the Pages. The page rebuilds the capture; each tab frames its
 * own elements on it.
 */
export function PageDetail({
  opened,
  executed,
  links,
  captures,
  onTab,
  onCapture,
}: {
  readonly opened: OpenedPage;
  readonly executed: boolean;
  readonly links: FrontPageLinks;
  readonly captures: FrontCaptures;
  readonly onTab: (tab: string) => void;
  readonly onCapture?: (capture: PageCapture | null) => void;
}) {
  const { translateKey } = usePageContext();
  const openers = useFrontOpeners();
  const openSheet = useOpenSheet();
  const { screen } = opened;
  const first = screen.tabs.find((tab) => tab.on)!.view;
  const [state, setState] = useState<DetailState>({ tab: first, expanded: new Set(), drawing: 0 });
  const capture = useRef<PageCapture | null>(null);
  const cap = useRef<HTMLDivElement>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const elements = useMemo(
    () => (state.tab === 'scenarios' ? null : pageElementsOf(cardsOfTab(opened, state.tab), state.expanded, state.tab, { executed, ofAPart: opened.ofAPart }, captures.shown, translateKey)),
    [state],
  );
  const redraw = (change: Partial<DetailState>) => setState((before) => ({ ...before, ...change, drawing: before.drawing + 1 }));

  useLayoutEffect(() => {
    capture.current = captures.mountPage(cap.current!.parentElement!, opened.capture, screen.noCapture);
    onCapture?.(capture.current);
    onTab(first);
  }, []);
  useLayoutEffect(() => {
    tabs.current?.querySelectorAll<HTMLElement>('button').forEach((button) => button.classList.toggle('on', button.dataset['v'] === state.tab));
  }, [state.tab]);
  useLayoutEffect(() => {
    const shownOn = body.current!;
    if (elements === null) {
      (shownOn as Viewed).shownView = screen;
      if (!opened.crossing.length) capture.current?.frame([], false, () => null);
      else showCrossing(0);
      return;
    }
    (shownOn as Viewed).shownView = elements.screen;
    mountShotsInView(shownOn, elements.shown, captures);
    captures.drawEnvelopes(shownOn, (slot) => redraw({ expanded: new Set([...state.expanded].filter((id) => id !== `stack:${slot}`)) }));
    capture.current?.frame(elements.shown, state.tab === 'ignored', (framed) => captureLegendScreenOf(state.tab, elements.shown.length, framed));
    const annot = capture.current?.annot;
    if (annot)
      shownOn.querySelectorAll<HTMLElement>('.fe-card').forEach((card) => {
        card.addEventListener('mouseenter', () => annot.querySelectorAll(`.fp-hot[data-c="${card.dataset['c']}"]`).forEach((hot) => hot.classList.add('on')));
        card.addEventListener('mouseleave', () => annot.querySelectorAll('.fp-hot.on').forEach((hot) => hot.classList.remove('on')));
      });
  }, [state.drawing]);

  const showCrossing = (index: number) => {
    const scenario = opened.crossing[index]!;
    const employed = employedCardsOf(opened.cards, runKeyOf(scenario));
    capture.current?.frame(employed, false, (framed) => captureLegendScreenOf('scenario', employed.length, framed));
    const detail = body.current?.querySelector('#fpScnDetail');
    if (detail) links.showScenarioIn?.(detail, runKeyOf(scenario));
  };
  const chooseTab = (tab: string) => {
    // A shorter tab would pull the page up under the reader: its room is kept.
    if (body.current) body.current.style.minHeight = `${body.current.offsetHeight}px`;
    onTab(tab);
    redraw({ tab, expanded: new Set() });
  };
  const onCard = (index: number) => {
    const card = elements!.shown[index]!;
    if (card.members) {
      redraw({ expanded: new Set([...state.expanded, card.id]) });
      return;
    }
    const views = elements!.shown.filter((other) => !other.members);
    const elementViews = views.map((view) => undeclaredViewOf(view as unknown as UndeclaredReading));
    openers.openElement(elementViews, views.indexOf(card), { scope: { key: 'front.element.scopeOfTab' }, toPage: false });
  };

  return (
    <>
      <div class="fp-cap" ref={cap} hidden={!screen.captureShown}>
        <div class="fp-annot"></div>
        {screen.caption && <CaptureCaption caption={screen.caption} path="caption" />}
        <p class="fp-legend"></p>
      </div>
      {opened.crossingLeads && <PageCrossing leads={opened.crossingLeads} onUseCase={openSheet} />}
      <PageTabs opened={opened} tabsRef={tabs} onTab={chooseTab} />
      <div class="fp-body" ref={body}>
        <Fragment key={state.drawing}>
          {elements === null ? <PageScenarios opened={opened} onChoose={showCrossing} /> : <PageElements screen={elements.screen} onCard={onCard} />}
        </Fragment>
      </div>
    </>
  );
}

function cardsOfTab(opened: OpenedPage, tab: string): readonly PageElementCard[] {
  return tab === 'ignored' ? opened.ignored : tab === 'used' ? opened.used : opened.cards;
}

/** Each shot is a full page rebuilt offline: built when it scrolls into view only. */
function mountShotsInView(body: HTMLElement, shown: readonly PageElementCard[], captures: FrontCaptures): void {
  const lazy = new IntersectionObserver(
    (entries) =>
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        lazy.unobserve(entry.target);
        const card = shown[Number((entry.target as HTMLElement).dataset['shot'])]!;
        captures.mountElement(entry.target as HTMLElement, card.shot as ElementShot, card.css);
      }),
    { rootMargin: '200px' },
  );
  body.querySelectorAll('.fe-shot[data-shot]').forEach((holder) => lazy.observe(holder));
}

/** The page's tabs, drawn once per page: choosing one marks it, as the page marked its buttons. */
function PageTabs({
  opened,
  tabsRef,
  onTab,
}: {
  readonly opened: OpenedPage;
  readonly tabsRef: { current: HTMLDivElement | null };
  readonly onTab: (tab: string) => void;
}) {
  const { translate } = usePageContext();
  return useMemo(
    () => (
      <div class="fp-tabs" ref={tabsRef}>
        {opened.screen.tabs.map((tab, at) => (
          <button data-v={tab.view} class={`${tab.on ? 'on' : ''}${tab.warn ? ' warn' : ''}`} {...shownAt(`tabs.${at}.label`)} onClick={() => onTab(tab.view)}>
            {translate(tab.label)}
            <span class="n" {...shownAt(`tabs.${at}.count`)}>
              {tab.count}
            </span>
          </button>
        ))}
      </div>
    ),
    [opened],
  );
}

/** The scenarios crossing the page, one chosen in a list and shown below by the page, its Box and its replay. */
function PageScenarios({ opened, onChoose }: { readonly opened: OpenedPage; readonly onChoose: (index: number) => void }) {
  const { translate } = usePageContext();
  const scenarios = opened.screen.scenarios;
  const detail = useMemo(() => <div class="fp-scn-detail" id="fpScnDetail"></div>, []);
  if (!opened.crossing.length)
    return (
      <p class="fs-empty" {...shownAt('scenarios.none')}>
        {translate(scenarios.none!)}
      </p>
    );
  return (
    <>
      <div class="uc-field fp-scn-pick">
        <span class="uc-field-h" {...shownAt('scenarios.pick')}>
          {translate(scenarios.pick)}
        </span>
        <select id="fpScn" onChange={(event) => onChoose(Number((event.currentTarget as HTMLSelectElement).value))}>
          {scenarios.items.map((item, at) => (
            <option value={at} {...shownAt(`scenarios.items.${at}.name`)}>
              {item.name}
            </option>
          ))}
        </select>
      </div>
      {detail}
    </>
  );
}

/** The elements of a tab, by type, each a square card; an unfolded stack keeps its labels where it stood. */
function PageElements({ screen, onCard }: { readonly screen: PageElementsScreen; readonly onCard: (index: number) => void }) {
  const { translate } = usePageContext();
  if (screen.empty)
    return (
      <p class="fs-empty" {...shownAt('empty')}>
        {translate(screen.empty)}
      </p>
    );
  return (
    <>
      {screen.groups.map((group, g) => (
        <section class="fp-type">
          <h3 class="fe-type-h" {...shownAt(`groups.${g}.icon groups.${g}.label`)}>
            {`${group.icon} ${translate(group.label)}`}
            <span class="n" {...shownAt(`groups.${g}.count`)}>
              {group.count}
            </span>
          </h3>
          <div class="fe-grid fp-cards">
            {group.runs.map((run, r) =>
              run.cards.map((card, at) => (
                <PageElementCardView
                  card={card}
                  path={`groups.${g}.runs.${r}.cards.${at}`}
                  band={run.band ? { slot: run.band.slot, label: at === 0 ? translate(run.band.label) : null } : null}
                  onClick={() => onCard(card.index)}
                />
              )),
            )}
          </div>
        </section>
      ))}
    </>
  );
}

function PageElementCardView({
  card,
  path,
  band,
  onClick,
}: {
  readonly card: PageElementCardScreen;
  readonly path: string;
  readonly band: { readonly slot: string; readonly label: string | null } | null;
  readonly onClick: () => void;
}) {
  const { translate } = usePageContext();
  return (
    <article
      {...(band ? { 'data-band': band.slot } : {})}
      {...(band?.label != null ? { 'data-band-label': band.label } : {})}
      class={`fe-card${card.stacked ? ' fp-stack' : ''}`}
      data-c={card.index}
      {...(card.locator !== null ? { title: card.locator, 'data-shown-title': `${path}.locator` } : {})}
      onClick={onClick}
    >
      {card.noImage ? (
        <div class="fe-shot none" {...shownAt(`${path}.noImage`)}>
          {translate(card.noImage)}
        </div>
      ) : (
        <div class="fe-shot" data-shot={card.index}></div>
      )}
      <div class="fe-body">
        <div class="fe-name" {...shownAt(`${path}.name`)}>
          {card.name}
        </div>
        {card.where && (
          <div class="fe-where" {...shownAt(`${path}.where`)}>
            {translate(card.where)}
          </div>
        )}
        <div class="fe-use-row">
          <span class={`fe-use${card.unused ? ' none' : ''}`} {...shownAt(`${path}.use`)}>
            {translate(card.use)}
          </span>
          {card.undeclared && (
            <span class="fp-badge" title={translate(card.undeclared.hint)} data-shown-title={`${path}.undeclared.hint`} {...shownAt(`${path}.undeclared.label`)}>
              {translate(card.undeclared.label)}
            </span>
          )}
        </div>
      </div>
    </article>
  );
}
