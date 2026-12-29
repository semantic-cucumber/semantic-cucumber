import { unknownFieldsOf } from '../../support/files/kept-json';
import { numberIn, readFormat, type PersistedFormat } from '../../support/files/persisted-format';
import { formerIdsOf } from './identity/former-ids';
import { clonesByProject } from './identity/project-clones';
import { idDerivedFrom } from './identity/project-id';
import { projectIdOf, readsItsIdentity, shownNameOf } from './identity/project-identity';
import type { ProjectLaunch } from './project-launch';

/** A project the library served in, as the registry keeps it: where it is, nothing of what it tests. */
export interface RegisteredClone {
  /** What identifies a clone: two clones of one project are two folders. */
  readonly path: string;
  readonly name: string;
  readonly lastUsed: string;
  readonly lastRun?: string;
  readonly report?: string;
  readonly model?: string;
  /**
   * It lists pages and serves no API: where the application's users come in, as its last model that told said. Absent
   * until a model was read: an entry of an older library, which `learnFronts` fills once.
   */
  readonly front?: boolean;
  /** How the last command launched it: what the server takes it back with after a restart. */
  readonly launch?: ProjectLaunch;
  /** The ids it was played under before the one its file gives: its histories under them are its own. */
  readonly formerIds?: readonly string[];
  /** The ids a person said are this one project's: a branch may still give another. */
  readonly ownIds?: readonly string[];
}

/** A clone with the project it is one of, and the name that project is shown under, as the registry last knew them. */
export interface RegisteredProject extends RegisteredClone {
  readonly projectId?: string;
  readonly shownName?: string;
}

export interface ProjectEntry {
  readonly id: string;
  readonly name: string;
  readonly clones: readonly RegisteredClone[];
}

export interface RegistryFile {
  readonly format: number;
  readonly projects: readonly ProjectEntry[];
  readonly refusedGroupings?: readonly (readonly string[])[];
}

export const REGISTRY_FORMAT = 2;

const FORMAT: PersistedFormat = {
  current: REGISTRY_FORMAT,
  // Every registry written before the number bears none.
  numberOf: (content) => numberIn(content, 'format') ?? 1,
  steps: { 1: withClonesUnderTheirProject },
};

function withClonesUnderTheirProject(content: unknown): unknown {
  const { projects } = content as { readonly projects?: unknown };
  const folders = Array.isArray(projects) ? projects.filter(isClone) : [];
  return { ...(content as object), format: 2, projects: folders.map((clone) => ({ id: idDerivedFrom(clone.name), name: clone.name, clones: [clone] })) };
}

export function isOfALaterFormat(content: unknown): boolean {
  return isRegistry(content) && readFormat(content, FORMAT).kind === 'newer';
}

/** What a registry of any known format holds, in the form of the current one; none when it is no registry this version reads. */
export function registryIn(content: unknown): Record<string, unknown> | undefined {
  const reading = isRegistry(content) ? readFormat(content, FORMAT) : undefined;
  return reading?.kind === 'read' ? (reading.content as Record<string, unknown>) : undefined;
}

export function clonesOf(registry: Record<string, unknown> | undefined): RegisteredProject[] {
  return entriesOf(registry).flatMap(({ id, name, clones }) => clones.map((clone) => ({ ...clone, projectId: id, shownName: name })));
}

export interface ProjectClones {
  readonly id: string;
  readonly name: string;
  readonly clones: readonly RegisteredProject[];
}

/** The clones under their projects, each project where its first clone stands. */
export function groupedByProject(clones: readonly RegisteredProject[]): ProjectClones[] {
  return clonesByProject(clones).map((held) => ({ id: projectIdOf(held[0]!), name: heldNameOf(held), clones: held }));
}

/** The entries of the file, with what a later version added to an entry. */
export function entriesFrom(clones: readonly RegisteredProject[], former: Record<string, unknown> | undefined): ProjectEntry[] {
  const added = new Map(entriesOf(former).map((entry) => [entry.id, unknownFieldsOf(entry, ENTRY_FIELDS)]));
  return [...new Set(clones.map(projectIdOf))].map((id) => {
    const held = clones.filter((clone) => projectIdOf(clone) === id);
    return { ...added.get(id), id, name: heldNameOf(held), clones: held.map(cloneWritten) };
  });
}

function cloneWritten(folder: RegisteredProject): RegisteredClone {
  const { projectId: _id, shownName: _name, formerIds: _former, ...clone } = folder;
  const formerIds = formerIdsOf(folder);
  return formerIds.length === 0 ? clone : { ...clone, formerIds };
}

const ENTRY_FIELDS = Object.keys({ id: true, name: true, clones: true } satisfies Record<keyof ProjectEntry, true>);

function heldNameOf(clones: readonly RegisteredProject[]): string {
  const [last] = [...clones].sort((a, b) => Number(readsItsIdentity(b)) - Number(readsItsIdentity(a)) || b.lastUsed.localeCompare(a.lastUsed));
  return shownNameOf(last!);
}

function entriesOf(registry: Record<string, unknown> | undefined): ProjectEntry[] {
  const projects = registry?.['projects'];
  if (!Array.isArray(projects)) return [];
  return projects.filter(isEntry).map((entry) => ({ ...entry, clones: entry.clones.filter(isClone) }));
}

function isRegistry(content: unknown): boolean {
  return typeof content === 'object' && content !== null;
}

function isEntry(value: unknown): value is ProjectEntry {
  const candidate = value as Partial<ProjectEntry> | null;
  return typeof candidate?.id === 'string' && typeof candidate.name === 'string' && Array.isArray(candidate.clones);
}

function isClone(value: unknown): value is RegisteredClone {
  const candidate = value as Partial<RegisteredClone> | null;
  return typeof candidate?.path === 'string' && typeof candidate.name === 'string' && typeof candidate.lastUsed === 'string';
}
