/** What Node wrote of each screen it renders, by screen: the components take it over in the reader's language. */
export type ScreensWritten = Readonly<Record<string, string>>;

/**
 * The element a screen is drawn in, with what Node wrote of it. A screen fed by the model the page holds says so
 * (`data-screen-model`); a screen Node renders says in which language (`data-screen-locale`).
 */
export function ScreenContainer({
  tag,
  screen,
  written,
  locale,
  fromModel = true,
  ...element
}: {
  readonly tag: 'div' | 'section' | 'dialog' | 'main';
  readonly screen: string;
  readonly written?: string;
  readonly locale?: string;
  readonly fromModel?: boolean;
  readonly id?: string;
  readonly class?: string;
  readonly hidden?: boolean;
}) {
  const Tag = tag;
  return (
    <Tag
      {...element}
      data-screen={screen}
      {...(fromModel ? { 'data-screen-model': '' } : {})}
      {...(locale !== undefined ? { 'data-screen-locale': locale } : {})}
      {...(written ? { dangerouslySetInnerHTML: { __html: written } } : {})}
    />
  );
}
