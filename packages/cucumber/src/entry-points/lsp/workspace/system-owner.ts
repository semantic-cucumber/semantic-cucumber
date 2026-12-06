import type { SystemSite } from '../../../analysis/declarations/system-sites';
import { owns } from '../../../vocabulary/system-ownership';

/** `db:shipments.shipments` belongs to the system declared `db:shipments`: the longest canonical name it starts with. */
export function systemOwner(key: string, systems: readonly SystemSite[]): SystemSite | undefined {
  return systems
    .filter((system) => system.canonicalName !== undefined && owns(system.canonicalName, key))
    .sort((left, right) => (right.canonicalName?.length ?? 0) - (left.canonicalName?.length ?? 0))[0];
}
