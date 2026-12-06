import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { measureFile, type MeasuredFile } from './file-sizes';
import { measureFunctions, type MeasuredFunction } from './function-sizes';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGES = path.resolve(HERE, '../../packages');
export const FUNCTION_THRESHOLD = 60;
export const FILE_THRESHOLD = 500;
export const FUNCTION_BASELINE_FILE = path.join(HERE, 'function-size-baseline.json');
export const FILE_BASELINE_FILE = path.join(HERE, 'file-size-baseline.json');
// Messages, not code: a catalog grows with every text the library says, and splitting it would not make it clearer.
const MESSAGE_CATALOGS = /^cucumber\/src\/i18n\/catalogs\//;

/** Every function of the packages' sources, keyed by its path under `packages/`. */
export function repositoryFunctions(): MeasuredFunction[] {
  return sources().flatMap(({ file, text }) => measureFunctions(file, text));
}

/** Every source file of the packages but the message catalogs, keyed by its path under `packages/`. */
export function repositoryFiles(): MeasuredFile[] {
  return sources()
    .filter(({ file }) => !MESSAGE_CATALOGS.test(file))
    .map(({ file, text }) => measureFile(file, text));
}

function sources(): { file: string; text: string }[] {
  return fs
    .readdirSync(PACKAGES)
    .map((name) => path.join(PACKAGES, name, 'src'))
    .filter((folder) => fs.existsSync(folder))
    .flatMap(sourceFiles)
    .map((full) => ({ file: path.relative(PACKAGES, full).split(path.sep).join('/'), text: fs.readFileSync(full, 'utf8') }));
}

function sourceFiles(folder: string): string[] {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sourceFiles(full);
    return /\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [full] : [];
  });
}
