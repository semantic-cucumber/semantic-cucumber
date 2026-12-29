import { type SqlDriver } from '@semantic-cucumber/system';
import { type Instances, type TableFingerprints, fingerprintTables, movedTables } from '@semantic-cucumber/system/internal';
import type { SystemRegistry } from '../../systems/systems';
import type { UndeclaredWatch } from './undeclared-watch';
import { bareNameOf, ignoredTables } from '../touches/table-names';
import type { WatchCost } from '../watch-cost';
import type { UndeclaredTable } from '../../../model/facts/run/observed-run';
import type { WatchUndeclaredSettings } from '../../../configuration/project/run-config';

interface WatchedDatabase {
  readonly instance: string;
  readonly driver: SqlDriver;
  readonly tables: readonly string[];
}

export class UndeclaredTables implements UndeclaredWatch<UndeclaredTable> {
  private databases?: Promise<readonly WatchedDatabase[]>;
  private before = new Map<string, TableFingerprints>();
  private after = new Map<string, TableFingerprints>();

  constructor(
    private readonly settings: WatchUndeclaredSettings,
    private readonly drivers: () => Instances<SqlDriver>,
    private readonly systems: Pick<SystemRegistry, 'declaredStates'>,
    private readonly cost?: WatchCost,
  ) {}

  async baseline(): Promise<void> {
    this.after.clear();
    this.before = await this.fingerprint();
  }

  async snapshot(): Promise<void> {
    if (this.before.size === 0) return;
    this.after = await this.fingerprint();
  }

  moved(): readonly UndeclaredTable[] {
    const moved = [...this.after].flatMap(([instance, after]) =>
      movedTables(this.before.get(instance) ?? new Map(), after).map((table) => ({ database: instance, ...table })),
    );
    for (const table of moved) this.cost?.written({ name: costNameOf(table.database, table.table) });
    return moved;
  }

  private async fingerprint(): Promise<Map<string, TableFingerprints>> {
    const fingerprints = new Map<string, TableFingerprints>();
    for (const { instance, driver, tables } of await this.watchedDatabases()) {
      const ofDatabase = new Map<string, string>();
      for (const table of tables) {
        const read = () => fingerprintTables(driver, [table]);
        const fingerprint = await (this.cost === undefined ? read() : this.cost.time({ name: costNameOf(instance, table) }, read));
        for (const entry of fingerprint) ofDatabase.set(...entry);
      }
      fingerprints.set(instance, ofDatabase);
    }
    return fingerprints;
  }

  private watchedDatabases(): Promise<readonly WatchedDatabase[]> {
    if (this.settings.tables === false) return Promise.resolve([]);
    return (this.databases ??= this.listUndeclared());
  }

  private async listUndeclared(): Promise<readonly WatchedDatabase[]> {
    const ignored = ignoredTables(this.settings.ignore ?? []);
    const databases: WatchedDatabase[] = [];
    for (const [instance, driver] of Object.entries(this.drivers())) {
      const declared = this.declaredTablesIn(instance);
      const listed = await driver.tables();
      const tables = listed.filter((table) => !declared.has(table) && !ignored(table));
      if (tables.length > 0) databases.push({ instance, driver, tables });
    }
    return databases;
  }

  private declaredTablesIn(instance: string): ReadonlySet<string> {
    return new Set(
      this.systems.declaredStates()
        .map((state) => state.storedTable)
        .filter((stored) => stored?.instance === instance)
        .map((stored) => bareNameOf(stored!.table)),
    );
  }
}

function costNameOf(instance: string, table: string): string {
  return `${instance}:${table}`;
}
