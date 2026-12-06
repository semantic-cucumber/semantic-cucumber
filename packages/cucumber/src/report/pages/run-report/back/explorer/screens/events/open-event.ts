import { usePageContext } from '../../../../../../shell/start/page-context';

/** The command the sheet of an event lends, to open it from the card that names the event. */
export const OPEN_EVENT_COMMAND = 'openEvent';

/** Opens the sheet of an event: nothing in Node, where nothing is clicked. */
export function useOpenEvent(): (id: string) => void {
  const { commands } = usePageContext();
  return (id) => commands[OPEN_EVENT_COMMAND]?.(id);
}
