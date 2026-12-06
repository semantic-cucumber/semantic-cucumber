import { describe, expect, it } from 'vitest';
import { CATALOGS, SUPPORTED_LOCALES, createTranslator } from '../../../../src/i18n';
import { CLI_COMMANDS } from '../../../../src/entry-points/cli/dispatch/cli-commands';
import { commandHelpText, generalHelpText, shownCommands } from '../../../../src/entry-points/cli/help/help-text';

// Read by a process the library starts itself, never typed at a prompt; or, for --observe, read only by the scenario
// composer of the extension, which the 0.1.0 does not ship: shown, it would promise a record nothing shipped reads.
const UNSHOWN_OPTIONS: Readonly<Record<string, readonly string[]>> = { server: ['--foreground'], env: ['--foreground'], run: ['--observe'] };

// A description may name an option of another command it speaks of: the one that keeps an environment, or that writes nothing.
const OTHER_COMMANDS_OPTIONS: Readonly<Record<string, readonly string[]>> = { env: ['--reuse-env'], projects: ['--dry-run'] };

const optionsIn = (text: string): string[] => [...new Set(text.match(/--[a-z][a-z-]*/g) ?? [])];

describe('the help of each command', () => {
  const translate = createTranslator(CATALOGS.en, 'en');

  it('shows the commands of a user, and none of those kept for maintainers', () => {
    expect(shownCommands(CLI_COMMANDS).map((command) => command.name)).toEqual([
      'init',
      'run',
      'check',
      'report',
      'generate',
      'projects',
      'history',
      'config',
      'holes',
      'server',
      'env',
      'migrate-expressions',
    ]);
  });

  for (const command of shownCommands(CLI_COMMANDS)) {
    it(`lists every option ${command.name} reads, and only those`, () => {
      const read = [...new Set(command.forms.flatMap((form) => [...form.specification.flags, ...form.specification.values]))];
      const listed = optionsIn(command.help.sections.flatMap((section) => section.options.map((option) => option.synopsis)).join(' '));

      expect(listed.sort()).toEqual(read.filter((option) => !(UNSHOWN_OPTIONS[command.name] ?? []).includes(option)).sort());
    });
  }

  for (const locale of SUPPORTED_LOCALES) {
    it(`names in its description only options its command reads (${locale})`, () => {
      const localized = createTranslator(CATALOGS[locale], locale);
      for (const command of shownCommands(CLI_COMMANDS)) {
        const read = command.forms.flatMap((form) => [...form.specification.flags, ...form.specification.values]);
        const described = optionsIn(`${localized(command.help.usage)} ${localized(command.help.description)}`);
        const foreign = OTHER_COMMANDS_OPTIONS[command.name] ?? [];
        expect(described.filter((option) => !read.includes(option) && !foreign.includes(option)), command.name).toEqual([]);
      }
    });
  }

  it('ends the general help on how to ask a command for its own', () => {
    expect(generalHelpText(CLI_COMMANDS, translate).trimEnd().split('\n').at(-1)).toBe('semantic-cucumber <command> --help shows the description and options of a command.');
  });

  it('keeps every line of a help within the width of a terminal, a word longer than the line aside', () => {
    const texts = [generalHelpText(CLI_COMMANDS, translate), ...shownCommands(CLI_COMMANDS).map((command) => commandHelpText(command.help, translate))];
    const tooLong = texts.flatMap((text) => text.split('\n')).filter((line) => line.length > 100 && line.trim().includes(' '));
    expect(tooLong).toEqual([]);
  });
});
