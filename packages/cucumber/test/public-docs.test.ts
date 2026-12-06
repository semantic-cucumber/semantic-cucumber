import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../src/i18n';
import { CLI_COMMANDS } from '../src/entry-points/cli/dispatch/cli-commands';
import { commandHelpText, generalHelpText, shownCommands } from '../src/entry-points/cli/help/help-text';
import { escapeRegExp } from '../src/support/escape-regexp';

const packageRoot = path.resolve(__dirname, '..');
const repository = path.resolve(packageRoot, '../..');

const PUBLISHED_ENTRIES: Record<string, string> = {
  '@semantic-cucumber/cucumber': 'packages/cucumber/src/index.ts',
  '@semantic-cucumber/system': 'packages/system/src/index.ts',
  '@semantic-cucumber/playwright': 'packages/playwright/src/index.ts',
  '@semantic-cucumber/otel': 'packages/otel/src/index.ts',
};

const INTERNAL_TERMS = /ia-guide|decisions\.md|docs\/evolutions|\/Users\//i;

interface DocumentedImport {
  readonly document: string;
  readonly name: string;
  readonly from: string;
}

function publicDocuments(): string[] {
  const docs = path.join(packageRoot, 'docs');
  return [
    path.join(packageRoot, 'README.md'),
    ...fs.readdirSync(docs).filter((file) => file.endsWith('.md')).map((file) => path.join(docs, file)),
  ];
}

function typeScriptBlocks(markdown: string): string[] {
  return [...markdown.matchAll(/```ts\n([\s\S]*?)```/g)].map((match) => match[1] ?? '');
}

function documentedImports(document: string): DocumentedImport[] {
  const imports: DocumentedImport[] = [];
  for (const block of typeScriptBlocks(fs.readFileSync(document, 'utf8'))) {
    for (const match of block.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+'(@semantic-cucumber\/[a-z-]+)'/g)) {
      for (const specifier of (match[1] ?? '').split(',')) {
        const name = specifier.replace(/^\s*type\s+/, '').split(/\s+as\s+/)[0]?.trim();
        if (name) imports.push({ document: path.relative(packageRoot, document), name, from: match[2] ?? '' });
      }
    }
  }
  return imports;
}

function exportedNames(): Map<string, Set<string>> {
  const entries = Object.fromEntries(
    Object.entries(PUBLISHED_ENTRIES).map(([name, entry]) => [name, path.join(repository, entry)]),
  );
  const program = ts.createProgram(Object.values(entries), {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    skipLibCheck: true,
    noEmit: true,
  });
  const checker = program.getTypeChecker();
  const names = new Map<string, Set<string>>();
  for (const [name, entry] of Object.entries(entries)) {
    const source = program.getSourceFile(entry);
    const module = source && checker.getSymbolAtLocation(source);
    names.set(name, new Set(module ? checker.getExportsOfModule(module).map((symbol) => symbol.getName()) : []));
  }
  return names;
}

const ARTICLE = String.raw`(?:the|a|an) `;
const ACTOR_WORDS = String.raw`[A-Za-z][\w-]*(?: [a-z][\w-]*)*?`;

/** The steps the documentation writes in Gherkin, from its `gherkin` blocks. */
function gherkinSteps(markdown: string): string[] {
  return [...markdown.matchAll(/```gherkin\n([\s\S]*?)```/g)].flatMap((match) =>
    (match[1] ?? '').split('\n').flatMap((line) => {
      const step = /^\s*(?:Given|When|Then|And|But) (.+)$/.exec(line);
      return step?.[1] === undefined ? [] : [step[1].trim()];
    }),
  );
}

/** The actor types the examples declare in `initSemantics`, plus `{actor}`. */
function documentedActorTypes(blocks: readonly string[]): Set<string> {
  const types = new Set(['actor']);
  for (const block of blocks) {
    for (const actors of block.matchAll(/actors:\s*\{([^}]*)\}/g)) {
      for (const key of (actors[1] ?? '').matchAll(/(\w+)\s*:/g)) types.add(key[1] ?? '');
    }
  }
  return types;
}

