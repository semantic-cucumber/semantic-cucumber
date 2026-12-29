import { isApiOperation, sourceOf } from '@semantic-cucumber/system/internal';
import { elementOf } from '../front/elements/element-handles';
import { ownerOf } from './holding-view';

type View = { readonly name: string };

/** The part of a target that no declared system holds, although it stands for one: the report could only guess it. */
export function unheldPartOf(target: unknown, views: readonly View[]): object | undefined {
  if (typeof target !== 'object' || target === null) return undefined;
  // Told first: a deferred element drives the browser as soon as anything else of it is read.
  if (elementOf(target) !== undefined || isHeld(target, views) || isReadOffThePage(target)) return undefined;
  const source = sourceOf(target as Parameters<typeof sourceOf>[0]);
  if (source !== undefined) return unheldPartOf(source, views);
  const { leaves } = target as { leaves?: unknown };
  if (!Array.isArray(leaves)) return target;
  return leaves.map((leaf) => unheldPartOf(leaf, views)).find((part) => part !== undefined);
}

function isHeld(target: object, views: readonly View[]): boolean {
  return views.includes(target as View) || isApiOperation(target) || ownerOf(target, views) !== undefined;
}

// What a page or the browser shows belongs to no system by nature.
function isReadOffThePage(target: object): boolean {
  const { readsPresent, keptByTheBrowser, semanticFamily } = target as { readsPresent?: unknown; keptByTheBrowser?: unknown; semanticFamily?: unknown };
  return semanticFamily === 'shown' || (readsPresent === true && keptByTheBrowser !== true);
}
