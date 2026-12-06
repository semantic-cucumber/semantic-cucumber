import type { ActionEntry } from '../../../../../model/judgements/project/model';
import { runKeyOf } from '../../../../../vocabulary/scenario-identity';
import { listed, type CatalogText } from '../../../../../support/view-text';
import { scenariosNaming, useCaseSheetOf, type UseCaseSheetModel } from '../../back/explorer/screens/use-cases/sheet/use-case-sheet';
import { useCaseSheetScreenOf, type UseCaseSheetScreen } from '../../back/explorer/screens/use-cases/sheet/use-case-sheet-view';

export interface FrontUseCaseSheetModel extends UseCaseSheetModel {
  readonly pages?: readonly { readonly variable: string; readonly route?: string }[];
}

/** A use case of the screen has no constant to show nor contexts of a call: it starts on pages, and its scenarios live in their tab. */
export interface FrontUseCaseSheetScreen extends Omit<UseCaseSheetScreen, 'meta' | 'contexts'> {
  readonly startsOn: CatalogText | null;
  readonly played: readonly { readonly key: string; readonly scenario: string }[];
}

export function isOfTheScreen(useCase: ActionEntry): boolean {
  return useCase.uiCases !== undefined;
}

export function frontUseCaseSheetOf(useCase: ActionEntry, model: FrontUseCaseSheetModel): FrontUseCaseSheetScreen {
  const { meta: _meta, contexts: _contexts, ...common } = useCaseSheetScreenOf(useCaseSheetOf(useCase, model));
  const starts = startsOf(useCase, model);
  return { ...common, startsOn: starts.length === 0 ? null : { key: 'front.useCase.startsOn', params: { pages: listed(starts, 'comma') } }, played: playedOf(useCase, model) };
}

function startsOf(useCase: ActionEntry, model: FrontUseCaseSheetModel): string[] {
  const routeOf = new Map((model.pages ?? []).flatMap((page) => (page.route === undefined ? [] : [[page.variable, page.route] as const])));
  return (useCase.openedPages ?? []).map((page) => routeOf.get(page) ?? page);
}

// The scenarios the figure of the sheet counts: an event's reaction is played by no actor, and is one of them.
function playedOf(useCase: ActionEntry, model: FrontUseCaseSheetModel): FrontUseCaseSheetScreen['played'] {
  return scenariosNaming(useCase, model).map((scenario) => ({ key: runKeyOf(scenario), scenario: scenario.scenario }));
}
