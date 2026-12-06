import ts from 'typescript';
import {
  applied,
  declaredNameOf,
  isUseCaseDeclaration,
  lineOf,
  parse,
  propertyNamed,
  triggerOf,
  withoutOrphanedImports,
  type Edit,
  type Migration,
} from '../migrate-use-case-input/migrate-use-case-input';

type Exec = ts.ArrowFunction | ts.FunctionExpression | ts.MethodDeclaration;

interface AnnotatedActor {
  readonly entry: ts.ObjectLiteralExpression;
  readonly exec: Exec;
  readonly actor: ts.ParameterDeclaration;
  readonly annotation: ts.TypeNode;
}

const LIBRARY_ACTOR = 'Actor';

function execOf(entry: ts.ObjectLiteralExpression): Exec | undefined {
  const method = entry.properties.find((property): property is ts.MethodDeclaration => ts.isMethodDeclaration(property) && property.name.getText() === 'exec');
  if (method !== undefined) return method;
  const written = propertyNamed(entry, 'exec')?.initializer;
  return written !== undefined && (ts.isArrowFunction(written) || ts.isFunctionExpression(written)) ? written : undefined;
}

function declaresExec(entry: ts.ObjectLiteralExpression): boolean {
  return entry.properties.some((property) => property.name?.getText() === 'exec');
}

function isScreensOfAUseCase(node: ts.Node): boolean {
  const holder = node.parent;
  if (!ts.isPropertyAssignment(holder) || holder.name.getText() !== 'ui') return false;
  const declaration = holder.parent.parent;
  return isUseCaseDeclaration(declaration) && declaration.arguments.includes(holder.parent);
}

function isScreenEntry(node: ts.Node): node is ts.ObjectLiteralExpression {
  if (!ts.isObjectLiteralExpression(node)) return false;
  if (isScreensOfAUseCase(node)) return declaresExec(node);
  const table = node.parent.parent;
  return ts.isPropertyAssignment(node.parent) && ts.isObjectLiteralExpression(table) && isScreensOfAUseCase(table) && !declaresExec(table);
}

function declaresItsThis(exec: Exec): boolean {
  return exec.parameters[0]?.name.getText() === 'this';
}

function annotatedActorOf(entry: ts.ObjectLiteralExpression): AnnotatedActor | undefined {
  const exec = execOf(entry);
  const actor = exec?.parameters[declaresItsThis(exec) ? 1 : 0];
  const annotation = actor?.type;
  if (exec === undefined || actor === undefined || annotation === undefined || annotation.getText() === LIBRARY_ACTOR) return undefined;
  return { entry, exec, actor, annotation };
}

function annotatedActorsOf(file: ts.SourceFile): AnnotatedActor[] {
  const actors: AnnotatedActor[] = [];
  const visit = (node: ts.Node): void => {
    const actor = isScreenEntry(node) ? annotatedActorOf(node) : undefined;
    if (actor !== undefined) actors.push(actor);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return actors;
}

function holdsAComment(text: string): boolean {
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.Standard, text);
  for (let token = scanner.scan(); token !== ts.SyntaxKind.EndOfFileToken; token = scanner.scan()) {
    if (token === ts.SyntaxKind.SingleLineCommentTrivia || token === ts.SyntaxKind.MultiLineCommentTrivia) return true;
  }
  return false;
}

function refusalOf(file: ts.SourceFile, { exec, actor, annotation }: AnnotatedActor): string | undefined {
  const type = annotation.getText();
  if (declaresItsThis(exec)) return `declares its this before its actor typed ${type}: take the type of the actor out by hand`;
  if (actor.dotDotDotToken !== undefined) return `takes its actor in a rest parameter typed ${type}: name the actor without a type, then its input`;
  if (!ts.isIdentifier(actor.name)) return `destructures its actor typed ${type}: name the actor without a type, then read what the pattern took from it`;
  if (holdsAComment(file.text.slice(actor.name.getEnd(), annotation.getEnd()))) return `holds a comment between its actor and the end of the type ${type}: take the type out by hand and keep the comment`;
  return undefined;
}

function ownerOf(entry: ts.ObjectLiteralExpression): string {
  const useCase = declaredNameOf(entry);
  const trigger = triggerOf(entry);
  if (useCase === undefined) return 'a use case';
  return trigger === undefined ? useCase : `${useCase}.by('${trigger}')`;
}

function headOf(name: ts.EntityName): string {
  return ts.isIdentifier(name) ? name.text : headOf(name.left);
}

function referencedNamesIn(annotation: ts.TypeNode): string[] {
  const names: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isTypeReferenceNode(node)) names.push(headOf(node.typeName));
    if (ts.isTypeQueryNode(node)) names.push(headOf(node.exprName));
    ts.forEachChild(node, visit);
  };
  visit(annotation);
  return names;
}

function annotationRemovalOf({ actor, annotation }: AnnotatedActor): Edit {
  return { start: (actor.questionToken ?? actor.name).getEnd(), end: annotation.getEnd(), text: '' };
}

/**
 * The exec of a screen receives the actor of the library, typed by its context: the class of the project that annotated
 * it leaves, with its import when nothing else names it.
 */
export function openScreenExec(source: string, name: string): Migration {
  const file = parse(source, name);
  const judged = annotatedActorsOf(file).map((annotated) => ({ annotated, refusal: refusalOf(file, annotated) }));
  const opened = judged.filter(({ refusal }) => refusal === undefined).map(({ annotated }) => annotated);
  const removedNames = new Set(opened.flatMap(({ annotation }) => referencedNamesIn(annotation)));
  return {
    content: withoutOrphanedImports(applied(source, opened.map(annotationRemovalOf)), name, removedNames),
    migrated: opened.length,
    manual: judged.flatMap(({ annotated, refusal }) => (refusal === undefined ? [] : [`${name}:${lineOf(file, annotated.actor)}  the exec of ${ownerOf(annotated.entry)} ${refusal}`])),
  };
}
