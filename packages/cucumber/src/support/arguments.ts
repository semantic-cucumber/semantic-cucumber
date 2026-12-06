/** The command an argument list names: none, or an option in first place, is `report`. */
export function commandOf(argv: readonly string[]): string {
  const [first] = argv;
  return first === undefined || first.startsWith('-') ? 'report' : first;
}
