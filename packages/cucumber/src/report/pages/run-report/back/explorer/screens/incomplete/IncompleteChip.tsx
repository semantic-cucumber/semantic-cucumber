import { usePageContext } from '../../../../../../shell/start/page-context';
import type { IncompleteChip as ChipShown } from './incomplete-view';
import { shownAt } from '../../../../../../ui/text/shown';

/** A kind of problem, as a chip: clicked, it opens the example of its kind. */
export function IncompleteChip({
  chip,
  path,
  onExample,
}: {
  readonly chip: ChipShown;
  readonly path: string;
  readonly onExample: (kind: ChipShown['kind']) => void;
}) {
  const { translate } = usePageContext();
  return (
    <button
      type="button"
      class={`inc-kind inc-k-${chip.kind}${chip.dimmed ? ' inc-chip-dim' : ''}`}
      data-kind={chip.kind}
      {...shownAt(`${path}.label`)}
      onClick={() => onExample(chip.kind)}
    >
      {translate(chip.label)}
      {chip.detail && (
        <>
          {' '}
          <span class="inc-chip-detail" {...shownAt(`${path}.detail`)}>
            {chip.detail}
          </span>
        </>
      )}
    </button>
  );
}
