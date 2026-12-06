import type { LinkShown } from './event-panel-reading';
import type { PanelMark } from './panel-reading';
import { scenarioStatusWordOf } from './scenario-status-word';

export function holeCountsOf(
  groups: readonly { readonly holes: readonly { readonly nature: string }[] }[],
  showing: string,
): { readonly count: number; readonly total: number } {
  const shown = (nature: string | undefined): boolean => showing === 'all' || showing === nature;
  return {
    count: groups.reduce((total, group) => total + (shown(group.holes[0] && group.holes[0].nature) ? group.holes.length : 0), 0),
    total: groups.reduce((total, group) => total + group.holes.length, 0),
  };
}

/** The holes button's words, `{count}` and `{total}` in each, already translated. */
export interface HolesButtonWords {
  readonly count: { readonly one: string; readonly other: string };
  readonly countOf: { readonly one: string; readonly other: string };
  readonly said: { readonly one: string; readonly other: string };
}

export interface HolesButton {
  readonly text: string;
  readonly said: string;
  readonly hidden: boolean;
}

export function holesButtonOf(counted: { readonly count: number; readonly total: number }, words: HolesButtonWords): HolesButton {
  const translate = (forms: { readonly one: string; readonly other: string }): string =>
    (counted.count === 1 ? forms.one : forms.other).replace('{count}', String(counted.count)).replace('{total}', String(counted.total));
  // A filter hiding some of them says so: a smaller count read alone looks like holes that went away.
  return { text: translate(counted.count === counted.total ? words.count : words.countOf), said: translate(words.said), hidden: counted.count === 0 };
}

export type LinkGroupKey = 'emits' | 'receives' | 'calls' | 'calledBy';

export interface ServicePanelWords {
  readonly serviceLinks: string;
  readonly emits: string;
  readonly receivesFrom: string;
  readonly callsTo: string;
  readonly calledBy: string;
  readonly noLink: string;
}

export interface ServicePanel {
  readonly title: string;
  readonly said: string;
  readonly groups: readonly { readonly key: LinkGroupKey; readonly title: string; readonly links: readonly LinkShown[] }[];
  readonly none: string | null;
}

export interface HolesPanel {
  readonly title: string;
  readonly groups: readonly {
    readonly heading: string;
    readonly holes: readonly { readonly index: number; readonly line: string; readonly chosen: boolean }[];
  }[];
}

export interface RouteList {
  readonly title: string;
  readonly routes: readonly { readonly route: string; readonly lit: boolean }[];
}

/** The arrow the Box was reached from: an event arrow by its ends, an HTTP arrow by its title and the route chosen. */
export type BoxReached =
  | { readonly kind: 'edge'; readonly from: string; readonly to?: string; readonly event: string }
  | { readonly kind: 'call'; readonly title: string; readonly route: string | null }
  | null;

export interface BoxHead {
  readonly mark: PanelMark;
  readonly title: string;
  readonly service: string;
  readonly address: string;
  readonly status: { readonly text: string; readonly failed: boolean } | null;
  readonly open: { readonly text: string; readonly href: string } | null;
  readonly from: string;
  readonly place: string;
}

export function servicePanelOf(name: string, links: Readonly<Record<LinkGroupKey, readonly LinkShown[]>>, words: ServicePanelWords): ServicePanel {
  const titles: readonly (readonly [LinkGroupKey, string])[] = [
    ['emits', words.emits],
    ['receives', words.receivesFrom],
    ['calls', words.callsTo],
    ['calledBy', words.calledBy],
  ];
  const groups = titles.filter((group) => links[group[0]].length > 0).map((group) => ({ key: group[0], title: group[1], links: links[group[0]].slice() }));
  return { title: name, said: words.serviceLinks.replace('{service}', name), groups, none: groups.length === 0 ? words.noLink : null };
}

export function holesPanelOf(
  groups: readonly { readonly heading: string; readonly holes: readonly { readonly line: string; readonly nature: string }[] }[],
  showing: string,
  chosen: number | null,
  words: { readonly holesTitle: string },
): HolesPanel {
  let rank = 0;
  const shown: { heading: string; holes: { index: number; line: string; chosen: boolean }[] }[] = [];
  groups.forEach((group) => {
    const first = rank;
    rank += group.holes.length;
    const nature = group.holes[0] && group.holes[0].nature;
    if (showing !== 'all' && showing !== nature) return;
    shown.push({ heading: group.heading, holes: group.holes.map((hole, at) => ({ index: first + at, line: hole.line, chosen: first + at === chosen })) });
  });
  return { title: words.holesTitle, groups: shown };
}

export function busyRoutesOf(
  arrow: { readonly from: string; readonly to?: string; readonly system?: string },
  routes: readonly { readonly route: string; readonly lit: boolean }[],
): RouteList {
  return { title: arrow.from + ' → ' + (arrow.to ?? arrow.system ?? '?'), routes: routes.map((route) => ({ route: route.route, lit: route.lit })) };
}

export function boxHeadOf(
  scenario: { readonly service: string; readonly title: string; readonly address: string; readonly status?: string },
  service: { readonly mark: PanelMark; readonly report?: string },
  reached: BoxReached,
  place: { readonly at: number; readonly total: number },
  words: { readonly open: string; readonly failed: string; readonly passed: string },
): BoxHead {
  const from =
    reached === null
      ? ''
      : reached.kind === 'edge'
        ? reached.from + ' → ' + (reached.to || '?') + ' · ' + reached.event
        : reached.title + (reached.route === null ? '' : ' · ' + reached.route);
  return {
    mark: service.mark,
    title: scenario.title,
    service: scenario.service,
    address: scenario.address,
    status: scenarioStatusWordOf(scenario.status, words),
    open: service.report
      ? {
          text: words.open.replace('{service}', scenario.service),
          href: service.report + '#explore=scenario&view=box&scenario=' + encodeURIComponent(scenario.address),
        }
      : null,
    from,
    place: place.at + 1 + ' / ' + place.total,
  };
}
