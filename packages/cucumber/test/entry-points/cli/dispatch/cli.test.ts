import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { Cli, type CliWorld } from '../../../../src/entry-points/cli/dispatch/cli';
import type { CliCommand, CommandHelp } from '../../../../src/entry-points/cli/dispatch/cli-command';
import type { CommandLine } from '../../../../src/entry-points/cli/command-line/command-line';

const translate = createTranslator(CATALOGS.en, 'en');

function recording(name: string, played: string[], values: readonly string[] = []): CliCommand<string> {
  return {
    name,
    forms: [{ name, specification: { flags: [], values } }],
    parse: (line: CommandLine) => line.value('--root') ?? 'no root',
    execute: (options) => {
      played.push(`${name} ${options}`);
      return 0;
    },
  };
}

const RUN_HELP: CommandHelp = { group: 'play', summary: 'cli.help.run.summary', usage: 'cli.help.run.usage', description: 'cli.help.run.description', sections: [] };

function machine() {
  const errors: string[] = [];
  const out: string[] = [];
  const world = {
    console: { out: (line: string) => out.push(line), err: (line: string) => errors.push(line) },
    translate,
    settings: { file: 'settings.json', read: () => ({ settings: {}, problems: [] }) },
    projectHere: () => true,
  } as unknown as CliWorld;
  return { errors, out, machine: world };
}

describe('the dispatcher of the commands', () => {
  it('plays the command a line names, with the options its line gave', () => {
    const played: string[] = [];
    const { machine: world } = machine();

    expect(new Cli([recording('check', played, ['--root'])]).play(['check', '--root', 'test/it'], world)).toBe(0);
    expect(played).toEqual(['check test/it']);
  });

  it('plays report when the line names no command, or starts with an option', () => {
    const played: string[] = [];
    const { machine: world } = machine();
    const cli = new Cli([recording('report', played, ['--root'])]);

    cli.play([], world);
    cli.play(['--root', 'test/it'], world);

    expect(played).toEqual(['report no root', 'report test/it']);
  });

  it('lists the projects when no command is named outside any project', () => {
    const played: string[] = [];
    const { machine: world } = machine();

    new Cli([recording('report', played), recording('projects', played)]).play([], { ...world, projectHere: () => false });

    expect(played).toEqual(['projects no root']);
  });

  it('refuses a command it does not know, naming the closest one', () => {
    const { errors, machine: world } = machine();

    expect(new Cli([recording('check', [])]).play(['chek'], world)).toBe(1);
    expect(errors.join('\n')).toContain('Unknown command: chek');
  });

  it('refuses two commands of one name, which would make the line it plays depend on their order', () => {
    expect(() => new Cli([recording('check', []), recording('check', [])])).toThrow('check');
  });

  it('shows the help of the command asked about, without playing it', () => {
    const played: string[] = [];
    const { out, machine: world } = machine();

    expect(new Cli([{ ...recording('run', played), help: RUN_HELP }]).play(['run', '--tags', '@smoke', '--help'], world)).toBe(0);

    expect(played).toEqual([]);
    expect(out.join('\n')).toMatch(/^semantic-cucumber run \[paths\]/);
  });

  it('shows the general help for a command kept for maintainers, which has none of its own', () => {
    const { out, machine: world } = machine();

    new Cli([{ ...recording('run', []), help: RUN_HELP }, recording('analyse', [])]).play(['analyse', '--help'], world);

    expect(out.join('\n')).toContain('  run  ');
    expect(out.join('\n')).not.toContain('analyse');
  });

  it('shows the general help when the line asks for help before any command', () => {
    const { out, machine: world } = machine();

    new Cli([{ ...recording('run', []), help: RUN_HELP }, { ...recording('report', []), help: { ...RUN_HELP, usage: 'cli.help.report.usage' } }]).play(['--help'], world);

    expect(out.join('\n')).toMatch(/^semantic-cucumber — /);
  });

  it('points a refused option of a shown command to the help of that command', () => {
    const { errors, machine: world } = machine();

    expect(new Cli([{ ...recording('run', [], ['--tags']), help: RUN_HELP }]).play(['run', '--tags'], world)).toBe(1);

    expect(errors.join('\n')).toBe(['--tags needs a value.', 'semantic-cucumber run --help shows the description and options of run.'].join('\n'));
  });
});
