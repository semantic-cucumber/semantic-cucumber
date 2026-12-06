import { usePageContext } from '../../../../../../../shell/start/page-context';
import { shownAt } from '../../../../../../../ui/text/shown';
import type { UseCaseSheetScreen } from './use-case-sheet-view';

export function SheetUndeclared({ undeclared }: { readonly undeclared: NonNullable<UseCaseSheetScreen['undeclared']> }) {
  const { translateKey, translate } = usePageContext();
  return (
    <>
      <div class="subh">{translateKey('action.undeclared')}</div>
      <ul class="undeclared">
        {undeclared.tables.map((table, index) => (
          <li>
            <b {...shownAt(`undeclared.tables.${index}.table`)}>{table.table}</b>{' '}
            <span class="muted" {...shownAt(`undeclared.tables.${index}.database`, `undeclared.tables.${index}.said`)}>
              {`${table.database} · ${translate(table.said)}`}
            </span>
          </li>
        ))}
        {undeclared.calls.map((call, index) => (
          <li>
            <b {...shownAt(`undeclared.calls.${index}.route`)}>{call.route}</b>{' '}
            <span class="muted" {...shownAt(`undeclared.calls.${index}.said`)}>
              {translate(call.said)}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

export function SheetUnverified({ unverified }: { readonly unverified: NonNullable<UseCaseSheetScreen['unverified']> }) {
  const { translate } = usePageContext();
  return (
    <details class="unverified">
      <summary {...shownAt('unverified.title')}>{translate(unverified.title)}</summary>
      <p class="muted" {...shownAt('unverified.why')}>
        {translate(unverified.why)}
      </p>
      {unverified.groups.map((group, at) => (
        <>
          <div class="unverified-kind" {...shownAt(`unverified.groups.${at}.label`)}>
            {translate(group.label)}
          </div>
          <ul class="undeclared">
            {group.routes.map((route, index) => (
              <li>
                <b {...shownAt(`unverified.groups.${at}.routes.${index}`)}>{route}</b>
              </li>
            ))}
          </ul>
        </>
      ))}
    </details>
  );
}
