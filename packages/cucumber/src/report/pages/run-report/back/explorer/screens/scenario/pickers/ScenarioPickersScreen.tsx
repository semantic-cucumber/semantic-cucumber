import { runKeyOf } from '../../../../../../../../vocabulary/scenario-identity';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';

import { statusClass } from '../box/InlineBox';
import { statusSaidOf } from '../../../../../../../ui/text/case-labels';
import { readableLabel } from '../../../../../../../ui/text/labels';
import type { ReportModel } from '../../../../../../../../model/judgements/project/model';
import { usePageContext } from '../../../../../../../shell/start/page-context';
import { scenarioPickerScreenOf, type KindFilter, type PickerBadge, type PickerScreen, type PickerSource } from './scenario-reach';
import { FamilyIcon } from '../../../../../../../ui/components/FamilyIcon';
import { shownAt } from '../../../../../../../ui/text/shown';
import type { ExplorerScenario } from '../../../page-link/lent-explorer';
import { useExplorer } from '../../../store/use-explorer';
import { scenarioStatusOf } from '../../../../../../../../model/judgements/project/run/scenario-status';

type Viewed = HTMLElement & { shownView?: unknown };
type Source = PickerSource<ExplorerScenario>;

/**
 * The explorer's two pickers, its source and its scenario, and the nature its scenarios are kept to. Hidden since the
 * tree took their place, they still say the explorer's choice: an address naming an event shows its scenarios here.
 */
