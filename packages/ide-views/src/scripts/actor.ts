import { hostBridge } from '../host-bridge';
import type { LinkMessage } from '../messages/link-messages';
import { followCommandLinks } from './command-links';

const bridge = hostBridge<never, LinkMessage>();
followCommandLinks(document, (message) => bridge.post(message));
