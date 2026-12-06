import { useRef } from 'preact/hooks';
import { usePageContext } from '../../../../../shell/start/page-context';

/** What the page lends a sheet: the explorer's Box, moved into the sheet for a scenario, given back on the call returned. */
interface BoxLending {
  readonly showScenarioBoxIn?: (key: string, container: Element) => () => void;
}

/**
 * The explorer's Box lent to a sheet, one scenario at a time: lending it again gives back the one lent before. One
 * rendering, never a copy: the page moves its Box here and back.
 */
export function useLentBox(): { readonly lend: (key: string, container: Element) => void; readonly giveBack: () => void } {
  const { actions } = usePageContext();
  const restore = useRef<(() => void) | null>(null);
  const giveBack = () => {
    restore.current?.();
    restore.current = null;
  };
  const lend = (key: string, container: Element) => {
    giveBack();
    restore.current = (actions as BoxLending).showScenarioBoxIn?.(key, container) ?? null;
  };
  return { lend, giveBack };
}
