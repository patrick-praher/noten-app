import { describe, expect, it } from 'vitest';
import { chordTones, pianoVoicing, spell } from './chord-notes';
import { parseChord } from './chord';

/** note names of a chord name, root position */
const notes = (name: string) => {
  const c = parseChord(name)!;
  return chordTones(c.quality)?.map((t) => spell(c.root, t)).join(' ') ?? null;
};

describe('chord notes', () => {
  it.each([
    ['C', 'C E G'],
    ['Am', 'A C E'],
    ['F#m7b5', 'F# A C E'],
    ['Bbmaj7', 'Bb D F A'],
    ['Ebm', 'Eb Gb Bb'],
    ['G7', 'G B D F'],
    ['Cdim7', 'C Eb Gb Bbb'],
    ['Caug', 'C E G#'],
    ['C+', 'C E G#'],
    ['Dsus4', 'D G A'],
    ['Dsus2', 'D E A'],
    ['Asus', 'A D E'],
    ['A7sus4', 'A D E G'],
    ['C6', 'C E G A'],
    ['Am6', 'A C E F#'],
    ['C6/9', 'C E G A D'],
    ['Cadd9', 'C E G D'],
    ['Cm(maj7)', 'C Eb G B'],
    ['CmM7', 'C Eb G B'],
    ['CΔ', 'C E G B'],
    ['CΔ9', 'C E G B D'],
    ['Cø', 'C Eb Gb Bb'],
    ['C°', 'C Eb Gb'],
    ['C-7', 'C Eb G Bb'],
    ['G9', 'G B D F A'],
    ['G13', 'G B D F A E'],
    ['Dm11', 'D F A C E G'],
    ['E7#9', 'E G# B D F##'],
    ['G7(b9)', 'G B D F Ab'],
    ['C7b5', 'C E Gb Bb'],
    ['C7#5', 'C E G# Bb'],
    ['E5', 'E B'],
    ['Cmaj', 'C E G'],
  ])('%s → %s', (name, expected) => {
    expect(notes(name)).toBe(expected);
  });

  it('gives up on qualities it does not know', () => {
    expect(chordTones('xyz')).toBeNull();
    expect(pianoVoicing('H7')).toBeNull();
  });
});

describe('pianoVoicing', () => {
  it('places a root position chord from the C below the root', () => {
    expect(pianoVoicing('E')).toMatchObject({ keys: [4, 8, 11], names: ['E', 'G#', 'B'], inversions: 3, octaves: 2 });
  });

  it('inverts and wraps around', () => {
    expect(pianoVoicing('C', 1)?.keys).toEqual([4, 7, 12]);
    expect(pianoVoicing('C', 2)?.keys).toEqual([7, 12, 16]);
    expect(pianoVoicing('C', 3)?.keys).toEqual([0, 4, 7]);
  });

  it('puts the bass of a slash chord an octave below', () => {
    const v = pianoVoicing('D/F#')!;
    expect(v.bass).toBe(6);
    expect(v.keys).toEqual([6, 14, 18, 21]);
    expect(v.names).toEqual(['F#', 'D', 'F#', 'A']);
    expect(v.octaves).toBe(2);
    expect(v.inversions).toBe(1);
  });

  it('folds extensions into two octaves', () => {
    const v = pianoVoicing('B13')!;
    expect(Math.max(...v.keys)).toBeLessThan(24);
    expect(new Set(v.keys.map((k) => k % 12)).size).toBe(6);
  });
});
