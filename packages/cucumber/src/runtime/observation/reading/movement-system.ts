import { declaredViews, descendantsOf, hasMoved, isComposite, movedPartsOf, sourceOf, viewsBuiltLate } from '@semantic-cucumber/system/internal';
import { owns } from '../../../vocabulary/system-ownership';
import { ownerOf } from '../../systems/holding-view';
import type { Movement } from '../observation';

type Observed = Movement['system'];
export type HoldingViews = readonly { readonly name: string }[];

export function viewsOfSuite(): HoldingViews {
  return [...declaredViews().map(({ view }) => view), ...viewsBuiltLate()] as HoldingViews;
}

/**
 * Parts gathered under a name that is not their system's, moved apart: one movement per part that moved. A project
 * names such a gathering as it likes, and the report would take that name for a system.
 */
export function movementsBySystem(movement: Movement, views: HoldingViews): readonly Movement[] {
  if (!isComposite(movement.delta) || namesItsSystem(movement.system, views)) return [movement];
  const parts = new Map(descendantsOf(movement.system).map((part) => [part.name, part]));
  const moved = Object.entries(movement.delta.byLeaf).filter(([, delta]) => hasMoved(delta));
  if (!moved.every(([name]) => parts.has(name))) return [movement];
  return moved.flatMap(([name, delta]) => movementsBySystem({ ...movement, system: parts.get(name) as Observed, delta }, views));
}

// A derived slice moves with what it reads: parts gathered under another name go to the one system, or view, holding them all.
export function systemKeyOf(system: Observed, views: HoldingViews): string {
  const read = rootSourceOf(system);
  if (namesItsSystem(read, views)) return ownKeyOf(read) ?? read.name;
  const parts = leavesUnder(read);
  return oneOf(parts.map((part) => ownKeyOf(rootSourceOf(part)) ?? part.name)) ?? oneOf(parts.map((part) => ownerOf(part, views)?.name)) ?? read.name;
}

/** A slice under a name of its own says nothing of what it read: its operations are kept, so each output finds its own. */
export function partsReadUnderFreeName({ system, delta }: Movement, views: HoldingViews): readonly string[] | undefined {
  const read = rootSourceOf(system);
  if (namesItsSystem(read, views)) return undefined;
  const carried = carriedBy(delta, leavesUnder(read));
  return carried.length === 0 ? undefined : carried;
}

// A delta may say nothing of its parts, a count for one: only a slice reading one operation alone is then certain.
function carriedBy(delta: unknown, parts: readonly Observed[]): readonly string[] {
  const moved = movedPartsOf(delta) ?? (parts.length === 1 ? parts.map((part) => part.name) : []);
  return parts.filter((part) => ownKeyOf(part) !== undefined && moved.includes(part.name)).map((part) => part.name);
}

// A view's topics do not carry its name: only the view tells that a gathering named after it names them.
function namesItsSystem(system: Observed, views: HoldingViews): boolean {
  return leavesUnder(system).every((part) => {
    const key = ownKeyOf(part);
    return key === undefined ? owns(system.name, part.name) || ownerOf(part, views)?.name === system.name : key === system.name;
  });
}

function leavesUnder(system: Observed): readonly Observed[] {
  return descendantsOf(system).filter((part) => descendantsOf(part).length === 0) as readonly Observed[];
}

function ownKeyOf(system: Observed): string | undefined {
  const { systemKey } = system as { systemKey?: unknown };
  return typeof systemKey === 'string' ? systemKey : undefined;
}

function rootSourceOf(system: Observed): Observed {
  const source = sourceOf(system as Parameters<typeof sourceOf>[0]);
  return source === undefined ? system : rootSourceOf(source as Observed);
}

function oneOf(values: readonly (string | undefined)[]): string | undefined {
  return new Set(values).size === 1 ? values[0] : undefined;
}
