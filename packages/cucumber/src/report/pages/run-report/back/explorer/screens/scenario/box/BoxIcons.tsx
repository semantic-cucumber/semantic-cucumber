/** Who acts: a person, a server, or the web for a webhook, which comes from outside. */
export function ActorIcon({ icon }: { readonly icon: 'globe' | 'server' | 'person' }) {
  if (icon === 'globe')
    return (
      <svg class="globe" viewBox="0 0 16 16">
        <circle cx="8" cy="8" r="5.8" />
        <ellipse cx="8" cy="8" rx="2.6" ry="5.8" />
        <path d="M2.3 6h11.4M2.3 10h11.4" />
      </svg>
    );
  if (icon === 'server')
    return (
      <svg viewBox="0 0 16 16">
        <rect x="2.5" y="2.5" width="11" height="4.2" rx="1" />
        <rect x="2.5" y="9.3" width="11" height="4.2" rx="1" />
        <circle cx="5" cy="4.6" r=".6" />
        <circle cx="5" cy="11.4" r=".6" />
      </svg>
    );
  return (
    <svg viewBox="0 0 16 16">
      <circle cx="8" cy="5" r="2.7" />
      <path d="M2.8 13.4a5.2 5.2 0 0 1 10.4 0" />
    </svg>
  );
}

/** An event received, drawn as a letter. */
export function EventIcon() {
  return (
    <svg viewBox="0 0 16 16">
      <rect x="2.5" y="4" width="11" height="8" rx="1" />
      <path d="M3 5l5 3.5L13 5" />
    </svg>
  );
}
