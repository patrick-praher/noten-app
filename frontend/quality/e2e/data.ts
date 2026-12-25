/** Ids in quality/fixtures/api.json (recorded from a dev backend with invented pieces). */
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export const MARCH = id(1); // sheet music, 3 pages
export const SONG = id(2); // chord sheet
export const MARCH_FILE = id(20);
export const SETLIST = id(10);

/** Every screen, as the e2e tests and Lighthouse visit them. */
export const PAGES: Record<string, string> = {
  library: '/',
  setlists: '/setlists',
  setlist: `/setlists/${SETLIST}`,
  piece: `/pieces/${MARCH}`,
  sheet: `/pieces/${MARCH}/play`,
  chords: `/pieces/${SONG}/chords`,
  editor: '/chords/new',
  extract: `/pieces/${MARCH}/extract/${MARCH_FILE}`,
};
