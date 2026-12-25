import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_PIECE_VIEW, DEFAULT_PREFS, legacyPieceView, legacyPrefs, pieceViewFromApi, pieceViewToApi, prefsFromApi,
  prefsToApi, samePieceView,
} from './view-settings';

afterEach(() => localStorage.clear());

describe('view settings', () => {
  it('sends only what differs from the default for a piece', () => {
    expect(pieceViewToApi(DEFAULT_PIECE_VIEW)).toEqual({
      transpose: undefined, capo: undefined, accidentals: undefined, strum: undefined, lastPage: undefined,
      displayMode: undefined, fontSize: undefined, scrollDuration: undefined,
      halfPage: undefined, crop: undefined, bookmarks: undefined, links: undefined,
    });
    const view = { ...DEFAULT_PIECE_VIEW, transpose: -2, capo: 0, strum: '', lastPage: 3, displayMode: 'double' as const };
    const api = pieceViewToApi(view);
    expect(api).toMatchObject({ transpose: -2, capo: 0, strum: '', lastPage: 3, displayMode: 'double' });
    expect(pieceViewFromApi(api)).toEqual(view);
  });

  it('treats "no strumming pattern" and "the song\'s own" differently', () => {
    expect(samePieceView({ ...DEFAULT_PIECE_VIEW, strum: '' }, DEFAULT_PIECE_VIEW)).toBe(false);
    expect(pieceViewFromApi({}).strum).toBeNull();
  });

  it('fills missing preferences with the built-in defaults', () => {
    expect(prefsFromApi({})).toEqual(DEFAULT_PREFS);
    const prefs = { ...DEFAULT_PREFS, chordColumns: 2 as const, diagrams: 'piano' as const };
    expect(prefsFromApi(prefsToApi(prefs))).toEqual(prefs);
  });

  it('reads the settings this device had before they moved to the server', () => {
    expect(legacyPrefs()).toBeNull();
    localStorage.setItem('notenbank.viewer.mode', '"width"');
    localStorage.setItem('notenbank.chords.view', JSON.stringify({ fontSize: 1.5, columns: 2, diagrams: 'guitar', largeDiagrams: false }));
    expect(legacyPrefs()).toEqual({ displayMode: 'width', chordFontSize: 1.5, chordColumns: 2, diagrams: 'guitar', largeDiagrams: false });

    expect(legacyPieceView('p1')).toBeNull();
    localStorage.setItem('notenbank.page.p1', '4');
    localStorage.setItem('notenbank.chords.piece.p1', JSON.stringify({ transpose: 2, capo: null, accidentals: 'flat', strum: null }));
    expect(legacyPieceView('p1')).toEqual({ transpose: 2, capo: null, accidentals: 'flat', strum: null, lastPage: 4 });
  });
});
