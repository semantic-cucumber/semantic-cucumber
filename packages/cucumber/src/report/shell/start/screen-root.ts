import { h, type ComponentType } from 'preact';
import { PageContextRoot, type PageContext } from './page-context';

/** A screen of the report: its components, given the view of the screen. */
export type Screen<View> = ComponentType<{ readonly view: View }>;

/** The one tree a screen is rendered from, in Node and in the browser alike: the browser takes over what Node wrote. */
export function screenRoot<View>(screen: Screen<View>, view: View, context: PageContext) {
  return h(PageContextRoot.Provider, { value: context }, h(screen, { view }));
}
