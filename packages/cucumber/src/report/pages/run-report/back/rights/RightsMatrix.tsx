import { usePageContext } from '../../../../shell/start/page-context';
import type { GridShown, RightsScreen } from './rights-view';
import { shownAt } from '../../../../ui/text/shown';
import { useOpenSheet } from '../explorer/screens/use-cases/sheet/open-sheet';
import { RightGlyph } from './RightGlyph';

const TONE_CLASS: Readonly<Record<GridShown['domains'][number]['rows'][number]['cells'][number]['tone'], string>> = {
  allowed: 'cell-ok',
  refused: 'cell-no',
  possibleLeak: 'cell-leak',
  neutralised: 'cell-neu',
  none: '',
};

/** The rights matrix, one grid per nature of actor: a person and a machine do not read in the same grid. */
export function RightsMatrix({ view }: { readonly view: RightsScreen }) {
  const { translate } = usePageContext();
  return (
    <div id="rightsTables">
      {view.grids.map((grid, index) => (
        <div class="rights-group">
          <div class="subh" {...shownAt(`grids.${index}.heading`)}>
            {translate(grid.heading)}
          </div>
          <div class="overflow-auto">
            <table class="rights">
              <Grid grid={grid} path={`grids.${index}`} />
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}

function Grid({ grid, path }: { readonly grid: GridShown; readonly path: string }) {
  const { translateKey, translate } = usePageContext();
  const openDetail = useOpenSheet();
  return (
    <>
      <thead>
        <tr>
          <th class="act">{translateKey('rights.action')}</th>
          {grid.actors.map((actor, index) => (
            <th {...shownAt(`${path}.actors.${index}.name`)}>{actor.name}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {grid.domains.map((domain, index) => [
          <tr class="dom">
            <th colSpan={grid.actors.length + 1} {...shownAt(`${path}.domains.${index}.label`)}>
              {translate(domain.label)}
            </th>
          </tr>,
          ...domain.rows.map((row, rank) => {
            const rowPath = `${path}.domains.${index}.rows.${rank}`;
            const name = encodeURIComponent(row.action);
            return (
              <tr>
                <td class="act" data-name={name} {...shownAt(`${rowPath}.action`)} onClick={() => openDetail(row.action)}>
                  {row.action}
                </td>
                {row.cells.map((cell, column) => (
                  <td
                    data-name={name}
                    title={cell.title.map(translate).join(' · ')}
                    class={TONE_CLASS[cell.tone]}
                    data-shown-title={`${rowPath}.cells.${column}.title`}
                    onClick={() => openDetail(row.action)}
                  >
                    <RightGlyph mark={cell.mark} glyph={cell.glyph} path={`${rowPath}.cells.${column}.glyph`} unproven={cell.unproven} unprovenPath={`${rowPath}.cells.${column}.unproven`} />
                  </td>
                ))}
              </tr>
            );
          }),
        ])}
      </tbody>
    </>
  );
}
