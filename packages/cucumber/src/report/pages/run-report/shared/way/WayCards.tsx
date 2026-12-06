import { usePageContext } from '../../../../shell/start/page-context';
import { shownAt } from '../../../../ui/text/shown';
import type { WayCardShown, WayRowShown } from './way-view';

/** The colour of a run's dot: green, red, or grey for any other status; none without a status. */
export function statusClassOf(status: string | undefined): string {
  return status === 'passed' ? 'st-pass' : status === 'failed' ? 'st-fail' : status ? 'st-other' : '';
}

/** Each step done several ways: every way, where it ran and how it ended; a run chip opens its scenario. */
export function WayCards({
  cards,
  path,
  onRun,
}: {
  readonly cards: readonly WayCardShown[];
  readonly path: string;
  readonly onRun: (key: string, way: string) => void;
}) {
  return (
    <div class="way-cards">
      {cards.map((step, index) => (
        <div class={`way-cards__card${step.failing ? ' way-cards__card--failing' : ''}`}>
          <div class="way-cards__step" {...shownAt(`${path}.${index}.step`)}>
            {step.step}
          </div>
          <ul class="way-cards__ways">
            {step.ways.map((way, at) => (
              <WayRow way={way} path={`${path}.${index}.ways.${at}`} onRun={onRun} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function WayRow({ way, path, onRun }: { readonly way: WayRowShown; readonly path: string; readonly onRun: (key: string, way: string) => void }) {
  const { translate } = usePageContext();
  return (
    <li>
      <div class="way-cards__way" {...shownAt(`${path}.name`)}>
        <span class={`scn-dot ${statusClassOf(way.dot)}`}></span>
        {way.name}
        {way.byDefault && (
          <span class="way-cards__default" {...shownAt(`${path}.byDefault`)}>
            {translate(way.byDefault)}
          </span>
        )}
        <span class={`way-cards__count${way.countFails ? ' way-cards__count--failing' : ''}`} {...shownAt(`${path}.count`)}>
          {translate(way.count)}
        </span>
      </div>
      {way.runs.length > 0 && (
        <div class="way-cards__runs">
          {way.runs.map((run, at) => (
            <a class="run-chip" data-key={run.key} data-way={run.way} {...shownAt(`${path}.runs.${at}.name`)} onClick={() => onRun(run.key, run.way)}>
              <span class={`scn-dot ${statusClassOf(run.status)}`}></span>
              {run.name}
            </a>
          ))}
        </div>
      )}
    </li>
  );
}
