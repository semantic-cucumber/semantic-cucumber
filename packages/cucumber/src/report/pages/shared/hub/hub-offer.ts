import type { HubOwner, HubView } from '../../../../workspace/sharing/hub-state';
import hubStyle from './hub-offer.css';

/** What an application's page, or a lone project's, says of its repository. */
export interface HubPanel {
  readonly owner: HubOwner;
  readonly name: string;
  readonly view: HubView;
  /** A project of no application: the procedure first asks what the repository holds, and offers these to join. */
  readonly applications?: readonly string[];
}

/** The panel's looks, in the tokens of the home pages. */
export const HUB_STYLE: string = hubStyle;
