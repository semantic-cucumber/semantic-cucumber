import { describe, expect, it } from 'vitest';
import { mistypedReportOptions, misspeltReportOptions } from '../../../../src/configuration/project/schema/report-options';

describe('the options of the report among those of --format-options', () => {
  it('leaves alone the options of the other formatters, which receive the same object', () => {
    const options = { snippetInterface: 'async-await', rerun: { separator: ' ' }, theme: { 'feature keyword': ['blue'] }, html: { externalAttachments: true }, colorsEnabled: false };

    expect(misspeltReportOptions(options)).toEqual([]);
    expect(mistypedReportOptions(options)).toEqual([]);
  });

  it('names the option a misspelt one meant', () => {
    expect(misspeltReportOptions({ ruot: 'test' })).toMatchObject([{ path: ['ruot'], closest: 'root' }]);
  });

  it('takes no option of another formatter for a misspelt one', () => {
    expect(misspeltReportOptions({ report: 'a.json', url: 'http://localhost', host: 'local', import: 'x' })).toEqual([]);
  });

  // The object is shared by every formatter, and these names are the report's: another formatter cannot give them another type.
  it('names an option of the wrong type', () => {
    expect(mistypedReportOptions({ root: 'test', open: 'yes', port: '4300' })).toMatchObject([
      { path: ['open'], expected: ['boolean'], found: 'string' },
      { path: ['port'], expected: ['number'], found: 'string' },
    ]);
  });
});
