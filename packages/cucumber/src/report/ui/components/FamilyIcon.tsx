/** The icon of a system's family where the scenario's Box and its neighbours draw it; a family without its own shows a server. */
export function FamilyIcon({ family }: { readonly family: string }) {
  switch (family) {
    case 'mail':
      return (
        <svg viewBox="0 0 16 16">
          <rect x="2" y="4" width="12" height="8" rx="1" />
          <path d="M2.5 5l5.5 4 5.5-4" />
        </svg>
      );
    case 'event':
      return (
        <svg viewBox="0 0 16 16">
          <circle cx="8" cy="8" r="1.4" />
          <path d="M5.2 5.2a4 4 0 0 0 0 5.6M10.8 5.2a4 4 0 0 1 0 5.6" />
        </svg>
      );
    case 'partner':
      return (
        <svg viewBox="0 0 16 16">
          <path d="M4.6 11.5a2.9 2.9 0 0 1-.3-5.8 3.7 3.7 0 0 1 7.1-.4 2.7 2.7 0 0 1 .5 5.3z" />
        </svg>
      );
    case 'database':
      return (
        <svg viewBox="0 0 16 16">
          <ellipse cx="8" cy="4" rx="5" ry="2" />
          <path d="M3 4v8c0 1.1 2.2 2 5 2s5-.9 5-2V4" />
          <path d="M3 8c0 1.1 2.2 2 5 2s5-.9 5-2" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 16 16">
          <rect x="2.5" y="2.5" width="11" height="4.2" rx="1" />
          <rect x="2.5" y="9.3" width="11" height="4.2" rx="1" />
        </svg>
      );
  }
}
