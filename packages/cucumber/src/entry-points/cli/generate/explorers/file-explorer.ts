export interface ExploredFile {
  readonly path: string;
  readonly lines: readonly string[];
}

export interface ExplorerState {
  readonly selected: number;
  readonly scroll: number;
  readonly done: boolean;
}

export type ExplorerKey = 'up' | 'down' | 'pageUp' | 'pageDown' | 'enter';

export interface ExplorerView {
  readonly width: number;
  readonly height: number;
  readonly hint: string;
}

export const INITIAL_EXPLORER_STATE: ExplorerState = { selected: 0, scroll: 0, done: false };

const SELECTED_MARK = '❯ ';
const UNSELECTED_MARK = '  ';
const SEPARATOR = '│ ';
const LEFT_SHARE = 0.4;
const GAP = 1;
const ELLIPSIS = '…';

export function nextExplorerState(state: ExplorerState, key: ExplorerKey, files: readonly ExploredFile[], height: number): ExplorerState {
  const lastScroll = Math.max(0, (files[state.selected]?.lines.length ?? 0) - height);
  switch (key) {
    case 'up':
      return { ...state, selected: Math.max(0, state.selected - 1), scroll: 0 };
    case 'down':
      return { ...state, selected: Math.min(files.length - 1, state.selected + 1), scroll: 0 };
    case 'pageUp':
      return { ...state, scroll: Math.max(0, state.scroll - height) };
    case 'pageDown':
      return { ...state, scroll: Math.min(lastScroll, state.scroll + height) };
    case 'enter':
      return { ...state, done: true };
  }
}

export function renderExplorer(files: readonly ExploredFile[], state: ExplorerState, view: ExplorerView): string[] {
  const leftWidth = Math.min(Math.max(...files.map((file) => [...file.path].length)) + SELECTED_MARK.length + GAP, Math.floor(view.width * LEFT_SHARE));
  const rightWidth = view.width - leftWidth - SEPARATOR.length;
  const content = files[state.selected]?.lines ?? [];
  // A list longer than the view slides so the selected file stays in sight.
  const firstFile = Math.max(0, state.selected - view.height + 1);
  const rows = Array.from({ length: view.height }, (_, row) => {
    const index = firstFile + row;
    const file = files[index];
    const left = file === undefined ? '' : `${index === state.selected ? SELECTED_MARK : UNSELECTED_MARK}${fitted(file.path, leftWidth - SELECTED_MARK.length - GAP)}`;
    return `${padded(left, leftWidth)}${SEPARATOR}${fitted(content[state.scroll + row] ?? '', rightWidth)}`.trimEnd();
  });
  return [...rows, fitted(`${view.hint}   ${position(state.scroll, view.height, content.length)}`, view.width)];
}

function position(scroll: number, height: number, total: number): string {
  if (total === 0) return '0/0';
  return `${scroll + 1}-${Math.min(scroll + height, total)}/${total}`;
}

function fitted(text: string, width: number): string {
  const characters = [...text];
  return characters.length <= width ? text : `${characters.slice(0, Math.max(0, width - 1)).join('')}${ELLIPSIS}`;
}

function padded(text: string, width: number): string {
  return `${text}${' '.repeat(Math.max(0, width - [...text].length))}`;
}
