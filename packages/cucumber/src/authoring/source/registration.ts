import path from 'node:path';
import { requiresJsExtension } from './import-extension';
import { addImport, appendEntry, closingIndex, propertyOpening } from './source-edits';
import type { DatabaseStore } from '../planning/request';
import { rowTypeSource, STORE_SHAPES, tableParts } from '../templates/templates';

/** What `init.ts` must learn of a generated declaration: where it is listed, and what it imports. */
export interface Registration {
  readonly property: 'actors' | 'pages';
  /** `customer: Customer` in an object, `TasksPage` in an array. */
  readonly entry: string;
  readonly importName: string;
  /** The generated file, absolute. */
  readonly file: string;
  /** Where the name is imported from, when not from the generated file: `Actors.Anonymous` comes from the library. */
  readonly specifier?: string;
}

/**
 * Lists the declaration in `initSemantics({ … })` and imports it, or `undefined` when the call
 * does not have the expected shape: the caller then prints the lines rather than guess.
 */
export function registerInInit(initSource: string, initFile: string, registration: Registration): string | undefined {
  const call = /\binitSemantics\s*\(\s*\{/.exec(initSource);
  if (call === null) return undefined;
  const options = call.index + call[0].length - 1;

  const bracket = registration.property === 'pages' ? '[' : '{';
  const listing = propertyOpening(initSource, options, registration.property, bracket);
  let updated: string | undefined;
  if (listing === undefined) {
    const literal = bracket === '[' ? `[${registration.entry}]` : `{ ${registration.entry} }`;
    updated = appendEntry(initSource, options, `${registration.property}: ${literal}`);
  } else if (alreadyListed(initSource, listing, registration)) {
    updated = initSource;
  } else {
    updated = appendEntry(initSource, listing, registration.entry);
  }
  return updated === undefined ? undefined : addImport(updated, registration.importName, registration.specifier ?? specifierFrom(initFile, registration.file));
}

/** Whether `initSemantics({ … })` already lists the entry of this key: `customer` in `actors: { customer: Customer }`. */
export function isListed(initSource: string, property: Registration['property'], key: string): boolean {
  const call = /\binitSemantics\s*\(\s*\{/.exec(initSource);
  if (call === null) return false;
  const listing = propertyOpening(initSource, call.index + call[0].length - 1, property, property === 'pages' ? '[' : '{');
  return listing !== undefined && alreadyListed(initSource, listing, { property, entry: key, importName: key, file: '' });
}

function alreadyListed(source: string, opening: number, registration: Registration): boolean {
  const closing = closingIndex(source, opening) ?? opening;
  const body = source.slice(opening + 1, closing);
  const written = registration.entry.split(':')[0]?.trim() ?? registration.entry;
  // `'order manager'` and `"order manager"` are one key.
  const key = String.raw`['"]?${escape(written.replace(/^['"]|['"]$/g, ''))}['"]?`;
  return new RegExp(String.raw`(^|[\s,{\[])${key}\s*[:,\]}]|(^|[\s,{\[])${key}\s*$`).test(body);
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** How a file imports another of the project: relative, with `.js` where the project needs it or the file already writes it: `./actors/customer.actor`. */
export function specifierFrom(fromFile: string, toFile: string, fromSource = ''): string {
  const relative = path.relative(path.dirname(fromFile), toFile).replace(/\\/g, '/').replace(/\.ts$/, '');
  const specifier = relative.startsWith('.') ? relative : `./${relative}`;
  return /from\s+['"]\.[^'"]*\.js['"]/.test(fromSource) || requiresJsExtension(fromFile) ? `${specifier}.js` : specifier;
}

/**
 * Adds a table (or a collection, by what the view declares) to an existing database view, its row
 * type before the class and its factory imported — or `undefined` when the declaration is not found.
 */
export function addTableToView(viewSource: string, table: string, key?: string): string | undefined {
  const entries = /\b(tables|collections)\s*:\s*\{/.exec(viewSource);
  if (entries === null) return undefined;
  const store: DatabaseStore = entries[1] === 'collections' ? 'mongo' : 'sql';
  const parts = tableParts(table, store, key);
  const opening = entries.index + entries[0].length - 1;

  const closing = closingIndex(viewSource, opening) ?? opening;
  if (new RegExp(String.raw`\b${parts.key}\s*:`).test(viewSource.slice(opening, closing))) return viewSource;

  const withTable = appendEntry(viewSource, opening, parts.declaration);
  if (withTable === undefined) return undefined;

  const firstClass = /^(export\s+)?(abstract\s+)?class\s/m.exec(withTable);
  if (firstClass === null) return undefined;
  const typed = `${withTable.slice(0, firstClass.index)}${rowTypeSource(parts)}\n\n${withTable.slice(firstClass.index)}`;
  return withFactoryImported(typed, STORE_SHAPES[store].factory);
}

/** `import { Systems } from '@semantic-cucumber/system'` gains the factory a new entry calls. */
function withFactoryImported(source: string, factory: string): string {
  const library = /import\s*\{([^}]*)\}\s*from\s*'@semantic-cucumber\/system';/.exec(source);
  if (library === null) return source;
  const names = (library[1] ?? '').split(',').map((name) => name.trim()).filter((name) => name !== '');
  if (names.includes(factory)) return source;
  const imported = `import { ${[...names, factory].join(', ')} } from '@semantic-cucumber/system';`;
  return `${source.slice(0, library.index)}${imported}${source.slice(library.index + library[0].length)}`;
}
