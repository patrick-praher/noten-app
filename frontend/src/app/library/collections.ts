/** Saved library searches (#36): comparing the current search with the saved ones. */
import { CollectionFilter } from '../api';

/** Without empty values and with sorted keys, so equal searches compare equal. */
export function normalizeFilter(f: CollectionFilter): CollectionFilter {
  const entries = Object.entries(f)
    .map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v] as const)
    .filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== false)
    .sort(([a], [b]) => a.localeCompare(b));
  return Object.fromEntries(entries) as CollectionFilter;
}

export function sameFilter(a: CollectionFilter, b: CollectionFilter): boolean {
  return JSON.stringify(normalizeFilter(a)) === JSON.stringify(normalizeFilter(b));
}

export function isEmptyFilter(f: CollectionFilter): boolean {
  return Object.keys(normalizeFilter(f)).length === 0;
}
