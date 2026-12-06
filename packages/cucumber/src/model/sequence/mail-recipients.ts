const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SENDER_KEYS = /(^|[_.-])(from|sender|expediteur|reply.?to|return.?path)($|[_.-])/i;
const RECIPIENT_KEYS = /(^|[_.-])(to|recipient|recipients|dest|destinataire|rcpt|cc|bcc|mailto)($|[_.-])/i;

type Role = 'sender' | 'recipient' | 'unknown';

/**
 * The recipients of a mail, WITHOUT presuming the mailing API's schema: every email-shaped
 * value is classed by the meaning of its key or of its nearest ancestor's (`from: { email }`).
 * With no recipient key at all, the unclassified addresses that are not senders stand in.
 */
export function mailRecipients(body: unknown): string[] {
  let root = body;
  if (typeof root === 'string') {
    try {
      root = JSON.parse(root);
    } catch {
      return [];
    }
  }
  const found: Record<Role, Set<string>> = { sender: new Set(), recipient: new Set(), unknown: new Set() };
  const visit = (node: unknown, role: Role): void => {
    if (node === null || node === undefined) return;
    if (typeof node === 'string') {
      const value = node.trim();
      if (EMAIL.test(value)) found[role].add(value);
      return;
    }
    if (Array.isArray(node)) {
      node.forEach((item) => visit(item, role));
      return;
    }
    if (typeof node === 'object') {
      for (const [key, value] of Object.entries(node)) {
        const next: Role = SENDER_KEYS.test(key) ? 'sender' : RECIPIENT_KEYS.test(key) ? 'recipient' : role;
        visit(value, next);
      }
    }
  };
  visit(root, 'unknown');
  if (found.recipient.size > 0) return [...found.recipient];
  return [...found.unknown].filter((address) => !found.sender.has(address));
}
