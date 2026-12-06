import { usePageContext } from '../../../../../../shell/start/page-context';
import type { IncompleteFilterButton, IncompleteKindButton } from './incomplete-view';
import { shownAt } from '../../../../../../ui/text/shown';

type Family = IncompleteFilterButton['family'];
type Kind = IncompleteKindButton['kind'];

export interface FilterGestures {
  readonly onFamily: (family: Family) => void;
  readonly onKind: (kind: Kind) => void;
  readonly onMenu: (family: Family) => void;
}

/** The filters of the incomplete view: every scenario, or one family of problems, one of its kinds chosen from its menu. */
export function IncompleteFilters({
  filters,
  openMenu,
  gestures,
}: {
  readonly filters: readonly IncompleteFilterButton[];
  readonly openMenu: Family | null;
  readonly gestures: FilterGestures;
}) {
  const { translateKey } = usePageContext();
  return (
    <div class="inc-filters" id="incFilters" role="group" data-i18n-aria-label="incomplete.filters" aria-label={translateKey('incomplete.filters')}>
      {filters.map((filter, index) => (
        <FamilyFilter filter={filter} path={`filters.${index}`} open={openMenu === filter.family} gestures={gestures} />
      ))}
    </div>
  );
}

function FamilyFilter({
  filter,
  path,
  open,
  gestures,
}: {
  readonly filter: IncompleteFilterButton;
  readonly path: string;
  readonly open: boolean;
  readonly gestures: FilterGestures;
}) {
  const { translate, translateKey } = usePageContext();
  const button = (
    <button
      type="button"
      class="inc-filter"
      data-family={filter.family}
      aria-pressed={filter.pressed ? 'true' : 'false'}
      {...shownAt(`${path}.label ${path}.count`)}
      onClick={() => gestures.onFamily(filter.family)}
    >
      {`${translate(filter.label)} `}
      <b>{filter.count}</b>
    </button>
  );
  if (filter.menu === null) return button;
  return (
    <span class="inc-family">
      {button}
      <button
        type="button"
        class="inc-family-open"
        data-family={filter.family}
        aria-expanded={open ? 'true' : 'false'}
        aria-label={translateKey('incomplete.familyKinds')}
        onClick={() => gestures.onMenu(filter.family)}
      >
        <svg viewBox="0 0 10 10" aria-hidden="true">
          <path d="M2 3.5l3 3 3-3" />
        </svg>
      </button>
      <span class="inc-family-menu" data-family={filter.family} hidden={!open}>
        {filter.menu.map((shown, index) => (
          <KindFilter shown={shown} path={`${path}.menu.${index}`} onKind={gestures.onKind} />
        ))}
      </span>
    </span>
  );
}

function KindFilter({ shown, path, onKind }: { readonly shown: IncompleteKindButton; readonly path: string; readonly onKind: (kind: Kind) => void }) {
  const { translate } = usePageContext();
  return (
    <button
      type="button"
      class="inc-filter"
      data-kind={shown.kind}
      aria-pressed={shown.pressed ? 'true' : 'false'}
      {...shownAt(`${path}.label ${path}.count`)}
      onClick={() => onKind(shown.kind)}
    >
      {`${translate(shown.label)} `}
      <b>{shown.count}</b>
      {shown.needsRun && (
        <>
          {' '}
          <span class="inc-run" {...shownAt(`${path}.needsRun`)}>
            {translate(shown.needsRun)}
          </span>
        </>
      )}
    </button>
  );
}
