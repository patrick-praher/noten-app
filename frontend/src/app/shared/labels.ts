import { Instrument } from '../api/model/instrument';
import { PieceSort } from '../api/model/pieceSort';
import { PieceType } from '../api/model/pieceType';

export const TYPE_LABELS: Record<PieceType, string> = {
  SHEET: 'Noten',
  CHORD_SHEET: 'Akkorde / Tabs',
};

export const INSTRUMENT_LABELS: Record<Instrument, string> = {
  PIANO: 'Klavier',
  GUITAR: 'Gitarre',
  VOICE: 'Gesang',
  BASS: 'Bass',
  UKULELE: 'Ukulele',
  OTHER: 'Andere',
};

export const SORT_LABELS: Record<PieceSort, string> = {
  TITLE: 'Titel',
  ARTIST: 'Künstler',
  COMPOSER: 'Komponist',
  YEAR: 'Jahr',
  CREATED: 'Zuletzt hinzugefügt',
  LAST_PLAYED: 'Zuletzt gespielt',
  RELEVANCE: 'Relevanz',
};
