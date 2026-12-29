import type { ReportModel } from '../../packages/cucumber/src/model/judgements/project/model';
import type { HomeTracksView, TrackCard } from '../../packages/cucumber/src/report/pages/run-report/back/home/guidance/home-guidance-view';
import type { FrontTodoScreen } from '../../packages/cucumber/src/report/pages/run-report/front/home/front-home-view';
import { guidanceSheetOf } from '../../packages/cucumber/src/report/pages/run-report/shared/guidance/guidance-sheet';
import type { GuidanceItem } from '../../packages/cucumber/src/report/pages/run-report/shared/guidance/guidance-sheet-view';
import { upgradedModelOf } from '../../packages/cucumber/src/report/pages/run-report/document/upgraded-model';
import type { ViewText } from '../../packages/cucumber/src/report/shell/start/page-context';
import { drawnScreenOf, say } from '../report-views/screens';

export interface WayForwardShown {
  readonly kind: string;
  readonly count: number;
}

export interface GuidanceItemShown {
  readonly label: string;
  readonly detail: string | null;
}

/** The cards of the back's home, those in view then those folded, in the order the home gives them. */
export function backHomeCardsOf(model: ReportModel): readonly TrackCard[] {
  const { tracks } = drawnScreenOf<{ readonly tracks: HomeTracksView }>(model, 'home')!;
  return [...tracks.shown, ...tracks.folded];
}

export function backWaysForwardShown(model: ReportModel): WayForwardShown[] {
  return backHomeCardsOf(model).map((card) => ({ kind: card.kind, count: card.n }));
}

/** The cards of the front's home, in the order the home gives them; none for a project without a front. */
export function frontWaysForwardShown(model: ReportModel): WayForwardShown[] {
  const front = drawnScreenOf<{ readonly screen: { readonly todo: FrontTodoScreen | null } }>(model, 'front-home');
  return (front?.screen.todo?.cards ?? []).map((card) => ({ kind: card.key, count: card.missing }));
}

/** The lines of the sheet a card of the home opens, back or front, named by the card's kind or the reason it gives. */
export function guidanceSheetItemsOf(model: ReportModel, sheetKey: string): readonly GuidanceItem[] {
  return guidanceSheetOf(upgradedModelOf(model), sheetKey).items;
}

/** The same lines as the reader reads them, in English, sorted by their label: a sheet promises no order. */
export function guidanceItemsShown(model: ReportModel, sheetKey: string): GuidanceItemShown[] {
  return guidanceSheetItemsOf(model, sheetKey)
    .map((item) => ({ label: saidInEnglish(item.label), detail: item.detail === null ? null : saidInEnglish(item.detail) }))
    .sort((first, second) => first.label.localeCompare(second.label));
}

function saidInEnglish(text: ViewText): string {
  const said = say(text);
  if (typeof said !== 'string') throw new Error(`Expected a text, not ${JSON.stringify(said)}.`);
  return said;
}
