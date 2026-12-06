import { useState } from 'preact/hooks';
import type { HistoryChangeList, HistoryDomains, HistoryJoinLine, HistoryMetricTile, HistoryTip, LegendItem } from './history-chart-view';
import { domainSparkPathsOf } from './history-chart-geometry';
import type { Lit } from './history-panel-drawer';

/** The tiles of the measures, the one shown lit; a tile chosen shows its measure. */
export function MetricTiles({ tiles, onChoose }: { readonly tiles: readonly HistoryMetricTile[]; readonly onChoose: (metric: string) => void }) {
  return (
    <>
      {tiles.map((tile, index) => {
        const at = `metrics.${index}`;
        return (
          <button type="button" class={`metric${tile.on ? ' on' : ''}`} data-metric={tile.metric} onClick={() => onChoose(tile.metric)}>
            <span data-shown={`${at}.label`}>{tile.label}</span>
            <b data-shown={`${at}.value`}>{tile.value}</b>
            {tile.counts && <small data-shown={`${at}.counts`}>{tile.counts}</small>}
            <em class={tile.down ? 'down' : ''} data-shown={`${at}.change`}>
              {tile.change}
            </em>
          </button>
        );
      })}
    </>
  );
}

/** Which curve is drawn: each can be put out of the chart and back. */
export function Legend({ items, onToggle }: { readonly items: readonly LegendItem[]; readonly onToggle: (kind: string) => void }) {
  return (
    <>
      {items.map((item, index) => (
        <button
          type="button"
          class={`legend ${item.kind}${item.off ? ' off' : ''}`}
          data-line={item.kind}
          aria-pressed={!item.off}
          data-shown={`chart.legend.${index}.name`}
          onClick={() => onToggle(item.kind)}
        >
          <i></i>
          {item.name}
        </button>
      ))}
    </>
  );
}

/** What a point says under the hand: its date and branch, its measure and change, the services arrived, its commit. */
export function TipText({ said }: { readonly said: HistoryTip }) {
  const counts = said.counts !== null ? ` (${said.counts})` : '';
  const previous = said.previous !== null ? ` (${said.previous})` : '';
  return (
    <>
      <b data-shown="tip.date">{said.date}</b>
      {` · ${said.branch}`}
      <br />
      {`${said.measure} ${said.value}${counts}${previous}`}
      {said.arrivals.map((arrival) => (
        <>
          <br />
          {arrival}
        </>
      ))}
      {said.commit !== null && (
        <>
          <br />
          <code data-shown="tip.commit">{said.commit}</code>
          {` ${said.subject}`}
        </>
      )}
    </>
  );
}

export function tipShownPaths(said: HistoryTip): string {
  return [
    'tip.branch',
    'tip.measure',
    'tip.value',
    'tip.counts',
    'tip.previous',
    'tip.subject',
    ...said.arrivals.map((_, index) => `tip.arrivals.${index}`),
  ].join(' ');
}

/** Under the curve, each service that joined it: its day, and what it brought to the measure shown. */
export function JoinItem({
  entry,
  index,
  onLight,
}: {
  readonly entry: HistoryJoinLine;
  readonly index: number;
  readonly onLight: (index: number, on: boolean) => void;
}) {
  const [lit, light] = useState<Lit>(undefined);
  const at = `joins.${index}`;
  const toggle = (on: boolean) => {
    light((was) => (on ? 'on' : was === undefined ? undefined : ''));
    onLight(entry.index, on);
  };
  return (
    <li
      data-join={entry.index}
      data-shown={`${at}.service ${at}.date ${at}.detail`}
      class={lit}
      onMouseEnter={() => toggle(true)}
      onMouseLeave={() => toggle(false)}
    >
      <span class="join-n" data-shown={`${at}.number`}>
        {entry.number}
      </span>
      {` ${entry.service} · ${entry.date}${entry.detail !== null ? ` · ${entry.detail}` : ''}`}
    </li>
  );
}

/** What changed between the two points read, or that nothing did. */
export function ChangeItems({ said }: { readonly said: HistoryChangeList }) {
  if (said.quiet !== null)
    return (
      <li class="quiet" data-shown="changeList.quiet">
        {said.quiet}
      </li>
    );
  return (
    <>
      {said.items.map((item, index) => {
        const at = `changeList.items.${index}`;
        return (
          <li>
            <span class={`n${item.down ? ' down' : ''}`} data-shown={`${at}.figure`}>
              {item.figure}
            </span>
            <span data-shown={`${at}.text`}>
              {item.text}
              {item.note !== null && <small data-shown={`${at}.note`}>{item.note}</small>}
            </span>
          </li>
        );
      })}
    </>
  );
}

/** Each domain on the measure the domains have, its curve small; a card chosen narrows the panel to its domain. */
export function DomainCards({ domains, onChoose }: { readonly domains: HistoryDomains; readonly onChoose: (domain: string, metric: string) => void }) {
  return (
    <>
      {domains.cards.map((card, index) => {
        const at = `domains.cards.${index}`;
        return (
          <button
            type="button"
            class={`dom${card.on ? ' on' : ''}`}
            data-domain={card.name}
            data-metric={domains.metric}
            onClick={() => onChoose(card.name, domains.metric)}
          >
            <span class="dom-h">
              <b data-shown={`${at}.name`}>{card.name}</b>
              <span data-shown={`${at}.value`}>
                {`${card.value} `}
                <em class={card.down ? 'down' : ''} data-shown={`${at}.change`}>
                  {card.change}
                </em>
              </span>
            </span>
            <DomainSpark values={card.values} />
          </button>
        );
      })}
    </>
  );
}

const SPARK_WIDTH = 200;
const SPARK_HEIGHT = 30;

function DomainSpark({ values }: { readonly values: readonly number[] }) {
  const paths = domainSparkPathsOf(values, SPARK_WIDTH, SPARK_HEIGHT);
  if (paths === null) return null;
  return (
    <svg class="spark" viewBox={`0 0 ${SPARK_WIDTH} ${SPARK_HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
      <path class="spark-area" d={paths.area} />
      <path class="spark-line" d={paths.line} />
    </svg>
  );
}
