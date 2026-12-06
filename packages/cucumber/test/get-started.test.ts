import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../src/i18n';
import { runGenerate } from '../src/entry-points/cli/generate/command';

// The README's get started is copied code: each block is checked against the bench that followed it to green
// (apps/demo-shop/get-started), or against what `generate` writes.
const README = path.resolve(__dirname, '../README.md');
const BENCH = path.resolve(__dirname, '../../../apps/demo-shop/get-started');
const CHECKED_LANGUAGES = new Set(['ts', 'gherkin', 'json']);
const GENERATE = 'npx semantic-cucumber generate ';

interface PageBlock {
  readonly language: string;
  readonly code: string;
  readonly marker: { readonly file: string; readonly generated: boolean } | undefined;
  /** The `generate` commands the page has the reader run before this block. */
  readonly generateCommandsBefore: readonly string[];
}

function getStartedSection(): string {
  const readme = fs.readFileSync(README, 'utf8');
  const start = readme.indexOf('## Get started');
  return readme.slice(start, readme.indexOf('\n## ', start + 1));
}

function pageBlocks(section: string): PageBlock[] {
  const blocks: PageBlock[] = [];
  const commands: string[] = [];
  for (const match of section.matchAll(/(?:<!-- get-started: (generated )?(\S+) -->\n)?```(\w*)\n([\s\S]*?)```/g)) {
    const [, generated, file, language = '', code = ''] = match;
    if (language === 'bash') {
      commands.push(...code.split('\n').filter((line) => line.startsWith(GENERATE)));
      continue;
    }
    blocks.push({
      language,
      code: code.trimEnd(),
      marker: file === undefined ? undefined : { file, generated: generated !== undefined },
      generateCommandsBefore: [...commands],
    });
  }
  return blocks;
}

/** The arguments of a command line as a shell splits them: a quoted value is one, its quotes removed. */
function shellWords(line: string): string[] {
  return [...line.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((match) => match[1] ?? match[2] ?? match[3] ?? '');
}

async function generatedProject(commands: readonly string[]): Promise<string> {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'get-started-'));
  const translate = createTranslator(CATALOGS.en, 'en');
  const silent = { out: () => undefined, err: (line: string) => { throw new Error(line); } };
  for (const command of commands) {
    expect(await runGenerate(shellWords(command.slice(GENERATE.length)), silent, { translate, cwd: root })).toBe(0);
  }
  return root;
}

const blocks = pageBlocks(getStartedSection());
const benchBlocks = blocks.filter((block) => block.marker !== undefined && !block.marker.generated);
const generatedBlocks = blocks.filter((block) => block.marker?.generated === true);

describe('the get started of the README', () => {
  it('names, for every block of code, the file it comes from', () => {
    const unmarked = blocks.filter((block) => CHECKED_LANGUAGES.has(block.language) && block.marker === undefined);

    expect(unmarked.map((block) => block.code.split('\n')[0])).toEqual([]);
    expect(benchBlocks.length).toBeGreaterThan(0);
    expect(generatedBlocks.length).toBeGreaterThan(0);
  });

  it.each(benchBlocks.map((block, index) => [index, block.marker?.file, block] as const))(
    'shows block %i of %s as the bench that passed has it',
    (_index, file, block) => {
      expect(fs.readFileSync(path.join(BENCH, file ?? ''), 'utf8')).toContain(block.code);
    },
  );

  it.each(generatedBlocks.map((block) => [block.marker?.file, block] as const))(
    'shows %s as the generate commands before it write it',
    async (file, block) => {
      const root = await generatedProject(block.generateCommandsBefore);

      expect(fs.readFileSync(path.join(root, file ?? ''), 'utf8').trimEnd()).toBe(block.code);
    },
  );
});
