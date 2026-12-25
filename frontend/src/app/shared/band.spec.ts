import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { Band, CODE_PATTERN, joinUrl, liveUrl, normalizeCode, sameState, viewerPath } from './band';

class FakeSocket {
  static last?: FakeSocket;
  static readonly OPEN = 1;
  readyState = 0;
  sent: unknown[] = [];
  onopen?: () => void;
  onmessage?: (e: { data: string }) => void;
  onclose?: () => void;
  constructor(readonly url: string) { FakeSocket.last = this; }
  send(text: string) { this.sent.push(JSON.parse(text)); }
  close() { this.readyState = 3; }
  open() { this.readyState = 1; this.onopen?.(); }
  receive(msg: object) { this.onmessage?.({ data: JSON.stringify(msg) }); }
}

describe('band helpers', () => {
  it('builds URLs and checks codes', () => {
    expect(liveUrl('ABC234', 'leader', { protocol: 'https:', host: 'noten.example' }))
      .toBe('wss://noten.example/api/v1/band/sessions/ABC234/live?role=leader');
    expect(liveUrl('ABC234', 'remote', { protocol: 'http:', host: 'localhost:4200' })).toMatch(/^ws:\/\/localhost:4200\//);
    expect(joinUrl('ABC234', 'https://noten.example')).toBe('https://noten.example/band/ABC234');
    expect(normalizeCode(' abc 234 ')).toBe('ABC234');
    expect(CODE_PATTERN.test('ABC234')).toBe(true);
    expect(CODE_PATTERN.test('ABCO10')).toBe(false); // look-alikes are never made
    expect(viewerPath('x', 'CHORD_SHEET')).toBe('/pieces/x/chords');
    expect(viewerPath('x', 'SHEET')).toBe('/pieces/x/play');
    const s = { pieceId: 'a', title: 'T', kind: 'SHEET' as const, page: 1 };
    expect(sameState(s, { ...s })).toBe(true);
    expect(sameState(s, { ...s, page: 2 })).toBe(false);
    expect(sameState(null, s)).toBe(false);
  });
});

describe('Band', () => {
  let band: Band;
  let http: HttpTestingController;
  const original = globalThis.WebSocket;

  beforeEach(() => {
    sessionStorage.clear();
    (globalThis as unknown as { WebSocket: unknown }).WebSocket = FakeSocket;
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    band = TestBed.inject(Band);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    (globalThis as unknown as { WebSocket: unknown }).WebSocket = original;
    sessionStorage.clear();
  });

  it('leads: publishes changed positions and hears page turns', async () => {
    const started = band.start();
    http.expectOne({ method: 'POST', url: '/api/v1/band/sessions' }).flush({ code: 'ABC234', mine: true, leaderOnline: false, followers: 0, remotes: 0 });
    expect(await started).toBe('ABC234');
    const ws = FakeSocket.last!;
    expect(ws.url).toContain('/band/sessions/ABC234/live?role=leader');
    const state = { pieceId: 'p1', title: 'Marsch', kind: 'SHEET' as const, page: 0 };
    band.publish(state); // not connected yet: sent on open
    ws.open();
    band.publish(state);
    band.publish({ ...state, page: 1 });
    expect(ws.sent).toEqual([{ type: 'state', ...state }, { type: 'state', ...state, page: 1 }]);
    const turns: string[] = [];
    band.turns.subscribe((d) => turns.push(d));
    ws.receive({ type: 'turn', direction: 'next' });
    ws.receive({ type: 'members', leaderOnline: true, followers: 2, remotes: 1 });
    expect(turns).toEqual(['next']);
    expect(band.members().followers).toBe(2);
    expect(JSON.parse(sessionStorage.getItem('notenbank.band')!)).toEqual({ code: 'ABC234', role: 'leader' });
    band.leave();
    http.expectOne({ method: 'DELETE', url: '/api/v1/band/sessions/ABC234' }).flush(null);
    expect(band.active()).toBe(false);
    expect(sessionStorage.getItem('notenbank.band')).toBeNull();
  });

  it('follows the leader into the same piece of its own library', async () => {
    const router = TestBed.inject(Router);
    const go = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const joined = band.join('abc234', 'follower');
    http.expectOne('/api/v1/band/sessions/ABC234').flush({ code: 'ABC234', mine: false, leaderOnline: true, followers: 0, remotes: 0 });
    expect(await joined).toBe(true);
    const ws = FakeSocket.last!;
    ws.open();
    ws.receive({ type: 'state', pieceId: 'leaders-id', title: 'Marsch in D', kind: 'SHEET', page: 2 });
    // not in this library by id: found by title
    http.expectOne('/api/v1/pieces/leaders-id').flush(null, { status: 404, statusText: 'Not Found' });
    await Promise.resolve();
    await new Promise((r) => setTimeout(r));
    http.expectOne((r) => r.urlWithParams.startsWith('/api/v1/pieces?') && r.urlWithParams.includes('q=Marsch%20in%20D'))
      .flush({ items: [{ id: 'mine', title: 'Marsch in D', type: 'SHEET' }], totalItems: 1, page: 0, size: 20 });
    await new Promise((r) => setTimeout(r));
    expect(band.target()).toEqual({ pieceId: 'mine', page: 2, scroll: undefined });
    expect(go).toHaveBeenCalledWith('/pieces/mine/play');
    ws.receive({ type: 'ended' });
    expect(band.active()).toBe(false);
  });

  it('does not join unknown sessions', async () => {
    expect(await band.join('nope', 'follower')).toBe(false);
    const joined = band.join('ZZZ222', 'remote');
    http.expectOne('/api/v1/band/sessions/ZZZ222').flush(null, { status: 404, statusText: 'Not Found' });
    expect(await joined).toBe(false);
    expect(band.active()).toBe(false);
  });
});
