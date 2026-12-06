import { useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import { statusClass } from '../../back/explorer/screens/scenario/box/InlineBox';
import { waysBarOf, waysBarScreenOf } from '../../back/explorer/screens/scenario/box/scenario-head';
import { statusSaidOf } from '../../../../ui/text/case-labels';
import { pageLabel } from '../../../../../model/judgements/project/front-facet';
import { frontScenarioHeadScreenOf, type FrontScenarioHeadScreen } from './front-scenarios-view';
import type { ReportModel } from '../../../../../model/judgements/project/model';
import { usePageContext } from '../../../../shell/start/page-context';
import { useExplorer } from '../../back/explorer/store/use-explorer';
import { referenceOf } from '../../back/explorer/store/scenario-variants';
import { shownAt } from '../../../../ui/text/shown';
import { defaultWayStatusOf, displayNameOf, variantsOf, type RunReading } from '../front-runs';
import { OPEN_PAGE_SHEET_COMMAND } from '../pages/PageSheet';
import { runKeyOf } from '../../../../../vocabulary/scenario-identity';
import { useShowPayload } from '../../back/explorer/screens/scenario/payload/show-payload';
import { FrontScenarioEffects } from './FrontScenarioEffects';
import { frontScenarioEffectsOf, type FrontRunEffects } from './front-scenario-effects';

/** What the head asks of the page: the scenario it shows, shown again through another way, where it is shown. */
interface HeadLinks {
  readonly showFrontScenarioWay?: (way: string) => void;
}

type Viewed = HTMLElement & { shownView?: unknown };

/**
 * The head of a front scenario's detail: its name, the pages its journey crossed, the ways it was played through. It
 * follows the scenario the front lends to the explorer, wherever the page moved the detail; nothing while none is lent.
 */
export function FrontScenarioHead({ model }: { readonly model: ReportModel }) {
  const { translate, actions } = usePageContext();
  const followed = useExplorer();
  const place = useRef<HTMLDivElement>(null);
  // On a front, only the detail's lending moves the explorer: the scenario it shows is the one lent.
  const shown = followed?.explorer.shown();
  const head = useMemo(() => (shown === undefined ? null : headOf(model, shown)), [model, shown]);
  const showPayloads = useShowPayload();
  useLayoutEffect(() => {
    (place.current as Viewed).shownView = head;
  }, [head]);
  return (
    <div class="fs-head" id="fsHead" ref={place}>
      {head && (
        <>
          <h2 {...shownAt('name')}>{head.name}</h2>
          {head.severalActs && <HeadSeveralActs notice={head.severalActs} />}
          {head.journey && <HeadJourney journey={head.journey} />}
          {head.ways && (
            <div class="fs-ways">
              <span class="fs-journey-l" {...shownAt('ways.label')}>
                {translate(head.ways.label)}
              </span>
              {head.ways.chips.map((chip, at) => (
                <span
                  class={`fs-way${chip.on ? ' on' : ''}`}
                  data-way={chip.way}
                  title={chip.status ? translate(chip.status.label) : ''}
                  {...(chip.status ? { 'data-shown-title': `ways.chips.${at}.status.label` } : {})}
                  {...shownAt(`ways.chips.${at}.label`)}
                  onClick={() => (actions as HeadLinks).showFrontScenarioWay?.(chip.way)}
                >
                  <span class={`scn-dot ${statusClass(chip.status?.status)}`}></span>
                  {translate(chip.label)}
                </span>
              ))}
            </div>
          )}
          {head.effects && <FrontScenarioEffects effects={head.effects} onPayloads={showPayloads} />}
        </>
      )}
    </div>
  );
}

function HeadSeveralActs({ notice }: { readonly notice: NonNullable<FrontScenarioHeadScreen['severalActs']> }) {
  const { translate } = usePageContext();
  return (
    <div class="fs-several-acts" role="note">
      <strong {...shownAt('severalActs.title')}>{translate(notice.title)}</strong>
      <ol>
        {notice.acts.map((act, at) => (
          <li {...shownAt(`severalActs.acts.${at}`)}>{act}</li>
        ))}
      </ol>
      <p {...shownAt('severalActs.why')}>{translate(notice.why)}</p>
      <p {...shownAt('severalActs.remedy')}>{translate(notice.remedy)}</p>
    </div>
  );
}

function HeadJourney({ journey }: { readonly journey: NonNullable<FrontScenarioHeadScreen['journey']> }) {
  const { translate, commands } = usePageContext();
  const openPageSheet = (route: string) => commands[OPEN_PAGE_SHEET_COMMAND]?.(route);
  return (
    <div class="fs-journey">
      <span class="fs-journey-l" {...shownAt('journey.label')}>
        {translate(journey.label)}
      </span>
      {journey.stops.map((stop, at) => (
        <>
          {at > 0 && <span class="fs-sep">›</span>}
          <span
            class={`fs-chip${stop.declared ? ' cl' : ' undeclared'}`}
            title={stop.route}
            {...(stop.declared ? { 'data-page': stop.route } : {})}
            {...shownAt(`journey.stops.${at}.name`)}
            onClick={stop.declared ? () => openPageSheet(stop.route) : undefined}
          >
            {stop.name}
          </span>
        </>
      ))}
    </div>
  );
}

function headOf(model: ReportModel, shown: object): (FrontScenarioHeadScreen & { readonly effects: ReturnType<typeof frontScenarioEffectsOf> }) | null {
  const execution = (model.execution ?? null) as unknown as RunReading | null;
  const scenario = referenceOf(shown as never) as never;
  const pages = (model.pages ?? []) as Parameters<typeof pageLabel>[1];
  const chips = waysBarOf(
    shown as never,
    (reference) => variantsOf(reference as never, execution),
    (reference) => defaultWayStatusOf(reference as never, execution),
    false,
  );
  const head = frontScenarioHeadScreenOf(
    scenario,
    shown as never,
    pages.filter((page) => page.kind === 'page').map((page) => page.route!),
    waysBarScreenOf(chips, statusSaidOf),
    { scenarioName: displayNameOf as never, pageName: (route) => pageLabel(route, pages) },
  );
  const run = (execution?.byScenario[runKeyOf(shown as never)] ?? {}) as FrontRunEffects;
  return head === null ? null : { ...head, effects: frontScenarioEffectsOf(run, (scenario as { gherkin?: Parameters<typeof frontScenarioEffectsOf>[1] }).gherkin ?? []) };
}
