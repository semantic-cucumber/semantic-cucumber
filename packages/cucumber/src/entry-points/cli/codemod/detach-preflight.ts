import fs from 'node:fs';
import path from 'node:path';
import { CUCUMBER_MODULE, SEMANTIC_CUCUMBER_MODULE } from '../../../support/module-specifier';
import { findSourceFiles } from './source-files';
import { escapeRegExp } from '../../../support/escape-regexp';
import { lineAt } from '../../../analysis/sources/source-text';

/** Why a construction has no plain Cucumber form. */
export type UnportableKind = 'operation' | 'notInCucumber' | 'libraryPackage' | 'wholeModule';

export interface Unportable {
  readonly file: string;
  readonly line: number;
  readonly construct: string;
  readonly kind: UnportableKind;
}

/** The names `@cucumber/cucumber` exports, values and types alike. */
export type CucumberSurface = ReadonlySet<string>;

const KEYWORDS = new Set(['Given', 'When', 'Then']);
const IDENTIFIER = String.raw`[A-Za-z_$][\w$]*`;
const SEMANTIC_SPECIFIER = `(?:'${escapeRegExp(SEMANTIC_CUCUMBER_MODULE)}'|"${escapeRegExp(SEMANTIC_CUCUMBER_MODULE)}")`;

/**
 * Everything that stops `detach` from being the exact inverse of `attach`: `attach` only renames the
 * module, so a file may go back only if what it takes from the library is Cucumber's.
 */
export function unportableConstructs(root: string, surface: CucumberSurface): Unportable[] {
  return findSourceFiles(root).flatMap((file) =>
    unportableInSource(fs.readFileSync(file, 'utf8'), surface).map((found) => ({
      file: path.relative(root, file),
      ...found,
    })),
  );
}

export function unportableInSource(source: string, surface: CucumberSurface): Omit<Unportable, 'file'>[] {
  const found: Omit<Unportable, 'file'>[] = [];
  const at = (index: number, construct: string, kind: UnportableKind) =>
    found.push({ line: lineAt(source, index), construct, kind });

  const keywordNames = new Set<string>();
  for (const { index, specifiers } of namedImports(source)) {
    for (const { imported, local } of specifiers) {
      if (!surface.has(imported)) at(index, imported, 'notInCucumber');
      else if (KEYWORDS.has(imported)) keywordNames.add(local);
    }
  }
  for (const match of source.matchAll(wholeModuleImport())) at(match.index, match[0].replace(/\s+/g, ' '), 'wholeModule');
  for (const match of source.matchAll(otherLibraryPackage())) at(match.index, match[3] ?? '', 'libraryPackage');
  for (const keyword of keywordNames) {
    for (const match of source.matchAll(new RegExp(`(?<![\\w$.])${escapeRegExp(keyword)}\\s*\\.\\s*(${IDENTIFIER})`, 'g'))) {
      at(match.index, `${keyword}.${match[1]}`, 'operation');
    }
  }
  return found.sort((first, second) => first.line - second.line);
}

/**
 * Read from the project's own `@cucumber/cucumber` type declaration, not from a list of ours: what
 * `detach` may leave in place is what the installed Cucumber offers. Undefined when it is not installed.
 */
export function cucumberSurfaceOf(root: string): CucumberSurface | undefined {
  const packageDirectory = installedPackage(root, CUCUMBER_MODULE);
  if (packageDirectory === undefined) return undefined;
  const manifest = JSON.parse(fs.readFileSync(path.join(packageDirectory, 'package.json'), 'utf8')) as {
    types?: string;
    typings?: string;
    exports?: { '.'?: { types?: string } };
  };
  const declaration = manifest.exports?.['.']?.types ?? manifest.types ?? manifest.typings;
  if (declaration === undefined) return undefined;
  return exportedNames(fs.readFileSync(path.join(packageDirectory, declaration), 'utf8'));
}

export function exportedNames(declaration: string): Set<string> {
  const names = new Set<string>();
  for (const match of declaration.matchAll(new RegExp(String.raw`export\s+(?:declare\s+)?(?:const|let|var|function|class|type|interface|enum|namespace)\s+(${IDENTIFIER})`, 'g'))) {
    names.add(match[1] ?? '');
  }
  for (const match of declaration.matchAll(/export\s+(?:type\s+)?\{([^}]*)\}/g)) {
    for (const { local } of specifiersOf(match[1] ?? '')) names.add(local);
  }
  return names;
}

interface Specifier {
  readonly imported: string;
  readonly local: string;
}

function namedImports(source: string): { index: number; specifiers: Specifier[] }[] {
  const forms = [
    new RegExp(String.raw`import\s+(?:type\s+)?(?:${IDENTIFIER}\s*,\s*)?\{([^}]*)\}\s*from\s*${SEMANTIC_SPECIFIER}`, 'g'),
    new RegExp(String.raw`export\s+(?:type\s+)?\{([^}]*)\}\s*from\s*${SEMANTIC_SPECIFIER}`, 'g'),
    new RegExp(String.raw`(?:const|let|var)\s*\{([^}]*)\}\s*=\s*require\s*\(\s*${SEMANTIC_SPECIFIER}\s*\)`, 'g'),
  ];
  return forms.flatMap((form) =>
    [...source.matchAll(form)].map((match) => ({
      index: match.index,
      specifiers: specifiersOf((match[1] ?? '').replace(/(\w)\s*:\s*/g, '$1 as ')),
    })),
  );
}

function specifiersOf(list: string): Specifier[] {
  return list
    .split(',')
    .map((specifier) => specifier.replace(/^\s*type\s+/, '').trim())
    .filter((specifier) => specifier !== '')
    .map((specifier) => {
      const [imported = '', local = imported] = specifier.split(/\s+as\s+/).map((part) => part.trim());
      return { imported: imported === 'default' ? local : imported, local };
    });
}

function wholeModuleImport(): RegExp {
  return new RegExp(
    [
      String.raw`import\s+(?:type\s+)?\*\s*as\s+${IDENTIFIER}\s+from\s*${SEMANTIC_SPECIFIER}`,
      String.raw`import\s+(?:type\s+)?(?!type\b)${IDENTIFIER}\s*(?:,\s*\{[^}]*\}\s*)?from\s*${SEMANTIC_SPECIFIER}`,
      String.raw`export\s+\*\s*(?:as\s+${IDENTIFIER}\s+)?from\s*${SEMANTIC_SPECIFIER}`,
      String.raw`(?:const|let|var)\s+${IDENTIFIER}\s*=\s*require\s*\(\s*${SEMANTIC_SPECIFIER}\s*\)`,
    ].join('|'),
    'g',
  );
}

function otherLibraryPackage(): RegExp {
  const positions = String.raw`from\s*|import\s+|import\s*\(\s*|require\s*\(\s*`;
  return new RegExp(String.raw`\b(${positions})(['"])((?!${escapeRegExp(SEMANTIC_CUCUMBER_MODULE)}\2)@semantic-cucumber\/[^'"]+)\2`, 'g');
}

function installedPackage(root: string, name: string): string | undefined {
  for (let directory = path.resolve(root); ; directory = path.dirname(directory)) {
    const candidate = path.join(directory, 'node_modules', name);
    if (fs.existsSync(path.join(candidate, 'package.json'))) return candidate;
    if (path.dirname(directory) === directory) return undefined;
  }
}

