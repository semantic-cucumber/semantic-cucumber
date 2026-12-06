import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseStore, InfraKind } from '../../../../authoring/planning/request';

const DETECTED_FAMILIES = ['mysql', 'postgres', 'mongo', 'kafka', 'rabbitmq', 'redis'] as const;
export type DetectedFamily = (typeof DETECTED_FAMILIES)[number];

export interface InstalledDriver {
  readonly family: DetectedFamily;
  readonly driver: string;
  /** The packages between the project and the driver: none when the project depends on it. */
  readonly through: readonly string[];
}

export type FamilyProofs = Partial<Record<DetectedFamily, readonly string[]>>;

export interface SystemProposal extends InstalledDriver {
  readonly proofs: readonly string[];
  readonly ticked: boolean;
}

const DRIVERS: Readonly<Record<DetectedFamily, readonly string[]>> = {
  mysql: ['mysql2', 'mysql'],
  postgres: ['pg'],
  mongo: ['mongodb', 'mongoose'],
  kafka: ['kafkajs', '@confluentinc/kafka-javascript', 'node-rdkafka'],
  rabbitmq: ['amqplib', 'amqp-connection-manager'],
  redis: ['redis', 'ioredis'],
};
const FAMILY_OF_DRIVER = new Map(Object.entries(DRIVERS).flatMap(([family, drivers]) => drivers.map((driver) => [driver, family as DetectedFamily])));

