import { usePageContext } from '../../../../../../../shell/start/page-context';
import { shownAt } from '../../../../../../../ui/text/shown';
import type { CaseRowShown } from './use-case-sheet-view';
import { SheetStatus } from './SheetStatus';

const NOTE_STYLE = 'font-size:.78rem;margin-top:.35rem';

/** The expected cases of a use case, each with its status, its answers, its context and its scenarios. */
export function CaseChecklist({ cases }: { readonly cases: readonly CaseRowShown[] }) {
  const { translateKey } = usePageContext();
  return (
    <>
      <table class="cases">
        <thead>
          <tr>
            <th>{translateKey('action.table.case')}</th>
            <th>{translateKey('action.table.status')}</th>
            <th>{translateKey('action.table.result')}</th>
            <th>{translateKey('action.table.context')}</th>
            <th>{translateKey('action.table.scenarios')}</th>
          </tr>
        </thead>
        <tbody>
          {cases.map((row, index) => (
            <CaseRow row={row} path={`cases.${index}`} />
          ))}
        </tbody>
      </table>
      <p class="muted" style={NOTE_STYLE}>
        {translateKey('action.casesNote')}
      </p>
    </>
  );
}

function CaseRow({ row, path }: { readonly row: CaseRowShown; readonly path: string }) {
  const { translate } = usePageContext();
  return (
    <>
      {row.trigger && (
        <tr class="cases-trigger">
          <th colSpan={5} {...shownAt(`${path}.trigger.name`)}>
            {`${row.trigger.name} `}
            <span class="cases-trigger-routes" {...shownAt(`${path}.trigger.routes`)}>
              {translate(row.trigger.routes)}
            </span>
          </th>
        </tr>
      )}
      <tr class={row.tone}>
        <td {...shownAt(`${path}.label`)}>{translate(row.label)}</td>
        <td>
          <SheetStatus status={row.status} path={`${path}.status`} />
        </td>
        <td>
          {row.outcomes.length > 0 ? (
            row.outcomes.map((outcome, index) => (
              <>
                {index > 0 && ' '}
                <span class={`code http-${outcome.tone}`} {...shownAt(`${path}.outcomes.${index}.code`)}>
                  {outcome.code}
                </span>
              </>
            ))
          ) : (
            <span class="muted">—</span>
          )}
        </td>
        <td>
          <CaseContext row={row} path={path} />
        </td>
        <td {...shownAt(`${path}.scenarios`)}>{row.scenarios}</td>
      </tr>
    </>
  );
}

function CaseContext({ row, path }: { readonly row: CaseRowShown; readonly path: string }) {
  const { translateKey } = usePageContext();
  const parts = [
    ...row.facts.map((fact, index) => <span {...shownAt(`${path}.facts.${index}`)}>{fact}</span>),
    ...row.authentications.map((authentication, index) => (
      <span class="auth" title={translateKey('action.authVariation')} {...shownAt(`${path}.authentications.${index}`)}>
        {`🔑 ${authentication}`}
      </span>
    )),
  ];
  if (parts.length === 0) return <span class="muted">—</span>;
  return (
    <>
      {parts.map((part, index) => (
        <>
          {index > 0 && ' · '}
          {part}
        </>
      ))}
    </>
  );
}
