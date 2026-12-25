/**
 * Offline mode (#28): pieces and setlists marked "offline verfügbar" are kept in the browser's
 * Cache Storage – their API answers and sheet files. Without network the API interceptor and
 * the page loader answer from there; view settings, favourites and plays changed offline wait
 * in a queue until the network is back.
 */
import { computed, Injectable, signal } from '@angular/core';
import { API_BASE } from '../app.config';
import { Piece, PieceSummary, PieceType, Setlist } from '../api';
import { fileUrl, thumbnailUrl } from './urls';

export const OFFLINE_CACHE = 'notenbank-offline-v1';
const REGISTRY_KEY = 'notenbank.offline';
const QUEUE_KEY = 'notenbank.offline.queue';
const HEADERS = { 'X-Requested-With': 'JavaScript' };

export interface OfflinePiece {
  summary: PieceSummary;
  /** marked itself (not only as part of a setlist) */
  direct: boolean;
  /** setlists it is kept for */
  setlists: string[];
}

export interface OfflineRegistry {
  pieces: Record<string, OfflinePiece>;
  setlists: Record<string, { name: string; pieceIds: string[] }>;
}

export interface QueuedWrite {
  method: string;
  url: string;
  body: unknown;
}

/** No network, or the backend behind the proxy is down: answered from the offline copy. */
export function unreachable(e: unknown): boolean {
  const status = (e as { status?: unknown } | null)?.status;
  return status === 0 || status === 502 || status === 503 || status === 504;
}

// ---- cache helpers (also used by the interceptor and the page loader) -------------------

export function cacheAvailable(): boolean {
  return typeof caches !== 'undefined';
}

function absolute(url: string): string {
  return new URL(url, location.origin).href;
}

/** The kept answer for an API URL, or undefined. */
export async function cachedResponse(url: string): Promise<Response | undefined> {
  if (!cacheAvailable()) return undefined;
  const cache = await caches.open(OFFLINE_CACHE);
  return cache.match(absolute(url));
}

/** Keeps a fresher answer for a URL that is kept offline already. */
export async function refreshCached(url: string, body: unknown): Promise<void> {
  if (!cacheAvailable()) return;
  const cache = await caches.open(OFFLINE_CACHE);
  const key = absolute(url);
  if (await cache.match(key)) await cache.put(key, jsonResponse(body));
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
}

/** Bytes of a file: from the network, without network from the offline copy. */
export async function loadBytes(url: string): Promise<ArrayBuffer> {
  try {
    const res = await fetch(url, { credentials: 'same-origin', headers: HEADERS });
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    return await res.arrayBuffer();
  } catch (e) {
    const kept = await cachedResponse(url);
    if (kept) return kept.arrayBuffer();
    throw e;
  }
}

/** An object URL for an offline copy of an image, or undefined. */
export async function offlineObjectUrl(url: string): Promise<string | undefined> {
  const kept = await cachedResponse(url);
  return kept ? URL.createObjectURL(await kept.blob()) : undefined;
}

// ---- queued writes ---------------------------------------------------------------------

/** Writes that may wait: the last one per URL wins, like on the server. */
export function isQueueable(method: string, url: string): boolean {
  const path = url.split('?')[0];
  return (method === 'PUT' && (/\/pieces\/[^/]+\/(settings|annotations\/layers|annotations\/pages\/\d+)$/.test(path)
      || path.endsWith('/me/preferences')))
    || (method === 'POST' && /\/pieces\/[^/]+\/played$/.test(path))
    || ((method === 'PUT' || method === 'DELETE') && /\/pieces\/[^/]+\/favourite$/.test(path));
}

export function readQueue(): QueuedWrite[] {
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) ?? '[]') as QueuedWrite[];
  } catch {
    return [];
  }
}

function writeQueue(queue: QueuedWrite[]): void {
  localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
}

/** Adds a write; an earlier one to the same URL is replaced (favourite on/off: the last counts). */
export function enqueue(queue: QueuedWrite[], write: QueuedWrite): QueuedWrite[] {
  const path = (u: string) => u.split('?')[0];
  const same = (q: QueuedWrite) => path(q.url) === path(write.url) && (q.method === write.method || /\/favourite$/.test(path(q.url)));
  return [...queue.filter((q) => !same(q)), write];
}

export function queueWrite(write: QueuedWrite): void {
  writeQueue(enqueue(readQueue(), write));
}

// ---- the store ---------------------------------------------------------------------------

/** URLs kept for a piece (the files come extra) */
export function pieceUrls(piece: Pick<Piece, 'id' | 'type'>): string[] {
  const base = `${API_BASE}/pieces/${piece.id}`;
  const urls = [base, `${base}/settings`, `${base}/annotations`];
  if (piece.type === PieceType.CHORD_SHEET) urls.push(`${base}/chordsheet`);
  return urls;
}

