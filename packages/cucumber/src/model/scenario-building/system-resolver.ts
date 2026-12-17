import type { SystemFamily } from '../../analysis/declarations/families';
import { resolveObservedOperation, type OperationBinding, type OperationDeclarationInfo, type ResolvedOperation } from '../../analysis/phrases/operations';
import type { OutboundEffect } from '../scenario-model';

const PARTNER: Pick<OutboundEffect, 'family' | 'icon'> = { family: 'partner', icon: '↗' };

/**
 * The family of an operation's system, otherwise partner. A mail sent is still an HTTP call, but its system is a
 * `MailboxSystem`, so it shows ✉️, not ↗: set by the system's class, never by a string written on the operation.
 */
export function operationFamily(system: string, families: readonly SystemFamily[]): Pick<OutboundEffect, 'family' | 'icon'> {
  const owner = families.find((candidate) => candidate.system === system);
  return owner === undefined ? PARTNER : { family: owner.family, icon: owner.icon };
}

/** What a step names (`carrierApi.createLabel`, `mailbox`, `shippingDb.tables.shipment`) as the systems the corpus declares. */
export class SystemResolver {
  constructor(
    private readonly operations: readonly OperationDeclarationInfo[],
    private readonly bindings: readonly OperationBinding[],
    private readonly families: readonly SystemFamily[],
  ) {}

  operation(observes: string): ResolvedOperation | undefined {
    return resolveObservedOperation(observes, this.operations, this.bindings);
  }

  // Resolving the system is what groups two operations of the same third party under one line.
  systemOf(observes: string): string {
    return this.declaredSystemOf(observes) ?? observes.split('.')[0] ?? observes;
  }

  isDeclared(observes: string): boolean {
    return this.declaredSystemOf(observes) !== undefined;
  }

  // Unresolved, the raw identifier is matched by the report on the operation name (its last segment).
  dependencyKey(observes: string): string {
    const resolved = this.operation(observes);
    return resolved === undefined ? (this.wholeSystemOf(observes) ?? observes) : `${resolved.system}:${resolved.operation}`;
  }

  /** By its name (`mailbox`) or by a slice it exposes (`orderEvents.published`, a bus property). */
  familyNamedBy(observes: string): SystemFamily | undefined {
    return this.families.find((candidate) => observes === candidate.variable || observes.startsWith(`${candidate.variable}.`));
  }

  familyOf(system: string): Pick<OutboundEffect, 'family' | 'icon'> {
    return operationFamily(system, this.families);
  }

  emits(system: string): boolean {
    return this.families.some((family) => family.system === system && family.outbound);
  }

  private declaredSystemOf(observes: string): string | undefined {
    return this.operation(observes)?.system ?? this.familyNamedBy(observes)?.system ?? this.wholeSystemOf(observes);
  }

  // A system given whole (`Given.Fact(…, carrierApi, …)`) is named as declared, never by its variable.
  private wholeSystemOf(observes: string): string | undefined {
    return this.bindings.find((binding) => binding.variable === observes)?.system;
  }
}
