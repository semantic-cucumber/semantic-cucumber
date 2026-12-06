import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

declare const __SEMANTIC_CUCUMBER_SYSTEM_VERSION__: string | undefined;
declare const __SEMANTIC_CUCUMBER_CLIENT_FLOORS__: Readonly<Record<string, string>> | undefined;
declare const __SEMANTIC_CUCUMBER_CLIENT_CEILINGS__: Readonly<Record<string, string>> | undefined;

/** The version of this package, written in by the build; from the sources (tests), a development one. */
export const SYSTEM_VERSION: string =
  typeof __SEMANTIC_CUCUMBER_SYSTEM_VERSION__ === 'string' ? __SEMANTIC_CUCUMBER_SYSTEM_VERSION__ : '0.0.0-development';

/**
 * The range of each client this package takes as an optional peer, read from its manifest by the build: the
 * floors the compatibility matrix's driver cells install and check. From the sources, none.
 */
export const CLIENT_RANGES: Readonly<Record<string, string>> =
  typeof __SEMANTIC_CUCUMBER_CLIENT_FLOORS__ === 'object' && __SEMANTIC_CUCUMBER_CLIENT_FLOORS__ !== null ? __SEMANTIC_CUCUMBER_CLIENT_FLOORS__ : {};

/**
 * The newest major of each client the compatibility matrix played, read from the manifest's `testedUpTo` by the
 * build: a range promises the majors to come, which nobody ran yet. From the sources, none.
 */
export const CLIENT_CEILINGS: Readonly<Record<string, string>> =
  typeof __SEMANTIC_CUCUMBER_CLIENT_CEILINGS__ === 'object' && __SEMANTIC_CUCUMBER_CLIENT_CEILINGS__ !== null ? __SEMANTIC_CUCUMBER_CLIENT_CEILINGS__ : {};

/** The package a specifier imports from: `mysql2/promise` is `mysql2`, a scoped name keeps its scope. */
export function packageNameOf(specifier: string): string {
  const [first = '', second = ''] = specifier.split('/');
  return first.startsWith('@') ? `${first}/${second}` : first;
}

/** The version a `>=x.y.z` range starts at; undefined for any other range, which this check leaves alone. */
export function floorOf(range: string): string | undefined {
  return /^>=\s*(\d+\.\d+\.\d+)$/.exec(range.trim())?.[1];
}

/** Whether a version comes before a floor; a prerelease of the floor itself comes before it. */
export function isBelow(version: string, floor: string): boolean {
  const [core = '', prerelease] = version.split('-');
  const numbers = (text: string): number[] => text.split('.').map((part) => Number.parseInt(part, 10) || 0);
  const installed = numbers(core);
  const wanted = numbers(floor);
  for (let index = 0; index < 3; index += 1) {
    const difference = (installed[index] ?? 0) - (wanted[index] ?? 0);
    if (difference !== 0) return difference < 0;
  }
  return prerelease !== undefined;
}

/**
 * The sentence a run fails with when a client is older than the library takes it: older versions are known to
 * break (pg before 8.0.3 never answers, amqplib before 0.10.6 is refused by RabbitMQ 4), and a warning in the
 * run's output goes unread.
 */
export function clientTooOld(packageName: string, installed: string, range: string | undefined): string | undefined {
  const floor = range === undefined ? undefined : floorOf(range);
  if (floor === undefined || !isBelow(installed, floor)) return undefined;
  return (
    `${packageName} ${installed} is installed; semantic-cucumber needs ${floor} or later, earlier versions are known ` +
    `not to work with it. Upgrade it: npm i -D ${packageName}@latest.`
  );
}

/** The major of a version: `4` for `4.0.0-rc.1`. */
export function majorOf(version: string): number {
  return Number.parseInt(version, 10);
}

/**
 * The sentence a run warns with when a client is of a major newer than the matrix played. A warning, not a refusal
 * as below the floor: nothing is known to break, only nothing is known.
 */
export function clientNewerThanTested(packageName: string, installed: string, testedMajor: string | undefined): string | undefined {
  if (testedMajor === undefined || !(majorOf(installed) > majorOf(testedMajor))) return undefined;
  return (
    `${packageName} ${installed} is installed; semantic-cucumber is tested up to ${packageName} ${testedMajor}.x. ` +
    `It may work. If this system fails where it should not, try ${packageName}@${testedMajor}.`
  );
}

// Where an import from this module resolves from: the ESM build gives import.meta.url, the CommonJS one __filename.
const here = typeof __filename === 'string' ? __filename : import.meta.url;

/**
 * The version of the installed client this module would import, read from the manifest above its entry — not
 * `<name>/package.json`, which an exports map may not let through. Undefined when it cannot be found: the check
 * then stands aside rather than block a client it cannot read.
 */
export function installedVersion(packageName: string): string | undefined {
  let entry: string;
  try {
    entry = createRequire(here).resolve(packageName);
  } catch {
    return undefined;
  }
  for (let folder = path.dirname(entry); folder !== path.dirname(folder); folder = path.dirname(folder)) {
    const manifest = path.join(folder, 'package.json');
    if (!fs.existsSync(manifest)) continue;
    const { name, version } = JSON.parse(fs.readFileSync(manifest, 'utf8')) as { name?: string; version?: string };
    if (name === packageName) return version;
  }
  return undefined;
}
