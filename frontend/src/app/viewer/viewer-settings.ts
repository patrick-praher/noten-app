import { effect, Injectable, signal } from '@angular/core';
import { DEFAULT_KEYS, DisplayMode, KeyBindings } from './navigation';

const PREFIX = 'notenbank.viewer.';

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

/**
 * Viewer preferences of this device (display mode, pedal keys…), kept in localStorage because
 * they depend on the device and the pedal in use. Per-piece settings on the server follow in #16.
 */
@Injectable({ providedIn: 'root' })
export class ViewerSettings {
  readonly mode = signal<DisplayMode>(load('mode', 'auto'));
  readonly keys = signal<KeyBindings>(load('keys', DEFAULT_KEYS));
  readonly autoFullscreen = signal<boolean>(load('autoFullscreen', true));

  constructor() {
    effect(() => localStorage.setItem(PREFIX + 'mode', JSON.stringify(this.mode())));
    effect(() => localStorage.setItem(PREFIX + 'keys', JSON.stringify(this.keys())));
    effect(() => localStorage.setItem(PREFIX + 'autoFullscreen', JSON.stringify(this.autoFullscreen())));
  }

  lastPage(pieceId: string): number {
    return Number(localStorage.getItem(`notenbank.page.${pieceId}`) ?? 0) || 0;
  }

  saveLastPage(pieceId: string, page: number): void {
    localStorage.setItem(`notenbank.page.${pieceId}`, String(page));
  }
}
