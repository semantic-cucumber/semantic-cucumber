/** `2026-10-05 14:07`, in the machine's time zone: when the user ran it, as their clock said. */
export function localDateTime(iso: string): string {
  const date = new Date(iso);
  const twoDigits = (value: number): string => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())} ${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`;
}
