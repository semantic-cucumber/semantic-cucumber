import { runKeyOf } from '../../../../../vocabulary/scenario-identity';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { statusClass } from '../../back/explorer/screens/scenario/box/InlineBox';
import { pageLabel } from '../../../../../model/judgements/project/front-facet';
import { elementSheetScreenOf, type ElementView } from './front-elements-view';
import type { CatalogText } from '../../../../../support/view-text';
import { capitalizeFirst } from '../../../../../support/text/capitalize-first';
import type { ReportModel } from '../../../../../model/judgements/project/model';
import { measuresOfTheSuiteLeftOut } from '../../../../../model/judgements/project/run/coverage-shown';
import { statusSaidOf } from '../../../../ui/text/case-labels';
import { useCommand } from '../../../../shell/navigation/page-link';
import { usePageContext } from '../../../../shell/start/page-context';
import { TrailCrumbs, TrailLevels, useSheetTrail } from '../../../../ui/components/SheetTrail';
import { shownAt } from '../../../../ui/text/shown';
import { captionOf, openedPageOf, pagesReadingOf } from '../pages/front-pages-input';
import { displayNameOf, runStatusOf, type RunReading } from '../front-runs';
import { frontCapturesOf, type ElementShot } from '../captures';
import { PageOverview, type SheetLinks } from '../pages/PageSheet';
import { scenarioLevelOf } from '../scenario-trail';
import { OPEN_ELEMENT_COMMAND, useFrontOpeners } from '../front-openers';
import { CaptureCaption } from '../pages/PagesGrid';


type Viewed = HTMLElement & { shownView?: unknown };

interface ElementOptions {
  readonly scope: CatalogText;
  readonly toPage: boolean;
}

/** The element shown among its siblings, as it was opened; each opening counted. */
interface OpenedElement {
  readonly views: readonly ElementView[];
  readonly at: number;
  readonly options: ElementOptions;
  readonly drawing: number;
}

const SHOT_MARGIN = 160;

