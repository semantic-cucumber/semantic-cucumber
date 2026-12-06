import { describe, expect, it } from 'vitest';
import { CommandLine, readCommandLine, readCheckedCommandLine, type OptionSpecification } from '../../../../src/entry-points/cli/command-line/command-line';

const specification: OptionSpecification = { flags: ['--open', '--reuse-env', '--fresh'], values: ['--root', '--tags', '--actor'], companions: { '--fresh': '--reuse-env' } };

const read = (argv: readonly string[]): CommandLine => {
  const line = readCommandLine(argv, specification);
  if (!(line instanceof CommandLine)) throw new Error(`refused: ${JSON.stringify(line)}`);
  return line;
};

describe('a command line read by its specification', () => {
  it('gives the value of an option, its flags, and the arguments that are none', () => {
    const line = read(['features/orders', '--root', 'test/integration', '--open', 'features/stock']);

    expect(line.value('--root')).toBe('test/integration');
    expect(line.has('--open')).toBe(true);
    expect(line.has('--tags')).toBe(false);
    expect(line.positionals).toEqual(['features/orders', 'features/stock']);
  });

  it('never takes the value of an option for an argument', () => {
    expect(read(['--root', 'test/integration', 'app']).positionals).toEqual(['app']);
  });

  it('gives every value of an option given several times, and the last one as its value', () => {
    const line = read(['--actor', 'customer', '--actor', 'clerk']);

    expect(line.values('--actor')).toEqual(['customer', 'clerk']);
    expect(line.value('--actor')).toBe('clerk');
  });

  it('takes as a value what follows an option that takes one, even when it starts with two dashes', () => {
    expect(read(['--tags', '--weird-tag']).value('--tags')).toBe('--weird-tag');
  });

  it('refuses an option that takes a value when nothing follows it', () => {
    expect(readCommandLine(['--tags'], specification)).toEqual({ kind: 'missingValue', option: '--tags' });
  });

  it('refuses an option that takes a value when an option follows it, its own or one another command reads', () => {
    expect(readCommandLine(['--tags', '--open'], specification)).toEqual({ kind: 'missingValue', option: '--tags' });
    expect(readCommandLine(['--tags', '--dry-run'], specification, new Set(['--dry-run']))).toEqual({ kind: 'missingValue', option: '--tags' });
  });

  it('refuses an option its specification does not declare, a short one included', () => {
    expect(readCommandLine(['--strict'], specification)).toEqual({ kind: 'undeclared', option: '--strict' });
    expect(readCommandLine(['-t', '@smoke'], specification)).toEqual({ kind: 'undeclared', option: '-t' });
  });

  it('refuses an option without the one that alone gives it a meaning', () => {
    expect(readCommandLine(['--fresh'], specification)).toEqual({ kind: 'needs', option: '--fresh', needed: '--reuse-env' });
    expect(read(['--fresh', '--reuse-env']).has('--fresh')).toBe(true);
  });

  it('reads a line the command line already accepted, and says so loudly for one it would have refused', () => {
    expect(readCheckedCommandLine(['--open'], specification).has('--open')).toBe(true);
    expect(() => readCheckedCommandLine(['--strict'], specification)).toThrow('--strict');
  });
});
