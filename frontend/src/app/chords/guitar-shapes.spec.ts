import { beforeAll, describe, expect, it } from 'vitest';
import { dbSuffix, GuitarDb, guitarVoicings, loadGuitarDb } from './guitar-shapes';

let db: GuitarDb;
beforeAll(async () => {
  db = await loadGuitarDb();
});

describe('guitar shapes', () => {
  it.each([
    ['', 'major'], ['m', 'minor'], ['mi', 'minor'], ['-', 'minor'], ['7', '7'], ['M7', 'maj7'], ['Δ', 'maj7'],
    ['ø', 'm7b5'], ['°', 'dim'], ['°7', 'dim7'], ['+', 'aug'], ['sus', 'sus4'], ['add2', 'add9'],
    ['m(maj7)', 'mmaj7'], ['6/9', '69'], ['7(b9)', '7b9'],
  ])('quality "%s" is chords-db suffix %s', (quality, suffix) => {
    expect(dbSuffix(quality)).toBe(suffix);
  });

  it('finds the open shapes first', () => {
    expect(guitarVoicings(db, 'C')?.voicings[0].frets).toEqual([-1, 3, 2, 0, 1, 0]);
    expect(guitarVoicings(db, 'Em')?.voicings[0].frets).toEqual([0, 2, 2, 0, 0, 0]);
  });

  it('finds sharps and flats under either name', () => {
    expect(guitarVoicings(db, 'Db')?.voicings).toEqual(guitarVoicings(db, 'C#')?.voicings);
    expect(guitarVoicings(db, 'A#m7')?.voicings).toEqual(guitarVoicings(db, 'Bbm7')?.voicings);
    expect(guitarVoicings(db, 'F#m7b5')?.voicings.length).toBeGreaterThan(0);
  });

  it('uses slash chord shapes, or the chord above with the bass named', () => {
    const dfs = guitarVoicings(db, 'D/F#')!;
    expect(dfs.bassOnly).toBeUndefined();
    expect(dfs.voicings[0].frets[0]).toBeGreaterThan(0);
    const fa = guitarVoicings(db, 'F#/A#')!;
    expect(fa.bassOnly).toBe('A#');
    expect(fa.voicings).toEqual(guitarVoicings(db, 'F#')!.voicings);
  });

  it('builds power chords', () => {
    const v = guitarVoicings(db, 'A5')!.voicings;
    expect(v[0]).toMatchObject({ frets: [1, 3, 3, -1, -1, -1], baseFret: 5 });
    expect(v[1]).toMatchObject({ frets: [-1, 0, 2, 2, -1, -1], baseFret: 1 });
  });

  it('returns null for chords it has no shape for', () => {
    expect(guitarVoicings(db, 'Cmaj7#11b13')).toBeNull();
    expect(guitarVoicings(db, 'N.C.')).toBeNull();
  });
});
