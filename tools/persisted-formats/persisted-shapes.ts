import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** By type, its fields as written, or the form of an alias. A field that may be absent ends with `?`. */
export type Shape = Readonly<Record<string, string | Readonly<Record<string, string>>>>;

export interface PersistedType {
  readonly file: string;
  readonly type: string;
}

/** The shape of each type and of all the types of the repository it is made of. */
export function shapesOf(types: Readonly<Record<string, PersistedType>>): Readonly<Record<string, Shape>> {
  const files = Object.values(types).map(({ file }) => path.join(ROOT, file));
  const configuration = ts.readConfigFile(path.join(ROOT, 'packages/cucumber/tsconfig.json'), ts.sys.readFile);
  const { options } = ts.parseJsonConfigFileContent(configuration.config, ts.sys, path.join(ROOT, 'packages/cucumber'));
  const program = ts.createProgram(files, { ...options, noEmit: true });
  return Object.fromEntries(Object.entries(types).map(([name, { file, type }]) => [name, new ShapeReader(program.getTypeChecker()).read(declaredType(program, path.join(ROOT, file), type))]));
}

function declaredType(program: ts.Program, file: string, name: string): ts.Type {
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(file);
  const symbol = source === undefined ? undefined : checker.getSymbolAtLocation(source);
  const declared = symbol === undefined ? undefined : checker.getExportsOfModule(symbol).find((exported) => exported.name === name);
  if (declared === undefined) throw new Error(`${file} exports no ${name}`);
  return checker.getDeclaredTypeOfSymbol(declared);
}

class ShapeReader {
  private readonly shape: Record<string, string | Record<string, string>> = {};
  private readonly seen = new Set<ts.Type>();

  constructor(private readonly checker: ts.TypeChecker) {}

  read(type: ts.Type): Shape {
    this.visit(type);
    return Object.fromEntries(Object.entries(this.shape).sort(([left], [right]) => (left < right ? -1 : 1)));
  }

  private visit(type: ts.Type): void {
    if (this.seen.has(type)) return;
    this.seen.add(type);
    if (type.aliasSymbol !== undefined && isOfTheRepository(type.aliasSymbol)) this.shape[this.text(type)] = this.text(type, ts.TypeFormatFlags.InTypeAlias);
    // The arguments of an alias are left out: what `Omit` takes from is not what the file holds, its own fields are.
    for (const argument of this.checker.getTypeArguments(type as ts.TypeReference)) this.visit(argument);
    if (type.isUnion()) for (const member of type.types) this.visit(member);
    // Read whole: the file holds one object, whatever the parts its type is made of.
    else if (type.isIntersection()) this.visitFields(type);
    else if (type.symbol !== undefined && (isOfTheRepository(type.symbol) || isWrittenInPlace(type))) this.visitFields(type);
    for (const index of this.checker.getIndexInfosOfType(type)) this.visit(index.type);
  }

  private visitFields(type: ts.Type): void {
    const fields: Record<string, string> = {};
    for (const property of this.checker.getPropertiesOfType(type)) {
      const optional = (property.flags & ts.SymbolFlags.Optional) !== 0;
      const value = this.checker.getTypeOfSymbol(property);
      const written = optional ? this.checker.getNonNullableType(value) : value;
      fields[optional ? `${property.name}?` : property.name] = this.text(written);
      this.visit(written);
    }
    const named = type.isClassOrInterface() || type.aliasSymbol !== undefined;
    if (named && Object.keys(fields).length > 0) this.shape[this.text(type)] = fields;
  }

  private text(type: ts.Type, flags = ts.TypeFormatFlags.None): string {
    return this.checker.typeToString(type, undefined, flags | ts.TypeFormatFlags.NoTruncation);
  }
}

// `Omit<CheckResult, 'editor'>` belongs to TypeScript by its symbol, and its fields to the repository.
function isWrittenInPlace(type: ts.Type): boolean {
  const { objectFlags } = type as ts.ObjectType;
  return (objectFlags & (ts.ObjectFlags.Anonymous | ts.ObjectFlags.Mapped)) !== 0;
}

function isOfTheRepository(symbol: ts.Symbol): boolean {
  return (symbol.declarations ?? []).some((declaration) => !declaration.getSourceFile().fileName.includes('/node_modules/'));
}
