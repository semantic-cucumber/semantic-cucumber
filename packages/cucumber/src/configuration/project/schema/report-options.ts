import type { JsonSchema, ValueOf } from '../../../support/json-schema/json-schema';
import { closestAmong } from '../../../support/closest-word';
import { mistypedIn, unknownIn, type MistypedValue, type UnknownKey } from '../../../support/json-schema/schema-violations';

/** What the execution report reads of Cucumber's `--format-options`. */
export const REPORT_OPTIONS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    root: { type: 'string', description: 'The folder of the integration tests.' },
    out: { type: 'string', description: 'The file the page is written in. Without it, the page is served.' },
    run: { type: 'string', description: 'The file the outcomes of the run are kept in.' },
    model: { type: 'boolean', description: 'false writes no model beside the outcomes of the run.' },
    trace: { type: 'string', description: 'The file the instrumented application writes its calls in.' },
    open: { type: 'boolean', description: 'true opens the page once the run is over.' },
    serve: { type: 'boolean', description: 'true serves the page it writes, false never serves it.' },
    port: { type: 'number', description: 'The port the page is served on.' },
  },
} as const satisfies JsonSchema;

export type ReportOptions = ValueOf<typeof REPORT_OPTIONS_SCHEMA>;

export function mistypedReportOptions(options: unknown): MistypedValue[] {
  return mistypedIn(options, REPORT_OPTIONS_SCHEMA);
}

// Cucumber hands every formatter the same object: `report` or `import` may be read by another, and are two edits from ours.
export function misspeltReportOptions(options: unknown): UnknownKey[] {
  return unknownIn(options, REPORT_OPTIONS_SCHEMA).filter(({ path, accepted }) => closestAmong(path[0] ?? '', accepted, 1) !== undefined);
}
