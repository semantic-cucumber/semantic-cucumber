import path from 'node:path';
import { isStoredProjectPath, projectIdOf } from '../../../../workspace/registry/identity/project-identity';

interface PlacedProject {
  readonly name: string;
  readonly path: string;
}

/**
 * What tells apart projects bearing one name: their own folders when those differ, else the fewest folders
 * above each until they do, and the id of one the store alone knows, which lies in no folder. A project whose name is
 * its own needs none.
 */
export function distinguishingFolders(projects: readonly PlacedProject[]): Map<string, string> {
  const byName = new Map<string, PlacedProject[]>();
  for (const project of projects) byName.set(project.name, [...(byName.get(project.name) ?? []), project]);
  const folders = new Map<string, string>();
  for (const namesakes of byName.values()) {
    const paths = [...new Set(namesakes.map((project) => project.path))];
    if (paths.length < 2) continue;
    for (const project of namesakes) if (isStoredProjectPath(project.path)) folders.set(project.path, projectIdOf(project));
    const placed = paths.filter((projectPath) => !isStoredProjectPath(projectPath));
    const ownFolders = placed.map((projectPath) => path.basename(projectPath));
    if (new Set(ownFolders).size === placed.length) {
      placed.forEach((projectPath, index) => folders.set(projectPath, ownFolders[index]!));
      continue;
    }
    const parents = placed.map((projectPath) => path.dirname(projectPath).split(path.sep).filter((segment) => segment !== ''));
    const depth = depthTellingApart(parents);
    placed.forEach((projectPath, index) => folders.set(projectPath, parents[index]!.slice(-depth).join('/')));
  }
  return folders;
}

function depthTellingApart(parents: readonly (readonly string[])[]): number {
  const deepest = Math.max(...parents.map((segments) => segments.length));
  for (let depth = 1; depth < deepest; depth += 1) {
    const labels = parents.map((segments) => segments.slice(-depth).join('/'));
    if (new Set(labels).size === labels.length) return depth;
  }
  return deepest;
}
