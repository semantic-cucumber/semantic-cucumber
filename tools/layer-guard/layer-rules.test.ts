import { describe, expect, it } from 'vitest';
import { crowdedFolders, layerViolations, looseRootFiles, type Layer } from './layer-rules';

const layers: Layer[] = [
  { name: 'support', folders: ['support'], mayImport: [] },
  { name: 'runtime', folders: ['runtime'], mayImport: ['support'] },
  { name: 'entry points', folders: ['cli', 'index.ts'], mayImport: ['runtime', 'support'] },
];

describe('the imports a layer may not make', () => {
  it('accepts an import from a layer below and one inside the same layer', () => {
    const imports = [
      { from: 'runtime/steps/phrase-step.ts', to: 'support/posix-path.ts' },
      { from: 'runtime/steps/phrase-step.ts', to: 'runtime/actors/actor.ts' },
    ];
    expect(layerViolations(imports, layers)).toEqual([]);
  });

  it('names an import from a layer above, with both layers', () => {
    expect(layerViolations([{ from: 'runtime/observation/log.ts', to: 'cli/main.ts' }], layers)).toEqual([
      'runtime/observation/log.ts → cli/main.ts (runtime may not import entry points)',
    ]);
  });

  it('treats a file named by a layer as that layer', () => {
    expect(layerViolations([{ from: 'index.ts', to: 'runtime/steps/enriched.ts' }], layers)).toEqual([]);
  });

  it('names a file that belongs to no layer', () => {
    expect(layerViolations([{ from: 'semantic/phrase.ts', to: 'support/posix-path.ts' }], layers)).toEqual(['semantic/phrase.ts: in no layer']);
  });

  it('names a file in no layer once, however many imports it makes', () => {
    const imports = [
      { from: 'semantic/phrase.ts', to: 'support/a.ts' },
      { from: 'semantic/phrase.ts', to: 'support/b.ts' },
    ];
    expect(layerViolations(imports, layers)).toEqual(['semantic/phrase.ts: in no layer']);
  });
});

describe('the files left at the root of the sources', () => {
  it('names every file there but the public surface', () => {
    expect(looseRootFiles(['index.ts', 'usage-log.ts', 'runtime/steps/enriched.ts'])).toEqual(['usage-log.ts']);
  });
});

describe('the folders holding too many files side by side', () => {
  it('names a folder above the limit with its count, the files of its subfolders apart', () => {
    const files = ['lsp/a.ts', 'lsp/b.ts', 'lsp/c.ts', 'lsp/views/d.ts', 'lsp/views/e.ts'];
    expect(crowdedFolders(files, 2)).toEqual(['lsp: 3 files side by side (at most 2)']);
  });
});
