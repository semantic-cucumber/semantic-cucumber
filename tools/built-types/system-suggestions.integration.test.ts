import path from 'node:path';
import ts from 'typescript';
import { beforeAll, describe, expect, it } from 'vitest';

const SUITE = path.join(import.meta.dirname, 'suite-of-systems.ts');

/** What every journal offers: what a check of the library's verbs is given, and what it reads of it. */
const JOURNAL: readonly string[] = ['form', 'mark', 'name', 'semanticFamily', 'since'];

const ANSWERS: readonly string[] = ['failsWith', 'merges', 'succeedsWith', 'succeedsWithFile', 'unavailable', 'unknownResource'];

const HEAD = `
import { Operation, pushMessage, Systems, topic } from '@semantic-cucumber/system';
const inventory = Systems.ExternalApi.create({
  name: 'inventory',
  operations: {
    reserve: Operation.command({ description: 'Reserve', match: { method: 'POST', path: '/reservations/:sku' } }),
    stock: Operation.query({ description: 'Stock', match: { method: 'GET', path: '/stock/:sku' } }),
  },
});
const events = Systems.MessageBus.create({ name: 'events', topics: { shipped: topic('shipped') } });
const live = Systems.PushChannel.create({ name: 'live', messages: { shipped: pushMessage('shipped') } });
`;

const OFFERED = [
  { place: 'a command', expression: 'inventory.reserve', members: [...JOURNAL, ...ANSWERS, 'all', 'requests', 'whenBody', 'whenParams'] },
  { place: 'a query', expression: 'inventory.stock', members: [...JOURNAL, ...ANSWERS, 'after', 'all', 'whenBody', 'whenParams'] },
  { place: 'the answer for some params of a command', expression: "inventory.reserve.whenParams({ sku: 'a' })", members: ANSWERS },
  { place: 'the answer for some params of a query', expression: "inventory.stock.whenParams({ sku: 'a' })", members: ANSWERS },
  { place: 'the answer for a body', expression: 'inventory.reserve.whenBody.equals({})', members: ANSWERS },
  { place: 'a bus view', expression: 'events', members: ['bus', 'family', 'name', 'topics'] },
  { place: 'a push view', expression: 'live', members: ['family', 'messages', 'name'] },
] as const;

function membersAfterEachDot(): readonly (readonly string[])[] {
  const source = HEAD + OFFERED.map(({ expression }, index) => `${expression}./*${index}*/name;`).join('\n');
  const options: ts.CompilerOptions = {
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    types: ['node'],
  };
  const read = (file: string): string | undefined => (file === SUITE ? source : ts.sys.readFile(file));
  const service = ts.createLanguageService({
    getScriptFileNames: () => [SUITE],
    getScriptVersion: () => '1',
    getScriptSnapshot: (file) => {
      const content = read(file);
      return content === undefined ? undefined : ts.ScriptSnapshot.fromString(content);
    },
    getCurrentDirectory: () => import.meta.dirname,
    getCompilationSettings: () => options,
    getDefaultLibFileName: ts.getDefaultLibFilePath,
    fileExists: (file) => file === SUITE || ts.sys.fileExists(file),
    readFile: read,
    readDirectory: ts.sys.readDirectory,
    directoryExists: ts.sys.directoryExists,
    getDirectories: ts.sys.getDirectories,
    realpath: ts.sys.realpath,
  });
  return OFFERED.map((_offered, index) => {
    const dot = source.indexOf(`/*${index}*/`);
    return service.getCompletionsAtPosition(SUITE, dot, {})?.entries.filter(({ kind }) => kind !== 'warning' && kind !== 'keyword').map(({ name }) => name) ?? [];
  });
}

describe('what an editor suggests on a system of a project', () => {
  let offered: readonly (readonly string[])[];

  beforeAll(() => {
    offered = membersAfterEachDot();
  }, 60_000);

  it.each(OFFERED.map(({ place, members }, index) => [place, members, index] as const))('offers nothing the library keeps to itself: %s', (_place, members, index) => {
    expect([...offered[index]!].sort()).toEqual([...members].sort());
  });
});
