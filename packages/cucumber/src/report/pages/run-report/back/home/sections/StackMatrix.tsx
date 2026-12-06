import type { StackMatrixView } from './home-sections-view';
import { usePageContext } from '../../../../../shell/start/page-context';
import { shownAt } from '../../../../../ui/text/shown';
import { StatusDot } from '../../../../../ui/components/StatusDot';
import { Text } from '../../../../../ui/components/Text';
import { useHomeActions } from '../home-actions';

/** Each scenario on each stack, the divergent first. */
export function StackMatrix({ matrix }: { readonly matrix: StackMatrixView | null }) {
  const { translateKey, translate } = usePageContext();
  return (
    <div class="home-sec" id="homeMatrixSec" hidden={!matrix}>
      <div class="home-h" data-i18n="home.matrix.title">
        {translateKey('home.matrix.title')}
      </div>
      <div class="home-sub" id="homeMatrixSub" {...(matrix ? shownAt('stackMatrix.sub') : {})}>
        {matrix ? translate(matrix.sub) : ''}
      </div>
      <div id="homeMatrix">{matrix && <MatrixTable matrix={matrix} />}</div>
    </div>
  );
}

function MatrixTable({ matrix }: { readonly matrix: StackMatrixView }) {
  const { translateKey } = usePageContext();
  const page = useHomeActions();
  return (
    <table class="mx">
      <thead>
        <tr>
          <th>{translateKey('home.matrix.scenario')}</th>
          {matrix.stacks.map(({ stack, cases }, at) => (
            <th class="mx-cell">
              <span {...shownAt(`stackMatrix.stacks.${at}.stack`)}>{stack}</span>
              {cases && <Text class="mx-cases" said={cases} path={`stackMatrix.stacks.${at}.cases`} />}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {matrix.rows.map((row, at) => (
          <tr class={row.diverges ? 'mx-diverges' : undefined}>
            <td>
              <a class="mx-scn" data-key={row.key} {...shownAt(`stackMatrix.rows.${at}.name`)} onClick={() => page.wayReport?.open(row.key, '')}>
                {row.name}
              </a>
              {row.diverges && (
                <>
                  {' '}
                  <span class="mx-badge">{translateKey('home.matrix.diverges')}</span>
                </>
              )}
            </td>
            {row.cells.map(({ stack, status }) =>
              status === null ? (
                <td class="mx-cell mx-none" title={translateKey('home.matrix.notPlayed')}>
                  —
                </td>
              ) : (
                <td class="mx-cell">
                  <a
                    class="mx-open"
                    data-key={row.key}
                    data-stack={stack}
                    title={translateKey('home.matrix.openOn', { stack })}
                    onClick={() => page.wayReport?.openOnStack(row.key, stack)}
                  >
                    <StatusDot status={status} />
                  </a>
                </td>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
