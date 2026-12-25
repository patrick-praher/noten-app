import { effect, Injectable, signal } from '@angular/core';
import { DEFAULT_KEYS, KeyBindings } from './navigation';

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
 * Pedal keys of this device, kept in localStorage because they depend on the pedal in use.
 * Everything else about viewing is stored per user on the server (shared/view-settings.ts).
 */
@Injectable({ providedIn: 'root' })
export class ViewerSettings {
  readonly keys = signal<KeyBindings>(load('keys', DEFAULT_KEYS));

  constructor() {
    effect(() => localStorage.setItem(PREFIX + 'keys', JSON.stringify(this.keys())));
  }
}
