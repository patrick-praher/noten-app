import { TestBed } from '@angular/core/testing';
import { clampTempo, meterOf, Metronome, tapTempo } from './metronome';

describe('metronome', () => {
  it('reads beats and accents from the time signature', () => {
    expect(meterOf('3/4')).toEqual({ beats: 3, accents: new Set([0]) });
    expect(meterOf('6/8')).toEqual({ beats: 6, accents: new Set([0, 3]) });
    expect(meterOf('12/8').accents).toEqual(new Set([0, 3, 6, 9]));
    expect(meterOf('3/8').accents).toEqual(new Set([0]));
    expect(meterOf(undefined).beats).toBe(4);
    expect(meterOf('waltz').beats).toBe(4);
  });

  it('keeps the tempo in range', () => {
    expect(clampTempo(10)).toBe(30);
    expect(clampTempo(999)).toBe(300);
    expect(clampTempo(120.4)).toBe(120);
  });

  it('takes the tempo from taps', () => {
    expect(tapTempo([0])).toBeNull();
    expect(tapTempo([0, 500])).toBe(120);
    expect(tapTempo([0, 600, 1200, 1800])).toBe(100);
  });

  it('starts tapping anew after a pause', () => {
    const m = TestBed.runInInjectionContext(() => new Metronome());
    m.tap(0);
    m.tap(500);
    expect(m.tempo()).toBe(120);
    m.tap(5000);
    m.tap(6000);
    expect(m.tempo()).toBe(60);
  });

  it('uses the tempo and metre of the piece', () => {
    const m = TestBed.runInInjectionContext(() => new Metronome());
    m.usePiece({ tempo: 72, timeSignature: '3/4' });
    expect(m.tempo()).toBe(72);
    expect(m.meter().beats).toBe(3);
    m.usePiece({});
    expect(m.tempo()).toBe(100);
    expect(m.meter().beats).toBe(4);
  });

  it('counts the beats of the bar while running', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] });
    const m = TestBed.runInInjectionContext(() => new Metronome());
    m.usePiece({ tempo: 300, timeSignature: '3/4' }); // a beat every 200 ms
    const beats: number[] = [];
    m.start();
    for (let i = 0; i < 4; i++) {
      await vi.advanceTimersByTimeAsync(200);
      beats.push(m.beat());
    }
    m.stop();
    vi.useRealTimers();
    expect(beats).toEqual([0, 1, 2, 0]);
    expect(m.beat()).toBe(-1);
  });
});
