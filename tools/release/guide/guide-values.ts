import path from 'node:path';
import type { Mode } from './procedure';
import type { Places } from './places';

const REHEARSAL_AUTHOR: Readonly<Record<string, string>> = { authorName: 'Rehearsal', authorEmail: 'rehearsal@example.invalid' };
const DEFAULT_VERSION = '0.1.0';

export interface GuideStart {
  readonly mode: Mode;
  readonly places: Places;
  readonly saved: Readonly<Record<string, string>>;
  readonly askedVersion?: string;
}

/** The names the procedure's texts use, as a guide starts: the places, the answers a stopped release saved, the version. */
export function startingValues({ mode, places, saved, askedVersion }: GuideStart): Record<string, string> {
  const rehearsal = mode === 'rehearsal';
  return {
    lib: places.lib,
    extension: places.extension,
    site: places.site,
    publicRepository: places.publicRepository,
    publicExtension: places.publicExtension,
    tutorials: rehearsal ? path.join(path.dirname(places.publicRepository), 'tutorials') : places.tutorials,
    website: places.website,
    ...(rehearsal ? REHEARSAL_AUTHOR : {}),
    ...saved,
    version: askedVersion ?? saved['version'] ?? DEFAULT_VERSION,
  };
}

/** A release resumes where it stopped. A rehearsal plays everything again, after a fix of the lib above all. */
export function keepsProgress(mode: Mode): boolean {
  return mode === 'release';
}
