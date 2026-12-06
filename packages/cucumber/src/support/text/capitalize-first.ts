/** Capitalize the first character, leaving the rest untouched (keeps "IP" intact). */
export function capitalizeFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
