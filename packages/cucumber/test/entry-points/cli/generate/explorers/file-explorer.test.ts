import { describe, expect, it } from 'vitest';
import { INITIAL_EXPLORER_STATE, nextExplorerState, renderExplorer, type ExploredFile } from '../../../../../src/entry-points/cli/generate/explorers/file-explorer';

const FILES: readonly ExploredFile[] = [
  { path: 'semantics/init.ts', lines: Array.from({ length: 30 }, (_, index) => `line ${index + 1} of init`) },
  { path: 'package.json', lines: ['{', '  "scripts": {}', '}'] },
  { path: 'semantic-cucumber.json', lines: ['{ "root": "." }'] },
];
const VIEW = { width: 80, height: 10, hint: 'keys' };

describe('moving through the files to be written', () => {
  it('selects the next file and the previous one, never past the ends', () => {
    const second = nextExplorerState(INITIAL_EXPLORER_STATE, 'down', FILES, VIEW.height);
    const last = nextExplorerState(nextExplorerState(second, 'down', FILES, VIEW.height), 'down', FILES, VIEW.height);

    expect(second.selected).toBe(1);
    expect(last.selected).toBe(2);
    expect(nextExplorerState(INITIAL_EXPLORER_STATE, 'up', FILES, VIEW.height).selected).toBe(0);
  });

  it('scrolls the content a page at a time, never past its end', () => {
    const scrolled = nextExplorerState(INITIAL_EXPLORER_STATE, 'pageDown', FILES, VIEW.height);
    const atEnd = nextExplorerState(nextExplorerState(nextExplorerState(scrolled, 'pageDown', FILES, VIEW.height), 'pageDown', FILES, VIEW.height), 'pageDown', FILES, VIEW.height);

    expect(scrolled.scroll).toBe(VIEW.height);
    expect(atEnd.scroll).toBe(30 - VIEW.height);
    expect(nextExplorerState(scrolled, 'pageUp', FILES, VIEW.height).scroll).toBe(0);
  });

  it('shows another file from its first line', () => {
    const scrolled = nextExplorerState(INITIAL_EXPLORER_STATE, 'pageDown', FILES, VIEW.height);

    expect(nextExplorerState(scrolled, 'down', FILES, VIEW.height).scroll).toBe(0);
  });

  it('is done on Enter', () => {
    expect(nextExplorerState(INITIAL_EXPLORER_STATE, 'enter', FILES, VIEW.height).done).toBe(true);
  });
});

describe('the two panes', () => {
  it('lists the files on the left, the one shown marked, and its content on the right', () => {
    const lines = renderExplorer(FILES, INITIAL_EXPLORER_STATE, VIEW);

    expect(lines[0]).toMatch(/^❯ semantics\/init\.ts\s+│ line 1 of init$/);
    expect(lines[1]).toMatch(/^ {2}package\.json\s+│ line 2 of init$/);
    expect(lines[2]).toMatch(/^ {2}semantic-cucumber\.json\s+│ line 3 of init$/);
    expect(lines[3]).toMatch(/^\s+│ line 4 of init$/);
  });

  it('shows the content from where it is scrolled to, as many lines as the view holds', () => {
    const scrolled = nextExplorerState(INITIAL_EXPLORER_STATE, 'pageDown', FILES, VIEW.height);

    const lines = renderExplorer(FILES, scrolled, VIEW);

    expect(lines[0]).toContain('line 11 of init');
    expect(lines.filter((line) => line.includes('│'))).toHaveLength(VIEW.height);
  });

  it('ends on the keys, and where the content stands', () => {
    const lines = renderExplorer(FILES, INITIAL_EXPLORER_STATE, VIEW);

    expect(lines.at(-1)).toContain('keys');
    expect(lines.at(-1)).toContain('1-10/30');
  });

  it('cuts a line wider than the view, and never makes a line wider than it', () => {
    const wide: readonly ExploredFile[] = [{ path: 'a.ts', lines: ['x'.repeat(200)] }];

    const lines = renderExplorer(wide, INITIAL_EXPLORER_STATE, { ...VIEW, width: 40 });

    expect(lines.every((line) => [...line].length <= 40)).toBe(true);
    expect(lines[0]).toContain('…');
  });
});
