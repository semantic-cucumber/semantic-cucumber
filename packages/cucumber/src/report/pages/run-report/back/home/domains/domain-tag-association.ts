/** What became of a tag sent for a domain: written in a file, refused with the server's reason, or never answered. */
export type DomainTagAssociation =
  | { readonly kind: 'written'; readonly file: string }
  | { readonly kind: 'refused'; readonly reason: string }
  | { readonly kind: 'failed' };

type Post = (address: string, body: string) => Promise<Response>;

const postJson: Post = (address, body) => fetch(address, { method: 'POST', headers: { 'content-type': 'application/json' }, body });

/** Asks the server to write `tag` as the tag of `domain`. */
export async function associateDomainTag(address: string, domain: string, tag: string, post: Post = postJson): Promise<DomainTagAssociation> {
  try {
    const response = await post(address, JSON.stringify({ domain, tag }));
    if (!response.ok) return { kind: 'refused', reason: await response.text() };
    const { file } = (await response.json()) as { file: string };
    return { kind: 'written', file };
  } catch {
    return { kind: 'failed' };
  }
}
