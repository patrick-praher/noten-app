/**
 * How the user views pieces, stored on the server per user (#16): defaults for all pieces and
 * settings per piece. localStorage keeps a copy, so viewing works offline and opens instantly;
 * settings this device had before they moved to the server are uploaded once.
 */
import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { SettingsService } from '../api/api/settings.service';
import { DisplayMode as ApiDisplayMode } from '../api/model/displayMode';
import { PieceSettings, PieceSettingsAccidentalsEnum } from '../api/model/pieceSettings';
import { Bookmark } from '../api/model/bookmark';
import { LinkPoint } from '../api/model/linkPoint';
import { PageRotation } from '../api/model/pageRotation';
import { UserPreferences, UserPreferencesDiagramsEnum } from '../api/model/userPreferences';
import type { Accidentals } from '../chords/chord';
import type { DisplayMode } from '../viewer/navigation';

export type Diagrams = 'off' | 'guitar' | 'piano';

export interface Prefs {
  displayMode: DisplayMode;
  autoFullscreen: boolean;
  chordFontSize: number;
  chordColumns: 1 | 2;
  diagrams: Diagrams;
  largeDiagrams: boolean;
  /** sheet music light on dark */
  nightMode: boolean;
  /** chord diagrams mirrored (#27) */
  leftHanded: boolean;
  /** the capo suggestion counts F as an easy shape */
  easyF: boolean;
}

export const DEFAULT_PREFS: Prefs = {
  displayMode: 'auto', autoFullscreen: true, chordFontSize: 1.2, chordColumns: 1, diagrams: 'off', largeDiagrams: false,
  nightMode: false, leftHanded: false, easyF: true,
};