/** answers every offline start needs (a function: API_BASE comes from a module that imports this one) */
const commonUrls = () => [`${API_BASE}/me`, `${API_BASE}/me/preferences`, `${API_BASE}/setlists`];

@Injectable({ providedIn: 'root' })
export class OfflineStore {
  readonly registry = signal<OfflineRegistry>(readRegistry());
  /** downloading: done and total files/answers, or null */
  readonly progress = signal<{ done: number; total: number } | null>(null);
  readonly online = signal(typeof navigator === 'undefined' || navigator.onLine);
  readonly pieces = computed(() => Object.values(this.registry().pieces).map((p) => p.summary)
    .sort((a, b) => a.title.localeCompare(b.title)));
  readonly pending = signal(readQueue().length);

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        this.online.set(true);
        void this.sync();
      });
      window.addEventListener('offline', () => this.online.set(false));
      // thumbnails and images of pieces kept offline: the copy when the network fails
      document.addEventListener('error', (e) => {
        const img = e.target;
        if (!(img instanceof HTMLImageElement) || !img.src.startsWith(location.origin + API_BASE + '/')) return;
        void offlineObjectUrl(img.src).then((kept) => {
          if (kept) img.src = kept;
        });
      }, true);
    }
    if (this.online()) void this.sync();
  }

  readonly available = cacheAvailable;

  isPiecePinned(id: string): boolean {
    return !!this.registry().pieces[id];
  }

  isPieceDirect(id: string): boolean {
    return !!this.registry().pieces[id]?.direct;
  }

  isSetlistPinned(id: string): boolean {
    return !!this.registry().setlists[id];
  }

  async pinPiece(piece: Piece): Promise<void> {
    await this.keepPiece(piece, { direct: true });
    await this.persist();
  }

  async unpinPiece(id: string): Promise<void> {
    const entry = this.registry().pieces[id];
    if (!entry) return;
    if (entry.setlists.length) {
      this.save((r) => ({ ...r, pieces: { ...r.pieces, [id]: { ...entry, direct: false } } }));
      return;
    }
    await this.dropPiece(id);
  }

  async pinSetlist(setlist: Setlist): Promise<void> {
    const ids = [...new Set(setlist.entries.map((e) => e.piece.id))];
    this.progress.set({ done: 0, total: ids.length });
    try {
      await this.put(`${API_BASE}/setlists/${setlist.id}`, setlist);
      await this.fetchInto(commonUrls());
      for (const [i, id] of ids.entries()) {
        const piece = await this.fetchJson<Piece>(`${API_BASE}/pieces/${id}`);
        await this.keepPiece(piece, { setlist: setlist.id }, false);
        this.progress.set({ done: i + 1, total: ids.length });
      }
      this.save((r) => ({ ...r, setlists: { ...r.setlists, [setlist.id]: { name: setlist.name, pieceIds: ids } } }));
      await this.persist();
    } finally {
      this.progress.set(null);
    }
  }

  async unpinSetlist(id: string): Promise<void> {
    const entry = this.registry().setlists[id];
    if (!entry) return;
    this.save((r) => {
      const setlists = { ...r.setlists };
      delete setlists[id];
      return { ...r, setlists };
    });
    await this.deleteUrls([`${API_BASE}/setlists/${id}`]);
    for (const pid of entry.pieceIds) {
      const p = this.registry().pieces[pid];
      if (!p) continue;
      const setlists = p.setlists.filter((s) => s !== id);
      if (!setlists.length && !p.direct) await this.dropPiece(pid);
      else this.save((r) => ({ ...r, pieces: { ...r.pieces, [pid]: { ...p, setlists } } }));
    }
  }

  /** Sends queued writes and refreshes what is kept (new versions, changed setlists). */
  async sync(): Promise<void> {
    await this.flushQueue();
    const reg = this.registry();
    try {
      for (const [id, s] of Object.entries(reg.setlists)) {
        const setlist = await this.fetchJson<Setlist>(`${API_BASE}/setlists/${id}`).catch(() => undefined);
        if (setlist && setlist.entries.map((e) => e.piece.id).join() !== s.pieceIds.join()) {
          await this.pinSetlist(setlist); // pieces were added or removed
        } else if (setlist) {
          await this.put(`${API_BASE}/setlists/${id}`, setlist);
        }
      }
      for (const id of Object.keys(reg.pieces)) {
        const piece = await this.fetchJson<Piece>(`${API_BASE}/pieces/${id}`).catch(() => undefined);
        if (piece) await this.keepPiece(piece, {}, false);
      }
      if (Object.keys(reg.pieces).length) await this.fetchInto(commonUrls());
    } catch {
      // offline again or the server is not reachable: next time
    }
  }

  async flushQueue(): Promise<void> {
    let queue = readQueue();
    for (const w of [...queue]) {
      try {
        const res = await fetch(w.url, {
          method: w.method, credentials: 'same-origin',
          headers: { ...HEADERS, ...(w.body === null || w.body === undefined ? {} : { 'content-type': 'application/json' }) },
          body: w.body === null || w.body === undefined ? undefined : JSON.stringify(w.body),
        });
        // sent – or refused for good (piece deleted meanwhile): either way it leaves the queue
        if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 499 && res.status !== 401)) {
          queue = queue.filter((q) => q !== w);
          writeQueue(queue);
        } else {
          break;
        }
      } catch {
        break; // still offline
      }
    }
    this.pending.set(readQueue().length);
  }

  /** after the interceptor queued a write */
  queued(): void {
    this.pending.set(readQueue().length);
  }

  // ---- internals ---------------------------------------------------------------------

  private async keepPiece(piece: Piece, by: { direct?: boolean; setlist?: string }, progress = true): Promise<void> {
    const files = piece.files.map((f) => fileUrl(piece.id, f.id));
    const thumbs = piece.files.slice(0, 1).map((f) => thumbnailUrl(piece.id, f.id));
    const json = [...pieceUrls(piece), ...commonUrls()];
    if (progress) this.progress.set({ done: 0, total: json.length + files.length });
    try {
      await this.put(`${API_BASE}/pieces/${piece.id}`, piece);
      await this.fetchInto(json.slice(1), progress);
      // sheet files only once: they do not change (a new file gets a new id)
      await this.fetchInto([...files, ...thumbs], progress, true);
      const summary: PieceSummary = {
        id: piece.id, type: piece.type, title: piece.title, subtitle: piece.subtitle, artists: piece.artists,
        composers: piece.composers, year: piece.year, genres: piece.genres, instruments: piece.instruments, key: piece.key,
        firstFileId: piece.files[0]?.id, favourite: piece.favourite ?? false, lastPlayedAt: piece.lastPlayedAt,
      };
      this.save((r) => {
        const old = r.pieces[piece.id];
        const setlists = [...new Set([...(old?.setlists ?? []), ...(by.setlist ? [by.setlist] : [])])];
        const entry: OfflinePiece = { summary, direct: by.direct ?? old?.direct ?? false, setlists };
        return { ...r, pieces: { ...r.pieces, [piece.id]: entry } };
      });
    } finally {
      if (progress) this.progress.set(null);
    }
  }

  private async dropPiece(id: string): Promise<void> {
    const entry = this.registry().pieces[id];
    this.save((r) => {
      const pieces = { ...r.pieces };
      delete pieces[id];
      return { ...r, pieces };
    });
    if (!cacheAvailable() || !entry) return;
    const cache = await caches.open(OFFLINE_CACHE);
    const prefix = absolute(`${API_BASE}/pieces/${id}`);
    for (const req of await cache.keys()) {
      if (req.url === prefix || req.url.startsWith(prefix + '/')) await cache.delete(req);
    }
  }

  private async fetchInto(urls: string[], progress = false, onlyMissing = false): Promise<void> {
    if (!cacheAvailable()) throw new Error('Cache Storage is not available');
    const cache = await caches.open(OFFLINE_CACHE);
    for (const url of urls) {
      const key = absolute(url);
      if (!(onlyMissing && (await cache.match(key)))) {
        const res = await fetch(url, { credentials: 'same-origin', headers: HEADERS });
        if (res.ok) await cache.put(key, res);
        else if (res.status !== 404) throw new Error(`${res.status} ${url}`);
      }
      if (progress) this.progress.update((p) => (p ? { ...p, done: p.done + 1 } : p));
    }
  }

  private async fetchJson<T>(url: string): Promise<T> {
    const res = await fetch(url, { credentials: 'same-origin', headers: HEADERS });
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    return (await res.json()) as T;
  }

  private async put(url: string, body: unknown): Promise<void> {
    if (!cacheAvailable()) throw new Error('Cache Storage is not available');
    const cache = await caches.open(OFFLINE_CACHE);
    await cache.put(absolute(url), jsonResponse(body));
  }

  private async deleteUrls(urls: string[]): Promise<void> {
    if (!cacheAvailable()) return;
    const cache = await caches.open(OFFLINE_CACHE);
    for (const url of urls) await cache.delete(absolute(url));
  }

  /** asks the browser not to clear the offline copies when storage runs low */
  private async persist(): Promise<void> {
    try {
      await navigator.storage?.persist?.();
    } catch {
      // not supported
    }
  }

  private save(change: (r: OfflineRegistry) => OfflineRegistry): void {
    this.registry.update(change);
    localStorage.setItem(REGISTRY_KEY, JSON.stringify(this.registry()));
  }
}

function readRegistry(): OfflineRegistry {
  try {
    const r = JSON.parse(localStorage.getItem(REGISTRY_KEY) ?? 'null') as OfflineRegistry | null;
    return r && r.pieces && r.setlists ? r : { pieces: {}, setlists: {} };
  } catch {
    return { pieces: {}, setlists: {} };
  }
}
