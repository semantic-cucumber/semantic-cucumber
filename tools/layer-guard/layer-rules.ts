import * as path from 'node:path';

export interface Layer {
  name: string;
  folders: readonly string[];
  mayImport: readonly string[];
}

export interface SourceImport {
  from: string;
  to: string;
}

const PUBLIC_SURFACE = 'index.ts';

export function layerOf(file: string, layers: readonly Layer[]): Layer | undefined {
  return layers.find((layer) => layer.folders.some((folder) => file === folder || file.startsWith(`${folder}/`)));
}

function importViolation(sourceImport: SourceImport, layers: readonly Layer[]): string | undefined {
  const importer = layerOf(sourceImport.from, layers);
  const imported = layerOf(sourceImport.to, layers);
  if (importer === undefined) return `${sourceImport.from}: in no layer`;
  if (imported === undefined) return `${sourceImport.to}: in no layer`;
  if (importer === imported || importer.mayImport.includes(imported.name)) return undefined;
  return `${sourceImport.from} → ${sourceImport.to} (${importer.name} may not import ${imported.name})`;
}

export function layerViolations(imports: readonly SourceImport[], layers: readonly Layer[]): string[] {
  const violations = imports.map((sourceImport) => importViolation(sourceImport, layers)).filter((violation): violation is string => violation !== undefined);
  return [...new Set(violations)];
}

export function looseRootFiles(files: readonly string[]): string[] {
  return files.filter((file) => !file.includes('/') && file !== PUBLIC_SURFACE);
}

export function crowdedFolders(files: readonly string[], limit: number): string[] {
  const countByFolder = new Map<string, number>();
  for (const file of files) {
    const folder = path.posix.dirname(file);
    if (folder !== '.') countByFolder.set(folder, (countByFolder.get(folder) ?? 0) + 1);
  }
  return [...countByFolder]
    .filter(([, count]) => count > limit)
    .map(([folder, count]) => `${folder}: ${count} files side by side (at most ${limit})`);
}
