import { MetadataField, MetadataSuggestion, MetadataSuggestionStatusEnum as Status, PieceInput, SuggestionSource } from '../api';

export const FIELD_LABELS: Record<MetadataField, string> = {
  TITLE: 'Titel', SUBTITLE: 'Untertitel', ARTIST: 'Künstler', COMPOSER: 'Komponist', ARRANGER: 'Arrangeur',
  LYRICIST: 'Texter', YEAR: 'Jahr', KEY: 'Tonart', TEMPO: 'Tempo', TIME_SIGNATURE: 'Taktart', GENRE: 'Genre', TAG: 'Tag',
};

export const SOURCE_LABELS: Record<SuggestionSource, string> = {
  PDF_INFO: 'PDF-Eigenschaften', FILENAME: 'Dateiname', TEXT_LAYER: 'Text auf Seite 1', CHORDPRO: 'Akkordtext',
};

type ListKey = 'artists' | 'composers' | 'arrangers' | 'lyricists' | 'genres' | 'tags';
type ScalarKey = 'title' | 'subtitle' | 'year' | 'key' | 'tempo' | 'timeSignature';

const LISTS: Partial<Record<MetadataField, ListKey>> = {
  ARTIST: 'artists', COMPOSER: 'composers', ARRANGER: 'arrangers', LYRICIST: 'lyricists', GENRE: 'genres', TAG: 'tags',
};
const SCALARS: Partial<Record<MetadataField, ScalarKey>> = {
  TITLE: 'title', SUBTITLE: 'subtitle', YEAR: 'year', KEY: 'key', TEMPO: 'tempo', TIME_SIGNATURE: 'timeSignature',
};

const same = (a: unknown, b: string) => a !== undefined && a !== null && String(a).toLowerCase() === b.toLowerCase();

/** Whether the form already holds the suggested value. */
export function isInDraft(draft: PieceInput, s: MetadataSuggestion): boolean {
  const list = LISTS[s.field];
  if (list) return (draft[list] ?? []).some((v) => same(v, s.value));
  return same(draft[SCALARS[s.field]!], s.value);
}

/** Pending suggestions that would still change something, surest first within each field. */
export function openSuggestions(all: MetadataSuggestion[], draft: PieceInput): MetadataSuggestion[] {
  const order = Object.keys(FIELD_LABELS);
  return all
    .filter((s) => s.status === Status.PENDING && !isInDraft(draft, s))
    .sort((a, b) => order.indexOf(a.field) - order.indexOf(b.field) || b.confidence - a.confidence);
}

/** The form with the suggestion applied, as the server does it: lists grow, single values are replaced. */
export function applyToDraft(draft: PieceInput, s: MetadataSuggestion): PieceInput {
  const list = LISTS[s.field];
  if (list) {
    const current = draft[list] ?? [];
    return current.some((v) => same(v, s.value)) ? draft : { ...draft, [list]: [...current, s.value] };
  }
  const key = SCALARS[s.field]!;
  const value = key === 'year' || key === 'tempo' ? Number(s.value) : s.value;
  return { ...draft, [key]: value };
}

/**
 * Statuses after accepting locally, mirroring the server: other pending values of a
 * single-valued field are rejected.
 */
export function markAccepted(all: MetadataSuggestion[], accepted: MetadataSuggestion): MetadataSuggestion[] {
  const single = !LISTS[accepted.field];
  return all.map((s) => {
    if (s.id === accepted.id) return { ...s, status: Status.ACCEPTED };
    if (single && s.field === accepted.field && s.status === Status.PENDING) return { ...s, status: Status.REJECTED };
    return s;
  });
}

/** "Titel „Für Elise“, Komponist „Ludwig van Beethoven“" for the values filled in on import */
export function autoAppliedSummary(all: MetadataSuggestion[]): string {
  return all.filter((s) => s.autoApplied).map((s) => `${FIELD_LABELS[s.field]} „${s.value}“`).join(', ');
}

/** Below this, suggestions are tucked away behind "n weitere": usually alternative readings of a file name */
export const WEAK = 0.4;

export function percent(confidence: number): string {
  return `${Math.round(confidence * 100)} %`;
}
