import { describe, expect, it } from 'vitest';
import { closestOption, optionRefusal } from '../../../../src/entry-points/cli/dispatch/command-options';

describe('the options each command reads', () => {
  it('accepts every option a command reads, and the value of one that takes a value', () => {
    expect(optionRefusal(['run', 'features/orders', '--stack', 'mysql', '--tags', '@orders', '--no-serve', '--all-scenarios'])).toBeUndefined();
    expect(optionRefusal(['run', 'features/orders', '--reuse-env', '--fresh'])).toBeUndefined();
    expect(optionRefusal(['init', '--existing', '--tests', 'test/integration', '--base-url', 'http://localhost:3000', '--dry-run'])).toBeUndefined();
    expect(optionRefusal(['generate', 'system', '--family', 'database', '--with-behaviour'])).toBeUndefined();
    expect(optionRefusal(['generate', 'actor', 'visitor', '--kind', 'Anonymous'])).toBeUndefined();
    expect(
      optionRefusal(['generate', 'use-case', '--description', 'Place an order', '--name', 'placeOrder', '--message', 'stockShortage', '--new-message', 'inventory:inventory:StockLow', '--page', 'OrderPage', '--access', 'public']),
    ).toBeUndefined();
    expect(optionRefusal(['history', 'collect', '--into', 'team/ti-results'])).toBeUndefined();
    expect(optionRefusal(['history', 'backfill', '--since', '30'])).toBeUndefined();
    expect(optionRefusal(['run', '--profile', 'ci'])).toBeUndefined();
    expect(optionRefusal(['--root', 'test/integration', '--out', 'report.html'])).toBeUndefined();
    expect(optionRefusal(['config', 'port', '--unset'])).toBeUndefined();
  });

  it('refuses an option another command reads, naming the commands that read it', () => {
    expect(optionRefusal(['run', '--dry-run'])).toEqual({ kind: 'elsewhere', option: '--dry-run', command: 'run', readBy: ['init', 'generate', 'migrate-expressions', 'attach', 'detach'] });
    expect(optionRefusal(['check', '--tags', '@smoke'])).toMatchObject({ kind: 'elsewhere', option: '--tags', command: 'check' });
    expect(optionRefusal(['run', '--strict'])).toMatchObject({ kind: 'elsewhere', option: '--strict', command: 'run' });
  });

  it('refuses an option only another form of the command reads', () => {
    expect(optionRefusal(['generate', 'page', 'OrderPage', '--family', 'database'])).toMatchObject({ kind: 'elsewhere', option: '--family', command: 'generate page', readBy: ['generate system'] });
    expect(optionRefusal(['history', 'collect', '--since', '30'])).toMatchObject({ kind: 'elsewhere', option: '--since', command: 'history collect', readBy: ['history backfill'] });
  });

  it('refuses an option only the registry of the projects would copy', () => {
    expect(optionRefusal(['check', '--http-routes', 'openapi.json'])).toMatchObject({ kind: 'elsewhere', option: '--http-routes', command: 'check' });
    expect(optionRefusal(['run', '--from-run', 'old.json'])).toMatchObject({ kind: 'elsewhere', option: '--from-run', command: 'run' });
  });

  it('refuses a mistyped option as unknown, suggesting the one it most likely meant', () => {
    expect(optionRefusal(['check', '--strcit', '--root', 'test/integration'])).toEqual({ kind: 'unknown', option: '--strcit', suggestion: '--strict' });
  });

  it('refuses a short option, that no command reads', () => {
    expect(optionRefusal(['run', '-t', '@smoke'])).toMatchObject({ kind: 'unknown', option: '-t' });
  });

  it('refuses --fresh without --reuse-env, which alone gives it a meaning', () => {
    expect(optionRefusal(['run', '--fresh'])).toEqual({ kind: 'needs', option: '--fresh', needed: '--reuse-env' });
  });

  it('refuses an option that takes a value when none follows, whatever the command', () => {
    expect(optionRefusal(['run', '--tags'])).toEqual({ kind: 'missingValue', option: '--tags' });
    expect(optionRefusal(['run', '--tags', '--no-serve'])).toEqual({ kind: 'missingValue', option: '--tags' });
    expect(optionRefusal(['run', '--tags', '--dry-run'])).toEqual({ kind: 'missingValue', option: '--tags' });
    expect(optionRefusal(['report', '--port'])).toEqual({ kind: 'missingValue', option: '--port' });
    expect(optionRefusal(['generate', 'system', '--family'])).toEqual({ kind: 'missingValue', option: '--family' });
  });

  it('does not read a value that happens to start with two dashes as an option', () => {
    expect(optionRefusal(['run', '--tags', '--weird-tag'])).toBeUndefined();
    expect(optionRefusal(['generate', 'use-case', '--description', '--odd description'])).toBeUndefined();
  });

  it('leaves a command it does not know to the refusal of the command', () => {
    expect(optionRefusal(['chek', '--strict'])).toBeUndefined();
  });

  it('suggests the option a typo most likely meant, a swapped pair of letters included', () => {
    expect(closestOption('--strcit')).toBe('--strict');
    expect(closestOption('--no-sevre')).toBe('--no-serve');
    expect(closestOption('--stak')).toBe('--stack');
  });

  it('suggests nothing when no option is close', () => {
    expect(closestOption('--verbose')).toBeUndefined();
  });
});
