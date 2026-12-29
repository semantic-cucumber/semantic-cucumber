import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HOLES_FORMAT } from '../../packages/cucumber/src/entry-points/cli/commands/holes-command';
import { FACTS_FORMAT } from '../../packages/cucumber/src/model/facts/run/persisted-model';
import { RUN_FORMAT } from '../../packages/cucumber/src/model/facts/run/run-file';
import { STORE_FORMAT } from '../../packages/cucumber/src/workspace/history/store-format';
import { SNAPSHOT_FORMAT } from '../../packages/cucumber/src/workspace/history/trends/project-snapshot';
import { REGISTRY_FORMAT } from '../../packages/cucumber/src/workspace/registry/registry-file';
import { SEQUENCE_FORMAT } from '../../packages/sequence-format/src/sequence';
import { shapesOf, type PersistedType, type Shape } from './persisted-shapes';

export const FROZEN_FORMATS_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'formats.json');

const SOURCES = 'packages/cucumber/src';

const PERSISTED: Readonly<Record<string, PersistedType & { readonly format: number }>> = {
  run: { file: `${SOURCES}/model/facts/run/run-file.ts`, type: 'RunFile', format: RUN_FORMAT },
  model: { file: `${SOURCES}/model/facts/run/persisted-model.ts`, type: 'PersistedModel', format: FACTS_FORMAT },
  historyLine: { file: `${SOURCES}/workspace/history/trends/project-snapshot.ts`, type: 'ProjectSnapshot', format: SNAPSHOT_FORMAT },
  storedProject: { file: `${SOURCES}/workspace/history/project-store.ts`, type: 'StoredProject', format: STORE_FORMAT },
  lastRunDate: { file: `${SOURCES}/workspace/history/branches/kept-runs.ts`, type: 'RunOrigin', format: STORE_FORMAT },
  sharedRepository: { file: `${SOURCES}/workspace/sharing/hub-descriptor.ts`, type: 'HubFile', format: STORE_FORMAT },
  registry: { file: `${SOURCES}/workspace/registry/registry-file.ts`, type: 'RegistryFile', format: REGISTRY_FORMAT },
  sequenceTrace: { file: 'packages/sequence-format/src/sequence.ts', type: 'SequenceTraceLine', format: SEQUENCE_FORMAT },
  runTimings: { file: `${SOURCES}/configuration/project/run-timings.ts`, type: 'RunTimings', format: 1 },
  holes: { file: `${SOURCES}/entry-points/cli/commands/holes-command.ts`, type: 'PrintedHoles', format: HOLES_FORMAT },
};

export interface CurrentFormat {
  readonly format: number;
  readonly shape: Shape;
}

/** `released`: the last number a published version wrote; none before a first release. */
export interface FrozenFormat extends CurrentFormat {
  readonly released: number | null;
}

export type Verdict = 'same' | 'freeze-again' | 'raise-the-number';

export function currentFormats(): Readonly<Record<string, CurrentFormat>> {
  const shapes = shapesOf(PERSISTED);
  return Object.fromEntries(Object.entries(PERSISTED).map(([name, { format }]) => [name, { format, shape: shapes[name]! }]));
}

export function frozenFormats(): Readonly<Record<string, FrozenFormat>> {
  return JSON.parse(fs.readFileSync(FROZEN_FORMATS_FILE, 'utf8')) as Record<string, FrozenFormat>;
}

/**
 * What a change of shape asks. A number a published version wrote stands for one shape: the files it left are read by
 * it. Only a field that may be absent joins it, which the published version keeps without reading it.
 */
export function verdictOf(frozen: FrozenFormat | undefined, current: CurrentFormat): Verdict {
  if (frozen === undefined) return 'freeze-again';
  if (frozen.format === current.format && JSON.stringify(frozen.shape) === JSON.stringify(current.shape)) return 'same';
  return current.format === frozen.released && !onlyAdds(frozen.shape, current.shape) ? 'raise-the-number' : 'freeze-again';
}

function onlyAdds(former: Shape, current: Shape): boolean {
  return Object.entries(former).every(([type, fields]) => {
    const now = current[type];
    if (typeof fields === 'string' || typeof now === 'string' || now === undefined) return fields === now;
    return Object.entries(fields).every(([field, value]) => now[field] === value) && Object.keys(now).every((field) => field in fields || field.endsWith('?'));
  });
}

/** Freezes the current shapes; refuses, and names them, those whose number must rise first. */
export function frozenAgain(frozen: Readonly<Record<string, FrozenFormat>>, current: Readonly<Record<string, CurrentFormat>>): { readonly formats: Readonly<Record<string, FrozenFormat>> } | { readonly refused: readonly string[] } {
  const refused = Object.keys(current).filter((name) => verdictOf(frozen[name], current[name]!) === 'raise-the-number');
  if (refused.length > 0) return { refused };
  return { formats: Object.fromEntries(Object.entries(current).map(([name, format]) => [name, { format: format.format, released: frozen[name]?.released ?? null, shape: format.shape }])) };
}

/** Once a version is published, the numbers it writes stand for one shape. */
export function asReleased(frozen: Readonly<Record<string, FrozenFormat>>): Readonly<Record<string, FrozenFormat>> {
  return Object.fromEntries(Object.entries(frozen).map(([name, format]) => [name, { ...format, released: format.format }]));
}
