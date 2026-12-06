import { describe, expect, it } from 'vitest';
import { mentionedOldPaths, rewrittenPathLiterals } from './path-literals';

const moves = new Map([
  ['src/lsp/protocol.ts', 'src/lsp/protocol.ts'],
  ['src/cli/run-config.ts', 'src/configuration/project/run-config.ts'],
]);

describe('the source paths a build configuration names as text', () => {
  it('names the new place of a moved file', () => {
    expect(rewrittenPathLiterals("entry: { config: 'src/cli/run-config.ts', protocol: 'src/lsp/protocol.ts' }", moves)).toBe(
      "entry: { config: 'src/configuration/project/run-config.ts', protocol: 'src/lsp/protocol.ts' }",
    );
  });

  it('keeps a path written without its extension without one', () => {
    expect(rewrittenPathLiterals("path.join(root, 'src/cli/run-config')", moves)).toBe("path.join(root, 'src/configuration/project/run-config')");
  });

  it('leaves a path that does not name a moved file', () => {
    expect(rewrittenPathLiterals("'src/cli/run-configs.ts'", moves)).toBe("'src/cli/run-configs.ts'");
  });
});

describe('the old paths a text still mentions', () => {
  it('finds a moved file named from the package root, with or without its extension, once', () => {
    expect(mentionedOldPaths('see packages/cucumber/src/cli/run-config.ts, again src/cli/run-config', moves)).toEqual(['src/cli/run-config.ts']);
  });

  it('ignores a file that did not move, and a longer name that merely starts the same', () => {
    expect(mentionedOldPaths('src/lsp/protocol.ts, src/cli/run-configs', moves)).toEqual([]);
  });

  it('ignores the new path, which holds the old one without its root', () => {
    const intoSubfolder = new Map([['src/history/project-store.ts', 'src/workspace/history/project-store.ts']]);
    expect(mentionedOldPaths("from '../../src/workspace/history/project-store'", intoSubfolder)).toEqual([]);
  });

  it('ignores a folder that took the name of the file it holds', () => {
    const intoOwnFolder = new Map([['src/generate/templates.ts', 'src/generate/templates/templates.ts']]);
    expect(mentionedOldPaths("'src/generate/templates/templates.ts'", intoOwnFolder)).toEqual([]);
  });
});
