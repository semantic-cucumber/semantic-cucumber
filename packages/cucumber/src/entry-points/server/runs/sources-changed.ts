import { CONFIGURATION_FILE } from '../../../configuration/project/schema/configuration-file';
import fs from 'node:fs';
import path from 'node:path';
import { discover, fromDirectory } from '../../../analysis/sources/discovery';
import type { ProjectLaunch } from '../../../workspace/registry/project-launch';

export function sourcesChangedSince(launch: Pick<ProjectLaunch, 'path' | 'root' | 'features' | 'steps' | 'httpRoutes'>, moment: Date): boolean {
  return [...configurationFiles(launch), ...analysedPlaces(launch)].some((place) => writtenAfter(place, moment));
}

function configurationFiles(launch: Pick<ProjectLaunch, 'path' | 'httpRoutes'>): string[] {
  return [path.join(launch.path, CONFIGURATION_FILE), ...(launch.httpRoutes === undefined ? [] : [path.resolve(launch.path, launch.httpRoutes)])];
}

// A folder is written when a file in it is removed: the analysis then reads one file less.
export function analysedPlaces(launch: Pick<ProjectLaunch, 'root' | 'features' | 'steps'>): string[] {
  const { featureFiles, stepFiles, systemFiles } =
    launch.features === undefined && launch.steps === undefined ? discover(launch.root) : fromDirectory(launch.root, launch.features, launch.steps);
  const files = [...featureFiles, ...stepFiles, ...systemFiles];
  return [...new Set([...files, ...files.map((file) => path.dirname(file))])];
}

function writtenAfter(place: string, moment: Date): boolean {
  try {
    return fs.statSync(place).mtimeMs > moment.getTime();
  } catch {
    return false;
  }
}
