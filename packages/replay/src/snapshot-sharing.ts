import { createHash } from 'node:crypto';
import type { Adapters } from '@semantic-cucumber/system/adapters';

import { restoreSnapshot, type SharedNode } from './snapshot-restore';

export { restoreSnapshot, type SharedNode };

/** A snapshot kept in a shared node table: only the hash of its root travels with the keyframe. */
export interface SharedSnapshot {
  readonly shared: string;
}


/** The part of an rrweb serialized node this module reads. */
interface SerializedNode {
  readonly id?: number;
  readonly rootId?: number;
  readonly childNodes?: readonly SerializedNode[];
  readonly [field: string]: unknown;
}

/**
 * Keeps every distinct subtree of a run's snapshots once. Keyframes repeat
 * almost all of the page — the header, the untouched columns, the scenario's starting page — so a
 * keyframe becomes a root hash into a table shared by the whole run.
 *
 * rrweb ids are left out of the hashes, or no two frames would share anything: `restoreSnapshot`
 * numbers nodes again in pre-order, and the ids a keyframe refers to (gesture target, drop zone,
 * highlights, action elements) are rewritten to those positions here, so they designate the same element after.
 */
export class SharedNodeTable {
  private readonly table = new Map<string, SharedNode>();

  share<Keyframe extends Adapters.DomKeyframe>(keyframe: Keyframe): Keyframe {
    if (typeof keyframe.snapshot !== 'object' || keyframe.snapshot === null) return keyframe;
    const positions = preorderPositions(keyframe.snapshot as SerializedNode);
    const root = this.store(keyframe.snapshot as SerializedNode, positions);
    const snapshot: SharedSnapshot = { shared: root };
    const { gesture, highlights, interactives } = keyframe;
    return {
      ...keyframe,
      snapshot,
      ...(gesture !== undefined
        ? {
            gesture: {
              ...gesture,
              target: atPosition(gesture.target, positions),
              ...(gesture.destination !== undefined ? { destination: atPosition(gesture.destination, positions) } : {}),
            },
          }
        : {}),
      ...(highlights !== undefined
        ? { highlights: highlights.map((highlight) => ({ ...atPosition(highlight, positions), matched: highlight.matched })) }
        : {}),
      ...(interactives !== undefined ? { interactives: interactives.map((interactive) => atPosition(interactive, positions)) } : {}),
    };
  }

  /** The table, by hash: what a reader needs to restore any keyframe shared through it. */
  nodes(): Readonly<Record<string, SharedNode>> {
    return Object.fromEntries(this.table);
  }

  private store(node: SerializedNode, positions: ReadonlyMap<number, number>): string {
    const shared: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(node)) {
      if (field === 'id' || field === 'childNodes') continue;
      shared[field] = field === 'rootId' && typeof value === 'number' ? positions.get(value) : value;
    }
    if (node.childNodes !== undefined) shared.c = node.childNodes.map((child) => this.store(child, positions));
    // 64 bits: a collision is out of reach for the tens of thousands of nodes a run holds.
    const hash = createHash('sha1').update(JSON.stringify(shared)).digest('hex').slice(0, 16);
    if (!this.table.has(hash)) this.table.set(hash, shared);
    return hash;
  }
}

/** A keyframe as it was captured, its snapshot restored from the table it was shared through. */
export function restoreKeyframe<Keyframe extends Adapters.DomKeyframe>(keyframe: Keyframe, nodes: Readonly<Record<string, SharedNode>>): Keyframe {
  const snapshot = keyframe.snapshot as Partial<SharedSnapshot> | null;
  if (typeof snapshot !== 'object' || snapshot === null || typeof snapshot.shared !== 'string') return keyframe;
  return { ...keyframe, snapshot: restoreSnapshot(snapshot.shared, nodes) };
}


function preorderPositions(root: SerializedNode): Map<number, number> {
  const positions = new Map<number, number>();
  let next = 1;
  const visit = (node: SerializedNode): void => {
    if (typeof node.id === 'number') positions.set(node.id, next);
    next += 1;
    for (const child of node.childNodes ?? []) visit(child);
  };
  visit(root);
  return positions;
}

// An id missing from the snapshot keeps only its box: better no node than the wrong one.
function atPosition<Located extends Adapters.ReplayTarget>(located: Located, positions: ReadonlyMap<number, number>): Located {
  if (located.nodeId === undefined) return located;
  const position = positions.get(located.nodeId);
  const { nodeId: _captured, ...rest } = located;
  return (position === undefined ? rest : { ...rest, nodeId: position }) as Located;
}
