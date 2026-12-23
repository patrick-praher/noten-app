import { SplitPart } from '../api';

/** A part while editing: it runs from its first page up to the page before the next part. */
export interface DraftPart {
  firstPage: number;
  title: string;
  include: boolean;
}

export interface RangedPart extends DraftPart {
  lastPage: number;
}

/** Parts in page order with their last page; parts outside from..to are dropped. */
export function withRanges(parts: DraftPart[], from: number, to: number): RangedPart[] {
  const sorted = parts
    .filter((p) => p.firstPage >= from && p.firstPage <= to)
    .sort((a, b) => a.firstPage - b.firstPage);
  return sorted.map((p, i) => ({ ...p, lastPage: i + 1 < sorted.length ? sorted[i + 1].firstPage - 1 : to }));
}

/**
 * Tapping a page starts a new part there, tapping a start again merges it into the previous
 * part – or, for the first part, leaves its pages out (a cover, a table of contents).
 */
export function toggleStart(parts: DraftPart[], page: number, from: number): DraftPart[] {
  if (page < from) return parts;
  return parts.some((p) => p.firstPage === page)
    ? parts.filter((p) => p.firstPage !== page)
    : [...parts, { firstPage: page, title: '', include: true }];
}

/** Parts from the PDF bookmarks. Pages before the first bookmark (cover, contents) are left out. */
export function fromSuggestions(suggestions: SplitPart[]): DraftPart[] {
  return suggestions.map((s) => ({ firstPage: s.firstPage, title: s.title, include: true }));
}

/** Pages before the first part are not taken over. */
export function isSkipped(parts: RangedPart[], page: number): boolean {
  return !parts.length || page < parts[0].firstPage;
}

/** Message for the first problem, or undefined if the parts can be submitted. */
export function problem(parts: RangedPart[]): string | undefined {
  const included = parts.filter((p) => p.include);
  if (!included.length) return $localize`Mindestens ein Stück auswählen`;
  const untitled = included.find((p) => !p.title.trim());
  return untitled ? $localize`Titel für Seite ${untitled.firstPage}:page: fehlt`
 : undefined;
}

export function toRequest(parts: RangedPart[]): SplitPart[] {
  return parts.filter((p) => p.include)
    .map((p) => ({ title: p.title.trim(), firstPage: p.firstPage, lastPage: p.lastPage }));
}
