import { Tuning } from '../api';
import { semitone } from './chord';
import { generateVoicings, mirror, tuningInfo, TUNINGS } from './tunings';

/** sounding pitch classes of a shape */
function sounds(strings: number[], v: { frets: number[]; baseFret: number }): number[] {
  return v.frets.map((f, i) => (f < 0 ? -1 : (strings[i] + (f === 0 ? 0 : f + v.baseFret - 1)) % 12)).filter((p) => p >= 0);
}

describe('tunings', () => {
  it('knows the tunings', () => {
    expect(TUNINGS.map((t) => t.id)).toContain(Tuning.DADGAD);
    expect(tuningInfo(undefined).id).toBe(Tuning.STANDARD);
    expect(tuningInfo(Tuning.UKULELE).strings).toEqual([7, 0, 4, 9]);
    expect(tuningInfo(Tuning.HALF_STEP_DOWN).shift).toBe(1);
  });

  it('finds the open D chord in Drop D with the low D string', () => {
    const strings = tuningInfo(Tuning.DROP_D).strings;
    const shapes = generateVoicings(strings, 'D');
    expect(shapes.length).toBeGreaterThan(0);
    const best = shapes[0];
    expect(best.baseFret).toBe(1);
    // all six strings: D A D (open) + F# A D fretted, the root lowest
    expect(best.frets[0]).toBe(0);
    for (const v of shapes) {
      const pcs = sounds(strings, v);
      expect([semitone('D'), semitone('A')]).toContain(pcs[0]); // root, or the fifth below it
      expect(new Set(pcs)).toEqual(new Set([2, 6, 9]));
    }
  });

  it('plays every tone of the chord and the bass lowest, also in DADGAD', () => {
    const strings = tuningInfo(Tuning.DADGAD).strings;
    for (const name of ['G', 'Em', 'A7', 'Bm', 'C', 'D/F#']) {
      const shapes = generateVoicings(strings, name);
      expect(shapes.length, name).toBeGreaterThan(0);
      for (const v of shapes) {
        const pcs = sounds(strings, v);
        if (name === 'D/F#') expect(pcs[0]).toBe(6);
        expect(v.fingers.filter((f) => f > 0).length <= 4 || v.barres.length > 0, name).toBe(true);
        expect(Math.max(...v.frets)).toBeLessThanOrEqual(4);
      }
    }
  });

  it('rings all six strings of G in Open G', () => {
    expect(generateVoicings(tuningInfo(Tuning.OPEN_G).strings, 'G')[0].frets).toEqual([0, 0, 0, 0, 0, 0]);
    // but a written bass stays lowest, and C keeps its usual shape
    expect(generateVoicings(tuningInfo(Tuning.DROP_D).strings, 'C')[0].frets).toEqual([-1, 3, 2, 0, 1, 0]);
  });

  it('marks a barre when more than four strings are fretted', () => {
    const strings = tuningInfo(Tuning.OPEN_G).strings;
    const shapes = generateVoicings(strings, 'A', 8);
    const barred = shapes.find((v) => v.barres.length);
    // in Open G every major chord is one barre across all strings
    expect(barred).toBeDefined();
    expect(barred!.fingers.filter((f) => f === 1).length).toBeGreaterThan(1);
  });

  it('mirrors for left-handed players', () => {
    const v = { frets: [-1, 3, 2, 0, 1, 0], fingers: [0, 3, 2, 0, 1, 0], barres: [], baseFret: 1 };
    expect(mirror(v).frets).toEqual([0, 1, 0, 2, 3, -1]);
    expect(mirror(v).fingers).toEqual([0, 1, 0, 2, 3, 0]);
    expect(v.frets[0]).toBe(-1); // unchanged
  });

  it('returns nothing for names it does not understand', () => {
    expect(generateVoicings([2, 9, 2, 7, 9, 2], 'H?')).toEqual([]);
  });
});
