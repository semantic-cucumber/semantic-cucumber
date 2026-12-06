import { describe, expect, it } from 'vitest';
import { binPathOf, newestPerMajor, parseOptions, pnpmAmong } from './toolchain';

describe('the Node a cell runs on', () => {
  it('is the newest installed version of its major', () => {
    const newest = newestPerMajor(['v22.14.0', 'v22.23.2', 'v24.11.0', 'v22.9.10', 'notes']);

    expect(newest.get(22)).toBe('v22.23.2');
    expect(newest.get(24)).toBe('v24.11.0');
    expect(newest.has(26)).toBe(false);
  });
});

describe('the command of an installed package', () => {
  it('is read from its bin, a single path or one per command', () => {
    expect(binPathOf({ bin: { 'cucumber-js': 'bin/cucumber.js' } }, 'cucumber-js')).toBe('bin/cucumber.js');
    expect(binPathOf({ bin: 'bin/tool.js' }, 'tool')).toBe('bin/tool.js');
  });

  it('is refused when the package declares none of that name', () => {
    expect(() => binPathOf({ bin: { tsc: 'bin/tsc' } }, 'tsserver')).toThrow('declares no "tsserver" command');
  });
});

describe('the options of a matrix run', () => {
  it('select cells by filters, build by default, and take a work folder', () => {
    expect(parseOptions(['n22', 'tsx', '--work', '/tmp/compat', '--no-build'])).toEqual({ filters: ['n22', 'tsx'], work: '/tmp/compat', build: false, drivers: false, otel: false, front: false });
    expect(parseOptions([])).toEqual({ filters: [], work: undefined, build: true, drivers: false, otel: false, front: false });
  });

  it('play the driver and otel cells only when asked, for they need containers', () => {
    expect(parseOptions(['--drivers']).drivers).toBe(true);
    expect(parseOptions(['--otel']).otel).toBe(true);
  });

  it('play the front cells only when asked, for each drives a browser', () => {
    expect(parseOptions(['--front']).front).toBe(true);
  });

  it('refuse an option they do not know, and a work option without its folder', () => {
    expect(() => parseOptions(['--fast'])).toThrow('Unknown option --fast');
    expect(() => parseOptions(['--work'])).toThrow('--work names a folder');
  });
});

describe('the pnpm a cell installs with', () => {
  const exists = (file: string): boolean => file === '/nvm/v24/bin/pnpm';

  it('is the one PNPM names, before any found on disk', () => {
    expect(pnpmAmong('/opt/pnpm', ['/nvm/v24/bin'], exists)).toBe('/opt/pnpm');
  });

  it('is the first candidate folder that holds one, and none when no folder does', () => {
    expect(pnpmAmong(undefined, ['/usr/bin', '/nvm/v24/bin'], exists)).toBe('/nvm/v24/bin/pnpm');
    expect(pnpmAmong(undefined, ['/usr/bin'], exists)).toBeUndefined();
  });
});
