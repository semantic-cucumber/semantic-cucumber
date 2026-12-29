import type { EventsOfFile } from './message-factories';

export interface SharedMessageName {
  readonly name: string;
  /** One per address, the first place that declares it. */
  readonly sites: readonly { readonly topic: string; readonly bus?: string; readonly file: string; readonly line: number }[];
}

type MessageSite = SharedMessageName['sites'][number];

export function sharedMessageNames(eventsByFile: readonly EventsOfFile[]): SharedMessageName[] {
  return [...sitesByName(eventsByFile)]
    .filter(([, sites]) => sites.size > 1)
    .map(([name, sites]) => ({ name, sites: [...sites.values()].sort(byBusThenTopic) }));
}

function sitesByName(eventsByFile: readonly EventsOfFile[]): Map<string, Map<string, MessageSite>> {
  const names = new Map<string, Map<string, MessageSite>>();
  for (const { file, events } of eventsByFile) {
    for (const { id, topic, bus, line } of events) {
      const site = { topic, ...(bus === undefined ? {} : { bus }), file, line };
      const sites = names.get(id) ?? new Map<string, MessageSite>();
      if (!sites.has(addressOf(site))) sites.set(addressOf(site), site);
      names.set(id, sites);
    }
  }
  return names;
}

// Not by `addressOf`: a locale comparison skips its separator.
function byBusThenTopic(left: MessageSite, right: MessageSite): number {
  return (left.bus ?? '').localeCompare(right.bus ?? '') || left.topic.localeCompare(right.topic);
}

function addressOf({ bus, topic }: MessageSite): string {
  return `${bus ?? ''}\u0000${topic}`;
}
