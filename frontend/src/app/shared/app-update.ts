import { DestroyRef, Injectable, inject } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { filter } from 'rxjs';

const CHECK_EVERY_MS = 30 * 60 * 1000;

/**
 * The service worker serves the app shell from its cache, so a redeployed version only arrives
 * after it was downloaded in the background: offer to reload then, and check again whenever the
 * tablet wakes up.
 */
@Injectable({ providedIn: 'root' })
export class AppUpdate {
  private readonly sw = inject(SwUpdate);
  private readonly snack = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  start(): void {
    if (!this.sw.isEnabled) return;
    this.sw.versionUpdates.pipe(filter((e): e is VersionReadyEvent => e.type === 'VERSION_READY'))
      .subscribe(() => {
        this.snack.open($localize`Neue Version verfügbar`, $localize`Neu laden`, { duration: 0 })
          .onAction().subscribe(() => document.location.reload());
      });
    // the cached app no longer matches the server (e.g. files deleted): only a reload helps
    this.sw.unrecoverable.subscribe(() => document.location.reload());

    const check = () => void this.sw.checkForUpdate().catch(() => undefined);
    const timer = setInterval(check, CHECK_EVERY_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVisible);
    this.destroyRef.onDestroy(() => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    });
  }
}
