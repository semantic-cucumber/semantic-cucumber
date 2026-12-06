/** Where raw markup goes that Preact cannot write without an element of its own: an empty placeholder, named. */
export function RawMarkup({ name }: { readonly name: string }) {
  return <template data-raw={name} />;
}

/** The markup rendered, each placeholder replaced by the raw markup of its name. */
export function withRawMarkup(markup: string, raw: Readonly<Record<string, string>>): string {
  return markup.replace(/<template data-raw="(\w+)"><\/template>/g, (_, name: string) => raw[name] ?? '');
}
