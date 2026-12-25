import { detectPitch, frequencyOf, level, median, nearestNote, nearestString } from './pitch';

const RATE = 48000;

/** A plucked-string-like tone: fundamental with decaying harmonics, a little noise. */
function tone(frequency: number, length = 4096, harmonics = [1, 0.6, 0.4, 0.25, 0.15], noise = 0.01): Float32Array {
  const out = new Float32Array(length);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  for (let i = 0; i < length; i++) {
    let v = 0;
    harmonics.forEach((a, h) => (v += a * Math.sin((2 * Math.PI * frequency * (h + 1) * i) / RATE + h)));
    out[i] = 0.3 * v + noise * rnd();
  }
  return out;
}

const cents = (measured: number, expected: number) => 1200 * Math.log2(measured / expected);

describe('pitch', () => {
  it('detects guitar strings within ±2 cents', () => {
    // E2 A2 D3 G3 B3 E4, and a few slightly out of tune
    for (const midi of [40, 45, 50, 55, 59, 64]) {
      for (const detune of [-23, 0, 7]) {
        const f = frequencyOf(midi) * 2 ** (detune / 1200);
        const p = detectPitch(tone(f), { sampleRate: RATE });
        expect(p, `${midi} ${detune}`).not.toBeNull();
        expect(Math.abs(cents(p!.frequency, f)), `${midi} ${detune}`).toBeLessThan(2);
      }
    }
  });

  it('finds the fundamental when the second harmonic is stronger', () => {
    const f = frequencyOf(40); // low E
    const p = detectPitch(tone(f, 4096, [0.4, 1, 0.5, 0.3]), { sampleRate: RATE });
    expect(Math.abs(cents(p!.frequency, f))).toBeLessThan(2);
  });

  it('gives nothing for noise or silence', () => {
    let seed = 3;
    const noise = Float32Array.from({ length: 4096 }, () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5));
    expect(detectPitch(noise, { sampleRate: RATE })).toBeNull();
    expect(detectPitch(new Float32Array(4096), { sampleRate: RATE })).toBeNull();
    expect(level(new Float32Array(16))).toBe(0);
  });

  it('names notes and how far off they are', () => {
    expect(nearestNote(440)).toEqual({ midi: 69, name: 'A', octave: 4, cents: 0 });
    const n = nearestNote(frequencyOf(40) * 2 ** (12 / 1200));
    expect([n.name, n.octave]).toEqual(['E', 2]);
    expect(n.cents).toBeCloseTo(12);
    expect(nearestNote(432, 432).cents).toBeCloseTo(0); // another reference A
  });

  it('picks the nearest string of the tuning', () => {
    const standard = [40, 45, 50, 55, 59, 64];
    expect(nearestString(frequencyOf(45) * 0.99, standard)).toEqual({ index: 1, cents: expect.closeTo(-17.4, 0) });
    expect(nearestString(frequencyOf(64), standard)?.index).toBe(5);
    expect(nearestString(100, [])).toBeNull();
  });

  it('takes the median', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
});
