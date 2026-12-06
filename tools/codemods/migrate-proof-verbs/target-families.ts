import { readSystemFamilies } from '../../../packages/cucumber/src/analysis/declarations/families';
import { readOperationBindings } from '../../../packages/cucumber/src/analysis/phrases/operations';
import { readPages } from '../../../packages/cucumber/src/analysis/declarations/pages';
import type { SemanticFamily } from '../../../packages/system/src/core/system';

/** The family of a target as the steps name it (`ordersDb.tables.orders.updated`), or nothing when no declaration says. */
export type FamilyOf = (target: string) => SemanticFamily | undefined;

const FAMILY_OF_SYSTEM: Readonly<Record<string, SemanticFamily>> = {
  database: 'stored',
  cache: 'stored',
  mail: 'message',
  event: 'message',
  push: 'message',
};

const BROWSER_SNAPSHOTS = ['Browser.route', 'Browser.storage', 'Browser.cookies'];

/**
 * Reads the declarations as the report reads them: a system by its family, an operation by the system declaring it,
 * a page element by its kind, a derived slice by its source. The longest declared prefix of a target decides.
 */
export function targetFamilies(sources: readonly string[]): FamilyOf {
  const declared = new Map<string, SemanticFamily>(BROWSER_SNAPSHOTS.map((snapshot) => [snapshot, 'state']));
  const derivedFrom = new Map<string, string>();

  for (const source of sources) {
    for (const binding of readOperationBindings(source)) declared.set(binding.variable, 'call');
    // After the bindings: a mailbox is declared with operations, and its family says they are messages.
    for (const system of readSystemFamilies(source)) {
      const family = FAMILY_OF_SYSTEM[system.family];
      if (family !== undefined) declared.set(system.variable, family);
    }
    for (const page of readPages(source)) {
      for (const region of page.regions) {
        const element = `${page.variable}.${region.key}`;
        declared.set(element, region.kind === 'TOASTER' ? 'shown' : 'state');
        if (region.kind === 'TOASTER') {
          declared.set(`${element}.shown`, 'state');
          declared.set(`${element}.visible`, 'state');
        }
      }
    }
    for (const [, variable, origin] of source.matchAll(/\b(?:const|let)\s+([\w$]+)\s*=\s*derived\(\s*([\w$.]+)/g)) {
      if (variable !== undefined && origin !== undefined) derivedFrom.set(variable, origin);
    }
  }

  const familyOf: FamilyOf = (target) => {
    const prefix = [...declared.keys()].filter((name) => target === name || target.startsWith(`${name}.`)).sort((a, b) => b.length - a.length)[0];
    if (prefix !== undefined) return declared.get(prefix);
    const origin = derivedFrom.get(target);
    return origin === undefined || origin === target ? undefined : familyOf(origin);
  };
  return familyOf;
}
