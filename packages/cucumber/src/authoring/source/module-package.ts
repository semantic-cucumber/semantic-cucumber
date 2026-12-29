import fs from 'node:fs';
import path from 'node:path';

/** Whether the nearest `package.json` up from a folder declares `"type": "module"`, which makes Node read its files as ES modules. */
export function inModulePackage(directory: string): boolean {
  for (let folder = path.resolve(directory); ; folder = path.dirname(folder)) {
    const manifest = path.join(folder, 'package.json');
    if (fs.existsSync(manifest)) return manifestType(manifest) === 'module';
    if (path.dirname(folder) === folder) return false;
  }
}

function manifestType(manifest: string): unknown {
  try {
    return (JSON.parse(fs.readFileSync(manifest, 'utf8')) as { readonly type?: unknown }).type;
  } catch {
    return undefined;
  }
}
