import type { MessageKey } from '../../../../i18n/catalogs';
import type { Translate } from '../../../../i18n/translate';
import type { UseCaseCasesMove, Change, DomainMove } from '../../../../workspace/history/trends/what-changed';
import type { ProjectCasesNews } from '../../../../workspace/sharing/publication/hub-news';
import { percentOf, pointsBetween } from '../../../../model/judgements/project/coverage/percent';
import { signed, signOf } from '../signed-change';

/** A change as the History panel lists it: its figure, what it measures, and what explains it. */
export interface ToldChange {
  readonly figure: string;
  readonly title: string;
  readonly detail?: string;
  /** A fall, or what makes one: said in amber. */
  readonly down: boolean;
}

type ChangesTranslate = Translate<MessageKey>;

/** The new actions without all their cases named one by one; past these, the case coverage's line says enough. */
const BARE_ACTIONS_TOLD = 3;

export function toldChanges(changes: readonly Change[], translate: ChangesTranslate): ToldChange[] {
  const bare = changes.filter((change) => change.kind === 'bare').slice(0, BARE_ACTIONS_TOLD);
  return changes.filter((change) => change.kind !== 'bare' || bare.includes(change)).map((change) => toldChange(change, translate));
}

function toldChange(change: Change, translate: ChangesTranslate): ToldChange {
  switch (change.kind) {
    case 'cases': {
      const moved = change.to.covered - change.from.covered;
      return {
        figure: translate('splash.changes.cases', { count: Math.abs(moved), shown: signed(moved) }),
        title: translate('splash.changes.percents', { label: translate('home.stat.cases'), from: ratioPercentOf(change.from), to: ratioPercentOf(change.to) }),
        ...detailOf(moved >= 0 ? casesDetail(change.gained, 'splash.changes.gained', translate) : casesDetail(change.lost, 'splash.changes.lost', translate)),
        down: moved < 0 || (moved === 0 && ratioPercentOf(change.to) < ratioPercentOf(change.from)),
      };
    }
    case 'bare':
      return {
        figure: `${change.covered}/${change.expected}`,
        title: translate('splash.changes.newAction'),
        detail: translate('splash.changes.bare', { action: change.action }),
        down: true,
      };
    case 'scenarios':
      return {
        figure: signed(change.to - change.from),
        title: translate('splash.changes.counts', { label: translate('splash.history.metric.scenarios'), from: change.from, to: change.to }),
        ...detailOf(mostIn(change.domains, (moved) => signed(moved), translate)),
        down: change.to < change.from,
      };
    case 'quality':
      return {
        figure: pointsSaid(pointsBetween(change.from, change.to), translate),
        title: translate('splash.changes.percents', { label: translate('home.stat.quality'), from: change.from, to: change.to }),
        ...detailOf(mostIn(change.domains, (moved) => pointsSaid(moved, translate), translate)),
        down: change.to < change.from,
      };
    case 'routes':
      return toldRoutes(change, translate);
    case 'attachedRoutes':
      return toldAttachedRoutes(change, translate);
    case 'green':
      return {
        figure: pointsSaid(pointsBetween(change.from, change.to), translate),
        title: translate('splash.changes.percents', { label: translate('splash.history.metric.green'), from: change.from, to: change.to }),
        down: change.to < change.from,
      };
    case 'duration':
      return {
        figure: translate('splash.history.change.seconds', { seconds: Math.abs(Math.round((change.to - change.from) * 10) / 10), sign: signOf(change.to - change.from) }),
        title: translate('splash.changes.seconds', { label: translate('splash.history.metric.duration'), from: tenthsSaid(change.from, translate), to: tenthsSaid(change.to, translate) }),
        down: change.to > change.from,
      };
  }
}

/** A project's cases moved by what a repository holds, as the line to fetch it tells them. */
export interface ToldCasesNews {
  readonly project: string;
  readonly moves: readonly { readonly said: string; readonly down: boolean }[];
}

