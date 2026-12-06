import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { readCheckedCommandLine } from '../../../../src/entry-points/cli/command-line/command-line';
import { runServeCommand } from '../../../../src/entry-points/cli/report/serve-command';
import { SERVE_SPECIFICATION, ServeOptions } from '../../../../src/entry-points/cli/report/report-options';
import type { CommandContext } from '../../../../src/entry-points/cli/command-context';

describe('semantic-cucumber serve', () => {
  it('serves the file it names, never the value of an option', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'serve-'));
    fs.writeFileSync(path.join(root, 'page.html'), '<p>report</p>');
    const served: string[] = [];
    const options = new ServeOptions(readCheckedCommandLine(['--root', root, 'page.html'], SERVE_SPECIFICATION));
    const context = {
      console: { out: () => undefined, err: () => undefined },
      translate: createTranslator(CATALOGS.en, 'en'),
      browser: { serve: (page: () => string) => served.push(page()), open: () => undefined },
    } as unknown as CommandContext;

    expect(runServeCommand(options, context)).toBe(0);
    expect(served).toEqual(['<p>report</p>']);
    fs.rmSync(root, { recursive: true, force: true });
  });
});
