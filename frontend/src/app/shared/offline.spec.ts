import { enqueue, isQueueable, pieceUrls } from './offline';
import { PieceType } from '../api';

describe('offline', () => {
  it('queues only writes that may wait', () => {
    expect(isQueueable('PUT', '/api/v1/pieces/p1/settings')).toBe(true);
    expect(isQueueable('PUT', '/api/v1/me/preferences')).toBe(true);
    expect(isQueueable('PUT', '/api/v1/pieces/p1/annotations/pages/3')).toBe(true);
    expect(isQueueable('PUT', '/api/v1/pieces/p1/annotations/layers')).toBe(true);
    expect(isQueueable('POST', '/api/v1/pieces/p1/played')).toBe(true);
    expect(isQueueable('DELETE', '/api/v1/pieces/p1/favourite')).toBe(true);
    expect(isQueueable('PUT', '/api/v1/pieces/p1')).toBe(false); // edits need the version
    expect(isQueueable('PUT', '/api/v1/setlists/s1')).toBe(false);
    expect(isQueueable('DELETE', '/api/v1/pieces/p1')).toBe(false);
  });

  it('keeps the last write per URL', () => {
    let q = enqueue([], { method: 'PUT', url: '/api/v1/pieces/p1/settings', body: { lastPage: 1 } });
    q = enqueue(q, { method: 'PUT', url: '/api/v1/pieces/p2/settings', body: { lastPage: 5 } });
    q = enqueue(q, { method: 'PUT', url: '/api/v1/pieces/p1/settings', body: { lastPage: 2 } });
    expect(q.map((w) => [w.url, (w.body as { lastPage: number }).lastPage])).toEqual([
      ['/api/v1/pieces/p2/settings', 5], ['/api/v1/pieces/p1/settings', 2],
    ]);
    // favourite on, then off: only the last counts
    q = enqueue([{ method: 'PUT', url: '/api/v1/pieces/p1/favourite', body: null }], { method: 'DELETE', url: '/api/v1/pieces/p1/favourite', body: null });
    expect(q).toEqual([{ method: 'DELETE', url: '/api/v1/pieces/p1/favourite', body: null }]);
  });

  it('keeps the chord text only for chord sheets', () => {
    expect(pieceUrls({ id: 'p1', type: PieceType.SHEET })).toEqual(['/api/v1/pieces/p1', '/api/v1/pieces/p1/settings', '/api/v1/pieces/p1/annotations']);
    expect(pieceUrls({ id: 'p2', type: PieceType.CHORD_SHEET })).toContain('/api/v1/pieces/p2/chordsheet');
  });
});