/** One element large, with its siblings — the elements of the same type — a click, a key or a wheel gesture away. */
export function ElementSheet({ view: model }: { readonly view: ReportModel }) {
  const { translate, translateKey, actions, navigation } = usePageContext();
  const links = actions as SheetLinks;
  const openers = useFrontOpeners();
  const reading = useMemo(() => pagesReadingOf(model), [model]);
  const captures = useMemo(() => frontCapturesOf(model, { translate, translateKey: translateKey }), [model, translate, translateKey]);
  const [shown, setShown] = useState<OpenedElement | null>(null);
  const head = useRef<HTMLDivElement>(null);
  const shot = useRef<HTMLDivElement>(null);
  const origin = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const dialog = () => head.current!.parentElement as HTMLDialogElement & Viewed;
  const trail = useSheetTrail(() => head.current?.parentElement as HTMLDialogElement | null | undefined);
  const scenarioLevel = (key: string) => scenarioLevelOf(key, reading.byKey.get(key)!, links, openers, { translate: translateKey, record: navigation.record });

  const open = (views: readonly ElementView[], at: number, options: ElementOptions) => {
    trail.backTo(0);
    setShown((before) => ({ views, at, options, drawing: (before?.drawing ?? 0) + 1 }));
  };
  const step = (delta: number) => {
    if (shown === null || trail.deep) return;
    const at = shown.at + delta;
    if (at >= 0 && at < shown.views.length) open(shown.views, at, shown.options);
  };
  useCommand(OPEN_ELEMENT_COMMAND, open);

  const view = shown === null ? null : shown.views[shown.at]!;
  const scenarios = view === null ? [] : view.scenarios.map((key) => reading.byKey.get(key)).filter((scenario) => scenario !== undefined);
  const shotShown = view !== null && Boolean(view.shot && captures.shown);
  const sheet =
    view === null
      ? null
      : elementSheetScreenOf(
          {
            view,
            index: shown!.at,
            neighbours: shown!.views.length,
            scenarios,
            run: { executed: Boolean(model.execution), ofAPart: measuresOfTheSuiteLeftOut(model) },
            scope: shown!.options.scope,
            offersPage: shown!.options.toPage,
            shotShown,
          },
          {
            placeName: (route) =>
              route === '*' ? { key: 'front.allPages' } : capitalizeFirst(pageLabel(route, (model.pages ?? []) as Parameters<typeof pageLabel>[1])),
            scenarioName: displayNameOf as never,
            statusOf: (scenario) => runStatusOf(scenario as never, (model.execution ?? null) as unknown as RunReading | null),
            statusSaid: statusSaidOf,
          },
        );
  const caption = view !== null && view.shot ? captionOf(reading, view.shot as never) : null;

  useLayoutEffect(() => {
    if (sheet === null) return;
    dialog().shownView = sheet;
    (origin.current as Viewed).shownView = { caption };
    if (!dialog().open) dialog().showModal();
    if (shotShown) captures.mountElement(shot.current!, view!.shot as ElementShot, view!.css, SHOT_MARGIN);
  }, [shown?.drawing]);

  useLayoutEffect(() => {
    const element = dialog();
    const backdrop = (event: Event) => {
      if (event.target === element) element.close();
    };
    element.addEventListener('click', backdrop);
    return () => element.removeEventListener('click', backdrop);
  }, []);

  // One wheel gesture, one element: the deltas of a trackpad swipe are summed, then the stage waits for the gesture to settle.
  const wheel = useRef({ sum: 0, locked: false, idle: 0 as unknown as ReturnType<typeof setTimeout> });
  const onWheel = (event: WheelEvent) => {
    event.preventDefault();
    const gesture = wheel.current;
    clearTimeout(gesture.idle);
    gesture.idle = setTimeout(() => {
      gesture.sum = 0;
      gesture.locked = false;
    }, 180);
    if (gesture.locked) return;
    gesture.sum += Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (Math.abs(gesture.sum) < 40) return;
    gesture.locked = true;
    step(gesture.sum > 0 ? 1 : -1);
  };
  useLayoutEffect(() => {
    const element = stage.current!;
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  });
  useLayoutEffect(() => {
    const element = dialog();
    const keyed = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        step(-1);
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        step(1);
      }
    };
    element.addEventListener('keydown', keyed);
    return () => element.removeEventListener('keydown', keyed);
  });

  const toPage = () => {
    if (view?.route === undefined) return;
    if (!reading.pages.some((page) => page.route === view.route)) {
      dialog().close();
      openers.openPage(view.route);
      return;
    }
    const page = reading.pages.find((candidate) => candidate.route === view.route)!;
    const opened = openedPageOf(reading, page.route, 'elements', false, translateKey, captures.shown)!;
    trail.down(
      {
        label: capitalizeFirst(page.description || page.route),
        leave: { label: translateKey('front.pageSheet.open'), go: () => openers.openPage(page.route) },
        draw: () => (
          <PageOverview
            opened={opened}
            executed={Boolean(model.execution)}
            links={links}
            captures={captures}
            onScenario={(key) => trail.down(scenarioLevel(key), view.name)}
          />
        ),
      },
      view.name,
    );
  };

  return (
    <>
      <div class="uc-dlg-head" ref={head}>
        <h4 class="uc-dlg-h" id="feTitle" {...(sheet !== null ? shownAt('title') : {})}>
          {sheet !== null ? translate(sheet.title) : ''}
        </h4>
        <span class="fe-count" id="feCount" {...(sheet !== null ? shownAt('position') : {})}>
          {sheet?.position ?? ''}
        </span>
        <button
          type="button"
          class="uc-dlg-x"
          id="feClose"
          data-i18n-aria-label="dialog.close"
          aria-label={translateKey('dialog.close')}
          onClick={() => dialog().close()}
        >
          ×
        </button>
      </div>
      <TrailCrumbs trail={trail.trail} onBack={trail.backTo} onLeave={trail.leave} />
      <div class="trail-root" hidden={trail.deep}>
        <div class="fe-meta" id="feMeta">
          {sheet !== null ? (
            <>
              <span {...shownAt('meta.type')}>{translate(sheet.meta.type)}</span>
              {sheet.meta.undeclared ? (
                <span class="fp-badge" title={translate(sheet.meta.undeclared.hint)} data-shown-title="meta.undeclared.hint" {...shownAt('meta.undeclared.label')}>
                  {translate(sheet.meta.undeclared.label)}
                </span>
              ) : null}
              {sheet.meta.place ? <span {...shownAt('meta.place')}>{translate(sheet.meta.place)}</span> : null}
              {sheet.meta.note ? <span {...shownAt('meta.note')}>{sheet.meta.note}</span> : null}
              {sheet.meta.codes.map((code, i) => (
                <code {...shownAt(`meta.codes.${i}`)}>{code}</code>
              ))}
              {sheet.meta.seeInPage ? (
                <a id="feToPage" {...shownAt('meta.seeInPage')} onClick={toPage}>
                  {translate(sheet.meta.seeInPage)}
                </a>
              ) : null}
            </>
          ) : null}
        </div>
        <div class="fe-stage" id="feStage" ref={stage}>
          <div
            key={shown?.drawing ?? 0}
            class={`fp-el-shot fp-zoom fe-zoom${view?.touch ? ' target' : ''}${view !== null && !shotShown ? ' none' : ''}`}
            id="feShot"
            ref={shot}
            {...(sheet !== null && !shotShown ? shownAt('noImage') : {})}
          >
            {sheet !== null && !shotShown ? translate(sheet.noImage!) : null}
          </div>
          <button
            type="button"
            class="fe-nav prev"
            id="fePrev"
            data-i18n-aria-label="dialog.previousElement"
            aria-label={translateKey('dialog.previousElement')}
            disabled={sheet?.first}
            onClick={() => step(-1)}
          >
            ‹
          </button>
          <button
            type="button"
            class="fe-nav next"
            id="feNext"
            data-i18n-aria-label="dialog.nextElement"
            aria-label={translateKey('dialog.nextElement')}
            disabled={sheet?.last}
            onClick={() => step(1)}
          >
            ›
          </button>
        </div>
        <div id="feOrigin" ref={origin}>
          {caption !== null ? <CaptureCaption key={shown?.drawing ?? 0} caption={caption} path="caption" /> : null}
        </div>
        <p class="fe-hint" id="feHint" {...(sheet !== null ? shownAt('hint') : {})}>
          {sheet !== null ? translate(sheet.hint) : ''}
        </p>
        <div class="fe-scns" id="feScns">
          {sheet !== null ? (
            <>
              <span class="h" {...shownAt('heading')}>
                {translate(sheet.heading)}
              </span>
              {sheet.scenarios.map((scenario, i) => (
                <button
                  type="button"
                  class="fe-scn"
                  data-i={i}
                  {...shownAt(`scenarios.${i}.name`)}
                  onClick={() => trail.down(scenarioLevel(runKeyOf(scenarios[i]!)), view!.name)}
                >
                  {scenario.status ? (
                    <span
                      class={`scn-dot ${statusClass(scenario.status.status)}`}
                      title={translate(scenario.status.label)}
                      data-shown-title={`scenarios.${i}.status.label`}
                    ></span>
                  ) : null}
                  {scenario.name}
                </button>
              ))}
            </>
          ) : null}
        </div>
      </div>
      <TrailLevels trail={trail.trail} />
    </>
  );
}
