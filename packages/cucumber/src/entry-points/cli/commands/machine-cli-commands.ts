import type { MessageKey, Translate } from '../../../i18n';
import { projectLocale, userLocale } from '../../../configuration/project/run-config';
import { servedPort, type UserSettingsFile } from '../../../configuration/user/user-settings';
import { machineReferenceDatesOf, machineReportsOf } from '../../../report/pages/run-report/document/reference-report';
import { machineStore } from '../../../workspace/history/run-history';
import { ProjectRegistry } from '../../../workspace/registry/project-registry';
import { registryAllowed } from '../../../workspace/registry/registration';
import type { ProjectsAccess } from '../../../workspace/registry/user-registry';
import { LIBRARY_BUILD, LIBRARY_VERSION } from '../../../support/library-version';
import { delegatedRunner } from '../../server/runs/delegated-run';
import { runForegroundServer } from '../../server/foreground-server';
import { findServerFrom } from '../../server/hub-client';
import { startDetachedServer, stopServer } from '../../server/server-control';
import type { Browser } from '../../server/serve';
import { readCheckedCommandLine } from '../command-line/command-line';
import type { Console } from '../console';
import { onlyForm, type CliCommand } from '../dispatch/cli-command';
import { SERVER_PORT } from '../help/shared-options';
import { hubDependencies, hubSiteWriter, registryWrites, reportSettings, serverLogFile, settingsWriter } from '../hub-dependencies';
import { CONFIG_SPECIFICATION, describeProblem, runConfig } from './config-command';
import { HOLES_SPECIFICATION, runHoles, type ApplicationHoles } from './holes-command';
import { PROJECTS_SPECIFICATION, runProjects } from './projects-command';
import { runServerCommand, SERVER_SPECIFICATION } from './server-command';

interface MachineAccess {
  readonly projects: ProjectsAccess;
  readonly settings: UserSettingsFile;
  readonly translate: Translate<MessageKey>;
}

// The four commands of the machine read their line themselves, through the same module and the same specification.
export const CONFIG_COMMAND: CliCommand<undefined> = {
  name: 'config',
  forms: onlyForm('config', CONFIG_SPECIFICATION),
  help: {
    group: 'machine',
    summary: 'cli.help.config.summary',
    usage: 'cli.help.config.usage',
    description: 'cli.help.config.description',
    sections: [{ options: [{ synopsis: '--unset', role: 'cli.help.config.unset' }] }],
  },
  reportsSettingsProblems: true,
  parse: () => undefined,
  execute: (_options, { rest, console, settings, projects, translate }) => runConfig(rest, console, { settings, env: projects.env, translate }),
};

export const SERVER_COMMAND: CliCommand<undefined> = {
  name: 'server',
  forms: onlyForm('server', SERVER_SPECIFICATION),
  help: { group: 'machine', summary: 'cli.help.server.summary', usage: 'cli.help.server.usage', description: 'cli.help.server.description', sections: [{ options: [SERVER_PORT] }] },
  reportsSettingsProblems: true,
  parse: () => undefined,
  execute: (_options, { rest, console, browser, projects, settings, translate }) => runServer(rest, console, { browser, projects, settings, translate }),
};

export const HOLES_COMMAND: CliCommand<undefined> = {
  name: 'holes',
  forms: onlyForm('holes', HOLES_SPECIFICATION),
  help: {
    group: 'application',
    summary: 'cli.help.holes.summary',
    usage: 'cli.help.holes.usage',
    description: 'cli.help.holes.description',
    sections: [{ options: [{ synopsis: '--json', role: 'cli.help.holes.json' }, SERVER_PORT] }],
  },
  parse: () => undefined,
  execute: (_options, { rest, console, projects, settings, translate }) => runHolesCommand(rest, console, { projects, settings, translate }),
};

export const PROJECTS_COMMAND: CliCommand<undefined> = {
  name: 'projects',
  forms: onlyForm('projects', PROJECTS_SPECIFICATION),
  help: { group: 'read', summary: 'cli.help.projects.summary', usage: 'cli.help.projects.usage', description: 'cli.help.projects.description', sections: [] },
  parse: () => undefined,
  execute: (_options, { rest, console, browser, projects, translate }) => runProjects(rest, console, projectsDependencies(projects, browser, translate)),
};

function projectsDependencies(projects: ProjectsAccess, browser: Browser, translate: Translate<MessageKey>): Parameters<typeof runProjects>[2] {
  return {
    registry: new ProjectRegistry(projects.file),
    registryFile: projects.file,
    open: browser.open,
    translate,
    reportOf: machineReportsOf({ locale: projectLocale(process.cwd(), process.env) }, projects),
    referenceDateOf: machineReferenceDatesOf(projects),
  };
}

function servedPortOrRefused(given: string | undefined, console: Console, settings: UserSettingsFile, translate: Translate<MessageKey>): number | undefined {
  const port = servedPort(given, settings.read().settings);
  if (typeof port === 'number') return port;
  console.err(describeProblem(port, translate));
  return undefined;
}

function runServer(rest: readonly string[], console: Console, { browser, projects, settings, translate }: MachineAccess & { readonly browser: Browser }): number | Promise<number> {
  const port = servedPortOrRefused(readCheckedCommandLine(rest, SERVER_SPECIFICATION).value('--port'), console, settings, translate);
  if (port === undefined) return 1;
  const foreground = () =>
    new Promise<void>((stopped) => {
      runForegroundServer({
        port,
        hub: {
          version: LIBRARY_VERSION,
          registered: hubDependencies(port, browser, settings, projects, translate, console, () => undefined).registered,
          ...(registryAllowed(projects.env) ? { registry: registryWrites(projects) } : {}),
          settings: () => reportSettings(settings),
          translate,
          locale: () => userLocale(process.env),
          runnerOf: (launch) => delegatedRunner(launch),
          ...(registryAllowed(projects.env) ? { store: machineStore(projects) } : {}),
          hubSite: hubSiteWriter(translate),
          build: LIBRARY_BUILD,
        },
        writeSetting: settingsWriter(settings, translate),
        onReady: (url) => console.out(translate('server.listening', { url, pid: String(process.pid) })),
        exit: (reason) => {
          console.out(translate(reason === 'idle' ? 'server.idleStop' : 'server.stopped'));
          stopped();
        },
      });
    });
  return runServerCommand(rest, console, { port, translate, find: findServerFrom, stop: stopServer, foreground });
}

function runHolesCommand(rest: readonly string[], console: Console, { projects, settings, translate }: MachineAccess): number | Promise<number> {
  const port = servedPortOrRefused(readCheckedCommandLine(rest, HOLES_SPECIFICATION).value('--port'), console, settings, translate);
  if (port === undefined) return 1;
  return runHoles(rest, console, {
    port,
    translate,
    locale: projectLocale(process.cwd(), process.env),
    find: findServerFrom,
    start: (at) => startDetachedServer(at, serverLogFile(projects)),
    fetchHoles: fetchApplicationHoles,
  });
}

async function fetchApplicationHoles(port: number, application: string): Promise<ApplicationHoles | undefined> {
  const response = await fetch(`http://127.0.0.1:${port}/applications/${encodeURIComponent(application)}/holes`);
  if (!response.ok) return undefined;
  const answer: unknown = await response.json();
  return typeof answer === 'object' && answer !== null && 'holes' in answer ? (answer as ApplicationHoles) : undefined;
}
