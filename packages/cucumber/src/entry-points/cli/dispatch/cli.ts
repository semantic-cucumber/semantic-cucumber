import { leaveUnknownConfigurationKeysUnsaid, sayUnknownConfigurationKeysOnce } from '../../../configuration/project/schema/configuration-notice';
import { playsAStackOfAMatrix } from '../../../configuration/project/run-variables';
import { EXIT_CODE, type ExitCode } from '../exit-code';
import { describeProblem } from '../commands/config-command';
import type { CommandContext } from '../command-context';
import { CommandLine } from '../command-line/command-line';
import { commandHelpText, generalHelpText, shownCommands } from '../help/help-text';
import { commandOf } from '../../../support/arguments';
import type { CliCommand } from './cli-command';
import { CommandCatalog } from './command-options';
import { optionRefusalLines, unknownCommandLines } from './refusal-lines';

/** What a command plays in, beside its line: the console, the browser, the settings, the projects of the machine. */
export interface CliWorld extends Omit<CommandContext, 'argv' | 'rest' | 'command' | 'line'> {
  readonly projectHere: () => boolean;
}

/** Chooses the command a line names, has its line read, and plays it with the options it drew, or says why not. */
export class Cli {
  private readonly commands: ReadonlyMap<string, CliCommand<unknown>>;
  private readonly catalog: CommandCatalog;
  private readonly shown: readonly string[];

  constructor(commands: readonly CliCommand<unknown>[]) {
    const byName = new Map<string, CliCommand<unknown>>();
    for (const command of commands) {
      if (byName.has(command.name)) throw new Error(`Two commands are named ${command.name}: the line played would depend on their order`);
      byName.set(command.name, command);
    }
    this.commands = byName;
    this.catalog = new CommandCatalog(commands);
    this.shown = shownCommands(commands).map((command) => command.name);
  }

  play(argv: readonly string[], world: CliWorld): ExitCode | Promise<ExitCode> {
    const { console, translate } = world;
    // Asked after a command too: `run --help` or `history backfill --help` must not start what they ask about.
    if (argv.includes('--help') || argv.includes('-h')) {
      console.out(this.helpAsked(argv, translate));
      return 0;
    }
    const read = this.catalog.lineOf(argv);
    if (read !== undefined && !('line' in read)) {
      console.err(optionRefusalLines(read, this.shownCommandNamed(argv), translate).join('\n'));
      return EXIT_CODE.refused;
    }
    const name = this.commandNameOf(argv, world);
    const command = this.commands.get(name);
    if (command?.reportsSettingsProblems !== true) this.saySettingsProblems(world);
    this.sayConfigurationProblems(command, world);
    if (command === undefined) {
      console.err(unknownCommandLines(name, this.shown, translate).join('\n'));
      return EXIT_CODE.refused;
    }
    const line = read?.line ?? new CommandLine(new Map(), new Set(), []);
    return command.execute(command.parse(line), { ...world, argv, rest: argv.slice(1), command: commandOf(argv), line });
  }

  private helpAsked(argv: readonly string[], translate: CliWorld['translate']): string {
    const help = this.commands.get(this.shownCommandNamed(argv) ?? '')?.help;
    return help === undefined ? generalHelpText([...this.commands.values()], translate) : commandHelpText(help, translate);
  }

  // A command named first, never one an option stands for: `--root d --help` asks for the general help.
  private shownCommandNamed(argv: readonly string[]): string | undefined {
    const [first] = argv;
    return first !== undefined && this.shown.includes(first) ? first : undefined;
  }

  // Without a command, or with an option first (`--root …`), it is `report`; outside any project, the list of projects.
  private commandNameOf(argv: readonly string[], world: CliWorld): string {
    if (argv.length === 0 && !world.projectHere()) return 'projects';
    return commandOf(argv);
  }

  // Said here for the whole command: the suite a run loads reads the same file.
  private sayConfigurationProblems(command: CliCommand<unknown> | undefined, { console, translate }: CliWorld): void {
    const saidElsewhere = command?.reportsConfigurationProblems === true || playsAStackOfAMatrix(process.env);
    if (saidElsewhere) leaveUnknownConfigurationKeysUnsaid();
    else sayUnknownConfigurationKeysOnce(process.cwd(), () => translate, console.err);
  }

  // A broken settings file never fails a command: what it leaves out is said once, where it is.
  private saySettingsProblems({ settings, console, translate }: CliWorld): void {
    const { problems } = settings.read();
    if (problems.length === 0) return;
    console.err([translate('config.problemsIn', { file: settings.file }), ...problems.map((problem) => `  ${describeProblem(problem, translate)}`)].join('\n'));
  }
}
