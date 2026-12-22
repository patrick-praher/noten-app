import { describe, expect, it } from 'vitest';
import { isChord, keyOf, openShapeRatio, parseChord, spellingOfKey, suggestCapo, transposeChord, transposeKey } from './chord';

describe('parseChord', () => {
  it.each([
    ['C', { root: 'C', quality: '', bass: undefined }],
    ['Cmaj7', { root: 'C', quality: 'maj7', bass: undefined }],
    ['F#m7b5', { root: 'F#', quality: 'm7b5', bass: undefined }],
    ['D/F#', { root: 'D', quality: '', bass: 'F#' }],
    ['Bbm7/Ab', { root: 'Bb', quality: 'm7', bass: 'Ab' }],
    ['E7#9', { root: 'E', quality: '7#9', bass: undefined }],
    ['G7(b9)', { root: 'G', quality: '7(b9)', bass: undefined }],
    ['Csus4', { root: 'C', quality: 'sus4', bass: undefined }],
    ['Cadd9', { root: 'C', quality: 'add9', bass: undefined }],
    ['Bdim7', { root: 'B', quality: 'dim7', bass: undefined }],
    ['Aaug', { root: 'A', quality: 'aug', bass: undefined }],
    ['C6/9', { root: 'C', quality: '6/9', bass: undefined }],
    ['E♭maj7', { root: 'Eb', quality: 'maj7', bass: undefined }],
    ['A-7', { root: 'A', quality: '-7', bass: undefined }],
  ])('%s', (text, chord) => expect(parseChord(text)).toEqual(chord));

  it.each(['N.C.', 'x2', '|', 'Hello', 'And', 'Am I', 'H', 'Cx', ''])('%s is no chord', (text) =>
    expect(isChord(text)).toBe(false));
});

describe('keys', () => {
  it('derives the key from a chord', () => {
    expect(keyOf('Em7')).toBe('Em');
    expect(keyOf('Cmaj7')).toBe('C');
    expect(keyOf('Bbmin')).toBe('Bbm');
  });

  it('knows which keys use sharps or flats', () => {
    expect(spellingOfKey('D')).toBe('sharp');
    expect(spellingOfKey('Bm')).toBe('sharp');
    expect(spellingOfKey('Eb')).toBe('flat');
    expect(spellingOfKey('Dm')).toBe('flat');
    expect(spellingOfKey('C')).toBeNull();
    expect(spellingOfKey(undefined)).toBeNull();
  });

  it.each([
    ['G', 2, 'A'], ['G', -1, 'F#'], ['E', 2, 'F#'], ['C', 6, 'F#'], ['F', 1, 'F#'],
    ['A', 1, 'Bb'], ['Am', 1, 'Bbm'], ['Em', -1, 'Ebm'], ['Am', 11, 'G#m'], ['D', -12, 'D'],
  ])('%s %+d → %s', (key, steps, expected) => expect(transposeKey(key as string, steps as number)).toBe(expected));
});

describe('transposeChord', () => {
  it.each([
    // chord, steps, key after transposing, expected
    ['C', 2, 'D', 'D'],
    ['G', 3, 'Bb', 'Bb'],
    ['G', 3, null, 'Bb'],
    ['D', 1, 'Eb', 'Eb'],
    ['D', 1, 'E', 'D#'],
    ['A', 1, 'B', 'A#'],
    ['A#', 0, 'F', 'A#'],
    ['A#', 12, 'F', 'A#'],
    ['Bb', 2, 'D', 'C'],
    ['F#m7b5', -2, 'C', 'Em7b5'],
    ['D/F#', 2, 'E', 'E/G#'],
    ['D/F#', 3, 'F', 'F/A'],
    ['Cmaj7', 1, 'Db', 'Dbmaj7'],
    ['E7#9', 5, 'A', 'A7#9'],
    ['G7(b9)', -5, 'D', 'D7(b9)'],
    ['B', 1, 'C', 'C'],
    ['C', -1, 'B', 'B'],
    ['F#', 6, null, 'C'],
    ['Ebm', 2, 'Fm', 'Fm'],
    ['Am', 6, 'Ebm', 'Ebm'],
    ['N.C.', 3, 'F', 'N.C.'],
    ['x2', 3, 'F', 'x2'],
  ])('%s %+d in %s → %s', (chord, steps, key, expected) =>
    expect(transposeChord(chord as string, steps as number, key as string | null)).toBe(expected));

  it('can force sharps or flats', () => {
    expect(transposeChord('C', 1, 'Db', 'sharp')).toBe('C#');
    expect(transposeChord('C', 3, 'A', 'flat')).toBe('Eb');
    expect(transposeChord('A#7', 0, null, 'flat')).toBe('Bb7');
  });

  it('transposes all twelve steps and back to the start', () => {
    for (let steps = -11; steps <= 11; steps++) {
      const there = transposeChord('F#m7/C#', steps, null, 'sharp');
      expect(transposeChord(there, -steps, null, 'sharp')).toBe('F#m7/C#');
    }
  });
});

describe('capo', () => {
  it('counts open shapes with capo', () => {
    // Bb Eb F Gm with capo 3 are G C D Em
    expect(openShapeRatio(['Bb', 'Eb', 'F', 'Gm'], 0)).toBe(0);
    expect(openShapeRatio(['Bb', 'Eb', 'F', 'Gm'], 3)).toBe(1);
  });

  it('suggests a capo for barré-heavy songs', () => {
    expect(suggestCapo(['Bb', 'Eb', 'F', 'Gm', 'Bb'])).toBe(3); // G C D Em – capo 1 (A D E F#m) has a barré
    expect(suggestCapo(['F#', 'B', 'C#', 'D#m'])).toBe(4);       // D G A Bm: 3 of 4 open, the lowest fret with that
  });

  it('does not suggest a capo for open songs', () => {
    expect(suggestCapo(['G', 'D', 'Em', 'C'])).toBeNull();
    expect(suggestCapo([])).toBeNull();
  });
});
