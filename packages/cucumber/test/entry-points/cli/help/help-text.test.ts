import { describe, expect, it } from 'vitest';
import type { MessageKey, Translate } from '../../../../src/i18n';
import type { CliCommand, CommandHelp } from '../../../../src/entry-points/cli/dispatch/cli-command';
import { commandHelpText, generalHelpText } from '../../../../src/entry-points/cli/help/help-text';

const TEXTS: Record<string, string> = {
  'cli.help.title': 'tool — what it does',
  'cli.help.group.setUp': 'Set up',
  'cli.help.group.play': 'Play',
  'cli.help.perCommand': 'tool <command> --help says more.',
  'play.summary': 'plays the scenarios',
  'play.usage': 'tool play [paths]',
  'play.description': 'Plays the scenarios.\n\nThen serves the report.',
  'play.scenarios': 'Choosing the scenarios',
  'play.tags': 'plays only the scenarios this expression selects, on top of the filter of the stacks',
  'play.root': 'the root',
  'start.summary': 'starts a suite',
  'start.usage': 'tool start',
  'start.description': 'Starts a suite.',
};

const translate = ((key: string) => TEXTS[key] ?? key) as Translate<MessageKey>;
const key = (name: string) => name as MessageKey;

const PLAY_HELP: CommandHelp = {
  group: 'play',
  summary: key('play.summary'),
  usage: key('play.usage'),
  description: key('play.description'),
  sections: [
    { title: key('play.scenarios'), options: [{ synopsis: '--tags <expr>', role: key('play.tags') }] },
    { options: [{ synopsis: '--root <dir>', role: key('play.root') }] },
  ],
};

function command(name: string, help?: CommandHelp): CliCommand<undefined> {
  return { name, forms: [], ...(help === undefined ? {} : { help }), parse: () => undefined, execute: () => 0 };
}

const COMMANDS = [
  command('play', PLAY_HELP),
  command('start', { group: 'setUp', summary: key('start.summary'), usage: key('start.usage'), description: key('start.description'), sections: [] }),
  command('analyse'),
];

describe('the general help', () => {
  const lines = generalHelpText(COMMANDS, translate).split('\n');

  it('lists the commands under the heading of their group, the groups in the order a user meets them', () => {
    expect(lines).toEqual(['tool — what it does', '', 'Set up', '  start  starts a suite', '', 'Play', '  play   plays the scenarios', '', 'tool <command> --help says more.', '']);
  });

  it('shows no command kept for maintainers', () => {
    expect(lines.some((line) => line.includes('analyse'))).toBe(false);
  });
});

describe('the help of a command', () => {
  const help = commandHelpText(PLAY_HELP, translate, 200);
  const lines = help.split('\n');

  it('starts with how to type the command, then its description, a paragraph apart', () => {
    expect(lines.slice(0, 6)).toEqual(['tool play [paths]', '', 'Plays the scenarios.', '', 'Then serves the report.', '']);
  });

  it('lists the options under the title of their section, their descriptions on one column', () => {
    expect(help).toContain(['Choosing the scenarios', '  --tags <expr>  plays only the scenarios this expression selects, on top of the filter of the stacks'].join('\n'));
    expect(help).toContain('\n  --root <dir>   the root\n');
  });

  it('wraps a long description of an option under its first word', () => {
    const narrow = { ...PLAY_HELP, sections: [{ options: [{ synopsis: '--tags <expr>', role: key('play.tags') }] }] };
    const rows = commandHelpText(narrow, translate, 60).split('\n').filter((line) => line.startsWith('  '));

    expect(rows).toEqual(['  --tags <expr>  plays only the scenarios this expression', '                 selects, on top of the filter of the stacks']);
  });
});
