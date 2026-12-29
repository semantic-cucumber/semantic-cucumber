import { hostBridge } from '../host-bridge';
import type { MessageToSettingsPage, SettingsPageMessage, SettingsTexts } from '../messages/settings-messages';
import { dispatchTo } from './message-dispatch';
import { pageTexts } from './page-texts';
import { drawSettings } from './settings-view';

const texts = pageTexts<SettingsTexts>();
const bridge = hostBridge<MessageToSettingsPage, SettingsPageMessage>();

bridge.onMessage(dispatchTo<MessageToSettingsPage>({ state: ({ state }) => drawSettings(state, texts, (message) => bridge.post(message)) }));
bridge.post({ type: 'ready' });
