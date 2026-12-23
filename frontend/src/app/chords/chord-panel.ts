import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { pianoVoicing } from './chord-notes';
import { GuitarDiagram } from './guitar-diagram';
import { GuitarDb, guitarVoicings, loadGuitarDb } from './guitar-shapes';
import { PianoDiagram } from './piano-diagram';
import { strumPresets } from './strum';
import { StrumView } from './strum-view';

export type Instrument = 'guitar' | 'piano';

/**
 * Accompaniment bar above the song: strumming pattern and a diagram for every chord used.
 * Guitar shows the shapes (relative to the capo), piano the sounding chords. A tap on a
 * diagram shows the next voicing (guitar) or inversion (piano).
 */
@Component({
  selector: 'app-chord-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButton, MatIcon, MatMenu, MatMenuItem, MatMenuTrigger, GuitarDiagram, PianoDiagram, StrumView],
  template: `
    <div class="strum-box">
      <span class="caption" i18n>Schlagmuster</span>
      <div class="strum-row">
        @if (strum()) { <app-strum-view [text]="strum()" [beats]="beats()" [tempo]="tempo()" /> }
        <button mat-button type="button" [matMenuTriggerFor]="strumMenu">@if (strum()) { <ng-container i18n>Ändern</ng-container> } @else { <ng-container i18n>Wählen</ng-container> }</button>
      </div>
      <mat-menu #strumMenu="matMenu">
        @if (songStrum(); as s) {
          <button mat-menu-item (click)="strumChange.emit(null)">
            @if (strum() === s) { <mat-icon>check</mat-icon> } <ng-container i18n>Laut Lied</ng-container> <code>{{ s }}</code>
          </button>
        }
        @for (p of presets(); track p.pattern) {
          <button mat-menu-item (click)="strumChange.emit(p.pattern)">
            @if (strum() === p.pattern && strum() !== songStrum()) { <mat-icon>check</mat-icon> } {{ p.label }} <code>{{ p.pattern }}</code>
          </button>
        }
        <button mat-menu-item (click)="strumChange.emit('')">
          @if (!strum()) { <mat-icon>check</mat-icon> } <ng-container i18n>Keines</ng-container>
        </button>
      </mat-menu>
    </div>

    <div class="chords">
      @if (capo()) {
        <p class="note" [title]="noteTitle()">
          @if (instrument() === 'guitar') { Capo {{ capo() }} } @else { <ng-container i18n>klingend</ng-container> }
        </p>
      }
      @for (item of items(); track item.name) {
        <button type="button" class="chord" (click)="next(item.name, item.count)" [disabled]="item.count < 2"
                [attr.aria-label]="item.count > 1 ? nextVariant(item.name) : item.name">
          <span class="name">{{ item.name }}</span>
          @if (item.guitar) {
            <app-guitar-diagram [voicing]="item.guitar" [name]="item.name" />
          } @else if (item.piano) {
            <app-piano-diagram [voicing]="item.piano" [name]="item.name" />
          } @else {
            <span class="unknown">{{ loading() ? '…' : '?' }}</span>
          }
          <span class="sub">{{ item.caption }}</span>
        </button>
      } @empty {
        <p class="note" i18n>Keine Akkorde im Lied</p>

      }
    </div>
  `,
  styles: `
    :host { display: flex; gap: 16px; align-items: flex-start; padding: 6px 16px 8px; overflow: hidden;
            border-bottom: 1px solid var(--mat-sys-outline-variant); background: var(--mat-sys-surface-container-low); }
    .strum-box { flex: none; display: flex; flex-direction: column; gap: 2px; }
    .strum-row { display: flex; align-items: center; gap: 4px; }
    .caption, .note { font: var(--mat-sys-label-small); color: var(--mat-sys-on-surface-variant); margin: 0; }
    .note { writing-mode: vertical-rl; transform: rotate(180deg); align-self: center; }
    .chords { flex: 1; min-width: 0; display: flex; gap: 6px; overflow-x: auto; padding-bottom: 2px; }
    .chord { flex: none; display: flex; flex-direction: column; align-items: center; gap: 1px; width: var(--w, 78px);
             padding: 2px 4px; border: 0; border-radius: 8px; background: none; color: inherit; font: inherit; cursor: pointer; }
    .chord:disabled { cursor: default; }
    .chord:not(:disabled):hover { background: var(--mat-sys-surface-container-high); }
    .name { font-weight: 700; color: var(--mat-sys-primary); white-space: nowrap; }
    .sub { font: var(--mat-sys-label-small); color: var(--mat-sys-on-surface-variant); min-height: 1.2em; white-space: nowrap; }
    .unknown { display: grid; place-items: center; width: 100%; aspect-ratio: 1; font-size: 1.4em;
               color: var(--mat-sys-on-surface-variant); border: 1px dashed var(--mat-sys-outline-variant); border-radius: 6px; }
    :host(.piano) .chord { --w: 120px; }
    :host(.large) .chord { --w: 124px; }
    :host(.large.piano) .chord { --w: 170px; }
    code { margin-left: 8px; color: var(--mat-sys-on-surface-variant); }
  `,
  host: { '[class.piano]': "instrument() === 'piano'", '[class.large]': 'large()' },
})
export class ChordPanel {
  readonly instrument = input.required<Instrument>();
  /** chords as played on the guitar (shapes with the capo), each once */
  readonly guitarChords = input.required<string[]>();
  /** chords as they sound, each once */
  readonly pianoChords = input.required<string[]>();
  readonly capo = input(0);
  readonly large = input(false);
  /** pattern shown ('' = none) and the one written in the song */
  readonly strum = input('');
  readonly songStrum = input<string | undefined>(undefined);
  readonly beats = input(4);
  readonly tempo = input<number | undefined>(undefined);
  /** null = the song's pattern, '' = none */
  readonly strumChange = output<string | null>();

