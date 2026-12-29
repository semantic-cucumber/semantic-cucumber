import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { declaredSystemsOf } from '../../../../../../model/judgements/project/coverage/declared-systems';
import { familyOfSystemName } from '../screens/scenario/box/box-stage';
import { scriptScreenOf, type ScriptScreen } from '../screens/scenario/script/script-view';
import { runOfScenario, type BoxModel } from '../screens/scenario/box/box-reading';
import { runKeyOf } from '../../../../../../vocabulary/scenario-identity';
import { statusClass } from '../screens/scenario/box/InlineBox';
import { familyClass } from '../screens/scenario/box/SceneParts';
import { statusSaidOf, systemTypeSaidOf } from '../../../../../ui/text/case-labels';
import { useShowPayload } from '../screens/scenario/payload/show-payload';
import { changeSaidOf } from '../screens/scenario/payload/payload-view';
import { useCommand } from '../../../../../shell/navigation/page-link';
import { usePageContext } from '../../../../../shell/start/page-context';
import { GherkinScript } from '../screens/scenario/script/GherkinScript';
import { FamilyIcon } from '../../../../../ui/components/FamilyIcon';
import { shownAt } from '../../../../../ui/text/shown';
import { runsOfScenario, useCaseHolesOf, type HoleExecution } from '../../../../../../model/judgements/project/migration/use-case-holes';
import { holeScenariosScreenOf, holesScreenOf, type HoleScenariosScreen } from './use-case-holes';
import { scenariosWithOneActOf } from '../../../../../../model/judgements/project/migration/scenarios-of-one-act';
import { scenarioStatusOf } from '../../../../../../model/judgements/project/run/scenario-status';

/** The command the list of the holes opens the scenarios of a use case by. */
const SHOW_HOLE_SCENARIOS_COMMAND = 'showHoleScenarios';

type Viewed = HTMLElement & { shownView?: unknown };
type HoleScenario = Parameters<typeof useCaseHolesOf>[0][number] & Parameters<typeof scriptScreenOf>[0];

/** What the holes read of the report: its scenarios, their runs, the systems and what the steps name. */
export interface HolesModel extends BoxModel {
  readonly scenarios?: readonly HoleScenario[];
  readonly scenariosWithOneAct?: readonly HoleScenario[];
}

const holesOf = (model: HolesModel) => useCaseHolesOf(scenariosWithOneActOf(model), (model.execution ?? null) as HoleExecution | null);

