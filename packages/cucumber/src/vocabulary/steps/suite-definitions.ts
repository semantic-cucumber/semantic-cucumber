export interface RegexStepDefinition {
  readonly pattern: RegExp;
  readonly file: string;
  readonly line: number;
}

export interface SuiteParameterType {
  readonly name: string;
  readonly regexps: readonly string[];
}

export interface ParameterTypeDeclaration {
  readonly name: string;
  readonly regexp: string;
}

export interface DefinitionSite {
  readonly source: string;
  readonly file: string;
  readonly line: number;
}

/** A step definition as both the analysis and the run know it: semantic or not, and what it matches. */
export interface KnownDefinition {
  readonly site: DefinitionSite;
  readonly semantic: boolean;
  readonly matches: (text: string) => boolean;
}
