import type { JsonSchema } from '../../../support/json-schema/json-schema';
import { REPORT_OPTIONS_SCHEMA } from './report-options';
import { RUN_CONFIG_SCHEMA } from './run-config-schema';

/** The file the package publishes as `schema.json`: an editor completes `semantic-cucumber.json` with it. */
export const PUBLISHED_SCHEMA = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'semantic-cucumber.json',
  ...RUN_CONFIG_SCHEMA,
  $defs: { reportOptions: { title: 'The options of the execution report in --format-options', ...REPORT_OPTIONS_SCHEMA } },
} as const satisfies JsonSchema & { readonly $defs: Readonly<Record<string, JsonSchema>> };
