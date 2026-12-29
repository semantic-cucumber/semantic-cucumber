import { RefusedInput, parsedJson } from '../../../support/failures/refused-input';

const DEPENDENCY_SECTIONS = ['dependencies', 'devDependencies'] as const;

type DependencySection = (typeof DEPENDENCY_SECTIONS)[number];

export type Manifest = Record<string, unknown>;

type Dependencies = Record<string, string>;

export interface ManifestChange {
  readonly content: string;
  readonly changed: boolean;
}

/**
 * In the reference's own section: Cucumber usually sits in `devDependencies`, and a test tool must not become a
 * production dependency. Without the reference, nothing is touched rather than guessed; nor when the project already
 * declares the dependency, in whatever section — installing the library before attaching declared it twice.
 */
export function addAlongside(
  manifest: string,
  reference: string,
  added: string,
  version: string,
): ManifestChange {
  const parsed = parse(manifest);
  const section = sectionOf(parsed, reference);

  if (section === undefined || sectionOf(parsed, added) !== undefined) return unchanged(manifest);

  parsed[section] = { ...dependenciesIn(parsed, section), [added]: version };
  return { content: serialise(parsed, manifest), changed: true };
}

/** From every section: a project an earlier attach declared twice keeps no trace of the dependency. */
export function remove(manifest: string, removed: string): ManifestChange {
  const parsed = parse(manifest);
  const sections = DEPENDENCY_SECTIONS.filter((section) => removed in (dependenciesIn(parsed, section) ?? {}));

  if (sections.length === 0) return unchanged(manifest);

  for (const section of sections) {
    const { [removed]: _dropped, ...rest } = dependenciesIn(parsed, section) ?? {};
    parsed[section] = rest;
  }
  return { content: serialise(parsed, manifest), changed: true };
}

export function sectionOf(manifest: Manifest, name: string): DependencySection | undefined {
  return DEPENDENCY_SECTIONS.find((section) => name in (dependenciesIn(manifest, section) ?? {}));
}

function dependenciesIn(manifest: Manifest, section: DependencySection): Dependencies | undefined {
  const value = manifest[section];
  return isRecord(value) ? (value as Dependencies) : undefined;
}

function parse(manifest: string): Manifest {
  const parsed = parsedJson(manifest, 'package.json');
  if (!isRecord(parsed)) throw new RefusedInput('package.json must hold a JSON object.');
  return parsed;
}

/** Keeps the original indentation and end of file. */
function serialise(parsed: Manifest, original: string): string {
  const indentation = /\n(\s+)"/.exec(original)?.[1] ?? '  ';
  const trailingNewline = original.endsWith('\n') ? '\n' : '';
  return JSON.stringify(parsed, null, indentation) + trailingNewline;
}

function unchanged(content: string): ManifestChange {
  return { content, changed: false };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
