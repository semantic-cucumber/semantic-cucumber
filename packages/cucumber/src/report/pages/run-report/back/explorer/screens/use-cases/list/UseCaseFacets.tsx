import { useLayoutEffect, useRef } from 'preact/hooks';
import { usePageContext } from '../../../../../../../shell/start/page-context';
import type { ActorSegment, UseCasesScreen } from './use-case-view';
import { shownAt } from '../../../../../../../ui/text/shown';

export type Facet = 'actor' | 'api' | 'domain';

export interface ActorGestures {
  readonly onGroup: (segment: ActorSegment) => void;
  readonly onActor: (actor: string, checked: boolean) => void;
  readonly onByEvent: (checked: boolean) => void;
}

/** The actors to keep, grouped by nature, each group checking or unchecking its own; its menu open on its button. */
export function ActorFacet({
  actors,
  open,
  onToggle,
  gestures,
}: {
  readonly actors: UseCasesScreen['actors'];
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly gestures: ActorGestures;
}) {
  const { translate, translateKey } = usePageContext();
  const menu = useRef<HTMLDivElement>(null);
  // A group partly chosen reads half-checked: a state of the box, no attribute writes it.
  useLayoutEffect(() => {
    for (const group of actors.groups) {
      const box = menu.current?.querySelector<HTMLInputElement>(`input[data-grp="${group.segment}"]`);
      if (box) box.indeterminate = group.check === 'some';
    }
  });
  const checkedOf = (event: Event) => (event.currentTarget as HTMLInputElement).checked;
  return (
    <div class="facet-field">
      <span class="facet-h" data-i18n="explore.facet.actor">
        {translateKey('explore.facet.actor')}
      </span>
      <div class="uc-picker" id="fActorPicker">
        <button type="button" class="uc-picker-btn facet-btn" id="fActorBtn" onClick={(event) => (event.stopPropagation(), onToggle())}>
          <span id="fActorLabel" data-i18n="explore.facet.all" {...shownAt('actors.label')}>
            {translate(actors.label)}
          </span>
          <span class="uc-caret">▾</span>
        </button>
        <div class="uc-menu" id="fActorMenu" hidden={!open} ref={menu}>
          {actors.groups.map((group, index) => (
            <>
              <label class="fac-grp" {...shownAt(`actors.groups.${index}.label`)}>
                <input type="checkbox" data-grp={group.segment} checked={group.check === 'all'} onChange={() => gestures.onGroup(group.segment)} />
                {` ${translate(group.label)}`}
              </label>
              {group.actors.map((entry, rank) => (
                <label class="fac-opt" {...shownAt(`actors.groups.${index}.actors.${rank}.name`)}>
                  <input
                    type="checkbox"
                    data-act={encodeURIComponent(entry.actor)}
                    checked={entry.checked}
                    onChange={(event) => gestures.onActor(entry.actor, checkedOf(event))}
                  />
                  {` ${entry.name}`}
                  <span class="fac-opt-n" {...shownAt(`actors.groups.${index}.actors.${rank}.count`)}>
                    {entry.count}
                  </span>
                </label>
              ))}
            </>
          ))}
          {actors.byEvent && (
            <>
              <div class="uc-sep"></div>
              <label class="fac-opt" {...shownAt('actors.byEvent.label')}>
                <input type="checkbox" data-event="" checked={actors.byEvent.checked} onChange={(event) => gestures.onByEvent(checkedOf(event))} />
                {` ${translate(actors.byEvent.label)}`}
                <span class="fac-opt-n" {...shownAt('actors.byEvent.count')}>
                  {actors.byEvent.count}
                </span>
              </label>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const SINGLE_FACETS = {
  api: {
    heading: 'explore.facet.api',
    picker: 'fApiPicker',
    button: 'fApiBtn',
    label: 'fApiLabel',
    menu: 'fApiMenu',
    all: 'explore.facet.allFeminine',
    path: 'apis',
  },
  domain: {
    heading: 'explore.facet.domain',
    picker: 'fDomPicker',
    button: 'fDomBtn',
    label: 'fDomLabel',
    menu: 'fDomMenu',
    all: 'explore.facet.all',
    path: 'domains',
  },
} as const;

/** One value to keep among those of a facet, every one included; chosen from its menu, which then closes. */
export function SingleFacet({
  facet,
  shown,
  open,
  onToggle,
  onChoose,
}: {
  readonly facet: keyof typeof SINGLE_FACETS;
  readonly shown: UseCasesScreen['apis'];
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly onChoose: (value: string) => void;
}) {
  const { translate, translateKey } = usePageContext();
  const ids = SINGLE_FACETS[facet];
  return (
    <div class="facet-field">
      <span class="facet-h" data-i18n={ids.heading}>
        {translateKey(ids.heading)}
      </span>
      <div class="uc-picker" id={ids.picker}>
        <button type="button" class="uc-picker-btn facet-btn" id={ids.button} onClick={(event) => (event.stopPropagation(), onToggle())}>
          <span id={ids.label} data-i18n={ids.all} {...shownAt(`${ids.path}.label`)}>
            {translate(shown.label)}
          </span>
          <span class="uc-caret">▾</span>
        </button>
        <div class="uc-menu" id={ids.menu} hidden={!open}>
          {shown.options.map((option, index) => (
            <div
              class={`uc-opt${option.on ? ' on' : ''}`}
              data-v={encodeURIComponent(option.value)}
              {...shownAt(`${ids.path}.options.${index}.label`)}
              onClick={() => onChoose(option.value)}
            >
              {translate(option.label)}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
