import { commandOf } from '../../../support/arguments';
import { closestAmong } from '../../../support/closest-word';
import { CommandLine, readCommandLine, type OptionSpecification } from '../command-line/command-line';
import type { CliCommand, CommandForm } from './cli-command';
import { CLI_COMMANDS } from './cli-commands';

export type OptionRefusal =
  | { readonly kind: 'unknown'; readonly option: string; readonly suggestion?: string }
  | { readonly kind: 'elsewhere'; readonly option: string; readonly command: string; readonly readBy: readonly string[] }
  | { readonly kind: 'needs'; readonly option: string; readonly needed: string }
  | { readonly kind: 'missingValue'; readonly option: string };

const optionsOf = (form: CommandForm): readonly string[] => [...form.specification.flags, ...form.specification.values];

/** The forms of the commands, in the order every list of commands is said in: what reads which option. */
export class CommandCatalog {
  private readonly forms: readonly CommandForm[];
  private readonly knownOptions: ReadonlySet<string>;

  constructor(commands: readonly CliCommand<unknown>[]) {
    this.forms = commands.flatMap((command) => command.forms);
    this.knownOptions = new Set(this.forms.flatMap(optionsOf));
  }

  /** The form a line names, and the line read as that form reads it: or why it is refused; none for a command it does not know. */
  lineOf(argv: readonly string[]): { readonly command: string; readonly line: CommandLine } | OptionRefusal | undefined {
    const { command, words } = this.formNameOf(argv);
    const forms = this.formsOf(command);
    if (forms.length === 0) return undefined;
    const read = readCommandLine(argv.slice(words), specificationOf(forms), this.knownOptions);
    if (read instanceof CommandLine) return { command, line: read };
    if (read.kind === 'needs' || read.kind === 'missingValue') return read;
    if (!this.knownOptions.has(read.option)) return this.unknown(read.option);
    return { kind: 'elsewhere', option: read.option, command, readBy: this.commandsReading(read.option) };
  }

  /** The commands that read an option, a command named once when each of its forms reads it. */
  commandsReading(option: string): string[] {
    return grouped(this.forms.filter((form) => optionsOf(form).includes(option)), this.forms);
  }

  /** The known option a mistyped one most likely meant, if one is close enough. */
  closestOption(option: string): string | undefined {
    return closestAmong(option, [...this.knownOptions]);
  }

  private formNameOf(argv: readonly string[]): { readonly command: string; readonly words: number } {
    const command = commandOf(argv);
    if (argv[0] !== command) return { command, words: 0 };
    const form = argv[1] === 'usecase' ? 'use-case' : argv[1];
    const withForm = `${command} ${form}`;
    return this.forms.some((candidate) => candidate.name === withForm) ? { command: withForm, words: 2 } : { command, words: 1 };
  }

  /** A command named without a form it knows reads what any of its forms reads: the command says the form is missing. */
  private formsOf(command: string): CommandForm[] {
    const exact = this.forms.filter((form) => form.name === command);
    return exact.length > 0 ? exact : this.forms.filter((form) => form.name.startsWith(`${command} `));
  }

  private unknown(option: string): OptionRefusal {
    const suggestion = option.startsWith('--') ? this.closestOption(option) : undefined;
    return { kind: 'unknown', option, ...(suggestion !== undefined ? { suggestion } : {}) };
  }
}

const CATALOG = new CommandCatalog(CLI_COMMANDS);

export function commandLineOf(argv: readonly string[]): ReturnType<CommandCatalog['lineOf']> {
  return CATALOG.lineOf(argv);
}

/** The first option the command line gives that its command does not read; none for a command the catalog does not know. */
export function optionRefusal(argv: readonly string[]): OptionRefusal | undefined {
  const read = CATALOG.lineOf(argv);
  return read === undefined || 'line' in read ? undefined : read;
}

export function closestOption(option: string): string | undefined {
  return CATALOG.closestOption(option);
}

function specificationOf(forms: readonly CommandForm[]): OptionSpecification {
  return {
    flags: [...new Set(forms.flatMap((form) => form.specification.flags))],
    values: [...new Set(forms.flatMap((form) => form.specification.values))],
    companions: Object.assign({}, ...forms.map((form) => form.specification.companions ?? {})) as Record<string, string>,
  };
}

function grouped(reading: readonly CommandForm[], among: readonly CommandForm[]): string[] {
  const names: string[] = [];
  for (const form of reading) {
    const top = form.name.split(' ')[0]!;
    const siblings = among.filter((candidate) => candidate.name.split(' ')[0] === top);
    const name = siblings.length > 1 && siblings.every((sibling) => reading.includes(sibling)) ? top : form.name;
    if (!names.includes(name)) names.push(name);
  }
  return names;
}
