import { usePageContext } from '../../../../../../../shell/start/page-context';
import { RightGlyph } from '../../../../rights/RightGlyph';
import { Text } from '../../../../../../../ui/components/Text';
import { shownAt } from '../../../../../../../ui/text/shown';
import type { UseCaseSheetScreen } from './use-case-sheet-view';
import { CaseChecklist } from './CaseChecklist';
import { SheetContexts } from './SheetContexts';
import { SheetDependencies } from './SheetDependencies';
import { SheetEffects } from './SheetEffects';
import { SheetUndeclared, SheetUnverified } from './SheetUndeclared';

/** The sheet of a use case: its figures, its cases, the failures of its dependencies, its rights, contexts and effects. */
export function UseCaseSheet({ sheet }: { readonly sheet: UseCaseSheetScreen }) {
  return (
    <>
      <SheetHead sheet={sheet} />
      <SheetFigures figures={sheet.figures} />
      <Text said={{ key: 'action.expectedCases' }} tag="div" class="subh" markup />
      <CaseChecklist cases={sheet.cases} />
      {sheet.dependencies && <SheetDependencies dependencies={sheet.dependencies} />}
      <SheetRights rights={sheet.rights} />
      {sheet.contexts && <SheetContexts contexts={sheet.contexts} />}
      {sheet.effects.length > 0 && <SheetEffects effects={sheet.effects} genericNote={sheet.genericNote} />}
      {sheet.undeclared && <SheetUndeclared undeclared={sheet.undeclared} />}
      {sheet.unverified && <SheetUnverified unverified={sheet.unverified} />}
    </>
  );
}

function SheetHead({ sheet }: { readonly sheet: UseCaseSheetScreen }) {
  const { translate } = usePageContext();
  return (
    <div class="sheet-title">
      <p class="eyebrow" {...shownAt('eyebrow')}>
        {translate(sheet.eyebrow)}
      </p>
      <h3 class="uc-dlg-h" {...shownAt('name')}>
        {sheet.name}
      </h3>
      {'constant' in sheet.meta ? (
        <div class="sheet-meta" {...shownAt('meta.constant')}>
          {sheet.meta.constant}
        </div>
      ) : (
        <div class="sheet-meta">
          <span class="badge badge--warning" {...shownAt('meta.badge')}>
            {translate(sheet.meta.badge)}
          </span>
        </div>
      )}
    </div>
  );
}

/** The cases the score leaves out are said beside it: an undecidable or impossible case never hides behind the fraction. */
export function SheetFigures({ figures }: { readonly figures: UseCaseSheetScreen['figures'] }) {
  const { translate } = usePageContext();
  return (
    <div class="sheet-figures">
      {figures.map((figure, index) => (
        <div>
          <b {...shownAt(`figures.${index}.value`)}>{figure.value}</b>
          <span {...shownAt(`figures.${index}.label`)}>{translate(figure.label)}</span>
          {figure.split && (
            <>
              <small class="sheet-figures__split" {...shownAt(`figures.${index}.split.scored`)}>
                {translate(figure.split.scored)}
              </small>
              <small class="sheet-figures__split" {...shownAt(`figures.${index}.split.leftOut`)}>
                {translate(figure.split.leftOut)}
              </small>
            </>
          )}
        </div>
      ))}
    </div>
  );
}

export function SheetRights({ rights }: { readonly rights: UseCaseSheetScreen['rights'] }) {
  const { translateKey, translate } = usePageContext();
  return (
    <>
      <div class="subh">{translateKey('action.rights')}</div>
      <ul class="rights-inline">
        {rights.map((right, index) => (
          <li class={right.faded ? 'unproven-text' : undefined}>
            <span class="who" {...shownAt(`rights.${index}.actor`)}>
              {right.actor}
            </span>
            <RightGlyph mark={right.mark} glyph={right.glyph} path={`rights.${index}.glyph`} />{' '}
            <span class="muted" {...shownAt(`rights.${index}.said`)}>
              {translate(right.said)}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
