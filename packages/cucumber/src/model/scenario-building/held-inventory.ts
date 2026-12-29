import { familyInfoOf, type SystemFamily } from '../../analysis/declarations/families';
import type { OperationBinding, OperationDeclarationInfo } from '../../analysis/phrases/operations';
import type { HeldView } from '../facts/run/held-systems';

export interface SystemInventory {
  readonly operations: readonly OperationDeclarationInfo[];
  readonly bindings: readonly OperationBinding[];
  readonly families: readonly SystemFamily[];
}

// The views replace what the sources read: a variable name read for a system would otherwise show beside it.
export function inventoryOfViews(views: readonly HeldView[], read: SystemInventory): SystemInventory {
  const built = new Set(views.map((view) => view.system));
  const shared = variablesOfSeveralSystems([...read.families, ...read.bindings]);
  const readBindings = read.bindings.filter((binding) => built.has(binding.system) && !shared.has(binding.variable));
  const ownName = read.families.filter((family) => !shared.has(family.variable));
  const viewFamilies = views.flatMap((view) => familyOf(view, ownName));
  return {
    operations: [...views.flatMap(operationsOf), ...read.operations],
    bindings: [...readBindings, ...views.flatMap((view) => bindingOf(view, readBindings))],
    families: [...viewFamilies, ...ownName.filter((family) => (family.family === 'ui' || built.has(family.system)) && !isStated(family, viewFamilies))],
  };
}

function isStated({ system, variable }: SystemFamily, families: readonly SystemFamily[]): boolean {
  return families.some((family) => family.system === system && family.variable === variable);
}

// Under a shared name, two systems would be keyed, and their effects recorded, as one.
function variablesOfSeveralSystems(declared: readonly { readonly variable: string; readonly system: string }[]): ReadonlySet<string> {
  const systemOf = new Map(declared.map(({ variable, system }) => [variable, system]));
  return new Set(declared.filter(({ variable, system }) => systemOf.get(variable) !== system).map(({ variable }) => variable));
}

function familyOf({ system, family, slices, topics, messages }: HeldView, read: readonly SystemFamily[]): SystemFamily[] {
  const info = family === undefined ? undefined : familyInfoOf(family);
  if (info === undefined) return [];
  const variable = read.find((candidate) => candidate.system === system)?.variable ?? system;
  return [{ variable, system, ...info, ...(slices === undefined ? {} : { slices }), ...(topics === undefined ? {} : { topics }), ...(messages === undefined ? {} : { messages }) }];
}

function declarationName(system: string, operation: string): string {
  return `${system}:${operation}`;
}

function operationsOf({ system, operations = {} }: HeldView): OperationDeclarationInfo[] {
  return Object.entries(operations).map(([key, operation]) => ({ name: declarationName(system, key), ...operation }));
}

function bindingOf({ system, backend, operations }: HeldView, read: readonly OperationBinding[]): OperationBinding[] {
  if (operations === undefined) return [];
  return [
    {
      variable: read.find((binding) => binding.system === system)?.variable ?? system,
      system,
      ...(backend === undefined ? {} : { backend }),
      view: backend === undefined ? system : system.slice(backend.length + 1),
      operations: Object.fromEntries(Object.keys(operations).map((key) => [key, declarationName(system, key)])),
    },
  ];
}
