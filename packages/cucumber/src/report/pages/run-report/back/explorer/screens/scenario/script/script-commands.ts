import { usePageContext } from '../../../../../../../shell/start/page-context';

/** The commands of the script's screens: the Box drawn again, a weak step's warnings. */
export const LINK_SCRIPT_COMMAND = 'linkScript';
export const SHOW_WARNINGS_COMMAND = 'showWarnings';

/** Opens the warnings of a weak step in their dialog: nothing in Node, where nothing is clicked. */
export function useShowWarnings(): (warnings: unknown) => void {
  const { commands } = usePageContext();
  return (warnings) => commands[SHOW_WARNINGS_COMMAND]?.(warnings);
}
