import type { StepDeclaration } from '../../analysis/declarations/step-declarations';
import type { HeldSystems } from '../facts/run/held-systems';
import { withHeldPhrases } from './held-declarations';
import { inventoryOfViews, type SystemInventory } from './held-inventory';
import type { ResolvedDeclaration } from './resolved-declaration';
import { SystemResolver } from './system-resolver';

export interface SystemsOfSteps extends SystemInventory {
  readonly declarations: readonly ResolvedDeclaration[];
}

export function withHeldSystems(read: SystemInventory & { readonly declarations: readonly StepDeclaration[] }, held: HeldSystems | undefined): SystemsOfSteps {
  if (held === undefined) return read;
  const inventory = inventoryOfViews(held.views, read);
  const resolver = new SystemResolver(inventory.operations, inventory.bindings, inventory.families);
  return { ...inventory, declarations: withHeldPhrases(read.declarations, held.phrases, resolver) };
}