/** Margins cut off every page, as parts of the page width/height */
export interface Crop {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface PieceView {
  transpose: number;
  /** null = take the capo from the song ({capo} directive) */
  capo: number | null;
  accidentals: Accidentals;
  /** strumming pattern: null = the song's own, '' = none */
  strum: string | null;
  lastPage: number;
  /** null = the default display mode */
  displayMode: DisplayMode | null;
  /** chord sheet text size in rem, null = the default */
  fontSize: number | null;
  /** auto-scroll: seconds from top to bottom, null = estimated */
  scrollDuration: number | null;
  /** half-page turns (one-page view) */
  halfPage: boolean;
  /** chord sheets: simple chords (#26) */
  simplify: boolean;
  crop: Crop | null;
  bookmarks: Bookmark[];
  /** jump marks (#21) */
  links: LinkPoint[];
  /** turned pages (#75) */
  rotations: PageRotation[];
  /** sheet pages: 1 = as stored */
  brightness: number;
  contrast: number;
}

export const DEFAULT_PIECE_VIEW: PieceView = {
  transpose: 0, capo: null, accidentals: 'auto', strum: null, lastPage: 0, displayMode: null, fontSize: null,
  scrollDuration: null, halfPage: false, simplify: false, crop: null, bookmarks: [], links: [],
  rotations: [], brightness: 1, contrast: 1,
};

// ---- conversion (the API leaves out what is default) ---------------------------------------

export function prefsFromApi(p: UserPreferences): Prefs {
  return {
    displayMode: (p.displayMode as DisplayMode | undefined) ?? DEFAULT_PREFS.displayMode,
    autoFullscreen: p.autoFullscreen ?? DEFAULT_PREFS.autoFullscreen,
    chordFontSize: p.chordFontSize ?? DEFAULT_PREFS.chordFontSize,
    chordColumns: p.chordColumns === 2 ? 2 : 1,
    diagrams: (p.diagrams as Diagrams | undefined) ?? DEFAULT_PREFS.diagrams,
    largeDiagrams: p.largeDiagrams ?? DEFAULT_PREFS.largeDiagrams,
    nightMode: p.nightMode ?? DEFAULT_PREFS.nightMode,
    leftHanded: p.leftHanded ?? DEFAULT_PREFS.leftHanded,
    easyF: p.easyF ?? DEFAULT_PREFS.easyF,
  };
}

export function prefsToApi(p: Prefs): UserPreferences {
  return {
    displayMode: p.displayMode as ApiDisplayMode,
    autoFullscreen: p.autoFullscreen,
    chordFontSize: p.chordFontSize,
    chordColumns: p.chordColumns,
    diagrams: p.diagrams as UserPreferencesDiagramsEnum,
    largeDiagrams: p.largeDiagrams,
    nightMode: p.nightMode,
    leftHanded: p.leftHanded,
    easyF: p.easyF,
  };
}

export function pieceViewFromApi(s: PieceSettings): PieceView {
  return {
    transpose: s.transpose ?? 0,
    capo: s.capo ?? null,
    accidentals: (s.accidentals as Accidentals | undefined) ?? 'auto',
    strum: s.strum ?? null,
    lastPage: s.lastPage ?? 0,
    displayMode: (s.displayMode as DisplayMode | undefined) ?? null,
    fontSize: s.fontSize ?? null,
    scrollDuration: s.scrollDuration ?? null,
    halfPage: s.halfPage ?? false,
    simplify: s.simplify ?? false,
    crop: s.crop ?? null,
    bookmarks: s.bookmarks ?? [],
    links: s.links ?? [],
    rotations: s.rotations ?? [],
    brightness: s.brightness ?? 1,
    contrast: s.contrast ?? 1,
  };
}

export function pieceViewToApi(v: PieceView): PieceSettings {
  return {
    transpose: v.transpose || undefined,
    capo: v.capo ?? undefined,
    accidentals: v.accidentals === 'auto' ? undefined : (v.accidentals as PieceSettingsAccidentalsEnum),
    strum: v.strum ?? undefined,
    lastPage: v.lastPage || undefined,
    displayMode: (v.displayMode as ApiDisplayMode | null) ?? undefined,
    fontSize: v.fontSize ?? undefined,
    scrollDuration: v.scrollDuration ?? undefined,
    halfPage: v.halfPage || undefined,
    simplify: v.simplify || undefined,
    crop: v.crop && (v.crop.top || v.crop.right || v.crop.bottom || v.crop.left) ? v.crop : undefined,
    bookmarks: v.bookmarks.length ? v.bookmarks : undefined,
    links: v.links.length ? v.links : undefined,
    rotations: v.rotations.length ? v.rotations : undefined,
    brightness: v.brightness === 1 ? undefined : v.brightness,
    contrast: v.contrast === 1 ? undefined : v.contrast,
  };
}

export function samePieceView(a: PieceView, b: PieceView): boolean {
  return JSON.stringify(pieceViewToApi(a)) === JSON.stringify(pieceViewToApi(b));
}

// ---- local copy -----------------------------------------------------------------------------

function read<T>(key: string): Partial<T> | null {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as Partial<T>);
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or blocked: the server still has it
  }
}

const PREFS_KEY = 'notenbank.prefs';
const pieceKey = (id: string) => `notenbank.piece.${id}`;

/** Defaults this device used before #16 (viewer mode, chord sheet view) */
export function legacyPrefs(): Partial<Prefs> | null {
  const mode = read<DisplayMode>('notenbank.viewer.mode') as unknown as DisplayMode | null;
  const full = read<boolean>('notenbank.viewer.autoFullscreen') as unknown as boolean | null;
  const view = read<{ fontSize: number; columns: 1 | 2; diagrams: Diagrams; largeDiagrams: boolean }>('notenbank.chords.view');
  if (mode === null && full === null && !view) return null;
  const p: Partial<Prefs> = {};
  if (mode !== null) p.displayMode = mode;
  if (full !== null) p.autoFullscreen = full;
  if (view?.fontSize) p.chordFontSize = view.fontSize;
  if (view?.columns) p.chordColumns = view.columns;
  if (view?.diagrams) p.diagrams = view.diagrams;
  if (view?.largeDiagrams !== undefined) p.largeDiagrams = view.largeDiagrams;
  return p;
}

