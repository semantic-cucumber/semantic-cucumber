import type { ApiItemShown } from './api-view';
import { usePageContext } from '../../../../../../shell/start/page-context';

/** The command the comparison of two mocks lends, to open it from the mock the reader chose. */
export const OPEN_COMPARISON_COMMAND = 'openApiCompare';

/** Opens the comparison of a mock with the others of its endpoint: nothing in Node, where nothing is clicked. */
export function useOpenComparison(): (items: readonly ApiItemShown[], base: number) => void {
  const { commands } = usePageContext();
  return (items, base) => commands[OPEN_COMPARISON_COMMAND]?.(items, base);
}
