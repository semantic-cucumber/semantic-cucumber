import { usePageContext } from '../../../../../../../shell/start/page-context';
import { shownAt } from '../../../../../../../ui/text/shown';
import type { UseCaseSheetScreen } from './use-case-sheet-view';
import { SheetStatus } from './SheetStatus';

type Dependencies = NonNullable<UseCaseSheetScreen['dependencies']>;

/** The failures of its dependencies the use case's scenarios test, folded under how many are. */
export function SheetDependencies({ dependencies }: { readonly dependencies: Dependencies }) {
  const { translateKey, translate } = usePageContext();
  const summary = dependencies.summary;
  return (
    <details class="depline">
      <summary>
        <b>{translateKey('action.dependencyDown')}</b>
        {summary && (
          <>
            {' '}
            <SheetStatus status={summary.covered} path="dependencies.summary.covered" />{' '}
            <span class="muted" {...shownAt('dependencies.summary.said')}>
              {translate(summary.said)}
            </span>
          </>
        )}
      </summary>
      <ul>
        {dependencies.entries.map((entry, index) => (
          <DependencyEntry entry={entry} path={`dependencies.entries.${index}`} />
        ))}
      </ul>
    </details>
  );
}

function DependencyEntry({ entry, path }: { readonly entry: Dependencies['entries'][number]; readonly path: string }) {
  const { translate } = usePageContext();
  return (
    <li>
      <SheetStatus status={entry.failure} path={`${path}.failure`} />
      {' — '}
      <b {...shownAt(`${path}.system`)}>{entry.system}</b>
      {entry.role !== null && (
        <>
          {' '}
          <span class="muted" {...shownAt(`${path}.role`)}>
            {`· ${translate(entry.role)}`}
          </span>
        </>
      )}{' '}
      <span class="muted mono" {...shownAt(`${path}.ops`)}>
        {`(${translate(entry.ops)})`}
      </span>
    </li>
  );
}
