/** Adds the page to the selection or takes it out; returns a new set. */
export function togglePage(selected: ReadonlySet<number>, page: number): Set<number> {
  const next = new Set(selected);
  if (!next.delete(page)) next.add(page);
  return next;
}

/** Selected pages in order, as ranges: "2, 5–7, 9". */
export function describePages(selected: ReadonlySet<number>): string {
  const pages = [...selected].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < pages.length; i++) {
    const start = pages[i];
    while (i + 1 < pages.length && pages[i + 1] === pages[i] + 1) i++;
    parts.push(start === pages[i] ? `${start}` : `${start}–${pages[i]}`);
  }
  return parts.join(', ');
}

/** Pages from first to last, all selected. */
export function allPages(first: number, last: number): Set<number> {
  return new Set(Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => first + i));
}

/** Remembers that the pages went into the piece with this title. */
export function markUsed(used: ReadonlyMap<number, string[]>, pages: ReadonlySet<number>, title: string): Map<number, string[]> {
  const next = new Map(used);
  for (const page of pages) next.set(page, [...(next.get(page) ?? []), title]);
  return next;
}
