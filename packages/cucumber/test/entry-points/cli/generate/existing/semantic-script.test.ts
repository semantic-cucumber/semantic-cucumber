import { describe, expect, it } from 'vitest';
import { scriptPlaysEveryWay, semanticScriptOf } from '../../../../../src/entry-points/cli/generate/existing/semantic-script';

describe('semanticScriptOf', () => {
  it('replays the suite’s npm script filtered on @semantic, with its hooks and its environment', () => {
    expect(semanticScriptOf([{ file: 'package.json', script: 'test:bdd', command: 'TS_NODE_PROJECT=t.json cucumber-js' }], 'reports')).toMatch(
      /^npm run test:bdd -- --tags @semantic /,
    );
  });

  it('drops a script where Cucumber is not the last command: npm appends the arguments at the end', () => {
    const commands = [
      { file: 'package.json', script: 'test:then-clean', command: 'cucumber-js && rm -rf tmp' },
      { file: 'package.json', script: 'test:ci', command: 'mkdir -p reports && cucumber-js --exit' },
    ];
    expect(semanticScriptOf(commands, 'reports')).toMatch(/^npm run test:ci -- --tags @semantic /);
  });

  it('takes the library’s launcher when only a shell command starts Cucumber', () => {
    expect(semanticScriptOf([{ file: 'scripts/run.sh', command: 'npx cucumber-js --name "$2"' }], 'reports')).toBe(
      'semantic-cucumber run --tags @semantic --reports reports/semantic',
    );
  });

  // The partial run overwrote the full suite's report and trace.
  it('writes its report and trace into a folder of its own, leaving the other options alone', () => {
    expect(semanticScriptOf([{ file: 'package.json', script: 'test:ci', command: 'cucumber-js' }], 'reports')).toBe(
      `npm run test:ci -- --tags @semantic --format-options "{\\"run\\":\\"reports/semantic/semantic-exec.json\\",\\"out\\":\\"reports/semantic/semantic-report.html\\"}"`,
    );
  });

  it('replays a suite that runs Cucumber’s script with node, as a Windows suite writes it', () => {
    const command = 'node --import tsx node_modules/@cucumber/cucumber/bin/cucumber.js';
    expect(semanticScriptOf([{ file: 'package.json', script: 'test', command }], 'reports')).toMatch(/^npm run test -- --tags @semantic /);
  });

  // Cucumber gives no way to add a scenario to its run: only semantic-cucumber run plays the ways of doing.
  it('plays every way of doing only when the script is semantic-cucumber run, not through cucumber-js nor another script', () => {
    expect(scriptPlaysEveryWay('semantic-cucumber run --tags @semantic --reports reports/semantic')).toBe(true);
    expect(scriptPlaysEveryWay('npx semantic-cucumber run --no-serve')).toBe(true);
    expect(scriptPlaysEveryWay('npm run test:ci -- --tags @semantic')).toBe(false);
  });
});
