import { currentLocale } from '../shared/language';
/** "Sa., 8. Mai 2027" for an ISO date (yyyy-mm-dd), read as a local calendar day. */
export function formatDay(iso: string | null | undefined): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString(currentLocale(), { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
}

/** Today as yyyy-mm-dd in local time */
export function today(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
