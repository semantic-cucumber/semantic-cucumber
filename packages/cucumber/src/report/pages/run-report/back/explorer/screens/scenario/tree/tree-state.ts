import { domainNodeOf, useCaseNodeOf, type ScenarioPath } from './scenario-tree';

export interface TreeFilter {
  readonly text: string;
  readonly actor: string;
  readonly status: string;
}

export const NO_TREE_FILTER: TreeFilter = { text: '', actor: '', status: '' };

export interface TreeState extends TreeFilter {
  readonly open: readonly string[];
  readonly current: string | null;
  /** The scenario shown was picked in the tree: what the reader opened there stays open. */
  readonly pickedInTree: boolean;
}

export const CLOSED_TREE: TreeState = { open: [], current: null, ...NO_TREE_FILTER, pickedInTree: false };

export function treeNodeToggled(tree: TreeState, node: string): TreeState {
  const open = tree.open.includes(node) ? tree.open.filter((one) => one !== node) : [...tree.open, node];
  return { ...tree, open };
}

export function treeFiltered(tree: TreeState, change: Partial<TreeFilter>): TreeState {
  return { ...tree, ...change };
}

export function treePickedIn(tree: TreeState): TreeState {
  return { ...tree, pickedInTree: true };
}

/** A scenario reached from elsewhere unfolds the tree down to it alone; one picked in the tree keeps what the reader opened. */
export function treeFollowing(tree: TreeState, key: string, path: ScenarioPath | undefined): TreeState {
  if (key === tree.current) return tree;
  const unfolded = path ? [domainNodeOf(path.domain), useCaseNodeOf(path.domain, path.place)] : [];
  return { ...tree, current: key, open: tree.pickedInTree ? tree.open : unfolded, pickedInTree: false };
}
