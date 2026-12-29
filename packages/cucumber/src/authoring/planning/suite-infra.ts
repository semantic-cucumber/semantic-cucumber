import fs from 'node:fs';
import { readInfra } from '../../analysis/declarations/infra';
import type { SemanticsLayout } from '../templates/layout';
import type { InfraKind } from './request';

/** What the suite tests, when the infra of its `init.ts` tells. */
export function infraOfSuite({ initFile }: SemanticsLayout): InfraKind | undefined {
  if (initFile === undefined) return undefined;
  return readInfra([{ file: initFile, source: fs.readFileSync(initFile, 'utf8') }], (module) => (fs.existsSync(module) ? fs.readFileSync(module, 'utf8') : undefined))?.shape;
}
