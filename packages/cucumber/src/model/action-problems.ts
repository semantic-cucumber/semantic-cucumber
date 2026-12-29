import type { ActionDeclaration } from '../analysis/declarations/actions';
import { pageVariableOf, type PageDeclaration } from '../analysis/declarations/pages';

export interface FileActions {
  readonly file: string;
  readonly actions: readonly ActionDeclaration[];
}

export interface UiStartUnread {
  readonly file: string;
  readonly line: number;
  readonly action: string;
}

export interface UiWiderThanPage extends UiStartUnread {
  readonly expression: string;
}

export function actionProblemsOf<Kind extends 'accessProblem' | 'shapeProblem'>(
  actionsByFile: readonly FileActions[],
  kind: Kind,
): (NonNullable<ActionDeclaration[Kind]> & { file: string; action: string })[] {
  return actionsByFile.flatMap(({ file, actions }) =>
    actions.flatMap((action) => {
      const problem = action[kind];
      return problem === undefined ? [] : [{ ...problem, file, action: action.description }];
    }),
  );
}

export function uiStartsUnread(actionsByFile: readonly FileActions[]): UiStartUnread[] {
  return actionsByFile.flatMap(({ file, actions }) =>
    actions.flatMap((action) => (action.ui?.startUnread === undefined ? [] : [{ file, line: action.ui.startUnread.line, action: action.description }])),
  );
}

// A page and a use case declare two accesses; the only bond between them is that a visitor must be able to see where it starts.
export function uiWiderThanPage(actionsByFile: readonly FileActions[], pages: readonly PageDeclaration[]): UiWiderThanPage[] {
  const reserved = new Set(pages.filter((page) => page.access === 'authenticated' || page.access === 'restricted').map((page) => page.variable));
  const opensReserved = (start: { readonly page: string; readonly access?: string }): boolean =>
    (start.access === 'public' || start.access === 'login') && reserved.has(pageVariableOf(start.page));
  return actionsByFile.flatMap(({ file, actions }) =>
    actions.flatMap(({ ui, description }) =>
      ui === undefined ? [] : ui.starts.filter(opensReserved).map((start) => ({ file, line: ui.line, action: description, expression: start.page })),
    ),
  );
}
