import { operationDeclaration, type DeclaredOperation, type Indent } from '../templates/templates';
import { addImport, appendEntry, propertyOpening } from './source-edits';

const SYSTEM_LIBRARY = '@semantic-cucumber/system';

/**
 * The declaration of an external API with one more operation: declared above the system, listed in its `operations`,
 * `Operation` imported. Undefined when the system's declaration does not write its `operations` in place.
 */
export function withOperationAdded(source: string, variable: string, operation: DeclaredOperation): string | undefined {
  const declaration = declarationStart(source, variable);
  if (declaration === undefined) return undefined;
  const listed = listedIn(source, declaration.index, operation.name);
  if (listed === undefined) return undefined;
  const lines = operationDeclaration(operation, declaration.margin, relativeIndent(source, declaration.margin));
  const declared = `${listed.slice(0, declaration.index)}${lines.join('\n')}\n\n${listed.slice(declaration.index)}`;
  return addImport(declared, 'Operation', SYSTEM_LIBRARY);
}

/** The line that opens the system's declaration: its class when it has one, else its `export const`. */
function declarationStart(source: string, variable: string): { index: number; margin: string } | undefined {
  const exported = new RegExp(`^([ \\t]*)export const ${variable}\\b[^\\n]*`, 'm').exec(source);
  if (exported === null) return undefined;
  const className = /=\s*(\w+)\.create\(/.exec(exported[0])?.[1];
  const opened = className === undefined || className === 'Systems' ? undefined : new RegExp(`^([ \\t]*)(?:export )?class ${className}\\b`, 'm').exec(source);
  const found = opened ?? exported;
  return found === null ? undefined : { index: found.index, margin: found[1] ?? '' };
}

function listedIn(source: string, from: number, name: string): string | undefined {
  // Only on the line that declares the system: a system created from a constant must not lend it the next one's literal.
  const lineEnd = source.indexOf('\n', from);
  const literal = /\.(?:create|with)\(\s*\{/.exec(source.slice(from, lineEnd === -1 ? undefined : lineEnd));
  if (literal === null) return undefined;
  const operations = propertyOpening(source, from + literal.index + literal[0].length - 1, 'operations', '{');
  return operations === undefined ? undefined : appendEntry(source, operations, name);
}

/** The step one level deeper takes in this source below this margin; two spaces when nothing shows it. */
function relativeIndent(source: string, margin: string): Indent {
  const deeper = new RegExp(`^${margin}([ \\t]+)\\S`, 'm').exec(source);
  return deeper?.[1] ?? '  ';
}
