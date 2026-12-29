import { EXIT_CODE, type ExitCode } from '../exit-code';
import type { OptionSpecification } from '../command-line/command-line';
import type { MessageKey, Translate } from '../../../i18n';
import type { UnprovenServer } from '../../server/access/server-client';
import type { ServerIdentity } from '../../server/project-hub';
import type { ProjectLaunch } from '../../../workspace/registry/project-launch';

export const SERVER_SPECIFICATION: OptionSpecification = { flags: ['--foreground'], values: ['--port'] };

interface ServerConsole {
  readonly out: (line: string) => void;
  readonly err: (line: string) => void;
}

export interface ServerCommandDependencies {
  readonly port: number;
  readonly translate: Translate<MessageKey>;
  /** The first server from the port on: it may stand past it, when the port was taken. */
  readonly find: (port: number) => Promise<{ readonly port: number; readonly identity: ServerIdentity } | undefined>;
  readonly stop: (port: number) => Promise<ProjectLaunch[] | undefined>;
  /** The server on the port that did not prove itself the user's, which nothing is asked of. */
  readonly unproven: (port: number) => Promise<UnprovenServer | undefined>;
  /** Runs the server in this process: what the detached one does. */
  readonly foreground: () => Promise<void>;
}

/** `semantic-cucumber server [stop]`: the one server, seen and stopped from a terminal. */
export async function runServerCommand(argv: readonly string[], console: ServerConsole, dependencies: ServerCommandDependencies): Promise<ExitCode> {
  const { port, translate } = dependencies;
  if (argv.includes('--foreground')) {
    await dependencies.foreground();
    return 0;
  }
  const found = await dependencies.find(port);
  const unproven = found === undefined ? await dependencies.unproven(port) : undefined;
  if (argv[0] === 'stop') {
    if (unproven !== undefined) {
      console.err(unprovenSaid(unproven, port, translate));
      return EXIT_CODE.unavailable;
    }
    if (found === undefined) {
      console.out(translate('server.none', { port: String(port) }));
      return 0;
    }
    if ((await dependencies.stop(found.port)) === undefined) {
      console.err(translate('server.notStopped', { port: String(found.port), pid: String(found.identity.pid) }));
      return EXIT_CODE.unavailable;
    }
    console.out(translate('server.stoppedFrom', { port: String(found.port), pid: String(found.identity.pid) }));
    return 0;
  }
  if (argv[0] !== undefined && !argv[0].startsWith('-')) {
    console.err(translate('server.usage'));
    return EXIT_CODE.refused;
  }
  if (found === undefined) {
    console.out(unproven === undefined ? translate('server.none', { port: String(port) }) : unprovenSaid(unproven, port, translate));
    return 0;
  }
  console.out(
    [
      translate('server.status', { port: String(found.port), pid: String(found.identity.pid), version: found.identity.version }),
      ...found.identity.projects.map((project) => `  ${project}`),
      translate('server.howToStop'),
    ].join('\n'),
  );
  return 0;
}

function unprovenSaid(server: UnprovenServer, port: number, translate: Translate<MessageKey>): string {
  return server.kind === 'former' ? translate('server.formerStays', { port: String(port), version: server.version }) : translate('server.foreignStays', { port: String(port) });
}
