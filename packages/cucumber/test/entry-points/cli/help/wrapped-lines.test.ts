import { describe, expect, it } from 'vitest';
import { wrappedLines } from '../../../../src/entry-points/cli/help/wrapped-lines';

describe('a text wrapped for the terminal', () => {
  it('stays on one line when it fits', () => {
    expect(wrappedLines('runs the scenarios', { first: '  run  ', next: '       ', width: 40 })).toEqual(['  run  runs the scenarios']);
  });

  it('breaks between words, the next lines aligned under the first word of the text', () => {
    expect(wrappedLines('starts the environment, runs the scenarios and writes the report', { first: '  run  ', next: '       ', width: 32 })).toEqual([
      '  run  starts the environment,',
      '       runs the scenarios and',
      '       writes the report',
    ]);
  });

  it('keeps whole a word longer than the line, rather than cutting a path or an option in two', () => {
    expect(wrappedLines('reads reports/stacks/mysql+kafka/semantic-exec.json', { first: '', next: '', width: 20 })).toEqual([
      'reads',
      'reports/stacks/mysql+kafka/semantic-exec.json',
    ]);
  });
});
