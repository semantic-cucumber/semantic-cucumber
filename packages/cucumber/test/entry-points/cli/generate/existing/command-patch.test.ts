import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isPatched, patchCucumberCommand } from '../../../../../src/entry-points/cli/generate/existing/command-patch';

const patch = { semanticsGlob: 'test/integration/semantics/**/*.ts', root: 'test/integration', reports: 'reports' };
// A suite's own command, as a shell script of the project runs it.
const SUITE_COMMAND =
  'npx cucumber-js test/integration/features/ --require test/integration/steps/**/*.ts --require-module ts-node/register --format pretty --format html:reports/integration-tests-report.html --exit --name "$2"';

describe('patchCucumberCommand', () => {
  it('loads semantics/ just before the steps, and adds the report with a destination before --exit', () => {
    expect(patchCucumberCommand(SUITE_COMMAND, patch)).toBe(
      "npx cucumber-js test/integration/features/ --require 'test/integration/semantics/**/*.ts' --require 'test/integration/steps/**/*.ts'" +
        ' --require-module ts-node/register --format pretty --format html:reports/integration-tests-report.html' +
        ' --format @semantic-cucumber/cucumber/execution-report:reports/.semantic-report.stream' +
        ` --format-options '{"root":"test/integration","run":"reports/semantic-exec.json","out":"reports/semantic-report.html"}'` +
        ' --exit --name "$2"',
    );
  });

  it('leaves --require-module alone', () => {
    expect(patchCucumberCommand('cucumber-js --require-module ts-node/register --require steps/a.ts', patch)).toContain(
      "--require-module ts-node/register --require 'test/integration/semantics/**/*.ts' --require steps/a.ts",
    );
  });

  // Unquoted, sh expands `**` as `*`: only semantics/actors/*.ts would load, not init.ts nor domains/.
  it('always quotes the semantics/ glob, so that the shell does not expand it', () => {
    expect(patchCucumberCommand('cucumber-js --require steps/*.ts', patch)).toContain("--require 'test/integration/semantics/**/*.ts' --require 'steps/*.ts'");
  });

  // The suite's own glob, unquoted, lost every steps subfolder without a sound.
  it('quotes the steps glob too, even when semantics/ is already loaded', () => {
    const loaded = "cucumber-js --require 'test/integration/semantics/**/*.ts' --require steps/**/*.ts --require=other/*.ts --require steps/a.ts";
    expect(patchCucumberCommand(loaded, patch)).toContain(
      "--require 'test/integration/semantics/**/*.ts' --require 'steps/**/*.ts' --require='other/*.ts' --require steps/a.ts",
    );
  });

  it('reuses the flag and the quotes of the steps', () => {
    expect(patchCucumberCommand("cucumber-js --import 'steps/**/*.ts'", patch)).toContain(
      "--import 'test/integration/semantics/**/*.ts' --import 'steps/**/*.ts'",
    );
  });

  it('is idempotent', () => {
    const once = patchCucumberCommand(SUITE_COMMAND, patch);
    expect(patchCucumberCommand(once, patch)).toBe(once);
    expect(isPatched(once, patch)).toBe(true);
  });

  // Cucumber adds the command line's --require to the configuration's own: the file is left as it is.
  it('loads semantics/ beside the configuration file when the command does not name its steps', () => {
    expect(patchCucumberCommand('TS_NODE_PROJECT=tests/tsconfig.json cucumber-js --profile progress', patch, '--require')).toBe(
      "TS_NODE_PROJECT=tests/tsconfig.json cucumber-js --require 'test/integration/semantics/**/*.ts' --profile progress" +
        ' --format @semantic-cucumber/cucumber/execution-report:reports/.semantic-report.stream' +
        ` --format-options '{"root":"test/integration","run":"reports/semantic-exec.json","out":"reports/semantic-report.html"}'`,
    );
    expect(patchCucumberCommand('npx cucumber-js "$@"', patch, '--import')).toContain(`npx cucumber-js --import 'test/integration/semantics/**/*.ts' "$@"`);
  });

  it('prefers the flag of the steps named on the line to the configuration one', () => {
    expect(patchCucumberCommand('cucumber-js --import steps/a.ts', patch, '--require')).toContain("--import 'test/integration/semantics/**/*.ts' --import steps/a.ts");
  });

  it('does not load semantics/ without named steps or configuration, but writes the report', () => {
    const patched = patchCucumberCommand('cucumber-js', patch);
    expect(patched).not.toContain('semantics');
    expect(patched).toContain('execution-report');
  });

  // 125: the tutorial's suite, and demo-shop's own scripts, load tsx through Node, before cucumber-js.
  it('does not take the --import of NODE_OPTIONS, which loads a module into Node, for the steps one', () => {
    const command = "NODE_OPTIONS='--import tsx' cucumber-js";

    expect(patchCucumberCommand(command, patch)).toBe(
      "NODE_OPTIONS='--import tsx' cucumber-js" +
        ' --format @semantic-cucumber/cucumber/execution-report:reports/.semantic-report.stream' +
        ` --format-options '{"root":"test/integration","run":"reports/semantic-exec.json","out":"reports/semantic-report.html"}'`,
    );
    expect(patchCucumberCommand(command, patch, '--import')).toContain(
      "NODE_OPTIONS='--import tsx' cucumber-js --import 'test/integration/semantics/**/*.ts' --format",
    );
  });

  it('leaves alone a command that does not start Cucumber', () => {
    expect(patchCucumberCommand('docker compose up -d', patch)).toBe('docker compose up -d');
  });

  // `cmd` cannot prefix a command with NODE_OPTIONS=…, so a Windows suite runs Cucumber's script with node.
  it('patches a suite that runs Cucumber’s script with node, without taking node’s --import for the steps one', () => {
    const command = 'node --import tsx node_modules/@cucumber/cucumber/bin/cucumber.js';

    expect(patchCucumberCommand(command, patch, '--import', 'portable')).toBe(
      `${command} --import "test/integration/semantics/**/*.ts"` +
        ' --format @semantic-cucumber/cucumber/execution-report:reports/.semantic-report.stream' +
        ' --format-options "{\\"root\\":\\"test/integration\\",\\"run\\":\\"reports/semantic-exec.json\\",\\"out\\":\\"reports/semantic-report.html\\"}"',
    );
  });
});

