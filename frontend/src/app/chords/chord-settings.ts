import { effect, Injectable, signal } from '@angular/core';
import { Accidentals } from './chord';
import type { Instrument } from './chord-panel';

/** How a chord sheet is played: transposition, capo and spelling. */
export interface PieceChordSettings {
  transpose: number;
  /** null = take the capo from the song ({capo} directive) */
  capo: number | null;
  accidentals: Accidentals;
  /** strumming pattern: null = the song's own, '' = none */
  strum: string | null;
}

const PREFIX = 'notenbank.chords.';
export const DEFAULT_PIECE_SETTINGS: PieceChordSettings = { transpose: 0, capo: null, accidentals: 'auto', strum: null };

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : { ...fallback, ...(JSON.parse(raw) as T) };
  } catch {
    return fallback;
  }
}

/**
 * Chord sheet preferences of this device: font size and columns for all songs, transposition
 * and capo per song. Server-side per-user settings follow with #16.
 */
@Injectable({ providedIn: 'root' })
export class ChordSettings {
  readonly view = signal(load('view', {
    fontSize: 1.2,
    columns: 1 as 1 | 2,
    /** accompaniment bar with strumming pattern and chord diagrams */
    diagrams: 'off' as 'off' | Instrument,
    largeDiagrams: false,
  }));

  constructor() {
    effect(() => localStorage.setItem(PREFIX + 'view', JSON.stringify(this.view())));
  }

  forPiece(pieceId: string): PieceChordSettings {
    return load('piece.' + pieceId, DEFAULT_PIECE_SETTINGS);
  }

  saveForPiece(pieceId: string, settings: PieceChordSettings): void {
    localStorage.setItem(PREFIX + 'piece.' + pieceId, JSON.stringify(settings));
  }
}
