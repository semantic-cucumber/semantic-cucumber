import { usePageContext } from '../../../../../../../shell/start/page-context';

/** The command the dialog of a use case's sheet lends, to open it from any view naming the use case. */
export const OPEN_SHEET_COMMAND = 'openDetail';

/** Opens the sheet of a use case: nothing in Node, where nothing is clicked. */
export function useOpenSheet(): (useCase: string) => void {
  const { commands } = usePageContext();
  return (useCase) => commands[OPEN_SHEET_COMMAND]?.(useCase);
}
