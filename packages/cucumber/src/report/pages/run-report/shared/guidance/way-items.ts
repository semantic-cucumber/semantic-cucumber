import { unprovenCauseOf, wayRunFailed, type StepWay } from '../../../../../model/judgements/project/coverage/way-judgements';
import { catalogText, listed, type CatalogText } from '../../../../../support/view-text';
import type { GuidanceItem } from './guidance-sheet-view';

function wayLabel(way: StepWay): CatalogText {
  return catalogText('guide.way', { way: way.way, step: way.step });
}

/** A way that failed opens on its first failed run: the scenario, played through that way. */
export function failingWayItem(way: StepWay): GuidanceItem {
  const failed = way.runs.filter((run) => wayRunFailed(run.status));
  const first = failed[0];
  return {
    label: wayLabel(way),
    detail: listed(failed.map((run) => run.scenario), 'comma'),
    opens: first === undefined ? null : { kind: 'scenario', key: first.scenarioKey, way: way.way },
  };
}

export function unprovenWayItem(way: StepWay, playedOutsideRun: boolean): GuidanceItem {
  return { label: wayLabel(way), detail: catalogText(`guide.unprovenWays.cause.${unprovenCauseOf(way, playedOutsideRun)}` as CatalogText['key']), opens: null };
}

// Played outside `semantic-cucumber run`, every way was left unplayed for the same reason: the sheet says it, not the
// general one, which sends the reader looking for a scenario that exists.
export function unprovenWaysTexts(playedOutsideRun: boolean): { readonly explanation: CatalogText; readonly resolution: CatalogText } | null {
  return playedOutsideRun ? { explanation: catalogText('guide.unprovenWays.outsideRun.explanation'), resolution: catalogText('guide.unprovenWays.outsideRun.resolution') } : null;
}