/** The phrases the examples declare: the first argument of `Given.X(…)`, `When.X(…)`, `Then.X(…)`. */
function documentedPhrases(blocks: readonly string[]): string[] {
  return blocks.flatMap((block) =>
    [...block.matchAll(/(?:Given|When|Then)\.\w+\(\s*(['"`])((?:(?!\1).)+)\1/g)].map((match) => match[2] ?? ''),
  );
}

/**
 * A phrase as a regular expression. An actor placeholder holds one designation; `withArticle` lets it
 * also swallow a leading article — what the library never does, and a reader must not be told it does.
 */
function phraseExpression(phrase: string, actorTypes: ReadonlySet<string>, withArticle: boolean): RegExp {
  const parts = [...phrase.matchAll(/\{(\w+)(?::([^}]+))?\}|\(([^()]*)\)|([^{(]+)/g)].map((part) => {
    const [, name, type, optional, literal] = part;
    if (name !== undefined) {
      const kind = type ?? name;
      if (actorTypes.has(kind)) return withArticle ? `(?:${ARTICLE})?${ACTOR_WORDS}` : `(?!${ARTICLE})${ACTOR_WORDS}`;
      if (kind === 'int') return String.raw`-?\d+`;
      if (kind === 'float') return String.raw`-?[\d.]+`;
      if (kind === 'string') return '"[^"]*"';
      if (kind.startsWith('(')) return `(?:${kind.slice(1, -1)})`;
      return '.+?';
    }
    if (optional !== undefined) return `(?:${escapeRegExp(optional)})?`;
    return escapeRegExp(literal ?? '');
  });
  return new RegExp(`^${parts.join('')}$`);
}

describe('the published documentation', () => {
  const documents = publicDocuments();
  const imports = documents.flatMap(documentedImports);

  it('imports in its examples only what a published package exports', () => {
    const exports = exportedNames();
    const unknown = imports
      .filter(({ name, from }) => !exports.get(from)?.has(name))
      .map(({ document, name, from }) => `${document}: ${name} from ${from}`);

    expect(imports.length).toBeGreaterThan(0);
    expect(unknown).toEqual([]);
  });

  it('never imports the system package in a step file example', () => {
    const stepBlocks = documents
      .flatMap((document) => typeScriptBlocks(fs.readFileSync(document, 'utf8')))
      .filter((block) => /\b(Given|When|Then)\.[A-Z]\w*\(/.test(block) && !/initSemantics|Systems\./.test(block));

    expect(stepBlocks.filter((block) => block.includes("from '@semantic-cucumber/system'"))).toEqual([]);
  });

  it('names no internal project, path or design record', () => {
    const leaks = documents.filter((document) => {
      const text = fs.readFileSync(document, 'utf8');
      return INTERNAL_TERMS.test(text);
    });

    expect(leaks.map((document) => path.relative(packageRoot, document))).toEqual([]);
  });
  it('never lets an actor placeholder cover the article a step writes', () => {
    const blocks = documents.flatMap((document) => typeScriptBlocks(fs.readFileSync(document, 'utf8')));
    const actorTypes = documentedActorTypes(blocks);
    const phrases = documentedPhrases(blocks);
    const matches = (step: string, withArticle: boolean) =>
      phrases.some((phrase) => phraseExpression(phrase, actorTypes, withArticle).test(step));
    const steps = documents.flatMap((document) => gherkinSteps(fs.readFileSync(document, 'utf8')));

    expect(steps.length).toBeGreaterThan(0);
    expect(steps.filter((step) => !matches(step, false) && matches(step, true))).toEqual([]);
  });

  it('never tells that an actor placeholder recognises "the" and its type', () => {
    const blocks = documents.flatMap((document) => typeScriptBlocks(fs.readFileSync(document, 'utf8')));
    const quotedDesignation = new RegExp(String.raw`["\`(]the (?:${[...documentedActorTypes(blocks)].join('|')})["\`)]`);
    const claims = documents.flatMap((document) =>
      fs
        .readFileSync(document, 'utf8')
        .split('\n')
        .filter((line) => quotedDesignation.test(line))
        .map((line) => `${path.relative(packageRoot, document)}: ${line.trim()}`),
    );

    expect(claims).toEqual([]);
  });
});

// `--stack all`, the `matrix` key and seven options shown by --help were missing
// from the reference. Every command and option of the help must have its line there.
describe('the reference documents what --help shows', () => {
  const translate = createTranslator(CATALOGS.en, 'en');
  const usage = [generalHelpText(CLI_COMMANDS, translate), ...shownCommands(CLI_COMMANDS).map((command) => commandHelpText(command.help, translate))].join('\n');
  const reference = fs.readFileSync(path.join(packageRoot, 'docs/reference.md'), 'utf8');
  const commandLine = reference.slice(reference.indexOf('## 15.'), reference.indexOf('## 16.'));

  it('lists every command of the help in the command table', () => {
    const commands = shownCommands(CLI_COMMANDS).map((command) => command.name);
    expect(commands.length).toBeGreaterThan(9);
    for (const command of commands) expect(commandLine, command).toContain(`\`${command}`);
  });

  it('documents every option of the help', () => {
    const options = [...usage.matchAll(/^ {2}(--[a-z-]+(?: all)?)/gm)].map((match) => match[1]!);
    for (const option of options) expect(commandLine, option).toContain(`\`${option}`);
  });
});
