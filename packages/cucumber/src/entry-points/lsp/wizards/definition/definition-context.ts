import type { DefinitionSpec, ImportNeed } from '../../../../authoring/templates/definition-source';
import type { StepPattern } from '../../../../vocabulary/steps/step-pattern';
import type { ActorTypeDraft } from './actor-declaration';
import type { Relation } from './definition-files';
import type { SystemDeclared } from './systems/system-declaration';
import { withExampleValues } from '../../../../vocabulary/scenario-identity';
import type { FileWritten } from '../../workspace/workspace-edits';

export type DefinitionKeyword = 'Given' | 'When' | 'Then';

/** The step a definition is created for, and where it is written. */
export interface DefinitionContext {
  readonly keyword: DefinitionKeyword;
  /** The step as it is played: a step of an outline, as the first row no definition reads yet plays it. */
  readonly stepText: string;
  /** A step of an outline: how the feature writes it, with the columns it names, the row it is read as, and every row it is played with. */
  readonly outline?: { readonly written: string; readonly row: ReadonlyMap<string, string>; readonly rows: readonly ReadonlyMap<string, string>[] };
  /** The names presented before the step in its scenario, with their type. */
  readonly introduced: ReadonlyMap<string, string>;
  readonly withDocString: boolean;
  /** The feature as the editor holds it, and the 0-based line of the step. */
  readonly feature: { readonly uri: string; readonly text: string; readonly line: number };
  /** A plain step migrated: the definition that reads it now, and the other steps it reads. */
  readonly migrating?: Migrating;
  /** The call to an API no operation declares, a run observed on the step: the definition is made of it. */
  readonly observedCall?: ObservedCall;
  /** A row a run observed the act change on the step: a Then is made of it. */
  readonly observedRow?: ObservedRow;
}

/** A call as a run observed it: its method, its route as proposed, the name proposed, and whether it only reads. */
export interface ObservedCall {
  readonly method: string;
  readonly path: string;
  readonly operation?: string;
  readonly reads: boolean;
}

/** A row as a run observed it changed: its table, the system declaring it if one does, its key, and its columns. */
export interface ObservedRow {
  readonly change: 'created' | 'updated' | 'removed';
  readonly table: string;
  readonly key?: string;
  readonly system?: { readonly key: string; readonly part?: string };
  readonly columns: readonly ObservedColumn[];
}

/** A column of the row as the run left it — before the act too, for a row updated —, proposed to check or why not. */
export interface ObservedColumn {
  readonly column: string;
  readonly value: string;
  readonly before?: string;
  readonly proposed: boolean;
  readonly reason?: 'timestamp' | 'generated';
}

export interface Migrating {
  /** The steps file holding the plain definition, and its 0-based line there. */
  readonly file: string;
  readonly line: number;
  readonly pattern: StepPattern;
  /** Its callback as written, kept for the steps that share it (lib 053). */
  readonly body: string;
  /** The texts the other steps reading it play, each once: what the semantic phrase must read too. */
  readonly others: readonly string[];
  /** How many other steps read it, whatever their text. */
  readonly otherSteps: number;
}

/** What the answers make of the definition: its code, its likely file, and what writing it changes besides. */
export interface Shaped {
  /** Absent when only a type of actor is declared: the project already presents actors. */
  readonly spec?: DefinitionSpec;
  readonly relation?: Relation;
  readonly rewrittenStep?: string;
  readonly introduces?: { readonly name: string; readonly typeName: string };
  readonly declaresActor?: ActorTypeDraft;
  /** The systems declared on the way, each in its own file. */
  readonly declaresSystems?: readonly SystemDeclared[];
  /** The event a `When.MessageReceived` delivers, declared on the way. */
  readonly declaresEvent?: { readonly files: readonly FileWritten[] };
  /** The pages and elements a Then reads on the screen, declared on the way. */
  readonly declaresScreen?: { readonly files: readonly FileWritten[]; readonly unlisted: readonly string[] };
  /** The author asked for a new use case: its own assistant follows. */
  readonly createsUseCase?: true;
  readonly imports: (file: string, source: string) => ImportNeed[];
}

export const LIBRARY = '@semantic-cucumber/cucumber';

/** A step as the author rewrites it, read as it is played: a step of an outline keeps its columns in the feature. */
export function playedOf(context: DefinitionContext, written: string): string {
  return context.outline === undefined ? written : withExampleValues(written, context.outline.row);
}
