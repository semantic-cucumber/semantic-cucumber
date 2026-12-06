import type { CaseTable, DomainMatrix } from './home-domains-view';
import { usePageContext } from '../../../../../shell/start/page-context';
import { shownAt } from '../../../../../ui/text/shown';
import { Text } from '../../../../../ui/components/Text';
import { SHOW_DOMAIN_RULE_COMMAND, SHOW_PROBLEM_EXAMPLE_COMMAND } from '../../explorer/screens/incomplete/IncompleteDialogs';

const CELLS = { covered: ['hm-yes', '✓'], uncovered: ['hm-no', '—'], notApplicable: ['hm-na', ''], notOwed: ['hm-obs', ''], unproven: ['hm-unproven', ''] } as const;
const REMEDY_LINKS = { domainRule: ['dom-rule', {}], example: ['dom-example', { 'data-kind': 'noUseCase' }] } as const;

/** A domain's use cases against the cases they expect, one table per nature; a domain without any says why. */
export function DomainCases({ matrix, path }: { readonly matrix: DomainMatrix; readonly path: string }) {
  const { translate, commands } = usePageContext();
  const openRemedy = (kind: keyof typeof REMEDY_LINKS) =>
    kind === 'example' ? commands[SHOW_PROBLEM_EXAMPLE_COMMAND]?.('noUseCase', null) : commands[SHOW_DOMAIN_RULE_COMMAND]?.();
  if (matrix.state === 'tables')
    return (
      <>
        {matrix.tables.map((table, at) => (
          <CasesTable table={table} path={`${path}.tables.${at}`} />
        ))}
      </>
    );
  return (
    <div class="uc-empty">
      <span {...shownAt(`${path}.facts`)}>{matrix.facts.map(translate).join(' ')}</span>
      {matrix.remedies.map((remedy, at) => (
        <>
          <br />
          {'→ '}
          <Text said={remedy.text} path={`${path}.remedies.${at}.text`} />{' '}
          <button
            type="button"
            class={REMEDY_LINKS[remedy.link.kind][0]}
            {...REMEDY_LINKS[remedy.link.kind][1]}
            {...shownAt(`${path}.remedies.${at}.link.label`)}
            onClick={() => openRemedy(remedy.link.kind)}
          >
            {translate(remedy.link.label)}
          </button>
        </>
      ))}
    </div>
  );
}

function CasesTable({ table, path }: { readonly table: CaseTable; readonly path: string }) {
  const { translate } = usePageContext();
  return (
    <table class="home-matrix">
      <tbody>
        <tr>
          <Text tag="th" said={table.head} path={`${path}.head`} />
          {table.columns.map((column, at) => (
            <th title={translate(column)} {...shownAt(`${path}.columns.${at}`)} data-shown-title={`${path}.columns.${at}`}>
              {translate(column)}
            </th>
          ))}
        </tr>
        {table.rows.map((row, at) => (
          <tr>
            <td class="hm-uc" {...shownAt(`${path}.rows.${at}.name`)}>
              {row.name}
            </td>
            {row.cells.map((cell, rank) => {
              const hint = 'hint' in cell ? cell.hint : null;
              return (
                <td class={CELLS[cell.state][0]} {...(hint ? { title: translate(hint), 'data-shown-title': `${path}.rows.${at}.cells.${rank}.hint` } : {})}>
                  {(cell.state === 'notOwed' || cell.state === 'unproven') && cell.text !== null ? <Text said={cell.text} path={`${path}.rows.${at}.cells.${rank}.text`} /> : CELLS[cell.state][1]}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
