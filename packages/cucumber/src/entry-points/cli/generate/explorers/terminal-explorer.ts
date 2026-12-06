import type { KeypressEvent } from '@inquirer/core';
import { INITIAL_EXPLORER_STATE, nextExplorerState, renderExplorer, type ExploredFile, type ExplorerKey } from './file-explorer';

export interface Exploration {
  readonly title: string;
  readonly files: readonly ExploredFile[];
  readonly hint: string;
  /** What stays on the screen once the files are left: the list is gone. */
  readonly summary: string;
}

type Core = typeof import('@inquirer/core');

const MAX_HEIGHT = 24;
const MIN_HEIGHT = 5;
const MIN_WIDTH = 40;
const FRAME_LINES = 4;

export async function exploreInTerminal(exploration: Exploration): Promise<void> {
  const core = await import('@inquirer/core');
  const explore = core.createPrompt<void, Exploration>((config, done) => {
    const [state, setState] = core.useState(INITIAL_EXPLORER_STATE);
    const needed = Math.max(config.files.length, ...config.files.map((file) => file.lines.length));
    const available = Math.min(MAX_HEIGHT, (process.stdout.rows ?? MAX_HEIGHT + FRAME_LINES) - FRAME_LINES);
    const height = Math.max(MIN_HEIGHT, Math.min(available, needed));
    const width = Math.max(MIN_WIDTH, (process.stdout.columns ?? 100) - 1);
    core.useKeypress((key: KeypressEvent) => {
      const pressed = explorerKeyOf(key, core);
      if (pressed === undefined) return;
      const next = nextExplorerState(state, pressed, config.files, height);
      setState(next);
      if (next.done) done();
    });
    if (state.done) return `✔ ${config.summary}`;
    return [`? ${config.title}`, ...renderExplorer(config.files, state, { width, height, hint: config.hint })].join('\n');
  });
  await explore(exploration);
}

function explorerKeyOf(key: KeypressEvent, core: Core): ExplorerKey | undefined {
  if (core.isEnterKey(key)) return 'enter';
  if (core.isUpKey(key)) return 'up';
  if (core.isDownKey(key)) return 'down';
  if (key.name === 'pageup') return 'pageUp';
  if (key.name === 'pagedown' || core.isSpaceKey(key)) return 'pageDown';
  return undefined;
}
