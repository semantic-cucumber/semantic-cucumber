import fs from 'node:fs';
import path from 'node:path';
import { jsonIn, unknownFieldsOf } from '../history/store-format';

/** What a repository of results holds: an application's services, or a project standing alone. */
export interface HubDescriptor {
  readonly kind: 'application' | 'project';
  readonly name: string;
}

const HUB_FILE = 'hub.json';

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
    const found = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<HubDescriptor>;
    return (found.kind === 'application' || found.kind === 'project') && typeof found.name === 'string' && staysInItsFolder(found.name) ? { kind: found.kind, name: found.name } : 'unreadable';
  } catch {
    return 'unreadable';
  }
}

// The name becomes the folder of the application's pages: an empty, `.` or `..` segment would write them elsewhere.
function staysInItsFolder(name: string): boolean {
  return !name.includes('\\') && name.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..');
}

export function writeHubDescriptor(clone: string, descriptor: HubDescriptor): void {
  const file = path.join(clone, HUB_FILE);
  fs.writeFileSync(file, `${JSON.stringify({ ...descriptor, ...unknownFieldsOf(jsonIn(file), ['kind', 'name']) }, null, 2)}\n`);
}

/**
 * Whether a repository may take what is published to it: empty, or already the same application or project. A
 * project's repository takes the application that project joins — it was laid out as one of a single service, so
 * that it converts without moving a file. Anything else is refused: nothing is overwritten.
 */
export function hubTakes(found: HubDescriptor | 'unreadable' | undefined, wanted: HubDescriptor, members: readonly string[]): boolean {
  if (found === undefined) return true;
  if (found === 'unreadable') return false;
  if (found.kind === wanted.kind && found.name === wanted.name) return true;
  return found.kind === 'project' && wanted.kind === 'application' && members.includes(found.name);
}
