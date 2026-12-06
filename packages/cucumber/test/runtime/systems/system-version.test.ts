import { describe, expect, it } from 'vitest';
import { systemVersionProblem } from '../../../src/runtime/systems/system-version';

describe('the version of system a run goes on with', () => {
  it('is refused when it is not the one a release requires, with the command that aligns them', () => {
    expect(systemVersionProblem('0.2.0', '0.1.0')).toBe(
      '@semantic-cucumber/cucumber requires @semantic-cucumber/system 0.2.0, and 0.1.0 is installed. ' +
        'Install both at the same version: npm i -D @semantic-cucumber/system@0.2.0.',
    );
  });

  it('is accepted when it is the very version required, a prerelease included', () => {
    expect(systemVersionProblem('0.1.0', '0.1.0')).toBeUndefined();
    expect(systemVersionProblem('0.1.0-alpha.2', '0.1.0-alpha.2')).toBeUndefined();
  });

  it('is left to the package manager under any requirement but an exact one, as in the workspace', () => {
    expect(systemVersionProblem('*', '0.0.0')).toBeUndefined();
    expect(systemVersionProblem('^0.1.0', '0.1.4')).toBeUndefined();
  });
});