  readonly presets = computed(() => strumPresets(this.beats()));
  private readonly db = signal<GuitarDb | undefined>(undefined);
  readonly loading = computed(() => this.instrument() === 'guitar' && !this.db());
  /** voicing / inversion chosen per chord name */
  private readonly chosen = signal<Record<string, number>>({});

  constructor() {
    effect(() => {
      if (this.instrument() === 'guitar' && !this.db()) {
        loadGuitarDb().then((db) => this.db.set(db)).catch(() => undefined);
      }
    });
  }

  readonly items = computed(() => {
    const chosen = this.chosen();
    if (this.instrument() === 'piano') {
      return this.pianoChords().map((name) => {
        const piano = pianoVoicing(name, chosen[name] ?? 0);
        const count = piano?.inversions ?? 0;
        const index = (chosen[name] ?? 0) % Math.max(1, count);
        return {
          name, piano, guitar: undefined, count,
          caption: piano ? piano.names.join(' ') + (index ? ` · ${index}. Umk.` : '') : 'unbekannt',
        };
      });
    }
    const db = this.db();
    return this.guitarChords().map((name) => {
      const found = db ? guitarVoicings(db, name) : null;
      const count = found?.voicings.length ?? 0;
      const index = (chosen[name] ?? 0) % Math.max(1, count);
      const parts = [count > 1 ? `${index + 1}/${count}` : '', found?.bassOnly ? `Bass ${found.bassOnly}` : ''];
      return {
        name, piano: undefined, guitar: found?.voicings[index], count,
        caption: db && !found ? 'unbekannt' : parts.filter(Boolean).join(' · '),
      };
    });
  });

  noteTitle(): string {
    return this.instrument() === 'guitar' ? $localize`Griffe mit Capo ${this.capo()}:capo:` : $localize`Klingende Akkorde, ohne Capo`;
  }

  nextVariant(name: string): string {
    return $localize`${name}:chord:, nächste Variante`;
  }

  next(name: string, count: number): void {

    if (count < 2) return;
    this.chosen.update((c) => ({ ...c, [name]: ((c[name] ?? 0) + 1) % count }));
  }
}
