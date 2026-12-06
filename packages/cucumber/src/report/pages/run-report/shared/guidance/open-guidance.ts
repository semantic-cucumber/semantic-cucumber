import { usePageContext } from '../../../../shell/start/page-context';

/** The command the sheet of the home's cards lends, to open the sheet of one card. */
export const OPEN_GUIDANCE_COMMAND = 'openGuidance';

/** Said on the document when the sheet closes: the card it was opened from is no longer marked. */
export const GUIDANCE_CLOSED_EVENT = 'guidance-closed';

export function useOpenGuidance(): (card: string) => void {
  const { commands } = usePageContext();
  return (card) => commands[OPEN_GUIDANCE_COMMAND]?.(card);
}