const VARIABLE_NAMES: Readonly<Record<DetectedFamily, RegExp>> = {
  mysql: /MYSQL/,
  postgres: /POSTGRES|^PG(HOST|DATABASE|USER|PORT)$/,
  mongo: /MONGO/,
  kafka: /KAFKA/,
  rabbitmq: /RABBIT|AMQP/,
  redis: /REDIS/,
};
const GENERIC_SQL_VARIABLE = /^(DB_HOST|DB_NAME|DATABASE_URL|DATABASE_HOST)$/;
const SQL_FAMILIES: readonly DetectedFamily[] = ['mysql', 'postgres'];
const IMAGES: Readonly<Record<DetectedFamily, RegExp>> = {
  mysql: /image:\s*["']?[\w./-]*(mysql|mariadb)/,
  postgres: /image:\s*["']?[\w./-]*postgres/,
  mongo: /image:\s*["']?[\w./-]*mongo/,
  kafka: /image:\s*["']?[\w./-]*(kafka|redpanda)/,
  rabbitmq: /image:\s*["']?[\w./-]*rabbitmq/,
  redis: /image:\s*["']?[\w./-]*redis/,
};
const ADDRESSES: Readonly<Record<DetectedFamily, RegExp>> = {
  mysql: /mysql:\/\//,
  postgres: /postgres(ql)?:\/\//,
  mongo: /mongodb(\+srv)?:\/\//,
  kafka: /kafka:\/\//,
  rabbitmq: /amqps?:\/\//,
  redis: /rediss?:\/\//,
};
const READ_VARIABLE = /process\.env(?:\.|\[['"])([A-Z][A-Z0-9_]*)/g;
const SKIPPED_FOLDERS = new Set(['node_modules', 'dist', 'reports', 'coverage', '.git', 'semantics']);
const READ_FILES = /\.(ts|js|mjs|cjs|json|ya?ml)$|^\.env/;
const COMPOSE_FILE = /^(docker-)?compose.*\.ya?ml$/;
const COMPOSE_LEVELS = 3;
const MAX_FOLDER_DEPTH = 8;
const MAX_PACKAGES = 5000;
const PLAYWRIGHT_PACKAGES = ['@playwright/test', 'playwright'];

interface Manifest {
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly devDependencies?: Readonly<Record<string, string>>;
  readonly optionalDependencies?: Readonly<Record<string, string>>;
}

export function installedDrivers(projectRoot: string): InstalledDriver[] {
  const direct = Object.keys(dependenciesOf(readManifest(path.join(projectRoot, 'package.json')), true));
  const found = new Map<string, InstalledDriver>();
  const visited = new Set<string>();
  const queue = direct.map((name) => ({ name, from: projectRoot, through: [] as string[] }));
  for (let next = queue.shift(); next !== undefined && visited.size < MAX_PACKAGES; next = queue.shift()) {
    const { name, from, through } = next;
    const family = FAMILY_OF_DRIVER.get(name);
    const installed = installedManifest(name, from);
    if (installed === undefined) continue;
    if (family !== undefined && !found.has(name)) found.set(name, { family, driver: name, through });
    if (visited.has(installed)) continue;
    visited.add(installed);
    for (const dependency of Object.keys(dependenciesOf(readManifest(installed), false))) {
      queue.push({ name: dependency, from: path.dirname(installed), through: [...through, name] });
    }
  }
  return [...found.values()];
}

export function secondProofs(projectRoot: string): FamilyProofs {
  const proofs = new Map<DetectedFamily, string[]>();
  const add = (family: DetectedFamily, proof: string) => {
    const known = proofs.get(family) ?? [];
    if (!known.includes(proof)) proofs.set(family, [...known, proof]);
  };
  for (const file of projectFiles(projectRoot)) {
    const text = fs.readFileSync(file, 'utf8');
    const shown = path.relative(projectRoot, file).split(path.sep).join('/');
    for (const [, variable = ''] of text.matchAll(READ_VARIABLE)) {
      for (const family of DETECTED_FAMILIES) if (VARIABLE_NAMES[family].test(variable)) add(family, variable);
      if (GENERIC_SQL_VARIABLE.test(variable)) for (const family of SQL_FAMILIES) add(family, variable);
    }
    for (const family of DETECTED_FAMILIES) if (ADDRESSES[family].test(text)) add(family, `${shown}: ${family} address`);
  }
  for (const file of composeFiles(projectRoot)) {
    const text = fs.readFileSync(file, 'utf8');
    for (const family of DETECTED_FAMILIES) if (IMAGES[family].test(text)) add(family, path.relative(projectRoot, file).split(path.sep).join('/'));
  }
  return Object.fromEntries(proofs);
}

export function proposeSystems(drivers: readonly InstalledDriver[], proofs: FamilyProofs): SystemProposal[] {
  return drivers.map((driver) => {
    const confirming = proofs[driver.family] ?? [];
    return { ...driver, proofs: confirming, ticked: driver.through.length === 0 || confirming.length > 0 };
  });
}

export function storeShownBy(drivers: readonly InstalledDriver[]): DatabaseStore | undefined {
  const families = new Set(drivers.map((driver) => driver.family));
  const hasSql = SQL_FAMILIES.some((family) => families.has(family));
  return families.has('mongo') && !hasSql ? 'mongo' : undefined;
}

export function suggestedInfra(projectRoot: string): InfraKind {
  const declared = dependenciesOf(readManifest(path.join(projectRoot, 'package.json')), true);
  return PLAYWRIGHT_PACKAGES.some((name) => name in declared) ? 'front' : 'back';
}

function readManifest(file: string): Manifest {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as Manifest;
  } catch {
    return {};
  }
}

// An installed package's devDependencies are not installed with it; the project's own are, for its tests.
function dependenciesOf(manifest: Manifest, isProject: boolean): Readonly<Record<string, string>> {
  return { ...manifest.dependencies, ...manifest.optionalDependencies, ...(isProject ? manifest.devDependencies : {}) };
}

function installedManifest(name: string, from: string): string | undefined {
  for (let folder = from; ; folder = path.dirname(folder)) {
    const candidate = path.join(folder, 'node_modules', name, 'package.json');
    if (fs.existsSync(candidate)) return fs.realpathSync(candidate);
    if (path.dirname(folder) === folder) return undefined;
  }
}

function projectFiles(projectRoot: string): string[] {
  const files: string[] = [];
  const visit = (folder: string, depth: number): void => {
    if (depth > MAX_FOLDER_DEPTH) return;
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      if (SKIPPED_FOLDERS.has(entry.name)) continue;
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) visit(full, depth + 1);
      else if (entry.isFile() && READ_FILES.test(entry.name) && !entry.name.endsWith('lock.json')) files.push(full);
    }
  };
  visit(projectRoot, 0);
  return files;
}

function composeFiles(projectRoot: string): string[] {
  const files: string[] = [];
  for (let folder = projectRoot, level = 0; level < COMPOSE_LEVELS; folder = path.dirname(folder), level++) {
    for (const entry of fs.readdirSync(folder)) if (COMPOSE_FILE.test(entry)) files.push(path.join(folder, entry));
    if (path.dirname(folder) === folder) break;
  }
  return files;
}
