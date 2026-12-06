import { runKeyOf } from '../../../../../vocabulary/scenario-identity';
import { Fragment } from 'preact';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { statusClass } from '../../back/explorer/screens/scenario/box/InlineBox';
import { captureLegendScreenOf, employedCardsOf } from './front-pages-view';
import type { ReportModel } from '../../../../../model/judgements/project/model';
import { useCommand } from '../../../../shell/navigation/page-link';
import { usePageContext } from '../../../../shell/start/page-context';
import { shownAt } from '../../../../ui/text/shown';
import { openedPageOf, pagesReadingOf, type OpenedPage } from './front-pages-input';

import { frontCapturesOf, type FrontCaptures, type PageCapture } from '../captures';
import type { FrontPageLinks } from './page-links';
import { PageDetail } from './PageDetail';
import { scenarioLevelOf, type ScenarioTrailLinks } from '../scenario-trail';
import { useFrontOpeners } from '../front-openers';
import { TrailCrumbs, TrailLevels, useSheetTrail } from '../../../../ui/components/SheetTrail';

/** The command a scenario's chip opens the sheet of the page it crosses by. */
export const OPEN_PAGE_SHEET_COMMAND = 'openPageSheet';

type Viewed = HTMLElement & { shownView?: unknown };

/** What the sheet asks of the page around it, until the front's scenarios are one island with their Box. */
export interface SheetLinks extends FrontPageLinks, ScenarioTrailLinks {
  readonly currentFrontScenario?: () => string | null;
}

