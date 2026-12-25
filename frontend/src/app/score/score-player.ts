/**
 * Playback of a MusicXML score (#33): the notes at each cursor step, played with Web Audio.
 * Times and lengths are in whole notes, as OpenSheetMusicDisplay counts them.
 */

export interface ScoreNote {
  midi: number;
  /** whole notes */
  length: number;
}

/** One cursor step: when it starts and which notes begin there (none for rests). */
export interface ScoreEvent {
  time: number;
  notes: ScoreNote[];
}

/** The parts of an OSMD note the player needs (so tests need no OSMD). */
export interface NoteLike {
  halfTone: number;
  isRest(): boolean;
  IsGraceNote?: boolean;
  Length: { RealValue: number };
  NoteTie?: { StartNote: unknown; Duration: { RealValue: number } } | null;
}

/**
 * OSMD counts half tones from C0 (middle C is 48), MIDI from C-1 (middle C is 60). halfTone is
 * already transposed when the sheet is.
 */
export const MIDI_OFFSET = 12;

/** The notes that start sounding: no rests or grace notes, a tied note once with its whole length. */
export function soundingNotes(notes: readonly NoteLike[]): ScoreNote[] {
  const out: ScoreNote[] = [];
  for (const n of notes) {
    if (n.isRest() || n.IsGraceNote) continue;
    if (n.NoteTie && n.NoteTie.StartNote !== n) continue;
    const length = n.NoteTie ? n.NoteTie.Duration.RealValue : n.Length.RealValue;
    out.push({ midi: n.halfTone + MIDI_OFFSET, length });
  }
  return out;
}

/** Seconds per whole note at this tempo (quarter notes per minute) and speed (1 = as written). */
export function wholeNoteSeconds(bpm: number, speed = 1): number {
  return (4 * 60) / (Math.max(20, Math.min(300, bpm)) * speed);
}

export function frequency(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

/** When each step starts, in seconds from the step `from` on. */
export function schedule(events: readonly ScoreEvent[], from: number, wholeSec: number): number[] {
  const start = events[from]?.time ?? 0;
  return events.map((e) => (e.time - start) * wholeSec);
}

/** A simple organ-like voice: soft attack and release, so chords sound clean on tablet speakers. */
export function playNote(ctx: AudioContext, out: AudioNode, midi: number, at: number, seconds: number, volume: number): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.value = frequency(midi);
  const end = at + Math.max(0.08, Math.min(seconds, 4));
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(volume, at + 0.015);
  gain.gain.setTargetAtTime(volume * 0.6, at + 0.05, 0.2);
  gain.gain.setTargetAtTime(0, end - 0.03, 0.03);
  osc.connect(gain).connect(out);
  osc.start(at);
  osc.stop(end + 0.2);
}
