import path from 'node:path';
import {
  CUCUMBER_MODULE,
  ACTORS_MODULES,
  SEMANTIC_SYSTEM_MODULE,
  referencesModule,
} from '../../support/module-specifier';
import { blankComments } from './source-text';
import { findFeatureFiles, findStepFiles } from './feature-corpus';
import { diskSources, type ProjectSources } from './project-sources';

export interface Discovery {
  readonly featureFiles: readonly string[];
  readonly stepFiles: readonly string[];
  /**
   * Where the vocabulary of the steps is declared, apart from them: an operation imports `@semantic-cucumber/system`.
   * Resolving `inventory.reserveStock` needs the files where systems are declared, outside the steps.
   */
  readonly systemFiles: readonly string[];
  /** Every source file searched, whatever it imports: a channel is declared through an adapter package on a front. */
  readonly sourceFiles: readonly string[];
}

/**
 * Searches rather than defaults: a default `features/` on a project that keeps its scenarios elsewhere yields « 0 files
 * analysed, no inconsistency », a false green. Step definitions are recognised by importing Cucumber or our facade,
 * safer than guessing a folder and it skips unrelated application code.
 */
export function discover(root: string, sources: ProjectSources = diskSources): Discovery {
  const candidates = findStepFiles(root, sources);
  return {
    featureFiles: findFeatureFiles(root, sources),
    stepFiles: candidates.filter((file) => isStepFile(sources.read(file))),
    systemFiles: candidates.filter((file) => importsSystem(sources.read(file))),
    sourceFiles: candidates,
  };
}

function isStepFile(content: string): boolean {
  return (
    referencesModule(content, CUCUMBER_MODULE) ||
    importsTheLibrary(content)
  );
}

function importsTheLibrary(content: string): boolean {
  return ACTORS_MODULES.some((module) => referencesModule(content, module));
}

const STEP_DEFINITION = /\b(?:Given|When|Then|defineStep)\s*[.(<]/;

function declaresWithoutSteps(content: string): boolean {
  return importsTheLibrary(content) && !STEP_DEFINITION.test(blankComments(content));
}

function importsSystem(content: string): boolean {
  return referencesModule(content, SEMANTIC_SYSTEM_MODULE);
}

export function fromDirectory(root: string, features?: string, steps?: string, sources: ProjectSources = diskSources): Discovery {
  const featureRoot = path.resolve(root, features ?? '.');
  const stepRoot = path.resolve(root, steps ?? features ?? '.');

  const sourceFiles = findStepFiles(root, sources);

  return {
    featureFiles: findFeatureFiles(featureRoot, sources),
    stepFiles: findStepFiles(stepRoot, sources).filter((file) => isStepFile(sources.read(file))),
    // From the root, not the steps folder: operations, use cases and actors live in `semantics/`, outside the
    // definitions tree. A file of definitions left out by `steps` stays out, with the use cases it declares.
    systemFiles: sourceFiles.filter((file) => importsSystem(sources.read(file)) || declaresWithoutSteps(sources.read(file))),
    sourceFiles,
  };
}