/** The lost cases first: a fall is what decides to fetch before going on. */
export function toldCasesNews(news: readonly ProjectCasesNews[], translate: ChangesTranslate): ToldCasesNews[] {
  return news.map(({ project, gained, lost }) => {
    const moves = [
      ...lost.map((move) => ({ said: casesOf(move, 'splash.changes.lost', translate), down: true })),
      ...gained.map((move) => ({ said: casesOf(move, 'splash.changes.gained', translate), down: false })),
    ];
    return { project, moves };
  });
}

function toldRoutes(change: Extract<Change, { kind: 'routes' }>, translate: ChangesTranslate): ToldChange {
  const moved = change.to.covered - change.from.covered;
  return {
    figure: translate('splash.changes.routes', { count: Math.abs(moved), shown: signed(moved) }),
    title: translate('splash.changes.counts', { label: translate('home.stat.routes'), from: change.from.covered, to: change.to.covered }),
    ...detailOf(moved >= 0 ? routesDetail(change.covered, 'splash.changes.covered', translate) : routesDetail(change.uncovered, 'splash.changes.uncovered', translate)),
    down: moved < 0,
  };
}

function toldAttachedRoutes(change: Extract<Change, { kind: 'attachedRoutes' }>, translate: ChangesTranslate): ToldChange {
  const moved = change.to - change.from;
  return {
    figure: translate('splash.changes.attachedRoutes', { count: Math.abs(moved), shown: signed(moved) }),
    title: translate('splash.changes.counts', { label: translate('splash.history.metric.attachedRoutes'), from: change.from, to: change.to }),
    ...detailOf(moved >= 0 ? routesDetail(change.attached, 'splash.changes.attached', translate) : routesDetail(change.detached, 'splash.changes.detached', translate)),
    down: moved < 0,
  };
}

function casesOf(move: UseCaseCasesMove, form: 'splash.changes.gained' | 'splash.changes.lost', translate: ChangesTranslate): string {
  return translate(form, { action: move.action, cases: move.cases.map((kind) => caseName(kind, translate)).join(', ') });
}

/** The action that moved most, its cases named; the others counted. */
function casesDetail(moves: readonly UseCaseCasesMove[], form: 'splash.changes.gained' | 'splash.changes.lost', translate: ChangesTranslate): string | undefined {
  const first = moves[0];
  if (first === undefined) return undefined;
  const said = casesOf(first, form, translate);
  return moves.length === 1 ? said : `${said} — ${translate('splash.changes.moreActions', { count: moves.length - 1 })}`;
}

function routesDetail(routes: readonly string[], form: 'splash.changes.covered' | 'splash.changes.uncovered' | 'splash.changes.attached' | 'splash.changes.detached', translate: ChangesTranslate): string | undefined {
  const first = routes[0];
  if (first === undefined) return undefined;
  const said = translate(form, { route: first });
  return routes.length === 1 ? said : `${said} ${translate('splash.changes.moreRoutes', { count: routes.length - 1 })}`;
}

/** The domain that moved most, when there are several to tell apart. */
function mostIn(domains: readonly DomainMove[], shown: (change: number) => string, translate: ChangesTranslate): string | undefined {
  const first = domains[0];
  return first === undefined || domains.length < 2 ? undefined : translate('splash.changes.mostIn', { domain: first.domain, change: shown(first.change) });
}

function caseName(kind: string, translate: ChangesTranslate): string {
  const key = `case.${kind}` as MessageKey;
  try {
    return translate(key);
  } catch {
    return kind;
  }
}

function detailOf(detail: string | undefined): { detail?: string } {
  return detail === undefined ? {} : { detail };
}

function ratioPercentOf(ratio: { readonly covered: number; readonly total: number }): number {
  return ratio.total === 0 ? 0 : percentOf(ratio.covered, ratio.total);
}

// A run is measured to the tenth: 0 is a run too short to show, never one that took no time.
function tenthsSaid(seconds: number, translate: ChangesTranslate): number | string {
  return seconds === 0 ? translate('splash.changes.underTenth', { tenth: 0.1 }) : seconds;
}

function pointsSaid(moved: number, translate: ChangesTranslate): string {
  return translate('splash.history.change.points', { count: Math.abs(moved), points: Math.abs(moved), sign: signOf(moved) });
}
