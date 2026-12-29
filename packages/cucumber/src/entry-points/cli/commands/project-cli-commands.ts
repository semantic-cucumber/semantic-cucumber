import path from 'node:path';
import { onlyForm, type CliCommand, type CommandHelp } from '../dispatch/cli-command';
import { ANALYSED_PROJECT, DRY_RUN, REPORTS_READ, ROOT_OF_PROJECT, ROOT_OF_TESTS } from '../help/shared-options';
import { collectDependencies, historyDependencies } from '../hub-dependencies';
import { environmentCommandDependencies } from '../environment/kept-environment';
import { interactivePrompter } from '../generate/questions';
import { runCollect } from './collect-command';
import { ENV_SPECIFICATION, runEnvironmentCommand } from './env-command';
import { runHistory } from './history-command';
import { BACKFILL_SPECIFICATION, COLLECT_SPECIFICATION, HistoryOptions, PUBLISH_SPECIFICATION } from './history-options';
import { MIGRATE_EXPRESSIONS_SPECIFICATION, migrateExpressions, MigrateExpressionsOptions } from './migrate-expressions';
import { runTypes, TYPES_SPECIFICATION, TypesOptions } from './types-command';

const HISTORY_HELP: CommandHelp = {
  group: 'read',
  summary: 'cli.help.history.summary',
  usage: 'cli.help.history.usage',
  description: 'cli.help.history.description',
  sections: [
    { title: 'cli.help.section.backfill', options: [{ synopsis: '--since <days>', role: 'cli.help.history.since' }, ...ANALYSED_PROJECT] },
    { title: 'cli.help.section.publish', options: [{ synopsis: '--pages', role: 'cli.help.history.pages' }, { synopsis: '--no-pages', role: 'cli.help.history.noPages' }, { synopsis: '--same-project <address>', role: 'cli.help.history.sameProject' }, ROOT_OF_TESTS, REPORTS_READ] },
    { title: 'cli.help.section.collect', options: [{ synopsis: '--into <repo>', role: 'cli.help.history.into' }] },
  ],
};

export const HISTORY_COMMAND: CliCommand<HistoryOptions> = {
  name: 'history',
  forms: [
    { name: 'history backfill', specification: BACKFILL_SPECIFICATION },
    { name: 'history publish', specification: PUBLISH_SPECIFICATION },
    { name: 'history collect', specification: COLLECT_SPECIFICATION },
  ],
  help: HISTORY_HELP,
  parse: (line) => new HistoryOptions(line),
  execute: (options, { rest, console, projects, translate }) =>
    rest[0] === 'collect' ? runCollect(rest.slice(1), console, collectDependencies(translate)) : runHistory(rest, console, historyDependencies(options, projects, translate)),
};

export const MIGRATE_EXPRESSIONS_COMMAND: CliCommand<MigrateExpressionsOptions> = {
  name: 'migrate-expressions',
  forms: onlyForm('migrate-expressions', MIGRATE_EXPRESSIONS_SPECIFICATION),
  help: {
    group: 'migrate',
    summary: 'cli.help.migrateExpressions.summary',
    usage: 'cli.help.migrateExpressions.usage',
    description: 'cli.help.migrateExpressions.description',
    sections: [{ options: [DRY_RUN, { synopsis: '--yes', role: 'cli.help.migrateExpressions.yes' }, ROOT_OF_PROJECT] }],
  },
  parse: (line) => new MigrateExpressionsOptions(line),
  execute: (options, { console, translate }) => migrateExpressions(options, console, translate, interactivePrompter()),
};

export const TYPES_COMMAND: CliCommand<TypesOptions> = {
  name: 'types',
  forms: onlyForm('types', TYPES_SPECIFICATION),
  parse: (line) => new TypesOptions(line),
  execute: (options, { console, translate }) => runTypes(path.resolve(options.root), console, translate),
};

// Reads its line itself, through the same module and specification.
export const ENV_COMMAND: CliCommand<undefined> = {
  name: 'env',
  forms: onlyForm('env', ENV_SPECIFICATION),
  help: { group: 'machine', summary: 'cli.help.env.summary', usage: 'cli.help.env.usage', description: 'cli.help.env.description', sections: [] },
  parse: () => undefined,
  execute: (_options, { rest, console, translate }) => runEnvironmentCommand(rest, console, environmentCommandDependencies(translate)),
};
