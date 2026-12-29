import { interactivePrompter } from '../generate/questions';
import { onlyForm, type CliCommand, type CommandHelp } from '../dispatch/cli-command';
import { HTTP_EXCLUDE, HTTP_ROUTES, OPEN, ROOT_OF_TESTS, SERVED_PORT } from '../help/shared-options';
import { runIntegration } from './run-command';
import { RUN_SPECIFICATION, RunOptions } from './run-options';

const RUN_HELP: CommandHelp = {
  group: 'play',
  summary: 'cli.help.run.summary',
  usage: 'cli.help.run.usage',
  description: 'cli.help.run.description',
  sections: [
    {
      title: 'cli.help.section.scenarios',
      options: [
        { synopsis: '--tags <expr>', role: 'cli.help.run.tags' },
        { synopsis: '--stack <a,b>', role: 'cli.help.run.stack' },
        { synopsis: '--stack all', role: 'cli.help.run.stackAll' },
        { synopsis: '--all-scenarios', role: 'cli.help.run.allScenarios' },
        { synopsis: '--profile <a,b>', role: 'cli.help.run.profile' },
      ],
    },
    {
      title: 'cli.help.section.environment',
      options: [
        { synopsis: '--reuse-env', role: 'cli.help.run.reuseEnv' },
        { synopsis: '--fresh', role: 'cli.help.run.fresh' },
      ],
    },
    {
      title: 'cli.help.section.report',
      options: [{ synopsis: '--no-serve', role: 'cli.help.run.noServe' }, { synopsis: '--serve', role: 'cli.help.run.serve' }, OPEN, SERVED_PORT],
    },
    {
      title: 'cli.help.section.project',
      options: [
        ROOT_OF_TESTS,
        { synopsis: '--reports <dir>', role: 'cli.help.run.reports' },
        HTTP_ROUTES,
        HTTP_EXCLUDE,
      ],
    },
  ],
};

export const RUN_COMMAND: CliCommand<RunOptions> = {
  name: 'run',
  forms: onlyForm('run', RUN_SPECIFICATION),
  help: RUN_HELP,
  parse: (line) => new RunOptions(line),
  execute: (options, { console, translate, browser, settings, projects }) => runIntegration(options, console, translate, { browser, settings, projects, prompter: interactivePrompter() }),
};
