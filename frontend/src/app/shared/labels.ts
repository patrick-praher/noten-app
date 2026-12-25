import { Instrument } from '../api/model/instrument';
import { PieceSort } from '../api/model/pieceSort';
import { PieceType } from '../api/model/pieceType';

export const TYPE_LABELS: Record<PieceType, string> = {
  SHEET: $localize`Noten`,
  CHORD_SHEET: $localize`Akkorde / Tabs`,
};

export const INSTRUMENT_LABELS: Record<Instrument, string> = {
  PIANO: $localize`Klavier`,
  GUITAR: $localize`Gitarre`,
  VOICE: $localize`Gesang`,
  BASS: $localize`Bass`,
  UKULELE: $localize`Ukulele`,
  OTHER: $localize`Andere`,
};

export const SORT_LABELS: Record<PieceSort, string> = {
  TITLE: $localize`Titel`,
  ARTIST: $localize`Künstler`,
  COMPOSER: $localize`Komponist`,
  YEAR: $localize`Jahr`,
  CREATED: $localize`Zuletzt hinzugefügt`,
  LAST_PLAYED: $localize`Zuletzt gespielt`,
  RELEVANCE: $localize`Relevanz`,
};