/** The effects observed but not checked in the scenarios of their use case, by use case: each one opens its payload, each use case its scenarios. */
export function HolesList({ view }: { readonly view: HolesModel }) {
  const { translate, commands } = usePageContext();
  useHolesWindow();
  const showPayload = useShowPayload();
  const screen = holesScreenOf(holesOf(view), { changeSaid: changeSaidOf, familyOf: (name) => familyOfSystemName(name, declaredSystemsOf(view)) });
  const anchor = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    (anchor.current!.parentElement as Viewed).shownView = screen;
  });
  if (screen.empty !== null)
    return (
      <p class="uc-empty" {...shownAt('empty')} ref={anchor as never}>
        {translate(screen.empty)}
      </p>
    );
  return (
    <>
      {screen.blocks.map((block, b) => (
        <section class="holes-list__block" ref={b === 0 ? (anchor as never) : undefined}>
          <div class="holes-list__head">
            <div>
              <h3 class="holes-list__action" {...shownAt(`blocks.${b}.action`)}>
                {block.action}
              </h3>
              <button
                type="button"
                class="holes-list__go"
                data-act={encodeURIComponent(block.action)}
                {...shownAt(`blocks.${b}.go`)}
                onClick={() => commands[SHOW_HOLE_SCENARIOS_COMMAND]?.(block.action)}
              >
                {`${translate(block.go)} →`}
              </button>
            </div>
            <div class="holes-list__count">
              <b {...shownAt(`blocks.${b}.count`)}>{block.count}</b>
              <span {...shownAt(`blocks.${b}.countLabel`)}>{translate(block.countLabel)}</span>
            </div>
          </div>
          <ul class="holes-list__gaps">
            {block.gaps.map((gap, i) => {
              const payload = gap.payload;
              return (
                <li
                  class={`holes-list__gap${payload !== null ? ' uc-card-cl' : ''}`}
                  {...(payload !== null ? { 'data-pl': encodeURIComponent(JSON.stringify([payload])), onClick: () => showPayload([payload]) } : {})}
                >
                  <FamilyIcon family={gap.family} />
                  <span class="holes-list__system" {...shownAt(`blocks.${b}.gaps.${i}.system`)}>
                    {gap.system}
                  </span>
                  <span class="uc-silent-sum" {...shownAt(`blocks.${b}.gaps.${i}.change`)}>
                    {translate(gap.change)}
                  </span>
                  {payload !== null ? (
                    <span class="holes-list__open" aria-hidden="true">
                      ↗
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}

function HoleScenarioCards({ screen }: { readonly screen: HoleScenariosScreen<ScriptScreen> }) {
  const { translate } = usePageContext();
  if (screen.empty !== null)
    return (
      <div class="uc-empty" {...shownAt('empty')}>
        {translate(screen.empty)}
      </div>
    );
  return (
    <>
      {screen.cards.map((card, i) => {
        const path = `cards.${i}`;
        return (
          <div class={`hole-scenarios__card${card.produces ? ' hole-scenarios__card--producing' : ''}`}>
            <div class="hole-scenarios__head">
              <div class="hole-scenarios__effects">
                {card.strip ? (
                  card.strip.map((entry, j) => (
                    <span class={`hole-scenarios__effect ${familyClass(entry.family)}`} title={translate(entry.title)} data-shown-title={`${path}.strip.${j}.title`}>
                      <FamilyIcon family={entry.family} />
                      {entry.count !== null ? (
                        <span class="hole-scenarios__effect-count" {...shownAt(`${path}.strip.${j}.count`)}>
                          {entry.count}
                        </span>
                      ) : null}
                    </span>
                  ))
                ) : (
                  <span class="hole-scenarios__no-effect" {...shownAt(`${path}.stripEmpty`)}>
                    {translate(card.stripEmpty!)}
                  </span>
                )}
              </div>
              {card.produces ? (
                <span
                  class="badge badge--warning"
                  title={translate(card.produces.hint)}
                  data-shown-title={`${path}.produces.hint`}
                  {...shownAt(`${path}.produces.label`)}
                >
                  {translate(card.produces.label)}
                </span>
              ) : null}
              {card.status ? (
                <span class={`uc-status ${statusClass(card.status.status)}`} {...shownAt(`${path}.status.label`)}>
                  {translate(card.status.label)}
                </span>
              ) : null}
            </div>
            <GherkinScript script={card.script} prefix={`${path}.script.`} />
          </div>
        );
      })}
    </>
  );
}

/** The scenarios of a use case with a hole, the one producing the unchecked effect marked: is the hole real? */
export function HoleScenariosDialog({ view }: { readonly view: HolesModel }) {
  const { translateKey } = usePageContext();
  const [action, setAction] = useState<string | null>(null);
  const [shown, setShown] = useState(0);
  const head = useRef<HTMLDivElement>(null);
  const dialog = () => head.current!.parentElement as HTMLDialogElement & Viewed;
  useCommand(SHOW_HOLE_SCENARIOS_COMMAND, (chosen: string) => {
    setAction(chosen);
    setShown((count) => count + 1);
  });
  const screen =
    action === null
      ? null
      : holeScenariosScreenOf(action, holesOf(view), scenariosWithOneActOf(view), (scenario) => runsOfScenario(scenario, (view.execution ?? null) as HoleExecution | null), {
          typeSaid: systemTypeSaidOf,
          statusOf: (scenario) => scenarioStatusOf(runKeyOf(scenario), view.execution),
          statusSaid: statusSaidOf,
          scriptOf: (scenario) =>
            scriptScreenOf(scenario, runOfScenario(scenario, view) as never, { apis: view.apis ?? [], actorKinds: view.actorKinds ?? {} }, true, statusSaidOf),
        });
  useLayoutEffect(() => {
    const element = dialog();
    const backdrop = (event: Event) => {
      if (event.target === element) element.close();
    };
    element.addEventListener('click', backdrop);
    return () => element.removeEventListener('click', backdrop);
  }, []);
  useLayoutEffect(() => {
    if (screen === null) return;
    dialog().shownView = screen;
    dialog().showModal();
  }, [shown]);
  return (
    <>
      <div class="uc-dlg-head" ref={head}>
        <h4 class="uc-dlg-h" id="ucHolesScnTitle" {...(screen !== null ? shownAt('title') : {})}>
          {screen?.title ?? ''}
        </h4>
        <button
          type="button"
          class="uc-dlg-x"
          id="ucHolesScnClose"
          data-i18n-aria-label="dialog.close"
          aria-label={translateKey('dialog.close')}
          onClick={() => dialog().close()}
        >
          ×
        </button>
      </div>
      {/* Each opening draws its cards anew: an element kept from the use case before would keep its emptied title. */}
      <div id="ucHolesScnBody" class="hole-scenarios">
        {screen !== null ? <HoleScenarioCards key={shown} screen={screen} /> : null}
      </div>
    </>
  );
}

/** The command that opens the holes in their window, full screen: the home's call to fill them leads there. */
const OPEN_HOLES_COMMAND = 'openHoles';

/** The window of the holes: opened by its command, closed by a click on its backdrop; its way back closes it too. */
function useHolesWindow(): void {
  useCommand(OPEN_HOLES_COMMAND, () => (document.getElementById('holesOverlay') as HTMLDialogElement | null)?.showModal());
  useLayoutEffect(() => {
    const overlay = document.getElementById('holesOverlay') as HTMLDialogElement | null;
    if (overlay === null) return undefined;
    const closeOnBackdrop = (event: Event) => {
      if (event.target === overlay) overlay.close();
    };
    overlay.addEventListener('click', closeOnBackdrop);
    return () => {
      overlay.removeEventListener('click', closeOnBackdrop);
    };
  }, []);
}

