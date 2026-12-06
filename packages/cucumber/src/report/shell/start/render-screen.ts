import { render } from 'preact-render-to-string';
import type { PageContext } from './page-context';
import { screenRoot, type Screen } from './screen-root';

export function renderScreen<View>(screen: Screen<View>, view: View, context: PageContext): string {
  return render(screenRoot(screen, view, context));
}

/**
 * A screen that cannot be rendered leaves its container empty, and the rest of the report stands: a defect of one view must not take the whole report down.
 */
export function renderScreenOrNothing<View>(screen: Screen<View>, view: View, context: PageContext): string {
  try {
    return renderScreen(screen, view, context);
  } catch {
    return '';
  }
}
