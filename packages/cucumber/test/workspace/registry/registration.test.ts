import { describe, expect, it } from 'vitest';
import { registersProject } from '../../../src/workspace/registry/registration';

describe('which command lines register their project', () => {
  it('registers a run, a report, the bare command and the other commands played on one project', () => {
    for (const argv of [['run'], ['report'], [], ['--root', 'test/integration'], ['analyse', '--strict'], ['init'], ['attach'], ['types']]) {
      expect(registersProject(argv, {}), argv.join(' ')).toBe(true);
    }
  });

  it('registers nothing for a dry run, which promises to write nowhere', () => {
    expect(registersProject(['attach', '--dry-run'], {})).toBe(false);
    expect(registersProject(['migrate-expressions', '--dry-run'], {})).toBe(false);
  });

  it('registers nothing for the help, the list of projects, a link of services, or a detach', () => {
    for (const argv of [['--help'], ['-h'], ['run', '--help'], ['projects'], ['link', 'a.json', 'b.json'], ['detach'], ['nonsense']]) {
      expect(registersProject(argv, {}), argv.join(' ')).toBe(false);
    }
  });

  it('registers the project of a report fed a run trace', () => {
    expect(registersProject(['report', '--from-run', 'trace.json'], {})).toBe(true);
  });

  it('registers nothing under CI, nor once the registry is turned off', () => {
    expect(registersProject(['run'], { CI: 'true' })).toBe(false);
    expect(registersProject(['run'], { SEMANTIC_CUCUMBER_NO_REGISTRY: '1' })).toBe(false);
    expect(registersProject(['run'], { CI: 'false', SEMANTIC_CUCUMBER_NO_REGISTRY: '0' })).toBe(true);
  });
});
