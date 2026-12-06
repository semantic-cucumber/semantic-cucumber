import type { ActorKind } from '../../../../../analysis/declarations/actor-kinds';
import type { ReportModel, Right } from '../../../../../model/judgements/project/model';
import type { CatalogText, ViewText } from '../../../../../support/view-text';
import { readableLabel } from '../../../../ui/text/labels';
import { capitalizeFirst } from '../../../../../support/text/capitalize-first';
import { provenRefusalsOf, type ProvenRefusal } from '../../../../../model/judgements/project/use-cases/proven-refusals';
import { markGlyph, refusalCauseKey, rightMark, unprovenSaidOf, type RightMark } from './right-marks';
import { domainText } from '../../../../ui/text/domain-label';
import { ACTOR_KINDS_IN_ORDER, ACTOR_SEGMENTS, actorSegmentOf, type ActorSegment } from '../../../../ui/actor-kinds';

export type RightTone = 'allowed' | 'refused' | 'possibleLeak' | 'neutralised' | 'none';
export type RefusalCause = 'rights.cause.role' | 'rights.cause.scope';

export interface RightCell {
  readonly actor: string;
  readonly mark: RightMark;
  readonly cause?: RefusalCause;
  readonly tone: RightTone;
  readonly unproven?: CatalogText;
  readonly refusals?: readonly ProvenRefusal[];
}

export interface RightsRow {
  readonly action: string;
  readonly cells: readonly RightCell[];
}

export interface RightsDomain {
  readonly domain: string;
  readonly rows: readonly RightsRow[];
}

export interface RightsGrid {
  readonly kind: ActorKind | 'unclassified';
  readonly actors: readonly string[];
  readonly domains: readonly RightsDomain[];
}


export interface ActorCard {
  readonly actor: string;
  readonly kind?: string;
  readonly actions: number;
}

export interface ActorRight {
  readonly action: string;
  readonly mark: RightMark;
  readonly cause?: RefusalCause;
  readonly unproven?: CatalogText;
}

export interface ActorDomain {
  readonly domain: string;
  readonly actions: readonly ActorRight[];
}

export interface RightsView {
  readonly blind: boolean;
  readonly grids: readonly RightsGrid[];
  readonly segments: readonly { readonly segment: ActorSegment; readonly cards: readonly ActorCard[] }[];
  readonly details: Readonly<Record<string, readonly ActorDomain[]>>;
}

export type RightsModel = Pick<ReportModel, 'actions' | 'actorKinds'>;


type RightsAction = RightsModel['actions'][number];

export function rightsViewOf(model: RightsModel): RightsView {
  const actors = [...new Set(model.actions.flatMap((action) => action.rights.map((each) => each.actor)))].sort();
  const domains = [...new Set(model.actions.map((action) => action.domain))].sort();
  const kinds: Readonly<Record<string, string>> = model.actorKinds ?? {};
  const kindOf = (actor: string): string | undefined => kinds[actor] || undefined;
  return {
    blind: Object.keys(kinds).length === 0,
    grids: [
      ...ACTOR_KINDS_IN_ORDER.map((kind) => gridOf(kind, actors.filter((actor) => kindOf(actor) === kind), model.actions, domains)),
      gridOf('unclassified', actors.filter((actor) => kindOf(actor) === undefined), model.actions, domains),
    ].filter((grid) => grid.actors.length > 0),
    segments: ACTOR_SEGMENTS.map((segment) => ({ segment, cards: cardsOf(actors.filter((actor) => actorSegmentOf(kindOf(actor)) === segment), model.actions, kindOf) })).filter(
      (segment) => segment.cards.length > 0,
    ),
    details: Object.fromEntries(actors.map((actor) => [actor, actorDomainsOf(actor, model.actions, domains)])),
  };
}

function hasRight(action: RightsAction, actor: string): boolean {
  return action.rights.some((each) => each.actor === actor);
}

function rightOf(action: RightsAction, actor: string): Right | undefined {
  return action.rights.find((each) => each.actor === actor);
}

function causeOf(right: Right | undefined): { readonly cause?: RefusalCause; readonly unproven?: CatalogText } {
  const cause = right === undefined ? null : refusalCauseKey(right);
  const unproven = unprovenSaidOf(right);
  return { ...(cause === null ? {} : { cause }), ...(unproven === undefined ? {} : { unproven }) };
}

function refusalsBeside(action: RightsAction, right: Right | undefined): { readonly refusals?: readonly ProvenRefusal[] } {
  if (right?.grant !== 'allowed') return {};
  const inContexts = provenRefusalsOf(action.contexts ?? [], right.actor);
  const refusals = [...inContexts, ...(right.refusedElsewhere ?? []).filter(({ code }) => !inContexts.some((refusal) => refusal.code === code))];
  return refusals.length === 0 ? {} : { refusals };
}

function refusalSaid({ code, reason }: ProvenRefusal): CatalogText {
  if (reason === 'role' || reason === 'scope') return { key: 'rights.refusedElsewhere', params: { code, cause: { key: `rights.cause.${reason}` } } };
  return { key: 'rights.refusedElsewhere.bare', params: { code } };
}

function toneOf(right: Right | undefined): RightTone {
  const grant = right?.grant;
  return grant === 'allowed' || grant === 'refused' || grant === 'possibleLeak' || grant === 'neutralised' ? grant : 'none';
}

