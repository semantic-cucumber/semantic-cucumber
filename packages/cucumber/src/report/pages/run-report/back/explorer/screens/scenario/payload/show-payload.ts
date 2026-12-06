import { usePageContext } from '../../../../../../../shell/start/page-context';

/** The commands the payload's dialog lends: effects to show, or the detail of a message of the sequence. */
export const SHOW_PAYLOAD_COMMAND = 'showPayload';
export const SHOW_SEQUENCE_DETAIL_COMMAND = 'showSequenceDetail';

/** Shows payloads in their dialog: nothing in Node, where nothing is clicked. */
export function useShowPayload(): (payloads: unknown) => void {
  const { commands } = usePageContext();
  return (payloads) => commands[SHOW_PAYLOAD_COMMAND]?.(payloads);
}
