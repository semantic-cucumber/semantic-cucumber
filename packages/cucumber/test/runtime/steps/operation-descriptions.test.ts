import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const CHAINS = path.resolve(__dirname, '../../../src/runtime/steps/semantic-operations/phrase-chains.ts');
const PROBE = path.resolve(__dirname, 'operation-descriptions.probe.ts');
const SOURCE = [
  `import type { WithKeywordOperations } from ${JSON.stringify(CHAINS.replace(/\.ts$/, ''))};`,
  "declare const Given: WithKeywordOperations<() => void, 'Given'>;",
  "declare const When: WithKeywordOperations<() => void, 'When'>;",
  "declare const Then: WithKeywordOperations<() => void, 'Then'>;",
].join('\n');

/** What the editor shows when the author hovers an operation: its description, read as the editor reads it. */
function descriptionOf(access: string): string {
  const text = `${SOURCE}\n${access};\n`;
  const host: ts.LanguageServiceHost = {
    getCompilationSettings: () => ({ strict: true, noEmit: true, skipLibCheck: true, moduleResolution: ts.ModuleResolutionKind.Bundler, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }),
    getScriptFileNames: () => [PROBE],
    getScriptVersion: () => '1',
    getScriptSnapshot: (file) => (file === PROBE ? ts.ScriptSnapshot.fromString(text) : ts.sys.fileExists(file) ? ts.ScriptSnapshot.fromString(ts.sys.readFile(file)!) : undefined),
    getCurrentDirectory: () => path.dirname(PROBE),
    getDefaultLibFileName: ts.getDefaultLibFilePath,
    fileExists: (file) => file === PROBE || ts.sys.fileExists(file),
    readFile: (file) => (file === PROBE ? text : ts.sys.readFile(file)),
    readDirectory: ts.sys.readDirectory,
    directoryExists: ts.sys.directoryExists,
    getDirectories: ts.sys.getDirectories,
  };
  const info = ts.createLanguageService(host).getQuickInfoAtPosition(PROBE, text.lastIndexOf(access) + access.length - 1);
  return ts.displayPartsToString(info?.documentation);
}

describe('the description of an operation under its keyword', () => {
  it('reaches the author for an operation written under its own name', { timeout: 60_000 }, () => {
    expect(descriptionOf('Given.ActorHasRoles')).not.toBe('');
    expect(descriptionOf('When.ActorPerforms')).not.toBe('');
    expect(descriptionOf('Then.Fact')).toContain('checks what the phrase says');
  });

  it('reaches the author for an operation written under another name than its own', { timeout: 60_000 }, () => {
    expect(descriptionOf('Given.Actor')).toContain("Creates the scenario's actor");
    expect(descriptionOf('Given.ActorHasProperty')).toContain('Sets a fact carried by the phrase');
    expect(descriptionOf('Given.Fact')).toContain('Sets a fact, alone in its head');
  });
});
