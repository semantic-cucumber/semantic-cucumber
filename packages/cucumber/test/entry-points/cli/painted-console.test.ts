import { describe, expect, it } from 'vitest';
import { paintMarks, shouldUseColour, terminalConsole } from '../../../src/entry-points/cli/painted-console';

const RED = '\x1b[31m';
const YELLOW = '\x1b[33m';
const GREEN = '\x1b[32m';
const CYAN = '\x1b[36m';
const RESET = '\x1b[0m';

function stream(isTTY: boolean) {
  const written: string[] = [];
  return { isTTY, write: (text: string) => written.push(text), written };
}

describe('the marks of the console', () => {
  it('paint a failure red, a warning yellow and a success green, each on its own line', () => {
    expect(paintMarks('✖ 2 failed, of 14 scenarios\nYour report: file:///r.html')).toBe(`${RED}✖ 2 failed, of 14 scenarios${RESET}\nYour report: file:///r.html`);
    expect(paintMarks('  ⚠ semantic-types.generated.ts could not be written')).toBe(`${YELLOW}  ⚠ semantic-types.generated.ts could not be written${RESET}`);
    expect(paintMarks('✔ 17 scenarios passed')).toBe(`${GREEN}✔ 17 scenarios passed${RESET}`);
  });

  it('paint the next step in cyan', () => {
    expect(paintMarks('➜ Next step: play this use case in a scenario\n  in a steps file:')).toBe(`${CYAN}➜ Next step: play this use case in a scenario${RESET}\n  in a steps file:`);
  });

  it('leave a line without a mark as it is', () => {
    expect(paintMarks('Coverage\n  Cases written: 9 of 18 (50%)')).toBe('Coverage\n  Cases written: 9 of 18 (50%)');
  });
});

describe('the console of the command line', () => {
  it('paints on a terminal', () => {
    const out = stream(true);
    terminalConsole(out, stream(true), {}).out('✔ 3 scenarios passed');

    expect(out.written).toEqual([`${GREEN}✔ 3 scenarios passed${RESET}\n`]);
  });

  it('writes plain text into a pipe, which the page that runs the tests reads', () => {
    const out = stream(false);
    terminalConsole(out, stream(false), {}).out('✔ 3 scenarios passed');

    expect(out.written).toEqual(['✔ 3 scenarios passed\n']);
  });

  it('obeys NO_COLOR on a terminal, and FORCE_COLOR in a pipe', () => {
    const terminal = stream(true);
    const pipe = stream(false);
    terminalConsole(terminal, stream(true), { NO_COLOR: '1' }).out('✖ No scenario to run');
    terminalConsole(stream(false), pipe, { FORCE_COLOR: '1' }).err('✖ No scenario to run');

    expect(terminal.written).toEqual(['✖ No scenario to run\n']);
    expect(pipe.written).toEqual([`${RED}✖ No scenario to run${RESET}\n`]);
  });

  it('decides for each stream: errors kept on a terminal while the output goes to a file', () => {
    const file = stream(false);
    const terminal = stream(true);
    const console = terminalConsole(file, terminal, {});
    console.out('✖ in the file');
    console.err('✖ on the terminal');

    expect(file.written).toEqual(['✖ in the file\n']);
    expect(terminal.written).toEqual([`${RED}✖ on the terminal${RESET}\n`]);
  });
});

describe('whether the console colours', () => {
  it('honours NO_COLOR', () => {
    expect(shouldUseColour({ NO_COLOR: '1' }, true)).toBe(false);
  });

  it('honours FORCE_COLOR, even outside a terminal', () => {
    expect(shouldUseColour({ FORCE_COLOR: '1' }, false)).toBe(true);
  });

  it('stays plain outside a terminal, so a CI log is not littered with codes', () => {
    expect(shouldUseColour({}, false)).toBe(false);
  });

  it('colours in a terminal', () => {
    expect(shouldUseColour({}, true)).toBe(true);
  });
});
