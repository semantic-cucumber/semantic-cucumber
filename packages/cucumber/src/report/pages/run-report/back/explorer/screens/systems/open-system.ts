import { usePageContext } from '../../../../../../shell/start/page-context';

/** The command the sheet of a system lends, to open it from the card that names the system. */
export const OPEN_SYSTEM_COMMAND = 'openSystem';

/** Opens the sheet of a system: nothing in Node, where nothing is clicked. */
export function useOpenSystem(): (name: string) => void {
  const { commands } = usePageContext();
  return (name) => commands[OPEN_SYSTEM_COMMAND]?.(name);
}
