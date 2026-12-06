import type { CatalogText } from '../../../../../support/view-text';
import { usePageContext } from '../../../../shell/start/page-context';
import { shownAt } from '../../../../ui/text/shown';
import { MARK_CLASS } from './right-mark';
import type { RightMark } from './right-marks';

function BrokenLock() {
  return (
    <svg class="broken-lock" viewBox="0 0 16 16" aria-hidden="true">
      <path class="shackle" d="M4.5 7V5a3 3 0 0 1 3.2-3" />
      <path class="shackle" d="M9.6 1.4a3 3 0 0 1 2 2.8V5.6" />
      <path d="M2.5 7h5l-1 2.2 1.6 1.4-1.1 3.9H2.5z" />
      <path d="M9 7h4.5v7.5H8.3l1.1-3.6-1.6-1.6z" />
    </svg>
  );
}

interface RightGlyphProps {
  readonly mark: RightMark;
  readonly glyph: string;
  readonly path?: string;
  readonly unproven?: CatalogText;
  readonly unprovenPath?: string;
  readonly faded?: boolean;
}

/** The mark of a right; a leak is drawn, its glyph kept as text for whoever does not see the drawing. */
export function RightGlyph({ mark, glyph, path, unproven, unprovenPath, faded }: RightGlyphProps) {
  const { translate } = usePageContext();
  const drawn = <MarkOf mark={mark} glyph={glyph} path={path} faded={faded === true || unproven !== undefined} />;
  if (unproven === undefined) return drawn;
  const reason = translate(unproven);
  return (
    <>
      {drawn}
      <span class="unproven-info" aria-hidden="true" title={reason} />
      <span class="mark-text" {...(unprovenPath === undefined ? {} : shownAt(unprovenPath))}>
        {reason}
      </span>
    </>
  );
}

function MarkOf({ mark, glyph, path, faded }: { readonly mark: RightMark; readonly glyph: string; readonly path?: string; readonly faded: boolean }) {
  const shown = path === undefined ? {} : shownAt(path);
  const classes = faded ? `${MARK_CLASS[mark]} faded` : MARK_CLASS[mark];
  if (mark !== 'possibleLeak') return <span class={classes} {...shown}>{glyph}</span>;
  return (
    <span class={classes} {...shown}>
      <BrokenLock />
      <span class="mark-text">{glyph}</span>
    </span>
  );
}
