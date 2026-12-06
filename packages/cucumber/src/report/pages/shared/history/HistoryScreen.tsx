import type { MessageKey } from '../../../../i18n/catalogs';
import type { Translate } from '../../../../i18n/translate';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { PANEL_PERIODS, type PanelPeriod } from '../../../../workspace/history/trends/history-panel';
import { useAddress, type ReportAddress } from '../../../shell/navigation/page-link';
import { usePageContext } from '../../../shell/start/page-context';
import { shownAt } from '../../../ui/text/shown';
import { HistoryChartDrawing } from './HistoryChart';
import { ChangeItems, DomainCards, JoinItem, Legend, MetricTiles, TipText, tipShownPaths } from './HistoryParts';
import type { HistoryContext } from './history-chart-view';
import { chartFrameOf, chartWidthOf, CHART_HEIGHT, type ChartFrame } from './history-chart-geometry';
import { followDrags } from './chart-drag';
import { askedChanges } from './history-changes';
import { bindHistoryOpeners } from './history-openers';
import { metricOpenedOn, sameAddress, showPanel, syncCompare } from './history-panel-place';
import { HistoryPanelDrawer, type ChangesQuestion } from './history-panel-drawer';
import { historyPanelText } from './history-panel-text';
import type { HistoryScreenView } from './history-screen-view';
import type { HistoryTrackChoice } from './history-section-view';

const RESIZE_PAUSE_MS = 120;

type ShownPanel = HTMLElement & { shownView?: unknown };

/**
 * The History panel of a home: it takes the place of the desk, its state in the address (`#history/cases`)
 * so that a refresh and the back button keep it. The server works the measures out; the panel only draws them.
 */
