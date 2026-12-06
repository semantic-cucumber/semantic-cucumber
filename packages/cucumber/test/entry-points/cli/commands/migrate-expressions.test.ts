import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { MIGRATE_EXPRESSIONS_SPECIFICATION, migrateExpressions, MigrateExpressionsOptions } from '../../../../src/entry-points/cli/commands/migrate-expressions';
import { MenusUnavailableError } from '../../../../src/entry-points/cli/generate/questions';
import { projectWith, scriptedPrompter } from '../generate/fixtures';
import { CommandLine, readCommandLine } from '../../../../src/entry-points/cli/command-line/command-line';

const translate = createTranslator(CATALOGS.en, 'en');
const STEPS = "Given(/^Accounts search reports (\\d+) orders$/, (totalCount: string) => {});\n";

function run(root: string, options: { dryRun?: boolean; yes?: boolean }, answers?: boolean[]) {
  const out: string[] = [];
  const err: string[] = [];
  const prompter = answers === undefined ? undefined : scriptedPrompter(answers);
  const done = migrateExpressions(
    { root, dryRun: options.dryRun ?? false, yes: options.yes ?? false },
    { out: (line) => out.push(line), err: (line) => err.push(line) },
    translate,
    prompter === undefined ? undefined : async () => prompter,
  );
  return { done, out, err, read: () => fs.readFileSync(path.join(root, 'steps/a.steps.ts'), 'utf8') };
}

describe('semantic-cucumber migrate-expressions', () => {
  // Cucumber already passed a number for (\d+), the regexp of its int type: an {int} changes nothing for the callback.
  it('shows the plan, without warning of a change of type an {int} does not make', async () => {
    const { done, out } = run(projectWith({ 'steps/a.steps.ts': STEPS }), { dryRun: true });
    await done;
    expect(out.join('\n')).toContain('→  Accounts search reports {int} orders\n');
    expect(out.join('\n')).not.toContain('⚠');
  });

  it('writes after a single confirmation in a terminal', async () => {
    const { done, read } = run(projectWith({ 'steps/a.steps.ts': STEPS }), {}, [true]);
    await done;
    expect(read()).toContain("Given('Accounts search reports {int} orders'");
  });

  it('writes nothing when the person declines', async () => {
    const { done, read, out } = run(projectWith({ 'steps/a.steps.ts': STEPS }), {}, [false]);
    await done;
    expect(read()).toBe(STEPS);
    expect(out.join('\n')).toContain('Nothing written.');
  });

  // A script or an agent never rewrites code by accident.
  // Writing nothing when asked to write is a failure a script must see.
  it('outside a terminal, writes only with --yes, and fails without it', async () => {
    const root = projectWith({ 'steps/a.steps.ts': STEPS });
    const without = run(root, {});
    expect(await without.done).toBe(1);
    expect(without.read()).toBe(STEPS);
    expect(without.err.join('\n')).toContain('add --yes');

    const withYes = run(root, { yes: true });
    await withYes.done;
    expect(withYes.read()).toContain('{int}');
  });

  it('says why its question cannot be asked when the menus cannot open, and writes nothing', async () => {
    const root = projectWith({ 'steps/a.steps.ts': STEPS, 'package.json': JSON.stringify({ name: 'shop' }) });
    const err: string[] = [];

    const code = await migrateExpressions(
      { root, dryRun: false, yes: false },
      { out: () => undefined, err: (line) => err.push(line) },
      translate,
      () => Promise.reject(new MenusUnavailableError()),
    );

    expect(code).toBe(1);
    expect(err.join('\n')).toContain('@semantic-cucumber/cucumber is not installed in this project');
    expect(fs.readFileSync(path.join(root, 'steps/a.steps.ts'), 'utf8')).toBe(STEPS);
  });
});

describe('the options of migrate-expressions', () => {
  it('give the root, and whether to write without asking', () => {
    const line = readCommandLine(['--yes'], MIGRATE_EXPRESSIONS_SPECIFICATION);

    expect(line instanceof CommandLine ? new MigrateExpressionsOptions(line) : line).toEqual({ root: process.cwd(), dryRun: false, yes: true });
  });
});
