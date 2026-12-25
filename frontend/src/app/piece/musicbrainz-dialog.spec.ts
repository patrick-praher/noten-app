import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { matchDetails, minutes, MusicBrainzDialog } from './musicbrainz-dialog';

describe('MusicBrainz dialog', () => {
  it('formats a match', () => {
    expect(minutes(201)).toBe('3:21');
    expect(minutes(undefined)).toBe('');
    expect(matchDetails({ recordingId: 'x', title: 'T', artists: ['A', 'B'], score: 90, year: 1987, lengthSeconds: 65 }))
      .toBe('A, B · 1987 · 1:05');
  });

  it('searches on open and closes with the suggestions of the picked match', async () => {
    const close = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: MAT_DIALOG_DATA, useValue: { pieceId: 'p1', title: 'Abendlicht', artist: 'Greta Hoffmann' } },
        { provide: MatDialogRef, useValue: { close } },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(MusicBrainzDialog);
    const dialog = fixture.componentInstance;

    const search = http.expectOne((r) => r.url.endsWith('/pieces/p1/musicbrainz'));
    // encoded once on the wire
    expect(search.request.urlWithParams).toContain('title=Abendlicht&artist=Greta%20Hoffmann');
    search.flush([{ recordingId: 'r1', title: 'Abendlicht', artists: ['Greta Hoffmann'], score: 100 }]);
    await fixture.whenStable();
    expect(dialog.matches()?.length).toBe(1);

    const picked = dialog.use(dialog.matches()![0]);
    http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/pieces/p1/musicbrainz/r1')).flush([]);
    await picked;
    expect(close).toHaveBeenCalledWith([]);
  });

  it('says when MusicBrainz is not reachable', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: MAT_DIALOG_DATA, useValue: { pieceId: 'p1', title: 'X' } },
        { provide: MatDialogRef, useValue: { close: vi.fn() } },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(MusicBrainzDialog);
    http.expectOne(() => true).flush({ title: 'Bad Gateway' }, { status: 502, statusText: 'Bad Gateway' });
    await fixture.whenStable();
    expect(fixture.componentInstance.error()).toContain('MusicBrainz');
  });
});
