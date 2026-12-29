export interface PageHost {
  readonly resourceOrigin: string;
  readonly codiconsHref: string;
  readonly nonce: string;
  readonly theme: string;
  readonly bridgeScript: string;
}

// The colours and fonts the pages read, named after the keys of a VS Code theme, each IDE filling them from its own.
export const THEME_VARIABLES = [
  'badge-background',
  'badge-foreground',
  'button-background',
  'button-foreground',
  'button-secondaryBackground',
  'button-secondaryForeground',
  'charts-blue',
  'charts-green',
  'charts-orange',
  'charts-purple',
  'descriptionForeground',
  'diffEditor-insertedLineBackground',
  'editor-background',
  'editor-findMatchHighlightBackground',
  'editor-font-family',
  'editor-font-size',
  'editorSuggestWidget-background',
  'editorSuggestWidget-border',
  'editorSuggestWidget-selectedBackground',
  'editorWarning-foreground',
  'editorWidget-background',
  'errorForeground',
  'focusBorder',
  'font-family',
  'font-size',
  'foreground',
  'input-background',
  'input-border',
  'input-foreground',
  'inputOption-activeBackground',
  'inputOption-activeBorder',
  'inputOption-activeForeground',
  'list-activeSelectionBackground',
  'list-activeSelectionForeground',
  'list-errorForeground',
  'list-hoverBackground',
  'list-warningForeground',
  'panel-border',
  'progressBar-background',
  'sideBar-background',
  'testing-iconFailed',
  'testing-iconPassed',
  'textCodeBlock-background',
  'textLink-foreground',
  'textPreformat-foreground',
  'toolbar-hoverBackground',
] as const;

export type ThemeVariable = (typeof THEME_VARIABLES)[number];

export function hostTheme(valueOf: (variable: ThemeVariable) => string): string {
  return `:root { ${THEME_VARIABLES.map((variable) => `--sc-${variable}: ${valueOf(variable)};`).join(' ')} }`;
}