/** The scenarios crossing the page: hovering one frames on the capture the elements it uses, choosing one opens it in the trail. */
function CrossingScenarios({
  opened,
  current,
  capture,
  onChoose,
}: {
  readonly opened: OpenedPage;
  readonly current: string | null;
  readonly capture: () => PageCapture | null;
  readonly onChoose: (key: string) => void;
}) {
  const { translate } = usePageContext();
  const scenarios = opened.screen.scenarios;
  return (
    <>
      <h5 class="ps-scns-h" {...shownAt('scenarios.heading')}>
        {translate(scenarios.heading)}
      </h5>
      {scenarios.items.length ? (
        <div class="ps-scns">
          {scenarios.items.map((item, i) => {
            const key = runKeyOf(opened.crossing[i]!);
            const employed = employedCardsOf(opened.cards, key);
            return (
              <button
                type="button"
                class={`ps-scn${key === current ? ' on' : ''}`}
                data-i={i}
                onMouseEnter={() => capture()?.frame(employed, false, (framed) => captureLegendScreenOf('scenario', employed.length, framed))}
                onClick={() => onChoose(key)}
              >
                {item.status ? (
                  <span
                    class={`scn-dot ${statusClass(item.status.status)}`}
                    title={translate(item.status.label)}
                    data-shown-title={`scenarios.items.${i}.status.label`}
                  ></span>
                ) : null}
                <span {...shownAt(`scenarios.items.${i}.name`)}>{item.name}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <p class="fs-empty" {...shownAt('scenarios.none')}>
          {translate(scenarios.none!)}
        </p>
      )}
    </>
  );
}

/** A page as a sheet shows it: the scenarios crossing it first, then its capture and its element tabs. */
export function PageOverview({
  opened,
  executed,
  links,
  captures,
  onScenario,
}: {
  readonly opened: OpenedPage;
  readonly executed: boolean;
  readonly links: SheetLinks;
  readonly captures: FrontCaptures;
  readonly onScenario: (key: string) => void;
}) {
  const capture = useRef<PageCapture | null>(null);
  const holder = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    (holder.current!.parentElement as Viewed).shownView = opened.screen;
  }, []);
  return (
    <>
      <div class="ps-scns-holder" ref={holder}>
        <CrossingScenarios opened={opened} current={links.currentFrontScenario?.() ?? null} capture={() => capture.current} onChoose={onScenario} />
      </div>
      <div class="ps-detail">
        <PageDetail
          opened={opened}
          executed={executed}
          links={links}
          captures={captures}
          onTab={() => undefined}
          onCapture={(mounted) => (capture.current = mounted)}
        />
      </div>
    </>
  );
}

/**
 * Beside a scenario, the sheet of a page it crosses: the scenarios crossing it, then its capture and its element tabs.
 * The scenario stays where the reader left it.
 */
export function PageSheet({ view: model }: { readonly view: ReportModel }) {
  const { translate, translateKey, actions, navigation } = usePageContext();
  const links = actions as SheetLinks;
  const openers = useFrontOpeners();
  const reading = useMemo(() => pagesReadingOf(model), [model]);
  const captures = useMemo(() => frontCapturesOf(model, { translate, translateKey: translateKey }), [model, translate, translateKey]);
  const [shown, setShown] = useState<{ readonly route: string; readonly drawing: number } | null>(null);
  const head = useRef<HTMLDivElement>(null);
  const dialog = () => head.current!.parentElement as HTMLDialogElement & Viewed;
  const trail = useSheetTrail(() => head.current?.parentElement as HTMLDialogElement | null | undefined);
  useCommand(OPEN_PAGE_SHEET_COMMAND, (route: string) => {
    if (!reading.pages.some((page) => page.route === route)) return;
    // Open before its body is drawn: the capture takes its scale from the width the open sheet gives it.
    trail.backTo(0);
    if (!dialog().open) dialog().showModal();
    setShown((before) => ({ route, drawing: (before?.drawing ?? 0) + 1 }));
  });
  const opened = shown === null ? null : openedPageOf(reading, shown.route, 'elements', false, translateKey, captures.shown);
  useLayoutEffect(() => {
    if (opened === null) return;
    dialog().shownView = opened.screen;
  }, [shown?.drawing]);
  const toPages = (event: Event) => {
    event.preventDefault();
    dialog().close();
    openers.openPage(shown!.route);
  };
  return (
    <>
      <div class="uc-dlg-head" ref={head}>
        <div class="sheet-title">
          <p class="eyebrow" data-i18n="front.pageSheet.eyebrow">
            {translateKey('front.pageSheet.eyebrow')}
          </p>
          <h4 class="uc-dlg-h" id="pageSheetTitle" {...(opened !== null ? shownAt('title') : {})}>
            {opened?.screen.title ?? ''}
          </h4>
          <div class="sheet-meta ps-meta" id="pageSheetMeta">
            {opened !== null ? (
              <Fragment key={shown!.drawing}>
                <span class="fp-route" {...shownAt('route')}>
                  {opened.screen.route}
                </span>
                {opened.screen.badge !== null ? (
                  <span class="fp-role" {...shownAt('badge')}>
                    {opened.screen.badge}
                  </span>
                ) : null}
                <a href="#" id="pageSheetOpen" {...shownAt('open')} onClick={toPages}>
                  {translate(opened.screen.open)}
                </a>
              </Fragment>
            ) : null}
          </div>
        </div>
        <button
          type="button"
          class="uc-dlg-x"
          id="pageSheetClose"
          data-i18n-aria-label="dialog.close"
          aria-label={translateKey('dialog.close')}
          onClick={() => dialog().close()}
        >
          ×
        </button>
      </div>
      <TrailCrumbs trail={trail.trail} onBack={trail.backTo} onLeave={trail.leave} />
      <div class="trail-root" id="pageSheetBody" hidden={trail.deep}>
        {opened !== null ? (
          <PageOverview
            key={shown!.drawing}
            opened={opened}
            executed={Boolean(model.execution)}
            links={links}
            captures={captures}
            onScenario={(key) =>
              trail.down(scenarioLevelOf(key, reading.byKey.get(key)!, links, openers, { translate: translateKey, record: navigation.record }), opened.screen.title)
            }
          />
        ) : null}
      </div>
      <TrailLevels trail={trail.trail} />
    </>
  );
}
