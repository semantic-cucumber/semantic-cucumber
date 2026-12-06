import type { MessageKey, Translate } from '../../../i18n';
import { HELP_GROUPS, type CliCommand, type CommandHelp, type HelpGroup } from '../dispatch/cli-command';
import { wrappedLines } from './wrapped-lines';

const TERMINAL_WIDTH = 100;
const INDENT = '  ';
const GAP = '  ';

const GROUP_TITLES: Readonly<Record<HelpGroup, MessageKey>> = {
  setUp: 'cli.help.group.setUp',
  play: 'cli.help.group.play',
  read: 'cli.help.group.read',
  application: 'cli.help.group.application',
  machine: 'cli.help.group.machine',
  migrate: 'cli.help.group.migrate',
};

interface Row {
  readonly label: string;
  readonly text: string;
}

type ShownCommand = CliCommand<unknown> & { readonly help: CommandHelp };

export function shownCommands(commands: readonly CliCommand<unknown>[]): ShownCommand[] {
  return commands.filter((command): command is ShownCommand => command.help !== undefined);
}

/** The commands a user meets, grouped: what each one does is the help of that command. */
export function generalHelpText(commands: readonly CliCommand<unknown>[], translate: Translate<MessageKey>, width = TERMINAL_WIDTH): string {
  const shown = shownCommands(commands);
  const groups = HELP_GROUPS.map((group) => ({
    title: translate(GROUP_TITLES[group]),
    rows: shown.filter((command) => command.help.group === group).map((command) => ({ label: command.name, text: translate(command.help.summary) })),
  })).filter((group) => group.rows.length > 0);
  const labelWidth = widestLabel(groups.flatMap((group) => group.rows));
  return [
    ...wrappedLines(translate('cli.help.title'), { first: '', next: '', width }),
    '',
    ...groups.flatMap((group) => [group.title, ...tableLines(group.rows, labelWidth, width), '']),
    translate('cli.help.perCommand'),
    '',
  ].join('\n');
}

export function commandHelpText(help: CommandHelp, translate: Translate<MessageKey>, width = TERMINAL_WIDTH): string {
  const sections = help.sections.map((section) => ({
    title: section.title === undefined ? undefined : translate(section.title),
    rows: section.options.map((option) => ({ label: option.synopsis, text: translate(option.role) })),
  }));
  const labelWidth = widestLabel(sections.flatMap((section) => section.rows));
  return [
    ...translate(help.usage)
      .split('\n')
      .flatMap((usage) => wrappedLines(usage, { first: '', next: INDENT.repeat(2), width })),
    '',
    ...paragraphsOf(translate(help.description)).flatMap((paragraph) => [...wrappedLines(paragraph, { first: '', next: '', width }), '']),
    ...sections.flatMap((section) => [...(section.title === undefined ? [] : [section.title]), ...tableLines(section.rows, labelWidth, width), '']),
  ].join('\n');
}

function paragraphsOf(text: string): string[] {
  return text.split('\n\n');
}

function widestLabel(rows: readonly Row[]): number {
  return Math.max(0, ...rows.map((row) => row.label.length));
}

// One column for every row of a help, however long its longest label: the descriptions read as one list.
function tableLines(rows: readonly Row[], labelWidth: number, width: number): string[] {
  const next = ' '.repeat(INDENT.length + labelWidth + GAP.length);
  return rows.flatMap((row) => wrappedLines(row.text, { first: `${INDENT}${row.label.padEnd(labelWidth)}${GAP}`, next, width }));
}
