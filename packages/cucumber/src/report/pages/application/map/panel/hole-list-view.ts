import type { ApplicationExchanges } from '../../../../../model/judgements/application/application-exchanges';
import { NO_HTTP, type UnmeasuredPlay } from '../../../../../model/judgements/application/http-links';
import { holeGroupsOf, holesOf, type MapHole } from '../../../../../model/judgements/application/map-holes';
import { catalogText, type ViewText, type CatalogText } from '../../../../../support/view-text';

/** A hole of the map, as the page lists it: its line, and the arrow a click on it lights. */
export interface HoleTarget<Text = ViewText> {
  readonly line: Text;
  readonly kind: MapHole['kind'];
  readonly nature: 'event' | 'http';
  readonly from?: string;
  readonly event?: string;
  readonly call?: number;
  readonly route?: string;
  readonly uncalled?: number;
}

export function holeListOf(exchanges: ApplicationExchanges): { readonly heading: CatalogText; readonly holes: readonly HoleTarget[] }[] {
  return holeGroupsOf(holeTargetsOf(exchanges)).map((group) => ({ heading: holeGroupHeading(group.kind, group.holes.length), holes: group.holes }));
}

function holeTargetsOf(exchanges: ApplicationExchanges): HoleTarget[] {
  const http = exchanges.http ?? NO_HTTP;
  return holesOf(exchanges).map((hole): HoleTarget => {
    const line = holeLine(hole);
    if (hole.kind === 'unreceivedEvent') return { line, kind: hole.kind, nature: 'event', from: hole.fromService, event: hole.eventId };
    if (hole.kind === 'unplayedRoute' || hole.kind === 'unmeasuredRoute') {
      const call = http.links.findIndex((link) => link.fromService === hole.fromService && link.toService === hole.toService);
      return { line, kind: hole.kind, nature: 'http', call, route: `${hole.route.method} ${hole.route.path}` };
    }
    return { line, kind: hole.kind, nature: 'http', uncalled: (http.uncalled ?? []).findIndex((group) => group.toService === hole.toService) };
  });
}

/** A hole in a line under the heading of its kind: the names it bears, which need no translation. */
export function holeLine(hole: MapHole): ViewText {
  if (hole.kind === 'unreceivedEvent') return `${hole.eventId} ← ${hole.fromService}`;
  const route = `${hole.route.method} ${hole.route.path}`;
  if (hole.kind === 'uncalledRoute') return `${route} → ${hole.toService}`;
  const line = `${route} · ${hole.fromService} → ${hole.toService}`;
  return hole.kind === 'unplayedRoute' ? line : catalogText('exchange.hole.withCause', { line, cause: unmeasuredCause(hole.why, hole.toService) });
}

/** Why a route cannot be said played or not, in a few words, then what to do on the called service to know. */
export function unmeasuredCause(why: UnmeasuredPlay, service: string): CatalogText {
  return why.cause === 'unrecordedCalls'
    ? catalogText('exchange.unmeasuredCause.unrecordedCalls', { service })
    : catalogText('exchange.unmeasuredCause.partialRun', { played: why.played, total: why.total, service });
}

export function holeGroupHeading(kind: MapHole['kind'], count: number): CatalogText {
  return catalogText(`exchange.holes.group.${kind}`, { count });
}
