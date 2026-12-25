import { HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, of, switchMap, tap, throwError } from 'rxjs';
import { API_BASE } from '../app.config';
import { cachedResponse, isQueueable, OfflineStore, queueWrite, refreshCached, unreachable } from './offline';

/**
 * Offline mode (#28): API reads that fail without network are answered from the offline copy
 * (pieces and setlists marked "offline verfügbar"); answers that arrive refresh that copy.
 * Writes that may wait (view settings, favourites, plays) are queued and confirmed.
 */
export const offlineInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(API_BASE)) return next(req);
  const url = req.urlWithParams;
  if (req.method === 'GET') {
    return next(req).pipe(
      tap((event) => {
        if (event instanceof HttpResponse && event.status === 200 && req.responseType === 'json') {
          void refreshCached(url, event.body);
        }
      }),
      catchError((e: unknown) => {
        if (!unreachable(e)) return throwError(() => e);
        return from(cachedResponse(url)).pipe(switchMap((kept) => {
          if (!kept) return throwError(() => e);
          return from(req.responseType === 'json' ? kept.json() : kept.text())
            .pipe(switchMap((body) => of(new HttpResponse({ status: 200, body, url }))));
        }));
      }),
    );
  }
  if (isQueueable(req.method, url)) {
    const store = inject(OfflineStore);
    return next(req).pipe(catchError((e: unknown) => {
      if (!unreachable(e)) return throwError(() => e);
      queueWrite({ method: req.method, url, body: req.body ?? null });
      store.queued();
      return of(new HttpResponse({ status: req.method === 'PUT' && req.body ? 200 : 204, body: req.body ?? null, url }));
    }));
  }
  return next(req);
};