function gridOf(kind: RightsGrid['kind'], actors: readonly string[], actions: readonly RightsAction[], domains: readonly string[]): RightsGrid {
  return {
    kind,
    actors,
    domains: domains.flatMap((domain) => {
      const own = actions.filter((action) => action.domain === domain && actors.some((actor) => hasRight(action, actor))).sort((left, right) => left.name.localeCompare(right.name));
      if (own.length === 0) return [];
      return [
        {
          domain,
          rows: own.map((action) => ({
            action: action.name,
            cells: actors.map((actor) => {
              const right = rightOf(action, actor);
              return { actor, mark: rightMark(right), ...causeOf(right), tone: toneOf(right), ...refusalsBeside(action, right) };
            }),
          })),
        },
      ];
    }),
  };
}

function cardsOf(actors: readonly string[], actions: readonly RightsAction[], kindOf: (actor: string) => string | undefined): ActorCard[] {
  const countOf = (actor: string) => actions.filter((action) => hasRight(action, actor)).length;
  return [...actors]
    .sort((left, right) => countOf(right) - countOf(left) || left.localeCompare(right))
    .map((actor) => {
      const kind = kindOf(actor);
      return { actor, ...(kind === undefined ? {} : { kind }), actions: countOf(actor) };
    });
}

function actorDomainsOf(actor: string, actions: readonly RightsAction[], domains: readonly string[]): ActorDomain[] {
  const mine = actions.filter((action) => hasRight(action, actor));
  return domains.flatMap((domain) => {
    const own = mine.filter((action) => action.domain === domain);
    return own.length === 0 ? [] : [{ domain, actions: own.map((action) => ({ action: action.name, mark: rightMark(rightOf(action, actor)), ...causeOf(rightOf(action, actor)) })) }];
  });
}

/** What the rights tab shows, every text decided: the page only places it, and keeps the presentation, segment and actor chosen. */
export interface RightsScreen {
  readonly blind: boolean;
  readonly segments: readonly SegmentShown[];
  readonly details: readonly ActorDetailShown[];
  readonly grids: readonly GridShown[];
}

export interface SegmentShown {
  readonly segment: ActorSegment;
  readonly label: CatalogText;
  readonly icon: 'person' | 'machine';
  readonly cards: readonly CardShown[];
}

export interface CardShown {
  readonly actor: string;
  readonly name: string;
  readonly nature?: CatalogText | string;
  readonly count: CatalogText;
}

export interface ActorDetailShown {
  readonly actor: string;
  readonly title: CatalogText;
  readonly domains: readonly {
    readonly label: ViewText;
    readonly count: number;
    readonly actions: readonly { readonly action: string; readonly mark: RightMark; readonly glyph: string; readonly unproven?: CatalogText }[];
  }[];
}

export interface GridShown {
  readonly kind: RightsGrid['kind'];
  readonly heading: CatalogText;
  readonly actors: readonly { readonly actor: string; readonly name: string }[];
  readonly domains: readonly {
    readonly label: ViewText;
    readonly rows: readonly {
    readonly action: string;
    readonly cells: readonly { readonly mark: RightMark; readonly glyph: string; readonly tone: RightTone; readonly title: readonly (CatalogText | string)[]; readonly unproven?: CatalogText }[];
  }[];
  }[];
}

const SEGMENT_LABELS: Readonly<Record<ActorSegment, CatalogText>> = {
  human: { key: 'explore.segment.people' },
  system: { key: 'rights.segment.system' },
  none: { key: 'explore.segment.unclassified' },
};

export function rightsScreenOf(model: RightsModel): RightsScreen {
  const view = rightsViewOf(model);
  return {
    blind: view.blind,
    segments: view.segments.map(({ segment, cards }) => ({ segment, label: SEGMENT_LABELS[segment], icon: segment === 'human' ? 'person' : 'machine', cards: cards.map(cardShown) })),
    details: Object.entries(view.details).map(([actor, domains]) => ({
      actor,
      title: { key: 'rights.actionsByDomain', params: { actor: capitalizeFirst(actor) } },
      domains: domains.map(({ domain, actions }) => ({
        label: domainText(domain, readableLabel),
        count: actions.length,
        actions: actions.map(({ action, mark, unproven }) => ({ action, mark, glyph: markGlyph(mark), ...(unproven === undefined ? {} : { unproven }) })),
      })),
    })),
    grids: view.grids.map(gridShown),
  };
}

function cardShown(card: ActorCard): CardShown {
  const nature = card.kind === undefined ? {} : { nature: (ACTOR_KINDS_IN_ORDER as readonly string[]).includes(card.kind) ? ({ key: `actorKind.${card.kind as ActorKind}` } as CatalogText) : card.kind };
  return { actor: card.actor, name: capitalizeFirst(card.actor), ...nature, count: { key: 'common.actions', params: { count: card.actions } } };
}

function gridShown(grid: RightsGrid): GridShown {
  return {
    kind: grid.kind,
    heading: { key: `rights.group.${grid.kind}` },
    actors: grid.actors.map((actor) => ({ actor, name: capitalizeFirst(actor) })),
    domains: grid.domains.map(({ domain, rows }) => ({
      label: domainText(domain, readableLabel),
      rows: rows.map(({ action, cells }) => ({
        action,
        cells: cells.map(({ actor, mark, cause, tone, unproven, refusals }) => ({
          mark,
          glyph: markGlyph(mark),
          tone,
          title: unproven === undefined ? [actor, { key: `grant.${mark}` } as CatalogText, ...(cause === undefined ? [] : [{ key: cause } as CatalogText]), ...(refusals ?? []).map(refusalSaid)] : [actor, unproven],
          ...(unproven === undefined ? {} : { unproven }),
        })),
      })),
    })),
  };
}
