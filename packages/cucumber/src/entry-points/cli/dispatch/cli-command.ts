import type { ExitCode } from '../exit-code';
import type { MessageKey } from '../../../i18n';
import type { CommandContext } from '../command-context';
import type { CommandLine, OptionSpecification } from '../command-line/command-line';

/** A command as its line is read: `run`, or one form of a command whose forms read different options, `generate system`. */
export interface CommandForm {
  readonly name: string;
  readonly specification: OptionSpecification;
}

/** The headings of the general help, in the order a user meets them. */
export const HELP_GROUPS = ['setUp', 'play', 'read', 'application', 'machine', 'migrate'] as const;
export type HelpGroup = (typeof HELP_GROUPS)[number];

export interface HelpOption {
  readonly synopsis: string;
  readonly role: MessageKey;
}

export interface HelpSection {
  readonly title?: MessageKey;
  readonly options: readonly HelpOption[];
}

/** What `<command> --help` says, and the line the general help gives the command under its group. */
export interface CommandHelp {
  readonly group: HelpGroup;
  readonly summary: MessageKey;
  readonly usage: MessageKey;
  readonly description: MessageKey;
  readonly sections: readonly HelpSection[];
}

/**
 * A command of the line: the forms it reads, the options it draws from its line, and what it does with them. The line
 * is read once, by the dispatcher, which alone knows every command a refusal names. A command without help is kept
 * for maintainers: the general help does not show it.
 */
export interface CliCommand<Options> {
  readonly name: string;
  readonly forms: readonly CommandForm[];
  readonly help?: CommandHelp;
  /** Says a broken settings file itself, or before any setting matters: the dispatcher does not say it first. */
  readonly reportsSettingsProblems?: true;
  /** Lists what `semantic-cucumber.json` holds that nothing reads among its own findings. */
  readonly reportsConfigurationProblems?: true;
  parse(line: CommandLine): Options;
  execute(options: Options, context: CommandContext): ExitCode | Promise<ExitCode>;
}

export function onlyForm(name: string, specification: OptionSpecification): readonly CommandForm[] {
  return [{ name, specification }];
}
