import { busDriver, DEFAULT_INSTANCE, pushDriver } from './driver-registry';
import { MessageBusSystem } from '../bus/message-bus';
import { PushChannelSystem } from '../push/push';

/**
 * Why each view that must listen before the first scenario has no driver to listen with: a bus that
 * subscribes to its topics, a push channel. Asked when the run starts, so a forgotten line of the infra
 * stops the run once, naming the view, rather than failing every scenario far from the cause.
 */
export function unwiredViews(views: readonly object[]): string[] {
  return views.flatMap((view) => {
    const remedy = remedyOf(view);
    if (remedy === undefined) return [];
    try {
      remedy.resolve();
      return [];
    } catch {
      return [`"${(view as { name: string }).name}" ${remedy.needs}: ${remedy.wire}, or remove the view's import.`];
    }
  });
}

function remedyOf(view: object): { resolve(): unknown; needs: string; wire: string } | undefined {
  if (view instanceof MessageBusSystem && view.watchedTopics.length > 0) {
    return {
      resolve: () => busDriver(view.bus, view.name),
      needs: `listens to a bus the infra does not declare`,
      wire: `declare it with back().withBus(${view.bus === DEFAULT_INSTANCE ? '' : `'${view.bus}', `}{ url })`,
    };
  }
  if (view instanceof PushChannelSystem) {
    return {
      resolve: () => pushDriver(),
      needs: 'listens to a push channel the infra does not declare',
      wire: "declare it with back().withPush(transport, { url }) or front().withPush('websocket', { url, messageFactories })",
    };
  }
  return undefined;
}
