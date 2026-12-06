import { NO_DOMAIN } from '../../../../analysis/sources/feature-domains';

export interface DomainWithoutUseCase {
  readonly domain: string;
  /** The named domains whose use cases its scenarios play, with how many of its scenarios play some. */
  readonly playedFrom: readonly { readonly domain: string; readonly scenarios: number }[];
  /** Its scenarios playing a use case declared outside `semantics/domains/`. */
  readonly playingTransverse: number;
  /** Its scenarios playing a request no use case declares. */
  readonly playingUndeclared: number;
}

interface PlayedAction {
  readonly name: string;
  readonly constant: string | null;
  readonly domain: string;
}

interface DomainScenario {
  readonly domain: string;
  readonly actions?: readonly string[];
}

export function domainsWithoutUseCase(domains: readonly string[], actions: readonly PlayedAction[], scenarios: readonly DomainScenario[]): DomainWithoutUseCase[] {
  const owning = new Set(actions.map((action) => action.domain));
  return domains.filter((domain) => domain !== NO_DOMAIN && !owning.has(domain)).map((domain) => withoutUseCaseOf(domain, actions, scenarios));
}

function withoutUseCaseOf(domain: string, actions: readonly PlayedAction[], scenarios: readonly DomainScenario[]): DomainWithoutUseCase {
  const playedFrom = new Map<string, number>();
  let playingTransverse = 0;
  let playingUndeclared = 0;
  for (const scenario of scenarios.filter((each) => each.domain === domain)) {
    const played = (scenario.actions ?? []).map((name) => actions.find((action) => action.name === name));
    const declared = played.filter((action): action is PlayedAction => action !== undefined && action.constant !== null);
    for (const other of new Set(declared.filter((action) => action.domain !== NO_DOMAIN).map((action) => action.domain))) playedFrom.set(other, (playedFrom.get(other) ?? 0) + 1);
    if (declared.some((action) => action.domain === NO_DOMAIN)) playingTransverse += 1;
    if (played.some((action) => action === undefined || action.constant === null)) playingUndeclared += 1;
  }
  return { domain, playedFrom: [...playedFrom].map(([other, count]) => ({ domain: other, scenarios: count })), playingTransverse, playingUndeclared };
}