export function ScenarioPickersScreen({ view: model }: { readonly view: ReportModel }) {
  const { translateKey, translate, navigation } = usePageContext();
  const followed = useExplorer();
  const [open, setOpen] = useState<'source' | 'scenario' | null>(null);
  const sourceField = useRef<HTMLDivElement>(null);
  const sourcePicker = useRef<HTMLDivElement>(null);
  const scenarioPicker = useRef<HTMLDivElement>(null);
  const kindField = useRef<HTMLDivElement>(null);
  const ownChoice = useRef<PickerScreen | null>(null);
  const drawn: PickerScreen | null = followed
    ? scenarioPickerScreenOf(followed.explorer.pickerInput, followed.explorer.picker, followed.state, {
        readableLabel,
        statusOf: (scenario: ExplorerScenario) => scenarioStatusOf(runKeyOf(scenario), model.execution),
        statusSaid: statusSaidOf,
      })
    : null;
  // A source lent to a part borrowing the Box leaves the pickers on the explorer's own choice, as the page left them.
  if (drawn !== null && !followed!.state.lent) ownChoice.current = drawn;
  const screen = ownChoice.current ?? drawn;
  useLayoutEffect(() => {
    if (screen === null) return;
    (sourceField.current as Viewed).shownView = screen;
    (scenarioPicker.current as Viewed).shownView = screen;
    if (screen.kinds !== null) (kindField.current as Viewed).shownView = screen;
  });
  useLayoutEffect(() => {
    const closeOutside = (event: Event) => {
      const target = event.target as Node;
      setOpen((now) =>
        (now === 'source' && sourcePicker.current?.contains(target)) || (now === 'scenario' && scenarioPicker.current?.contains(target)) ? now : null,
      );
    };
    document.addEventListener('click', closeOutside);
    return () => document.removeEventListener('click', closeOutside);
  }, []);
  if (followed === null || screen === null) return null;
  const { explorer } = followed;
  const pick = (source: Source) => {
    explorer.pick(source);
    setOpen(null);
    navigation.record(true);
  };
  const choose = (rank: number) => {
    explorer.choose(rank);
    setOpen(null);
    navigation.record(true);
  };
  const keep = (kind: KindFilter) => {
    if (kind === followed.state.filter) return;
    explorer.filterBy(kind);
    navigation.record(true);
  };
  const toggle = (menu: 'source' | 'scenario') => (event: MouseEvent) => {
    event.stopPropagation();
    setOpen((now) => (now === menu ? null : menu));
  };
  const menu = screen.menu;
  return (
    <>
      <div style="display:flex;flex-direction:column;gap:.9rem">
        <div class="uc-field" id="ucActionField" ref={sourceField}>
          <span class="uc-field-h" id="ucActionHeading" data-i18n={screen.heading.key} {...shownAt('heading')}>
            {translate(screen.heading)}
          </span>
          <div class="uc-picker" id="ucActionPicker" ref={sourcePicker}>
            <button type="button" class="uc-picker-btn" id="ucActionBtn" onClick={toggle('source')}>
              <span id="ucActionLabel" data-shown="source">
                {translate(screen.source)}
              </span>
              <span class="uc-caret">▾</span>
            </button>
            <div class="uc-menu" id="ucActionMenu" hidden={open !== 'source'}>
              {menu.specials.map((entry, i) => (
                <div
                  class={`uc-opt uc-opt-star${entry.on ? ' on' : ''}`}
                  data-src={entry.kind}
                  {...shownAt(`menu.specials.${i}.label`)}
                  onClick={() => pick({ kind: entry.kind })}
                >
                  {`◆ ${translate(entry.label)}`}
                </div>
              ))}
              {menu.domains.length > 0 && <div class="uc-sep"></div>}
              {menu.domains.map((group, g) => (
                <>
                  <div class="uc-grp" {...shownAt(`menu.domains.${g}.title`)}>
                    {translate(group.title)}
                  </div>
                  {group.actions.map((action, i) => (
                    <div
                      class={`uc-opt${action.on ? ' on' : ''}`}
                      data-src="action"
                      data-act={encodeURIComponent(action.name)}
                      {...shownAt(`menu.domains.${g}.actions.${i}.name`)}
                      onClick={() => pick({ kind: 'action', name: action.name })}
                    >
                      {action.name}
                    </div>
                  ))}
                </>
              ))}
              {menu.untriggered && (
                <>
                  <div class="uc-sep"></div>
                  <div class="uc-grp" {...shownAt('menu.untriggered.title')}>
                    {translate(menu.untriggered.title)}
                  </div>
                  {menu.untriggered.entries.map((entry, i) => (
                    <div
                      class={`uc-opt${entry.on ? ' on' : ''}`}
                      data-src="domain"
                      data-dom={encodeURIComponent(entry.domain)}
                      {...shownAt(`menu.untriggered.entries.${i}.label`)}
                      onClick={() => pick({ kind: 'domain', name: entry.domain })}
                    >
                      {translate(entry.label)}
                    </div>
                  ))}
                </>
              )}
              {menu.events && (
                <>
                  <div class="uc-sep"></div>
                  <div class="uc-grp" {...shownAt('menu.events.title')}>
                    {translate(menu.events.title)}
                  </div>
                  {menu.events.entries.map((event, i) => (
                    <div
                      class={`uc-opt${event.on ? ' on' : ''}`}
                      data-src="event"
                      data-ev={encodeURIComponent(event.id)}
                      {...shownAt(`menu.events.entries.${i}.id`)}
                      onClick={() => pick({ kind: 'event', id: event.id })}
                    >
                      {event.id}
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>
        </div>
        <div class="uc-field" id="scnKindField" hidden={screen.kinds === null} ref={kindField}>
          <span class="uc-field-h" data-i18n="explore.scenario.kind">
            {translateKey('explore.scenario.kind')}
          </span>
          <div class="actor-seg" id="scnKindSeg" style="margin:.15rem 0 0">
            {(screen.kinds ?? []).map((kind, i) => (
              <button data-k={kind.kind} class={kind.on ? 'on' : ''} {...shownAt(`kinds.${i}.label`)} onClick={() => keep(kind.kind)}>
                {translate(kind.label)}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div class="uc-field">
        <span class="uc-field-h" data-i18n="explore.scenario.scenario">
          {translateKey('explore.scenario.scenario')}
        </span>
        <div class="uc-picker" id="ucScenarioPicker" ref={scenarioPicker}>
          <button type="button" class="uc-picker-btn uc-picker-btn-scn" id="ucScenarioBtn" onClick={toggle('scenario')}>
            <span id="ucScenarioLabel">
              {screen.chosen ? (
                <>
                  <KindBadge badge={screen.chosen.badge} path="chosen.badge" />
                  {screen.chosen.badge ? ' ' : ''}
                  <span {...shownAt('chosen.name')}>{screen.chosen.name}</span>
                </>
              ) : (
                '—'
              )}
            </span>
            <span class="uc-caret">▾</span>
          </button>
          <div class="uc-menu" id="ucScenarioMenu" hidden={open !== 'scenario'}>
            {screen.scenarios.length > 0 ? (
              screen.scenarios.map((row, i) => (
                <div class={`uc-opt uc-opt-scn${row.on ? ' on' : ''}`} data-i={String(i)} onClick={() => choose(i)}>
                  {row.status && (
                    <span
                      class={`scn-dot ${statusClass(row.status.status)}`}
                      title={translate(row.status.label)}
                      data-shown-title={`scenarios.${i}.status.label`}
                    ></span>
                  )}
                  <span style="flex:none;width:200px;display:flex;justify-content:flex-end">
                    <KindBadge badge={row.badge} path={`scenarios.${i}.badge`} />
                  </span>
                  <span class="uc-opt-name" {...shownAt(`scenarios.${i}.name`)}>
                    {row.name}
                  </span>
                  <span class="uc-opt-icons">
                    {row.unverified && (
                      <span class="uc-opt-warn" title={translate(row.unverified)} data-shown-title={`scenarios.${i}.unverified`}>
                        ⚠
                      </span>
                    )}
                    {row.families.map((family) => (
                      <FamilyIcon family={family} />
                    ))}
                  </span>
                </div>
              ))
            ) : (
              <div class="uc-opt" {...shownAt('empty')}>
                {translate(screen.empty!)}
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

/** The trigger of a scenario, as a badge: the event it receives, or HTTP for an action that answers codes. */
function KindBadge({ badge, path }: { readonly badge: PickerBadge | null; readonly path: string }) {
  const { translate } = usePageContext();
  if (badge === null) return null;
  return (
    <span class="badge kind-badge" title={translate(badge.title)} data-shown-title={`${path}.title`} {...shownAt(`${path}.text`)}>
      {badge.text}
    </span>
  );
}