/** Settings this device had for a piece before #16 (transposition etc. and the last page) */
export function legacyPieceView(id: string): Partial<PieceView> | null {
  const chords = read<PieceView>(`notenbank.chords.piece.${id}`);
  const page = localStorage.getItem(`notenbank.page.${id}`);
  if (!chords && page === null) return null;
  return { ...(chords ?? {}), ...(page !== null ? { lastPage: Number(page) || 0 } : {}) };
}

function dropLegacyPiece(id: string): void {
  localStorage.removeItem(`notenbank.chords.piece.${id}`);
  localStorage.removeItem(`notenbank.page.${id}`);
}

// ---- stores ---------------------------------------------------------------------------------

/** The user's defaults; changes are saved shortly after the last one. */
@Injectable({ providedIn: 'root' })
export class Preferences {
  private readonly api = inject(SettingsService);
  private timer?: ReturnType<typeof setTimeout>;

  readonly value = signal<Prefs>({ ...DEFAULT_PREFS, ...(read<Prefs>(PREFS_KEY) ?? legacyPrefs() ?? {}) });

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      const server = await firstValueFrom(this.api.getPreferences());
      if (server.updatedAt) {
        this.value.set(prefsFromApi(server));
        write(PREFS_KEY, this.value());
      } else if (read<Prefs>(PREFS_KEY) ?? legacyPrefs()) {
        this.save(); // first time with server settings: take over what this device had
      }
    } catch {
      // offline: the local copy is used
    }
  }

  update(patch: Partial<Prefs>): void {
    this.value.update((v) => ({ ...v, ...patch }));
    write(PREFS_KEY, this.value());
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.save(), 400);
  }

  private save(): void {
    this.api.savePreferences({ userPreferences: prefsToApi(this.value()) }).subscribe({ error: () => undefined });
  }
}

/** Settings per piece: loaded when a viewer opens it, saved a second after the last change. */
@Injectable({ providedIn: 'root' })
export class PieceViewStore {
  private readonly api = inject(SettingsService);
  private readonly pending = new Map<string, { view: PieceView; timer: ReturnType<typeof setTimeout> }>();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.flushAll());
    if (typeof document !== 'undefined') {
      // the tablet may be put away without leaving the piece
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') this.flushAll();
      });
    }
  }

  async load(id: string): Promise<PieceView> {
    const local = { ...DEFAULT_PIECE_VIEW, ...(read<PieceView>(pieceKey(id)) ?? legacyPieceView(id) ?? {}) };
    try {
      const server = await firstValueFrom(this.api.getPieceSettings({ pieceId: id }));
      if (server.updatedAt) {
        const view = pieceViewFromApi(server);
        write(pieceKey(id), view);
        return view;
      }
      if (!samePieceView(local, DEFAULT_PIECE_VIEW)) this.save(id, local, 0);
      return local;
    } catch {
      return local;
    }
  }

  /** Keeps the change locally at once and sends it after {@code delay} ms without further changes. */
  save(id: string, view: PieceView, delay = 1000): void {
    write(pieceKey(id), view);
    const old = this.pending.get(id);
    if (old) clearTimeout(old.timer);
    this.pending.set(id, { view, timer: setTimeout(() => this.flush(id), delay) });
  }

  /** Sends a waiting change now (leaving the viewer) */
  flush(id: string): void {
    const p = this.pending.get(id);
    if (!p) return;
    clearTimeout(p.timer);
    this.pending.delete(id);
    this.api.savePieceSettings({ pieceId: id, pieceSettings: pieceViewToApi(p.view) })
      .subscribe({ next: () => dropLegacyPiece(id), error: () => undefined });
  }

  private flushAll(): void {
    for (const id of [...this.pending.keys()]) this.flush(id);
  }
}
