import { frequency, MIDI_OFFSET, NoteLike, schedule, soundingNotes, wholeNoteSeconds } from './score-player';

function note(halfTone: number, length: number, extra: Partial<NoteLike> = {}): NoteLike {
  return { halfTone, isRest: () => false, Length: { RealValue: length }, ...extra };
}

describe('score player', () => {
  it('maps OSMD half tones to MIDI', () => {
    expect(48 + MIDI_OFFSET).toBe(60); // middle C
    expect(frequency(69)).toBe(440);
    expect(frequency(81)).toBe(880);
  });

  it('plays notes, not rests, grace notes or tie continuations', () => {
    const rest: NoteLike = { ...note(0, 0.25), isRest: () => true };
    const grace = note(50, 0.125, { IsGraceNote: true });
    const start = note(55, 0.5);
    const tie = { StartNote: start, Duration: { RealValue: 0.75 } };
    start.NoteTie = tie;
    const continuation = note(55, 0.25, { NoteTie: tie });
    expect(soundingNotes([rest, grace, start, continuation, note(48, 0.25)])).toEqual([
      { midi: 67, length: 0.75 }, // the tie sounds once, as long as both notes
      { midi: 60, length: 0.25 },
    ]);
  });

  it('times steps by tempo and speed', () => {
    expect(wholeNoteSeconds(60)).toBe(4);
    expect(wholeNoteSeconds(120, 0.5)).toBe(4);
    const events = [{ time: 0, notes: [] }, { time: 0.25, notes: [] }, { time: 1, notes: [] }];
    expect(schedule(events, 0, 2)).toEqual([0, 0.5, 2]);
    // starting from the second step
    expect(schedule(events, 1, 2)).toEqual([-0.5, 0, 1.5]);
  });
});
