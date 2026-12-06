import { Fragment } from 'preact';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { isFrontCorpus } from '../../../../../model/judgements/project/front-facet';
import type { ReportModel } from '../../../../../model/judgements/project/model';
import { useAddress, useCommand } from '../../../../shell/navigation/page-link';
import { usePageContext } from '../../../../shell/start/page-context';
import { shownAt } from '../../../../ui/text/shown';
import { frontCapturesOf, type FrontCaptures } from '../captures';
import { capturable, frontPagesGridOf, openedPageOf, pagesReadingOf, type PagesReading } from './front-pages-input';
import { OPEN_FRONT_PAGE_COMMAND, useTabShown } from '../front-openers';
import type { FrontPageLinks } from './page-links';
import { PageDetail } from './PageDetail';
import { PagesGrid, PageTitle } from './PagesGrid';

type Viewed = HTMLElement & { shownView?: unknown };

/**
 * The Pages of a front: the grid of its pages, then one page on its tabs. Drawn the first time its tab opens, as
 * the page drew it: each card rebuilds a capture of the run.
 */
export function FrontPagesScreen({ view: model }: { readonly view: ReportModel }) {
  if (isFrontCorpus((model.pages ?? []) as never)) return <PagesTab model={model} />;
  return (
    <>
      <div id="fpGrid"></div>
      <div id="fpPage" hidden></div>
    </>
  );
}

/** What the tab holds: whether its grid is drawn, which of grid and page shows, the page last opened; each drawing counted. */
interface PagesState {
  readonly built: boolean;
  readonly showing: 'grid' | 'page';
  readonly gridDrawing: number;
  readonly page: { readonly route: string; readonly view: string; readonly drawing: number } | null;
}

function PagesTab({ model }: { readonly model: ReportModel }) {
  const { actions, navigation, translate, translateKey } = usePageContext();
  const links = actions as FrontPageLinks;
  const captures = useMemo(() => frontCapturesOf(model, { translate, translateKey: translateKey }), [model, translate, translateKey]);
  const reading = useMemo(() => pagesReadingOf(model), [model]);
  const [state, setState] = useState<PagesState>({ built: false, showing: 'grid', gridDrawing: 0, page: null });
  // What the address names: the page open and its tab, once its tab is shown.
  const addressed = useRef<{ readonly route: string; readonly tab: string } | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);

  const showGrid = () => {
    addressed.current = null;
    setState((before) => ({ ...before, built: true, showing: 'grid', gridDrawing: before.gridDrawing + 1 }));
    record(true);
  };
  const openPage = (route: string, view = 'elements') => {
    if (!reading.pages.some((shown) => shown.route === route)) return;
    setState((before) => ({ ...before, showing: 'page', page: { route, view, drawing: (before.page?.drawing ?? 0) + 1 } }));
    window.scrollTo(0, 0);
    record(true);
  };
  const record = useAddress(
    () =>
      addressed.current && grid.current?.parentElement?.classList.contains('active')
        ? { page: addressed.current.route, pageView: addressed.current.tab === 'scenarios' ? 'scenarios' : 'elements' }
        : {},
    (address) => {
      const route = address['page'];
      if (route) {
        if (reading.pages.some((shown) => shown.route === route)) openPage(route, address['pageView'] === 'scenarios' ? 'scenarios' : 'elements');
        else navigation.miss?.(route);
      } else if (addressed.current) showGrid();
    },
  );
  // The captures are laid out once the panel is visible: a hidden iframe has no size to measure.
  useTabShown('p-front-pages', () => {
    if (!state.built) showGrid();
  });
  useCommand(OPEN_FRONT_PAGE_COMMAND, (route: string, view?: string) => openPage(route, view));

  return (
    <>
      <div id="fpGrid" ref={grid} hidden={state.showing === 'page'}>
        {state.built && (
          <Fragment key={state.gridDrawing}>
            <GridDrawn reading={reading} captures={captures} gridRef={grid} onPage={(route) => openPage(route)} />
          </Fragment>
        )}
      </div>
      <div id="fpPage" ref={page} hidden={state.showing !== 'page'}>
        {state.page && (
          <Fragment key={state.page.drawing}>
            <PageDrawn
              captures={captures}
              reading={reading}
              route={state.page.route}
              view={state.page.view}
              links={links}
              pageRef={page}
              onBack={showGrid}
              onTab={(route, tab) => {
                addressed.current = { route, tab };
                record(false);
              }}
            />
          </Fragment>
        )}
      </div>
    </>
  );
}

/** The grid as drawn once: its captures rebuilt by the page, its captions leading to their replay. */
function GridDrawn({
  reading,
  captures,
  gridRef,
  onPage,
}: {
  readonly reading: PagesReading;
  readonly captures: FrontCaptures;
  readonly gridRef: { current: HTMLDivElement | null };
  readonly onPage: (route: string) => void;
}) {
  const screen = useMemo(() => frontPagesGridOf(reading), [reading]);
  useLayoutEffect(() => {
    const drawn = gridRef.current!;
    (drawn as Viewed).shownView = screen;
    drawn.querySelectorAll<HTMLElement>('.fp-card').forEach((card) => {
      const shot = card.querySelector('.fp-shot');
      const page = reading.pages[Number(card.dataset['i'])]!;
      if (shot) captures.mountShot(shot as HTMLElement, page.capture, capturable(reading, page.route, captures.shown));
    });
  }, []);
  return <PagesGrid screen={screen} onPage={(index) => onPage(reading.pages[index]!.route)} />;
}

/** A page opened: its crumb back to the grid, its head, its detail. */
function PageDrawn({
  reading,
  route,
  view,
  links,
  captures,
  pageRef,
  onBack,
  onTab,
}: {
  readonly reading: PagesReading;
  readonly route: string;
  readonly view: string;
  readonly links: FrontPageLinks;
  readonly captures: FrontCaptures;
  readonly pageRef: { current: HTMLDivElement | null };
  readonly onBack: () => void;
  readonly onTab: (route: string, tab: string) => void;
}) {
  const { translate, translateKey } = usePageContext();
  const opened = useMemo(() => openedPageOf(reading, route, view, true, translateKey, captures.shown)!, [reading, route, view]);
  const screen = opened.screen;
  useLayoutEffect(() => {
    (pageRef.current as Viewed).shownView = screen;
  }, []);
  return (
    <>
      <div class="fp-crumb">
        <a id="fpBack" {...shownAt('crumb')} onClick={onBack}>
          {translate(screen.crumb)}
        </a>
        <span>›</span>
        <span {...shownAt('title')}>{screen.title}</span>
      </div>
      <div class="fp-head">
        <PageTitle title={screen.title} badge={screen.badge} route={screen.route} path={(field) => field} heading="h2" />
      </div>
      <div id="fpDetail">
        <PageDetail opened={opened} executed={Boolean(reading.execution)} links={links} captures={captures} onTab={(tab) => onTab(route, tab)} />
      </div>
    </>
  );
}
