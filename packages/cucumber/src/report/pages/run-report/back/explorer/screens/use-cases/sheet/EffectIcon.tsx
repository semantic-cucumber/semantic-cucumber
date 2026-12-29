export function EffectIcon({ family }: { readonly family: string }) {
  switch (family) {
    case 'mail':
      return (
        <svg class="fxi mail" viewBox="0 0 16 16">
          <rect x="2.2" y="4" width="11.6" height="8.6" rx="1.2" />
          <path d="M2.6 5.2 8 9l5.4-3.8" />
        </svg>
      );
    case 'event':
      return (
        <svg class="fxi evt" viewBox="0 0 16 16">
          <circle cx="8" cy="8" r="1.3" />
          <path d="M5.4 5.4a3.6 3.6 0 0 0 0 5.2M10.6 5.4a3.6 3.6 0 0 1 0 5.2M3.4 3.4a6.4 6.4 0 0 0 0 9.2M12.6 3.4a6.4 6.4 0 0 1 0 9.2" />
        </svg>
      );
    case 'partner':
      return (
        <svg class="fxi part" viewBox="0 0 16 16">
          <path d="M7 4H4v8h8V9" />
          <path d="M9 4h3v3" />
          <path d="M12 4 7.5 8.5" />
        </svg>
      );
    case 'ui':
      return (
        <svg class="fxi ui" viewBox="0 0 16 16">
          <path d="M8 2.6c-1.9 0-3 1.3-3 3.4 0 2.1-.7 3-1.4 3.6-.3.2-.1.7.3.7h8.2c.4 0 .6-.5.3-.7-.7-.6-1.4-1.5-1.4-3.6 0-2.1-1.1-3.4-3-3.4Z" />
          <path d="M6.7 12.4a1.4 1.4 0 0 0 2.6 0" />
        </svg>
      );
    case 'database':
      return (
        <svg class="fxi db" viewBox="0 0 16 16">
          <ellipse cx="8" cy="4" rx="5" ry="2" />
          <path d="M3 4v8c0 1.1 2.2 2 5 2s5-.9 5-2V4" />
          <path d="M3 8c0 1.1 2.2 2 5 2s5-.9 5-2" />
        </svg>
      );
    case 'cache':
    case 'storage':
      return (
        <svg class="fxi store" viewBox="0 0 16 16">
          <rect x="2.5" y="2.5" width="11" height="4.2" rx="1" />
          <rect x="2.5" y="9.3" width="11" height="4.2" rx="1" />
        </svg>
      );
    default:
      return null;
  }
}
