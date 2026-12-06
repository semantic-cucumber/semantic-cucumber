import os from 'node:os';
import path from 'node:path';

/** The repositories a release goes through, each beside the lib's own unless the environment names it. */
export interface Places {
  readonly lib: string;
  readonly publicRepository: string;
  readonly publicExtension: string;
  readonly extension: string;
  readonly site: string;
  readonly website: string;
  readonly tutorials: string;
}

export function placesOf(environment: NodeJS.ProcessEnv = process.env): Places {
  const lib = path.resolve(import.meta.dirname, '../../..');
  const beside = (name: string): string => path.resolve(lib, '..', name);
  return {
    lib,
    publicRepository: environment['RELEASE_PUBLIC_REPOSITORY'] ?? beside('semantic-cucumber-public'),
    publicExtension: environment['RELEASE_PUBLIC_EXTENSION'] ?? beside('semantic-cucumber-vscode-public'),
    extension: environment['RELEASE_EXTENSION'] ?? beside('semantic-cucumber-vscode'),
    site: environment['RELEASE_SITE'] ?? beside('semantic-cucumber-site'),
    website: environment['RELEASE_WEBSITE'] ?? beside('semantic-cucumber-website-public'),
    tutorials: environment['RELEASE_TUTORIALS'] ?? beside('semantic-cucumber-tutorials-public'),
  };
}

/** Where a rehearsal builds what a release would push: a folder of its own, never one a release uses. */
export function rehearsalPlaces(places: Places): Places {
  const rehearsal = path.join(os.tmpdir(), 'semantic-cucumber-release-rehearsal');
  return { ...places, publicRepository: path.join(rehearsal, 'public'), publicExtension: path.join(rehearsal, 'extension'), website: path.join(rehearsal, 'website') };
}
