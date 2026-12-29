import type { MessageKey, Translate } from '../../../i18n';
import { HTTP_ACCESSES, PAGE_ACCESSES } from '../../../vocabulary/outcome-kind';
import type { CliCommand, CommandHelp, HelpOption } from '../dispatch/cli-command';
import { DRY_RUN, ROOT_OF_PROJECT } from '../help/shared-options';
import { runGenerate } from './command';
import { gitRunner } from '../../../workspace/history/git-run';
import { knownBefore } from './known-project';
import { userProjects } from '../../../workspace/registry/user-registry';
import { INIT_SPECIFICATION } from './existing/existing-init';
import { GENERATE_SPECIFICATIONS } from './generate-options';
import { interactivePrompter, type terminalPrompter } from './questions';
import { runInit } from './start';

type PrompterFactory = typeof terminalPrompter;

const INIT_HELP: CommandHelp = {
  group: 'setUp',
  summary: 'cli.help.init.summary',
  usage: 'cli.help.init.usage',
  description: 'cli.help.init.description',
  sections: [
    { title: 'cli.help.section.identity', options: [{ synopsis: '--name <name>', role: 'cli.help.init.name' }] },
    {
      title: 'cli.help.section.existing',
      options: [
        { synopsis: '--existing', role: 'cli.help.init.existing' },
        { synopsis: '--tests <dir>', role: 'cli.help.init.tests' },
        { synopsis: '--base-url <url>', role: 'cli.help.init.baseUrl' },
        { synopsis: '--database-url <url>', role: 'cli.help.init.databaseUrl' },
        { synopsis: '--broker-url <url>', role: 'cli.help.init.brokerUrl' },
        { synopsis: '--mock-url <url>', role: 'cli.help.init.mockUrl' },
        { synopsis: '--cache-url <url>', role: 'cli.help.init.cacheUrl' },
        DRY_RUN,
      ],
    },
    { title: 'cli.help.section.project', options: [ROOT_OF_PROJECT] },
  ],
};

const DOMAIN: HelpOption = { synopsis: '--domain <d>', role: 'cli.help.generate.domain' };

const GENERATE_HELP: CommandHelp = {
  group: 'setUp',
  summary: 'cli.help.generate.summary',
  usage: 'cli.help.generate.usage',
  description: 'cli.help.generate.description',
  sections: [
    {
      title: 'cli.help.section.useCase',
      options: [
        { synopsis: '--description <text>', role: 'cli.help.generate.describedAs' },
        { synopsis: '--name <name>', role: 'cli.help.generate.name' },
        DOMAIN,
        { synopsis: '--route "<METHOD> <path>"', role: 'cli.help.generate.route' },
        { synopsis: '--message <message>', role: 'cli.help.generate.event' },
        { synopsis: '--new-message <producer>:<topic>:<Message>', role: 'cli.help.generate.newEvent' },
        { synopsis: '--page <Page>', role: 'cli.help.generate.page' },
        { synopsis: `--access <${HTTP_ACCESSES.join('|')}>`, role: 'cli.help.generate.access' },
      ],
    },
    {
      title: 'cli.help.section.actor',
      options: [{ synopsis: '--kind <nature>', role: 'cli.help.generate.kind' }],
    },
    {
      title: 'cli.help.section.system',
      options: [
        { synopsis: '--family <ExternalApi|Mailbox>', role: 'cli.help.generate.family' },
        { synopsis: '--with-behaviour', role: 'cli.help.generate.withBehaviour' },
        { synopsis: '--domain <d>', role: 'cli.help.generate.systemDomain' },
        { synopsis: '--mount-path <path>', role: 'cli.help.generate.mountPath' },
      ],
    },
    {
      title: 'cli.help.section.table',
      options: [{ synopsis: '--db <view>', role: 'cli.help.generate.db' }, { synopsis: '--store <sql|mongo>', role: 'cli.help.generate.store' }, DOMAIN],
    },
    {
      title: 'cli.help.section.page',
      options: [
        { synopsis: '--route <route>', role: 'cli.help.generate.pageRoute' },
        { synopsis: '--scope <css>', role: 'cli.help.generate.pageScope' },
        { synopsis: '--whole-screen', role: 'cli.help.generate.pageWholeScreen' },
        { synopsis: `--access <${PAGE_ACCESSES.join('|')}>`, role: 'cli.help.generate.pageAccess' },
        { synopsis: '--role <unauthenticated|forbidden|not-found>', role: 'cli.help.generate.pageRole' },
      ],
    },
    {
      title: 'cli.help.section.allForms',
      options: [{ synopsis: '--infra <back|front>', role: 'cli.help.generate.infra' }, { synopsis: '--base-url <url>', role: 'cli.help.generate.baseUrl' }, DRY_RUN, ROOT_OF_PROJECT],
    },
  ],
};

// Both read their line themselves, through the same module and the same specification the dispatcher checked it by.
export const INIT_COMMAND: CliCommand<undefined> = {
  name: 'init',
  forms: [{ name: 'init', specification: INIT_SPECIFICATION }],
  help: INIT_HELP,
  parse: () => undefined,
  execute: (_options, { rest, console, translate }) => runInit(rest, console, { ...generationDependencies(translate), knownBefore: (project) => knownBefore(project, userProjects(), gitRunner(project.path)) }),
};

export const GENERATE_COMMAND: CliCommand<undefined> = {
  name: 'generate',
  forms: (['use-case', 'actor', 'system', 'table', 'page'] as const).map((form) => ({ name: `generate ${form}`, specification: GENERATE_SPECIFICATIONS[form] })),
  help: GENERATE_HELP,
  parse: () => undefined,
  execute: (_options, { rest, console, translate }) => runGenerate(rest, console, generationDependencies(translate)),
};

function generationDependencies(translate: Translate<MessageKey>): { readonly translate: Translate<MessageKey>; readonly cwd: string; readonly prompter?: PrompterFactory } {
  const prompter = interactivePrompter();
  return { translate, cwd: process.cwd(), ...(prompter === undefined ? {} : { prompter }) };
}
