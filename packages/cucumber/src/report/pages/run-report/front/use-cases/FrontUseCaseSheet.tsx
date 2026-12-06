import { usePageContext } from '../../../../shell/start/page-context';
import { Text } from '../../../../ui/components/Text';
import { shownAt } from '../../../../ui/text/shown';
import { SheetDependencies } from '../../back/explorer/screens/use-cases/sheet/SheetDependencies';
import { SheetEffects } from '../../back/explorer/screens/use-cases/sheet/SheetEffects';
import { SheetStatus } from '../../back/explorer/screens/use-cases/sheet/SheetStatus';
import { SheetUndeclared, SheetUnverified } from '../../back/explorer/screens/use-cases/sheet/SheetUndeclared';
import { SheetFigures, SheetRights } from '../../back/explorer/screens/use-cases/sheet/UseCaseSheet';
import type { FrontUseCaseSheetScreen } from './front-use-case-sheet';

/** The sheet of a use case of the screen: the common parts of the sheet, its cases without a code, and the scenarios that play it. */
export function FrontUseCaseSheet({ sheet, onScenario }: { readonly sheet: FrontUseCaseSheetScreen; readonly onScenario: (key: string) => void }) {
  return (
    <>
      <FrontSheetHead sheet={sheet} />
      <SheetFigures figures={sheet.figures} />
      <Text said={{ key: 'action.expectedCases' }} tag="div" class="subh" markup />
      <UncodedCases cases={sheet.cases} />
      {sheet.dependencies && <SheetDependencies dependencies={sheet.dependencies} />}
      <SheetRights rights={sheet.rights} />
      {sheet.effects.length > 0 && <SheetEffects effects={sheet.effects} genericNote={sheet.genericNote} />}
      {sheet.undeclared && <SheetUndeclared undeclared={sheet.undeclared} />}
      {sheet.unverified && <SheetUnverified unverified={sheet.unverified} />}
      {sheet.played.length > 0 && <PlayedBy played={sheet.played} onScenario={onScenario} />}
    </>
  );
}

function FrontSheetHead({ sheet }: { readonly sheet: FrontUseCaseSheetScreen }) {
  const { translate } = usePageContext();
  return (
    <div class="sheet-title">
      <p class="eyebrow" {...shownAt('eyebrow')}>
        {translate(sheet.eyebrow)}
      </p>
      <h3 class="uc-dlg-h" {...shownAt('name')}>
        {sheet.name}
      </h3>
      {sheet.startsOn && <Text said={sheet.startsOn} path="startsOn" tag="div" class="sheet-meta" />}
    </div>
  );
}

function UncodedCases({ cases }: { readonly cases: FrontUseCaseSheetScreen['cases'] }) {
  const { translateKey, translate } = usePageContext();
  return (
    <table class="cases">
      <thead>
        <tr>
          <th>{translateKey('action.table.case')}</th>
          <th>{translateKey('action.table.status')}</th>
          <th>{translateKey('action.table.scenarios')}</th>
        </tr>
      </thead>
      <tbody>
        {cases.map((row, index) => (
          <tr class={row.tone}>
            <td {...shownAt(`cases.${index}.label`)}>{translate(row.label)}</td>
            <td>
              <SheetStatus status={row.status} path={`cases.${index}.status`} />
            </td>
            <td {...shownAt(`cases.${index}.scenarios`)}>{row.scenarios}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function PlayedBy({ played, onScenario }: { readonly played: FrontUseCaseSheetScreen['played']; readonly onScenario: (key: string) => void }) {
  const { translateKey } = usePageContext();
  return (
    <>
      <div class="subh">{translateKey('front.useCase.played')}</div>
      <ul class="uc-played">
        {played.map((scenario, index) => (
          <li>
            <a
              href="#"
              onClick={(clicked) => {
                clicked.preventDefault();
                onScenario(scenario.key);
              }}
              {...shownAt(`played.${index}.scenario`)}
            >
              {scenario.scenario}
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}
