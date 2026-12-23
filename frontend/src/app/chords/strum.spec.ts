import { describe, expect, it } from 'vitest';
import { beatsOf, parseStrum, strumPresets } from './strum';

describe('strumming patterns', () => {
  it('reads eighths in 4/4 with counting', () => {
    const p = parseStrum('D-DU-UDU')!;
    expect(p.strokes).toEqual(['D', '-', 'D', 'U', '-', 'U', 'D', 'U']);
    expect(p.counts).toEqual(['1', '&', '2', '&', '3', '&', '4', '&']);
    expect(p.perBeat).toBe(2);
  });

  it('accepts spaces, bars, arrows, soft and muted strokes', () => {
    expect(parseStrum('↓ ↑ | d u x .')?.strokes).toEqual(['D', 'U', 'd', 'u', 'x', '-']);
  });

  it('counts sixteenths and single beats', () => {
    expect(parseStrum('DUDUDUDUDUDUDUDU')?.counts.slice(0, 5)).toEqual(['1', 'e', '&', 'a', '2']);
    expect(parseStrum('D--D--', 6)?.counts).toEqual(['1', '2', '3', '4', '5', '6']);
  });

  it('shows patterns that do not fit the meter without counting', () => {
    const p = parseStrum('D D U U D U')!;
    expect(p.strokes.length).toBe(6);
    expect(p.counts).toEqual([]);
    expect(p.perBeat).toBe(0);
  });

  it('rejects text that is no pattern', () => {
    expect(parseStrum('down down up')).toBeNull();
    expect(parseStrum('')).toBeNull();
  });

  it('knows the meter', () => {
    expect(beatsOf('3/4')).toBe(3);
    expect(beatsOf('6/8')).toBe(6);
    expect(beatsOf(undefined)).toBe(4);
    expect(strumPresets(3)[0].pattern).toBe('D-D-D-');
    expect(strumPresets(5)).toEqual(strumPresets(4));
    for (const beats of [2, 3, 4, 6]) {
      for (const p of strumPresets(beats)) expect(parseStrum(p.pattern, beats)?.perBeat).toBeGreaterThan(0);
    }
  });
});
