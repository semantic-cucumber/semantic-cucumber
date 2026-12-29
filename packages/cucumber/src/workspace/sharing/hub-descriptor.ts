import fs from 'node:fs';
import path from 'node:path';
import { jsonIn, unknownFieldsOf } from '../../support/files/kept-json';
import { idDerivedFrom, isProjectId } from '../registry/identity/project-id';
import { HubRefused } from './hub-refused';

/** What a repository of results holds: an application's services, or a project standing alone, known by its id. */
export type HubDescriptor =
  | { readonly kind: 'application'; readonly name: string }
  | { readonly kind: 'project'; readonly name: string; readonly id: string };

const HUB_FILE = 'hub.json';

/** The whole of `hub.json`. A project's id is absent from the files written before it was. */
export interface HubFile {
  readonly kind: 'application' | 'project';
  readonly name: string;
  readonly id?: string;
  readonly pages?: PagesChoice;
}

/**
 * What GitLab and GitHub offer to create with a new repository: such a repository is still an empty one — refusing
 * it sent the user back to recreate it for a README they never wrote.
 */
const HOST_STARTER = /^(?:readme|licen[cs]e|contributing)(?:\.[a-z]+)?$|^\.git(?:ignore|attributes)$|^\.git$/i;

/** The descriptor at the root of a clone; none in an empty repository, `unreadable` in one that holds something else. */
export function readHubDescriptor(clone: string): HubDescriptor | 'unreadable' | undefined {
  const file = path.join(clone, HUB_FILE);
  if (!fs.existsSync(file)) return fs.readdirSync(clone).every((entry) => HOST_STARTER.test(entry)) ? undefined : 'unreadable';
  try {
    return descriptorIn(JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<HubFile>) ?? 'unreadable';
  } catch {
    return 'unreadable';
  }
}

function descriptorIn({ kind, name, id }: Partial<HubFile>): HubDescriptor | undefined {
  if (typeof name !== 'string') return undefined;
  if (kind === 'application') return namesAFolder(name) ? { kind, name } : undefined;
  if (kind !== 'project') return undefined;
  const known = id ?? idDerivedFrom(name);
  return isProjectId(known) ? { kind, name, id: known } : undefined;
}

// An application's name becomes the folder of its pages: an empty, `.` or `..` segment would write them elsewhere.
function namesAFolder(application: string): boolean {
  return !application.includes('\\') && application.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..');
}

/** Whether what is written under this name would be read again. */
export function isUsable(descriptor: HubDescriptor): boolean {
  return descriptor.kind === 'project' || namesAFolder(descriptor.name);
}

export function refuseUnusableName(descriptor: HubDescriptor): void {
  if (!isUsable(descriptor)) throw new HubRefused('unusable-name', '');
}

/** `undecided`, when a machine published and nobody chose: a value of any other kind is read so, and publishes nothing. */
export type PagesChoice = boolean | 'undecided';

/** The team's choice for the report's pages; none in a repository no version that asks has published to. */
export function readPagesChoice(clone: string): PagesChoice | undefined {
  const held = (jsonIn(path.join(clone, HUB_FILE)) ?? {}) as { readonly pages?: unknown };
  if (!('pages' in held)) return undefined;
  return typeof held.pages === 'boolean' ? held.pages : 'undecided';
}

/** `pages`, the choice made now; none, the one the file holds stays. */
export function writeHubDescriptor(clone: string, descriptor: HubDescriptor, pages?: PagesChoice): void {
  refuseUnusableName(descriptor);
  const file = path.join(clone, HUB_FILE);
  const kept = unknownFieldsOf(jsonIn(file), ['kind', 'name', 'id']);
  fs.writeFileSync(file, `${JSON.stringify({ ...descriptor, ...kept, ...(pages === undefined ? {} : { pages }) } satisfies HubFile, null, 2)}\n`);
}

/**
 * Whether a repository may take what is published to it: empty, or already the same application or project. A
 * project's repository takes the application that project joins — it was laid out as one of a single service, so
 * that it converts without moving a file, `members` being the ids of its projects. Anything else is refused: nothing is overwritten.
 */
export function hubTakes(found: HubDescriptor | 'unreadable' | undefined, wanted: HubDescriptor, members: readonly string[]): boolean {
  if (found === undefined) return true;
  if (found === 'unreadable') return false;
  if (wanted.kind === 'project') return found.kind === 'project' && found.id === wanted.id;
  return found.kind === 'application' ? found.name === wanted.name : members.includes(found.id);
}
