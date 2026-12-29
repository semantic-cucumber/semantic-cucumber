/** The option a choice designates, by value first then by label, as the browser client chooses it. */
export function optionAsked<Option>(options: readonly Option[], asked: string, read: (option: Option) => { readonly value?: string; readonly label?: string }): Option | undefined {
  return options.find((option) => read(option).value === asked) ?? options.find((option) => read(option).label === asked);
}
