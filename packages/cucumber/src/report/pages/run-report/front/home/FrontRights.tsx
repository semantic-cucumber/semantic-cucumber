import type { FrontRightsCellScreen, FrontRightsScreen } from './front-home-view';
import { usePageContext } from '../../../../shell/start/page-context';
import { shownAt } from '../../../../ui/text/shown';
import { MoreAbout } from './MoreAbout';
import { ReserveNote } from '../ReserveNote';

type Column = FrontRightsScreen['groups'][number]['columns'][number];

function RightsHead({ rights }: { readonly rights: FrontRightsScreen }) {
  const { translate } = usePageContext();
  return (
    <>
      <div class="fh-h" id="fhRights" {...shownAt('rights.title')}>
        {translate(rights.title)}
      </div>
      <p class="fh-sub" {...shownAt('rights.sub')}>
        {translate(rights.sub)}
      </p>
      <ReserveNote reserve={rights.reserve} path="rights.reserve" />
      <MoreAbout more={rights.more} path="rights.more" markup />
    </>
  );
}

/** Who reached which page, and what was refused: a column per actor and role, rows grouped by access regime. */
export function FrontRights({ rights, onPage }: { readonly rights: FrontRightsScreen; readonly onPage: (route: string | undefined) => void }) {
  const { translate } = usePageContext();
  const width = rights.footer.counts.length + 1;
  return (
    <>
      <RightsHead rights={rights} />
      <table class="fh-rights">
        <thead>
          <tr>
            <th rowspan={2}></th>
            {rights.groups.map((group, index) =>
              group.split ? (
                <th colspan={group.columns.length} class="grp" {...shownAt(`rights.groups.${index}.label`)}>
                  {translate(group.label)}
                </th>
              ) : (
                <th
                  rowspan={2}
                  class={`grp${group.hint ? ' anon' : ''}`}
                  title={group.hint ? translate(group.hint) : ''}
                  {...(group.hint ? { 'data-shown-title': `rights.groups.${index}.hint` } : {})}
                  {...shownAt(`rights.groups.${index}.label`)}
                >
                  {translate(group.label)}
                </th>
              ),
            )}
          </tr>
          <tr>
            {rights.groups.flatMap((group, index) =>
              group.split
                ? group.columns.map((column, at) => {
                    const path = `rights.groups.${index}.columns.${at}`;
                    return (
                      <th class={`role${column.invalid ? ' invalid' : ''}`} {...shownAt(`${path}.roles ${path}.noRole`)}>
                        <RoleLabel column={column} path={path} />
                      </th>
                    );
                  })
                : [],
            )}
          </tr>
        </thead>
        <tbody>
          {rights.sections.map((section, index) => (
            <>
              <tr class={`fh-section fh-section-${section.kind}`}>
                <th colspan={width} {...shownAt(`rights.sections.${index}.title`)}>
                  {translate(section.title)}
                </th>
              </tr>
              {section.rows.map((row, at) => {
                const path = `rights.sections.${index}.rows.${at}`;
                return (
                  <tr>
                    <td class="page" data-route={row.route} {...shownAt(`${path}.name`)} onClick={() => onPage(row.route)}>
                      {row.badge !== null ? `${row.name} ` : row.name}
                      {row.badge !== null && (
                        <span class="fp-role" {...shownAt(`${path}.badge`)}>
                          {row.badge}
                        </span>
                      )}
                      <span class="r" {...shownAt(`${path}.route`)}>
                        {row.route}
                      </span>
                    </td>
                    {row.cells.map((cell, k) => (
                      <RightsCell cell={cell} path={`${path}.cells.${k}`} />
                    ))}
                  </tr>
                );
              })}
            </>
          ))}
        </tbody>
        <tfoot>
          <tr>
            {/* The footer's label is a page cell too: the old page led every such cell to the Pages tab. */}
            <td class="page" {...shownAt('rights.footer.label')} onClick={() => onPage(undefined)}>
              {translate(rights.footer.label)}
            </td>
            {rights.footer.counts.map((tested, k) => (
              <td title={translate(rights.footer.hint)} data-shown-title="rights.footer.hint" {...shownAt(`rights.footer.counts.${k}`)}>
                {tested}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </>
  );
}

/** A role column: its roles, its damaged credentials beside them, or that the actor has no role. */
function RoleLabel({ column, path }: { readonly column: Column; readonly path: string }) {
  const { translate } = usePageContext();
  if (column.roles === null && column.invalid === null) return <>{translate(column.noRole!)}</>;
  return (
    <>
      {column.roles !== null && (column.invalid ? `${column.roles} · ` : column.roles)}
      {column.invalid && (
        <span title={translate(column.invalid.hint)} data-shown-title={`${path}.invalid.hint`} {...shownAt(`${path}.invalid.text`)}>
          {`⚠ ${column.invalid.text}`}
        </span>
      )}
    </>
  );
}

function RightsCell({ cell, path }: { readonly cell: FrontRightsCellScreen; readonly path: string }) {
  const { translate } = usePageContext();
  return (
    <td class={cell.kind}>
      {cell.marks.map((mark, k) => (
        <>
          {k > 0 && ' '}
          <span title={translate(mark.title)} data-shown-title={`${path}.marks.${k}.title`} {...shownAt(`${path}.marks.${k}.text`)}>
            {mark.text}
          </span>
        </>
      ))}
      {cell.gap ? (
        <>
          {cell.marks.length > 0 && ' '}
          <span class="fh-gap-pill" title={translate(cell.gap.why)} data-shown-title={`${path}.gap.why`} {...shownAt(`${path}.gap.label`)}>
            {translate(cell.gap.label)}
          </span>
        </>
      ) : cell.marks.length > 0 ? null : (
        <span title={translate(cell.never!)} data-shown-title={`${path}.never`}>
          —
        </span>
      )}
    </td>
  );
}
