import { sharedAddressOf } from '../../../support/text/without-credentials';
import type { GitRun } from '../../history/git-run';
import { hostedProjectOf } from '../../sharing/hub-url';

/** Where the code of a project comes from: what tells a clone of it from another project. */
export interface ProjectOrigin {
  /** The first commits of its repository, which every full clone and every fork shares. */
  readonly roots?: readonly string[];
  readonly repository?: string;
  /** The other addresses a person said are its own: those it had before it moved, or a fork's. */
  readonly formerAddresses?: readonly string[];
  /** Its folder below the root of the repository, empty at the root. */
  readonly pathInRepository?: string;
  /** The other folders a person said are its own: where it was before it moved within its repository. */
  readonly formerFolders?: readonly string[];
}

export function originOf(git: GitRun): ProjectOrigin {
  const remote = git(['remote', 'get-url', 'origin'])?.trim();
  const repository = remote ? sharedAddressOf(remote) : undefined;
  const pathInRepository = git(['rev-parse', '--show-prefix'])?.trim().replace(/\/$/, '');
  const roots = rootsOf(git);
  return { ...(roots === undefined ? {} : { roots }), ...(repository === undefined ? {} : { repository }), ...(pathInRepository === undefined ? {} : { pathInRepository }) };
}

// The history of a shallow clone starts at the commit it was cut at, which would pass for a root.
function rootsOf(git: GitRun): readonly string[] | undefined {
  if (git(['rev-parse', '--is-shallow-repository'])?.trim() !== 'false') return undefined;
  const roots = (git(['rev-list', '--max-parents=0', 'HEAD']) ?? '').split('\n').filter((root) => root !== '').sort();
  return roots.length === 0 ? undefined : roots;
}

export type RepositoryComparison = 'same' | 'another' | 'unknown';

/**
 * Whether two origins are one repository. Another one only when both the histories and the addresses are known and
 * neither meets: a fork, a repository moved, a CI that clones over https where a machine does over ssh are the same.
 */
export function comparedRepositories(one: ProjectOrigin, other: ProjectOrigin): RepositoryComparison {
  const roots = one.roots === undefined || other.roots === undefined ? undefined : one.roots.some((root) => other.roots!.includes(root));
  const addresses = one.repository === undefined || other.repository === undefined ? undefined : placeOf(one.repository) === placeOf(other.repository);
  if (roots === true || addresses === true) return 'same';
  return roots === false && addresses === false ? 'another' : 'unknown';
}

/** The addresses the runs of a project came from, each of which a person or a first run made its own. */
function addressesOf({ repository, formerAddresses = [] }: ProjectOrigin): readonly string[] {
  return repository === undefined ? formerAddresses : [repository, ...formerAddresses];
}

/** Whether two origins have an address in common: the one rule by which results join a history. Without one to compare, only first commits that never meet tell two projects. */
export function shareAnAddress(one: ProjectOrigin, other: ProjectOrigin): boolean {
  const [first, second] = [addressesOf(one).map(placeOf), addressesOf(other).map(placeOf)];
  if (first.length > 0 && second.length > 0) return first.some((place) => second.includes(place));
  return one.roots === undefined || other.roots === undefined || one.roots.some((root) => other.roots!.includes(root));
}

/** The folders of its repository a project's runs came from. */
function foldersOf({ pathInRepository, formerFolders = [] }: ProjectOrigin): readonly string[] {
  return pathInRepository === undefined ? formerFolders : [pathInRepository, ...formerFolders];
}

/** Whether two origins are one place: an address in common, and a folder of the repository too, since a repository may hold two suites. */
export function shareAPlace(one: ProjectOrigin, other: ProjectOrigin): boolean {
  const [first, second] = [foldersOf(one), foldersOf(other)];
  const shareAFolder = first.length === 0 || second.length === 0 || first.some((folder) => second.includes(folder));
  return shareAFolder && shareAnAddress(one, other);
}

/** Whether an origin brings an address or a folder that one already known has not made its own. */
export function addsAPlace(brought: ProjectOrigin, known: ProjectOrigin): boolean {
  const folders = foldersOf(known);
  const newFolder = folders.length > 0 && foldersOf(brought).some((folder) => !folders.includes(folder));
  return newFolder || addressesOf(brought).some((address) => !shareAnAddress({ repository: address }, known));
}

/** What stays known of where a project comes from: an origin at another place never takes the place of one. */
export function originKept(former: ProjectOrigin, told: ProjectOrigin): ProjectOrigin {
  if (!shareAPlace(former, told)) return former;
  return withFoldersKept(addressesKept(former, told), former, told);
}

function withFoldersKept(kept: ProjectOrigin, former: ProjectOrigin, told: ProjectOrigin): ProjectOrigin {
  const { formerFolders: _former, ...rest } = kept;
  const current = told.pathInRepository ?? former.pathInRepository;
  const others = [...new Set([...foldersOf(former), ...foldersOf(told)])].filter((folder) => folder !== current);
  return { ...rest, ...(current === undefined ? {} : { pathInRepository: current }), ...(others.length === 0 ? {} : { formerFolders: others }) };
}

function addressesKept(former: ProjectOrigin, told: ProjectOrigin): ProjectOrigin {
  const roots = [...new Set([...(former.roots ?? []), ...(told.roots ?? [])])].sort();
  if (told.repository === undefined) {
    const formerAddresses = [...new Set([...(former.formerAddresses ?? []), ...(told.formerAddresses ?? [])])];
    return { ...told, ...former, ...(roots.length === 0 ? {} : { roots }), ...(formerAddresses.length === 0 ? {} : { formerAddresses }) };
  }
  const current = placeOf(told.repository);
  const others = new Map([...addressesOf(former), ...addressesOf(told)].map((address) => [placeOf(address), address]));
  others.delete(current);
  const { formerAddresses: _former, ...kept } = { ...former, ...told, ...(roots.length === 0 ? {} : { roots }) };
  return others.size === 0 ? kept : { ...kept, formerAddresses: [...others.values()] };
}

/** One folder of one repository: a project and its clones, never two suites that a repository holds. */
export function isTheSameFolder(one: ProjectOrigin, other: ProjectOrigin): boolean {
  return one.pathInRepository !== undefined && one.pathInRepository === other.pathInRepository && comparedRepositories(one, other) === 'same';
}

function placeOf(address: string): string {
  const hosted = hostedProjectOf(address);
  return hosted === undefined ? address : `${hosted.host.toLowerCase()}/${hosted.path}`;
}
