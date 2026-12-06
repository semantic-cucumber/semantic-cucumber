import fs from 'node:fs';
import path from 'node:path';
import { findSourceFiles } from '../source-files';
import { expressionLiteral, toCucumberExpression, type KeptReason } from './regex-to-expression';
import { regexStepDefinitions } from './step-definitions';

/** One step definition, and what becomes of its regular expression. */
export type StepExpression =
  | { readonly line: number; readonly regex: string; readonly converted: true; readonly expression: string; readonly parameterTypes: readonly string[] }
  | { readonly line: number; readonly regex: string; readonly converted: false; readonly reason: KeptReason; readonly detail?: string };

export interface FileExpressions {
  readonly file: string;
  readonly steps: readonly StepExpression[];
  /** The source with every convertible step rewritten. */
  readonly rewritten: string;
}

/** Every source of the project that defines a step with a regular expression, read before anything is written. */
export function planExpressionMigration(root: string): FileExpressions[] {
  return findSourceFiles(root).flatMap((file) => {
    const source = fs.readFileSync(file, 'utf8');
    const definitions = regexStepDefinitions(source);
    if (definitions.length === 0) return [];

    let rewritten = source;
    const steps: StepExpression[] = [];
    // From the end: an earlier rewrite would shift the offsets of the later ones.
    for (const definition of [...definitions].reverse()) {
      const regex = `/${definition.pattern}/${definition.flags}`;
      const conversion = toCucumberExpression(definition.pattern, definition.flags);
      if (conversion.converted) {
        rewritten = `${rewritten.slice(0, definition.start)}${expressionLiteral(conversion.expression)}${rewritten.slice(definition.end)}`;
      }
      steps.unshift({ line: definition.line, regex, ...conversion });
    }
    return [{ file: path.relative(root, file), steps, rewritten }];
  });
}

export function convertibleCount(plan: readonly FileExpressions[]): number {
  return plan.reduce((count, file) => count + file.steps.filter((step) => step.converted).length, 0);
}

export function writeExpressionMigration(root: string, plan: readonly FileExpressions[]): void {
  for (const file of plan) {
    if (file.steps.some((step) => step.converted)) fs.writeFileSync(path.join(root, file.file), file.rewritten);
  }
}
