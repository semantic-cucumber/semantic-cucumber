import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runProcess, type ProcessOutcome } from './processes';
import type { ScratchProject } from './scratch-project';

export const ENTRY_POINT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'bin', 'semantic-cucumber.js');

/** The version the command played here was built with: the sources a test imports only know a development one. */
export const BUILT_VERSION = (JSON.parse(fs.readFileSync(path.join(path.dirname(ENTRY_POINT), '..', 'package.json'), 'utf8')) as { version: string }).version;

export function settingsFileOf(project: ScratchProject): string {
  return path.join(project.home, 'semantic-cucumber', 'config.json');
}

export function isolatedEnvironment(project: ScratchProject): NodeJS.ProcessEnv {
  const { FORCE_COLOR: _forced, ...inherited } = process.env;
  return {
    ...inherited,
    HOME: project.home,
    NO_COLOR: '1',
    SEMANTIC_CUCUMBER_NO_REGISTRY: '1',
    SEMANTIC_CUCUMBER_CONFIG_FILE: settingsFileOf(project),
  };
}

export function semanticCucumber(project: ScratchProject, ...args: string[]): Promise<ProcessOutcome> {
  return runProcess(process.execPath, [ENTRY_POINT, ...args], { cwd: project.root, env: isolatedEnvironment(project) });
}
