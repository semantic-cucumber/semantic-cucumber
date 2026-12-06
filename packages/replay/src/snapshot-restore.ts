export { OPEN_POPOVER_ATTRIBUTE } from './open-popovers';

/** A serialized node without its id, its children named by their hashes (`c`). */
export type SharedNode = Readonly<Record<string, unknown>>;

/**
 * The serialized snapshot under `root`, its nodes numbered in pre-order from 1 — the positions
 * `SharedNodeTable` rewrote the keyframe's ids to. Free of Node: the report's components' script runs it in the page.
 */
export function restoreSnapshot(root: string, nodes: Readonly<Record<string, SharedNode>>): unknown {
  let next = 1;
  const restore = (hash: string): Record<string, unknown> => {
    const shared = nodes[hash] ?? {};
    const node: Record<string, unknown> = { id: next++ };
    for (const field of Object.keys(shared)) if (field !== 'c') node[field] = shared[field];
    const children = shared['c'] as readonly string[] | undefined;
    if (children !== undefined) node['childNodes'] = children.map(restore);
    return node;
  };
  return restore(root);
}