export function HistoryScreen({ view }: { readonly view: HistoryScreenView }) {
  const { translateKey, locale, translate } = usePageContext();
  const shown = useRef<Record<string, unknown>>({ section: view.section });
  const drawerRef = useRef<HistoryPanelDrawer | null>(null);
  if (drawerRef.current === null) {
    const words = historyPanelText(translateKey as Translate<MessageKey>, locale);
    const context: HistoryContext = {
      words,
      periods: PANEL_PERIODS,
      dateOf: (at) => new Date(at).toLocaleDateString(locale, { day: 'numeric', month: 'short' }),
      changesServed: view.changesAddress !== null,
    };
    drawerRef.current = new HistoryPanelDrawer(view.data, context, words, shown.current);
  }
  const drawer = drawerRef.current;
  const [, redrawn] = useState(0);
  const back = useRef<HTMLButtonElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const chartElement = useRef<SVGSVGElement>(null);
  const drawn = drawer.drawn;
  const panel = (): ShownPanel => back.current!.parentElement as ShownPanel;
  const refresh = () => redrawn((count) => count + 1);
  const measuredWidth = () => chartWidthOf(wrap.current?.clientWidth ?? 0);
  const ask = (question: ChangesQuestion | null) => {
    if (question === null || view.changesAddress === null) return;
    void askedChanges(view.changesAddress, question).then(({ items, answered }) => {
      drawer.answerChanges(question.key, items, answered);
      refresh();
    });
  };
  const drawAll = () => {
    ask(drawer.drawAll(measuredWidth()));
    refresh();
  };
  const drawChartAndChanges = () => {
    const screen = drawer.screenNow();
    drawer.drawChart(screen, measuredWidth());
    ask(drawer.drawChanges(screen));
    refresh();
  };
  const addressed = useRef<ReportAddress>({});
  const applyAddress = (address: ReportAddress) => {
    addressed.current = address;
    const metric = metricOpenedOn(address);
    if (metric === null) {
      showPanel(panel(), false);
      return;
    }
    drawer.readMetric(metric === '' ? undefined : metric);
    showPanel(panel(), true);
    drawAll();
  };
  const record = useAddress(() => addressed.current, applyAddress);
  // Reaching the address the page already shows changes nothing, as a fragment set to itself changed nothing.
  const reach = (address: ReportAddress) => {
    if (sameAddress(address, addressed.current)) return;
    applyAddress(address);
    record(true);
  };
  const go = (metric?: string) => reach({ history: metric ?? '' });

  useLayoutEffect(() => {
    const element = panel();
    element.shownView = shown.current;
    syncCompare(element, drawer.choice.track, drawer.choice.compare);
    const unbindOpeners = bindHistoryOpeners(document, go);
    let resized: ReturnType<typeof setTimeout> | undefined;
    const onResize = () => {
      clearTimeout(resized);
      resized = setTimeout(() => {
        if (!element.hidden) {
          drawer.drawChart(drawer.screenNow(), measuredWidth());
          refresh();
        }
      }, RESIZE_PAUSE_MS);
    };
    window.addEventListener('resize', onResize);
    const unbindDrag = followDrags(
      chartElement.current!,
      () => frameDrawn(drawer),
      (from, to) => {
        drawer.chooseRange(from, to);
        drawChartAndChanges();
      },
    );
    return () => {
      unbindOpeners();
      unbindDrag();
      window.removeEventListener('resize', onResize);
    };
  }, []);

  useLayoutEffect(() => {
    const picker = back.current?.parentElement?.querySelector<HTMLSelectElement>('#hTrack');
    if (picker && drawn.summary !== null) picker.value = drawn.summary.track;
  });

  const chart = drawn.chart;
  const drawing = chart?.chart.drawing ?? null;
  const changes = drawn.changes;
  const tip = drawn.tip;
  return (
    <>
      <button class="h-back" id="hBack" type="button" data-shown="section.back" ref={back} onClick={() => reach({})}>
        {`← ${view.section.back}`}
      </button>
      <div class="h-title">
        <div>
          <h2 data-shown="section.title">{translate(view.section.title)}</h2>
          <p class="h-summary" {...(drawn.summary === null ? {} : shownAt('summary'))}>
            {drawn.summary?.text ?? ''}
          </p>
        </div>
        <div class="h-controls">
          {view.section.tracks !== null && (
            <TrackChoices
              choice={view.section.tracks}
              onTrack={(track) => {
                drawer.chooseTrack(track);
                syncCompare(panel(), drawer.choice.track, drawer.choice.compare);
                drawAll();
              }}
              onCompare={(compare) => {
                drawer.chooseCompared(compare || null);
                drawChartAndChanges();
              }}
            />
          )}
          <div class="seg">
            {view.section.periods.map((period, index) => (
              <button
                type="button"
                data-period={period.period}
                data-shown={`section.periods.${index}.label`}
                class={drawn.periods[period.period]}
                onClick={() => {
                  drawer.choosePeriod(period.period as PanelPeriod);
                  drawAll();
                }}
              >
                {translate(period.label)}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div class="metrics" id="hMetrics">
        {drawn.metrics !== null && (
          <MetricTiles
            tiles={drawn.metrics}
            onChoose={(metric) => {
              drawer.chooseMetric(metric);
              go(metric);
            }}
          />
        )}
      </div>
      <div class="h-domain" id="hDomain" hidden={chart === null ? true : chart.chart.domain === null} data-shown="section.domainOnly">
        {`${translate(view.section.domainOnly)} `}
        <b id="hDomainName" {...(chart === null ? {} : shownAt('chart.domain'))}>
          {chart?.chart.domain ?? ''}
        </b>
        <button
          type="button"
          id="hDomainClear"
          data-shown="section.wholeProject"
          onClick={() => {
            drawer.clearDomain();
            drawAll();
          }}
        >
          {`× ${translate(view.section.wholeProject)}`}
        </button>
      </div>
      <div class="chart-wrap" id="hChartWrap" ref={wrap}>
        <div class="h-legend" id="hLegend" hidden={chart === null ? true : chart.chart.legend.length === 0}>
          {chart !== null && (
            <Legend
              items={chart.chart.legend}
              onToggle={(kind) => {
                drawer.toggleLine(kind);
                drawer.drawChart(drawer.screenNow(), measuredWidth());
                refresh();
              }}
            />
          )}
        </div>
        <svg class={drawn.dense ? 'chart dense' : 'chart'} id="hChart" viewBox={`0 0 ${chart?.width ?? 960} ${CHART_HEIGHT}`} ref={chartElement}>
          {chart !== null && drawing !== null && (
            <HistoryChartDrawing
              key={chart.generation}
              drawing={drawing}
              frame={chartFrameOf(drawing, chart.width)}
              lit={drawn.lit !== null && drawn.lit.generation === chart.generation ? drawn.lit.index : null}
              onPoint={(point) => {
                drawer.pointAt(point.line, point.index, point.cx, point.cy);
                refresh();
              }}
              onPointLeft={() => {
                drawer.pointLeft();
                refresh();
              }}
            />
          )}
        </svg>
        <div
          class="tip"
          id="hTip"
          hidden={tip === null ? true : tip.hidden}
          {...(tip === null ? {} : { 'data-shown': tipShownPaths(tip.said), style: { left: tip.left, top: tip.top } })}
        >
          {tip !== null && <TipText said={tip.said} />}
        </div>
        <ol class="h-joins" id="hJoins" hidden={drawn.joins === null ? true : drawn.joins.joins.length === 0}>
          {drawn.joins?.joins.map((entry, index) => (
            <JoinItem
              key={`${drawn.joins!.generation}-${index}`}
              entry={entry}
              index={index}
              onLight={(join, on) => {
                drawer.lightJoin(join, on);
                refresh();
              }}
            />
          ))}
        </ol>
      </div>
      <div class="h-two">
        <div id="hChangesSection" hidden={changes.hidden}>
          <div class="sec-h">
            <h3 data-shown="section.changesTitle">{translate(view.section.changesTitle)}</h3>
            <div class="seg" id="hChangesMode" hidden={changes.shown === null ? true : changes.shown.versus === null}>
              <button
                type="button"
                data-changes="time"
                data-shown="section.overTime"
                class={changes.modes.time}
                onClick={() => {
                  drawer.chooseReading('time');
                  ask(drawer.drawChanges(drawer.screenNow()));
                  refresh();
                }}
              >
                {translate(view.section.overTime)}
              </button>
              <button
                type="button"
                data-changes="versus"
                {...(changes.versus === null ? {} : { 'data-shown': 'against' })}
                class={changes.modes.versus}
                onClick={() => {
                  drawer.chooseReading('versus');
                  ask(drawer.drawChanges(drawer.screenNow()));
                  refresh();
                }}
              >
                {changes.versus ?? ''}
              </button>
            </div>
          </div>
          <p class="h-range" id="hRange" {...(changes.shown === null ? {} : shownAt('changes.range'))}>
            {changes.shown?.range ?? ''}
          </p>
          <ul class="changes" id="hChanges" data-range={changes.list?.key}>
            {changes.list !== null && changes.list.said !== null && <ChangeItems key={changes.list.generation} said={changes.list.said} />}
          </ul>
        </div>
        <div id="hDomainsSection" hidden={drawn.domains === null ? undefined : !drawn.domains.domains.shown}>
          <div class="sec-h">
            <h3 id="hDomainsBy" {...(drawn.domains === null ? {} : shownAt('domains.by'))}>
              {drawn.domains?.domains.by ?? ''}
            </h3>
            <span data-shown="section.domainsSorted">{translate(view.section.domainsSorted)}</span>
          </div>
          <div class="domains" id="hDomains">
            {drawn.domains !== null && (
              <DomainCards
                key={drawn.domains.generation}
                domains={drawn.domains.domains}
                onChoose={(domain, metric) => {
                  drawer.chooseDomain(domain, metric);
                  go(metric);
                  drawAll();
                }}
              />
            )}
          </div>
        </div>
      </div>
    </>
  );
}

function TrackChoices({
  choice,
  onTrack,
  onCompare,
}: {
  readonly choice: HistoryTrackChoice;
  readonly onTrack: (track: string) => void;
  readonly onCompare: (compare: string) => void;
}) {
  const { translate } = usePageContext();
  const options = () =>
    choice.options.map((option, index) => (
      <option value={option.value} data-shown={`section.tracks.options.${index}.label`}>
        {translate(option.label)}
      </option>
    ));
  return (
    <>
      <label class="h-track" data-shown="section.tracks.label">
        {`${translate(choice.label)} `}
        <select id="hTrack" onChange={(event) => onTrack((event.currentTarget as HTMLSelectElement).value)}>
          {options()}
        </select>
      </label>
      <label class="h-track" data-shown="section.tracks.compare">
        {`${translate(choice.compare)} `}
        <select id="hCompare" onChange={(event) => onCompare((event.currentTarget as HTMLSelectElement).value)}>
          <option value="">—</option>
          {options()}
        </select>
      </label>
    </>
  );
}





function frameDrawn(drawer: HistoryPanelDrawer): ChartFrame | null {
  const chart = drawer.drawn.chart;
  const drawing = chart?.chart.drawing ?? null;
  return chart === null || drawing === null ? null : chartFrameOf(drawing, chart.width);
}
