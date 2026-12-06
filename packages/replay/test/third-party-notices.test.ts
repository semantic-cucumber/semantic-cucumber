import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const packagesFolder = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function packagesEmbeddingRrweb(): string[] {
  return fs
    .readdirSync(packagesFolder)
    .filter((name) => {
      const buildConfig = path.join(packagesFolder, name, 'tsup.config.ts');
      return fs.existsSync(buildConfig) && fs.readFileSync(buildConfig, 'utf8').includes('rrwebBundleEsbuildPlugin');
    });
}

describe('third-party notices', () => {
  it('finds the packages that embed rrweb', () => {
    expect(packagesEmbeddingRrweb().sort()).toEqual(['cucumber', 'playwright', 'replay']);
  });

  it.each(packagesEmbeddingRrweb())('publishes the rrweb license with %s', (name) => {
    const packageFolder = path.join(packagesFolder, name);
    const manifest = JSON.parse(fs.readFileSync(path.join(packageFolder, 'package.json'), 'utf8')) as { files: string[] };

    expect(manifest.files).toContain('THIRD-PARTY-NOTICES');
    expect(fs.readFileSync(path.join(packageFolder, 'THIRD-PARTY-NOTICES'), 'utf8')).toContain(
      'Copyright (c) 2018 Contributors (https://github.com/rrweb-io/rrweb/graphs/contributors)',
    );
  });
});