describe('patchCucumberCommand, for an npm script', () => {
  // Npm runs a script with cmd on Windows, where an apostrophe quotes nothing — Cucumber refused the options.
  it('quotes with double quotes, the globs and the report options alike', () => {
    expect(patchCucumberCommand('cucumber-js --require steps/**/*.ts', patch, undefined, 'portable')).toBe(
      'cucumber-js --require "test/integration/semantics/**/*.ts" --require "steps/**/*.ts"' +
        ' --format @semantic-cucumber/cucumber/execution-report:reports/.semantic-report.stream' +
        ' --format-options "{\\"root\\":\\"test/integration\\",\\"run\\":\\"reports/semantic-exec.json\\",\\"out\\":\\"reports/semantic-report.html\\"}"',
    );
  });

  it('is idempotent', () => {
    const once = patchCucumberCommand(SUITE_COMMAND, patch, undefined, 'portable');
    expect(isPatched(once, patch, undefined, 'portable')).toBe(true);
  });

  it('gives Cucumber the same arguments through this machine’s shell, sh or cmd', () => {
    const patched = patchCucumberCommand('cucumber-js --require steps/**/*.ts', patch, undefined, 'portable');
    const printer = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'arguments-')), 'print.cjs');
    fs.writeFileSync(printer, 'console.log(JSON.stringify(process.argv.slice(2)));\n');
    const printArguments = `"${process.execPath}" "${printer}"`;

    const received = spawnSync(patched.replace('cucumber-js', printArguments), { shell: true, encoding: 'utf8' });

    expect(JSON.parse(received.stdout)).toEqual([
      '--require',
      'test/integration/semantics/**/*.ts',
      '--require',
      'steps/**/*.ts',
      '--format',
      '@semantic-cucumber/cucumber/execution-report:reports/.semantic-report.stream',
      '--format-options',
      '{"root":"test/integration","run":"reports/semantic-exec.json","out":"reports/semantic-report.html"}',
    ]);
  });
});

describe('a Cucumber command among others', () => {
  const REPORT = ` --format @semantic-cucumber/cucumber/execution-report:reports/.semantic-report.stream --format-options '{"root":"test/integration","run":"reports/semantic-exec.json","out":"reports/semantic-report.html"}'`;
  const QUOTED_PATH = 'node "node_modules/@cucumber/cucumber/bin/cucumber.js"';
  const patchedOptions = (options: string) => `cucumber-js --require 'test/integration/semantics/**/*.ts' --require ${options}${REPORT}`;

  it.each([
    ' && npm run clean',
    ' || exit 1',
    '; npm run clean',
    ' | tee run.log',
    ' &',
    ' # the whole suite',
    ' && node report.js --exit --require other.js',
  ])('gets the report, and not what follows it: %s', (rest) => {
    expect(patchCucumberCommand(`cucumber-js --require steps/a.ts${rest}`, patch)).toBe(`${patchedOptions('steps/a.ts')}${rest}`);
  });

  it('gets the report inside its subshell', () => {
    expect(patchCucumberCommand('(cd back && cucumber-js --require steps/a.ts) && npm run clean', patch)).toBe(`(cd back && ${patchedOptions('steps/a.ts')}) && npm run clean`);
  });

  it.each([`--name "a && b; c"`, `--name 'a | b'`, String.raw`--name a\;b`, '--name "$(cat name | head -1)"', '--name $(cat name | head -1)', '--name `cat name | head -1`', String.raw`--name a\(b\)`, '2>&1'])('keeps %s among its options', (option) => {
    expect(patchCucumberCommand(`cucumber-js --require steps/a.ts ${option} && npm run clean`, patch)).toBe(`${patchedOptions(`steps/a.ts ${option}`)} && npm run clean`);
  });

  it('keeps a quoted && among its options when its own path is quoted', () => {
    const options = '--require steps/a.ts --name "a && b"';

    expect(patchCucumberCommand(`${QUOTED_PATH} ${options}`, patch)).toBe(`${QUOTED_PATH} --require 'test/integration/semantics/**/*.ts' ${options}${REPORT}`);
  });

  it('is given semantics/ after the closing quote of its path, when a configuration file names its steps', () => {
    expect(patchCucumberCommand(`${QUOTED_PATH} --config cucumber.json`, patch, '--import')).toBe(`${QUOTED_PATH} --import 'test/integration/semantics/**/*.ts' --config cucumber.json${REPORT}`);
  });

  it('is not given the --require of the command after it for its own', () => {
    expect(patchCucumberCommand('cucumber-js && mocha --require setup.js', patch)).toBe(`cucumber-js${REPORT} && mocha --require setup.js`);
  });

  it('is patched once', () => {
    const once = patchCucumberCommand('cucumber-js --require steps/a.ts && npm run clean', patch);
    expect(isPatched(once, patch)).toBe(true);
  });
});
