import { describe, expect, it } from 'vitest';
import { configurationFileOf, declaredReportDestination, loadFlagOf, withSemanticsFirst } from '../../../../../src/entry-points/cli/generate/existing/cucumber-configuration';
import { projectWith } from '../fixtures';

// A front's own configuration.
const STOREFRONT_CONFIGURATION = [
  'const common = {',
  "  paths: ['tests/integration/features/**/*.feature'],",
  "  requireModule: ['ts-node/register'],",
  "  require: ['tests/integration/cucumber/**/*.ts', 'tests/integration/steps/**/*.ts'],",
  '};',
  'export default { ...common };',
].join('\n');

describe('configurationFileOf', () => {
  it('takes the file Cucumber reads by itself', () => {
    expect(configurationFileOf(projectWith({ 'cucumber.mjs': STOREFRONT_CONFIGURATION }), 'cucumber-js')).toBe('cucumber.mjs');
  });

  it('takes the one the command names', () => {
    const root = projectWith({ 'cucumber.js': '', 'tests/cucumber.json': '{}' });
    expect(configurationFileOf(root, 'cucumber-js --config tests/cucumber.json')).toBe('tests/cucumber.json');
  });

  it('finds nothing without a file', () => {
    expect(configurationFileOf(projectWith({ 'package.json': '{}' }), 'cucumber-js')).toBeUndefined();
  });
});

describe('loadFlagOf', () => {
  it('reads require when the configuration loads its steps by require', () => {
    expect(loadFlagOf(STOREFRONT_CONFIGURATION)).toBe('--require');
  });

  it('reads import when it loads them as ES modules, in JS as in JSON or YAML', () => {
    expect(loadFlagOf("export default { import: ['steps/**/*.ts'] };")).toBe('--import');
    expect(loadFlagOf('{ "default": { "import": ["steps/**/*.ts"] } }')).toBe('--import');
    expect(loadFlagOf('default:\n  import:\n    - steps/**/*.ts\n')).toBe('--import');
  });
});

const GLOB = 'tests/integration/semantics/**/*.ts';

describe('withSemanticsFirst', () => {
  // Cucumber loads support files in order: a step built on a page reads the browser init.ts declares.
  it('puts semantics/ first in the storefront’s require list, with its quotes', () => {
    expect(withSemanticsFirst(STOREFRONT_CONFIGURATION, GLOB)).toContain(
      `require: ['${GLOB}', 'tests/integration/cucumber/**/*.ts', 'tests/integration/steps/**/*.ts'],`,
    );
  });

  it('leaves requireModule as it is', () => {
    expect(withSemanticsFirst(STOREFRONT_CONFIGURATION, GLOB)).toContain("requireModule: ['ts-node/register'],");
  });

  it('keeps a list written line by line on its lines', () => {
    expect(withSemanticsFirst("export default {\n  import: [\n    'steps/**/*.ts',\n  ],\n};", GLOB)).toBe(
      `export default {\n  import: [\n    '${GLOB}',\n    'steps/**/*.ts',\n  ],\n};`,
    );
  });

  it('edits JSON and YAML', () => {
    expect(withSemanticsFirst('{ "default": { "require": ["steps/**/*.ts"] } }', GLOB)).toBe(`{ "default": { "require": ["${GLOB}", "steps/**/*.ts"] } }`);
    expect(withSemanticsFirst('default:\n  require:\n    - steps/**/*.ts\n', GLOB)).toBe(`default:\n  require:\n    - ${GLOB}\n    - steps/**/*.ts\n`);
  });

  it('fills an empty list, and each profile that writes one', () => {
    expect(withSemanticsFirst("export const a = { require: [] }; export const b = { require: ['x'] };", GLOB)).toBe(
      `export const a = { require: ['${GLOB}'] }; export const b = { require: ['${GLOB}', 'x'] };`,
    );
  });

  it('is idempotent', () => {
    const once = withSemanticsFirst(STOREFRONT_CONFIGURATION, GLOB) ?? '';
    expect(withSemanticsFirst(once, GLOB)).toBe(once);
  });

  it('finds nothing to edit when the paths are computed', () => {
    expect(withSemanticsFirst('export default { require: supportFiles() };', GLOB)).toBeUndefined();
  });
});

describe('the destination of the report a configuration declares', () => {
  it('is read in single or double quotes, in JavaScript, JSON or YAML', () => {
    expect(declaredReportDestination("export default { format: ['@semantic-cucumber/cucumber/execution-report:out/semantic.stream'] };")).toBe('out/semantic.stream');
    expect(declaredReportDestination('{ "default": { "format": ["@semantic-cucumber/cucumber/execution-report:out/semantic.stream", "summary"] } }')).toBe('out/semantic.stream');
    expect(declaredReportDestination('default:\n  format:\n    - @semantic-cucumber/cucumber/execution-report:out/semantic.stream\n')).toBe('out/semantic.stream');
  });

  // Without one, the formatter writes to the console: there is no destination to share with a command.
  it('is none for a formatter declared without one, or for no formatter', () => {
    expect(declaredReportDestination("export default { format: ['@semantic-cucumber/cucumber/execution-report'] };")).toBeUndefined();
    expect(declaredReportDestination("export default { format: ['summary'] };")).toBeUndefined();
  });
});
