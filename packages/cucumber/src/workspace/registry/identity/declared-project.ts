import fs from 'node:fs';
import path from 'node:path';
import { configurationHides, usableRunConfig, type RunFileConfig } from '../../../configuration/project/run-config';
import { CONFIGURATION_FILE } from '../../../configuration/project/schema/configuration-file';
import { isProjectId } from './project-id';

/** What `semantic-cucumber.json` says of the project: the id it keeps for good, the name shown, free to change. */
export interface DeclaredProject {
  readonly id: string;
  readonly name?: string;
}

/** Why `project` cannot be read; none when it can, or is absent. */
export type ProjectProblem = 'withoutId' | 'unusableId' | 'emptyName';

export function projectProblemOf({ project }: RunFileConfig): ProjectProblem | undefined {
  if (project === undefined) return undefined;
  if (project.id === undefined) return 'withoutId';
  if (!isProjectId(project.id)) return 'unusableId';
  return project.name?.trim() === '' ? 'emptyName' : undefined;
}

interface Reading {
  readonly stamp: string;
  readonly unusable: boolean;
  /** Under an unusable file, what it last declared: a file being edited does not move the project. */
  readonly declared?: DeclaredProject;
}

const readings = new Map<string, Reading>();

export function projectDeclaredIn(folder: string): DeclaredProject | undefined {
  return readingOf(folder)?.declared;
}

/** Whether the file is there and never said which project this is: nothing may then be kept under a guess. */
export function identityIsUnknown(folder: string): boolean {
  const reading = readingOf(folder);
  return reading?.unusable === true && reading.declared === undefined;
}

function readingOf(folder: string): Reading | undefined {
  const stamp = stampOf(path.join(folder, CONFIGURATION_FILE));
  if (stamp === undefined) return undefined;
  const former = readings.get(folder);
  if (former?.stamp === stamp) return former;
  const reading = read(folder, stamp, former?.declared);
  readings.set(folder, reading);
  return reading;
}

function read(folder: string, stamp: string, former: DeclaredProject | undefined): Reading {
  const config = usableRunConfig(folder);
  if (configurationHides(folder, 'project') || projectProblemOf(config) !== undefined) return { stamp, unusable: true, ...(former === undefined ? {} : { declared: former }) };
  if (config.project === undefined) return { stamp, unusable: false };
  const { id, name } = config.project;
  return { stamp, unusable: false, declared: { id, ...(name === undefined ? {} : { name: name.trim() }) } };
}

function stampOf(file: string): string | undefined {
  try {
    const { mtimeMs, ctimeMs, size, ino } = fs.statSync(file);
    return [mtimeMs, ctimeMs, size, ino].join(' ');
  } catch {
    return undefined;
  }
}
