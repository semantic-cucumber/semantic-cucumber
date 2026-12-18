import type { PendingPublication } from './publication/pending-publication';
import type { HubDeclaration } from '../registry/declared-hub';

/** A service of an application, with the repository its file declares. */
type HubMember = { readonly name: string } & HubDeclaration;

/** The repository an application's services share, as their files declare it. */
export interface HubState {
  /** The repository the services declare; none before one is associated. */
  readonly url?: string;
  /** Another repository some service declares: the page says so, it does not choose. */
  readonly conflicting: boolean;
  /** The services that do not declare it yet — they joined since, say. */
  readonly missing: readonly string[];
  /** The address the services declare when the rule refuses it and none declares another: the page says so. */
  readonly refused?: { readonly address: string; readonly names: readonly string[] };
}

/**
 * What the services declare: the repository most of them name, and whether any names another. A service that names
 * none is said missing once a repository is associated: publishing still carries it, the next association writes it.
 */
export function hubStateOf(members: readonly HubMember[]): HubState {
  const counted = new Map<string, number>();
  for (const member of members) if (member.hub !== undefined) counted.set(member.hub, (counted.get(member.hub) ?? 0) + 1);
  const url = [...counted].sort((left, right) => right[1] - left[1])[0]?.[0];
  if (url === undefined) return { conflicting: false, missing: [], ...refusedOf(members) };
  return { url, conflicting: counted.size > 1, missing: members.filter((member) => member.hub === undefined).map((member) => member.name) };
}

function refusedOf(members: readonly HubMember[]): Pick<HubState, 'refused'> {
  const address = members.find((member) => member.refusedAddress !== undefined)?.refusedAddress;
  if (address === undefined) return {};
  return { refused: { address, names: members.filter((member) => member.refusedAddress === address).map((member) => member.name) } };
}

/** What a repository is associated with: an application, or a project of none — which may join one on the way. */
export type HubOwner = { readonly kind: 'application'; readonly name: string } | { readonly kind: 'project'; readonly id: string; readonly joining?: string };

/** What a page shows of an owner's repository: what its services declare, when this machine last published to it and fetched from it, what is left to publish. */
export interface HubView extends HubState {
  readonly publishedAt?: Date;
  readonly fetchedAt?: Date;
  readonly pending?: PendingPublication;
}
