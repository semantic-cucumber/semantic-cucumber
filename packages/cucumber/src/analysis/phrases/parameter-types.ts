import { literalField } from '../sources/source-text';
import type { ParameterTypeDeclaration } from '../../vocabulary/steps/suite-definitions';

/**
 * Without the project's own types, `an {actor} calls {method} {route}` does not compile and static analysis cannot
 * match it as Cucumber will. Conservative: only the canonical form, literal `name` and `regexp`.
 */
export function readParameterTypes(content: string): ParameterTypeDeclaration[] {
  const found: ParameterTypeDeclaration[] = [];
  const calls = /defineParameterType\s*\(\s*\{([\s\S]*?)\}\s*\)/g;

  let call: RegExpExecArray | null;
  while ((call = calls.exec(content)) !== null) {
    const body = call[1] ?? '';
    const name = literalField(body, 'name');
    const regexp = readRegexp(body);

    if (name !== undefined && regexp !== undefined) found.push({ name, regexp });
  }

  return found;
}

function readRegexp(body: string): string | undefined {
  const literal = /\bregexp\s*:\s*\/((?:\\.|\[(?:\\.|[^\]])*\]|[^/\\[])+)\//.exec(body);
  if (literal !== null) return literal[1];

  const asString = /\bregexp\s*:\s*['"`]([^'"`]+)['"`]/.exec(body);
  return asString?.[1];
}

/**
 * `actorTypes.define('customer', …)` builds the `{actor}` parameter expression at runtime. Static analysis must rebuild
 * the same one, otherwise a permissive expression swallows half the sentence.
 */
export function readActorTypes(content: string): string[] {
  return [...content.matchAll(/actorTypes\s*\.\s*define\s*\(\s*['"`]([^'"`]+)['"`]/g)].map(
    (match) => match[1] ?? '',
  );
}
