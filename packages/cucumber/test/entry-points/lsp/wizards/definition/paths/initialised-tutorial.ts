import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOGS, createTranslator } from '../../../../../../src/i18n';
import { readCheckedCommandLine } from '../../../../../../src/entry-points/cli/command-line/command-line';
import { MIGRATE_EXPRESSIONS_SPECIFICATION, migrateExpressions, MigrateExpressionsOptions } from '../../../../../../src/entry-points/cli/commands/migrate-expressions';
import { runInit } from '../../../../../../src/entry-points/cli/generate/start';
import { ScratchProject } from '../../../../../cli-scenarios/scratch-project';

const START = fileURLToPath(new URL('../../../../../../../../apps/demo-shop/tutorials/migrate-first-scenario/start', import.meta.url));
const translate = createTranslator(CATALOGS.en, 'en');

let built: Promise<ScratchProject> | undefined;
let folder: string | undefined;

/**
 * The tutorial's suite as `init` and `migrate-expressions` leave it, the commands the documentation runs before
 * migrating, built once per process. Built rather than kept: a copy kept by hand drifts from what the commands write,
 * and a clone of the repository would not have it.
 */
export function initialisedTutorial(): Promise<ScratchProject> {
  built ??= build();
  return built;
}

/** The folder of the tutorial once built; reading it before is a mistake of the test, said as such. */
export function initialisedTutorialFolder(): string {
  if (folder === undefined) throw new Error('The initialised tutorial is built by `await initialisedTutorial()`, before its folder is read.');
  return folder;
}

export async function forgetInitialisedTutorial(): Promise<void> {
  const project = await built;
  project?.remove();
  built = undefined;
  folder = undefined;
}

async function build(): Promise<ScratchProject> {
  const project = ScratchProject.create('initialised-tutorial', filesUnder(START));
  const said: string[] = [];
  const console = { out: (line: string) => said.push(line), err: (line: string) => said.push(line) };
  // Without a prompter, init takes what it proposes, as `init < /dev/null` does in the tutorial's script.
  const initialised = await runInit(['--name', 'Orders'], console, { translate, cwd: project.root });
  const options = new MigrateExpressionsOptions(readCheckedCommandLine(['--root', project.root, '--yes'], MIGRATE_EXPRESSIONS_SPECIFICATION));
  const migrated = initialised === 0 ? await migrateExpressions(options, console, translate, undefined) : initialised;
  if (migrated !== 0) throw new Error(`The tutorial could not be initialised in ${project.root}:\n${said.join('\n')}`);
  folder = project.root;
  return project;
}

function filesUnder(root: string): Record<string, string> {
  const files = fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile() && !entry.parentPath.includes(`${path.sep}node_modules`));
  return Object.fromEntries(files.map((entry) => {
    const full = path.join(entry.parentPath, entry.name);
    return [path.relative(root, full), fs.readFileSync(full, 'utf8')];
  }));
}
