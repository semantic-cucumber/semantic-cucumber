/** The options a command reads: those that stand alone, those followed by their value, and those that need another. */
export interface OptionSpecification {
  readonly flags: readonly string[];
  readonly values: readonly string[];
  readonly companions?: Readonly<Record<string, string>>;
}

export type SyntaxRefusal =
  | { readonly kind: 'undeclared'; readonly option: string }
  | { readonly kind: 'missingValue'; readonly option: string }
  | { readonly kind: 'needs'; readonly option: string; readonly needed: string };

/** A command line once read: its options, their values, and the arguments that are none. */
export class CommandLine {
  constructor(
    private readonly givenValues: ReadonlyMap<string, readonly string[]>,
    private readonly givenFlags: ReadonlySet<string>,
    readonly positionals: readonly string[],
  ) {}

  value(option: string): string | undefined {
    return this.givenValues.get(option)?.at(-1);
  }

  values(option: string): readonly string[] {
    return this.givenValues.get(option) ?? [];
  }

  has(option: string): boolean {
    return this.givenFlags.has(option) || this.givenValues.has(option);
  }
}

/** `everyOption` is what other commands read: given after an option that takes a value, it is an option, not the value. */
export function readCommandLine(argv: readonly string[], specification: OptionSpecification, everyOption: ReadonlySet<string> = new Set()): CommandLine | SyntaxRefusal {
  const values = new Map<string, string[]>();
  const flags = new Set<string>();
  const positionals: string[] = [];
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]!;
    if (!isOption(argument)) {
      positionals.push(argument);
    } else if (specification.values.includes(argument)) {
      const value = argv[index + 1];
      if (value === undefined || isDeclared(value, specification) || everyOption.has(value)) return { kind: 'missingValue', option: argument };
      values.set(argument, [...(values.get(argument) ?? []), value]);
      index += 1;
    } else if (specification.flags.includes(argument)) {
      flags.add(argument);
    } else {
      return { kind: 'undeclared', option: argument };
    }
  }
  const line = new CommandLine(values, flags, positionals);
  return missingCompanion(line, specification) ?? line;
}

function isDeclared(argument: string, specification: OptionSpecification): boolean {
  return specification.flags.includes(argument) || specification.values.includes(argument);
}

function isOption(argument: string): boolean {
  return argument.startsWith('-') && argument.length > 1;
}

function missingCompanion(line: CommandLine, specification: OptionSpecification): SyntaxRefusal | undefined {
  const lonely = Object.entries(specification.companions ?? {}).find(([option, needed]) => line.has(option) && !line.has(needed));
  return lonely === undefined ? undefined : { kind: 'needs', option: lonely[0], needed: lonely[1] };
}

/** For a command handed a line the command line already checked: a refusal here is a broken caller, not a user's typo. */
export function readCheckedCommandLine(argv: readonly string[], specification: OptionSpecification): CommandLine {
  const read = readCommandLine(argv, specification);
  if (read instanceof CommandLine) return read;
  throw new Error(`A command line its command refuses reached it: ${read.option} (${read.kind})`);
}
