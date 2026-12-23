import { Component, computed, inject, input, output, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { BulkUpdate, Facets, Instrument, PiecesService, Problem } from '../api';
import { ChipsField } from '../shared/chips-field';
import { INSTRUMENT_LABELS } from '../shared/labels';

type ListKey = Exclude<keyof BulkUpdate, 'pieceIds' | 'addInstruments' | 'removeInstruments'>;

/** Adds or removes genres, tags, people and instruments on the selected pieces. */
@Component({
  selector: 'app-bulk-edit',
  imports: [MatButtonModule, MatFormFieldModule, MatIconModule, MatSelectModule, MatProgressBarModule, ChipsField],
  template: `
    <section class="panel" role="dialog" aria-modal="true" aria-labelledby="bulk-title">
      <header>
        <h2 id="bulk-title" i18n>{ids().length, plural, =1 {1 Stück bearbeiten} other {{{ ids().length }} Stücke bearbeiten}}</h2>
        <span class="spacer"></span>
        <button mat-button type="button" (click)="closed.emit()" i18n>Abbrechen</button>
        <button mat-flat-button type="button" (click)="apply()" [disabled]="empty() || saving()">
          <mat-icon>done_all</mat-icon> <ng-container i18n>Übernehmen</ng-container>
        </button>
      </header>
      @if (saving()) { <mat-progress-bar mode="indeterminate" /> }
      <p class="hint" i18n>Vorhandene Werte bleiben, nur Hinzugefügtes und Entferntes ändert sich.</p>
      <div class="grid">
        <app-chips-field i18n-label label="Genres hinzufügen" [(values)]="lists.addGenres" [suggestions]="values('genres')" (valuesChange)="touch()" />
        <app-chips-field i18n-label label="Genres entfernen" [(values)]="lists.removeGenres" [suggestions]="values('genres')" (valuesChange)="touch()" />
        <app-chips-field i18n-label label="Tags hinzufügen" [(values)]="lists.addTags" [suggestions]="values('tags')" (valuesChange)="touch()" />
        <app-chips-field i18n-label label="Tags entfernen" [(values)]="lists.removeTags" [suggestions]="values('tags')" (valuesChange)="touch()" />
        <app-chips-field i18n-label label="Künstler hinzufügen" [(values)]="lists.addArtists" [suggestions]="people()" (valuesChange)="touch()" />
        <app-chips-field i18n-label label="Künstler entfernen" [(values)]="lists.removeArtists" [suggestions]="values('artists')" (valuesChange)="touch()" />
        <app-chips-field i18n-label label="Komponisten hinzufügen" [(values)]="lists.addComposers" [suggestions]="people()" (valuesChange)="touch()" />
        <app-chips-field i18n-label label="Komponisten entfernen" [(values)]="lists.removeComposers" [suggestions]="values('composers')" (valuesChange)="touch()" />
        <mat-form-field appearance="outline">
          <mat-label i18n>Instrumente hinzufügen</mat-label>
          <mat-select multiple [value]="addInstruments()" (valueChange)="addInstruments.set($event)">
            @for (i of instruments; track i) { <mat-option [value]="i">{{ instrumentLabels[i] }}</mat-option> }
          </mat-select>
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label i18n>Instrumente entfernen</mat-label>
          <mat-select multiple [value]="removeInstruments()" (valueChange)="removeInstruments.set($event)">
            @for (i of instruments; track i) { <mat-option [value]="i">{{ instrumentLabels[i] }}</mat-option> }
          </mat-select>
        </mat-form-field>
      </div>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
    </section>
  `,
  styles: `
    :host { position: fixed; inset: auto 0 0 0; z-index: 150; }
    .panel { max-height: 85vh; overflow: auto; padding: 8px 16px 16px; background: var(--mat-sys-surface-container-high);
             border-radius: 16px 16px 0 0; box-shadow: var(--mat-sys-level3); }
    header { display: flex; align-items: center; gap: 8px; position: sticky; top: -8px; z-index: 1;
             background: var(--mat-sys-surface-container-high); padding: 4px 0; }
    h2 { margin: 0; font: var(--mat-sys-title-medium); }
    .spacer { flex: 1; }
    .hint { margin: 4px 0 12px; font: var(--mat-sys-body-small); color: var(--mat-sys-on-surface-variant); }
    .grid { display: grid; grid-template-columns: 1fr 1fr; column-gap: 16px; }
    @media (max-width: 700px) { .grid { grid-template-columns: 1fr; } }
    .error { color: var(--mat-sys-error); }
  `,
})
export class BulkEdit {
  private readonly api = inject(PiecesService);

  readonly ids = input.required<string[]>();
  readonly facets = input<Facets | undefined>();
  /** Number of pieces that changed */
  readonly done = output<number>();
  readonly closed = output<void>();

  readonly instrumentLabels = INSTRUMENT_LABELS;
  readonly instruments = Object.keys(INSTRUMENT_LABELS) as Instrument[];

  lists: Record<ListKey, string[]> = {
    addArtists: [], removeArtists: [], addComposers: [], removeComposers: [],
    addGenres: [], removeGenres: [], addTags: [], removeTags: [],
  };
  readonly addInstruments = signal<Instrument[]>([]);
  readonly removeInstruments = signal<Instrument[]>([]);
  private readonly changes = signal(0);
  readonly saving = signal(false);
  readonly error = signal('');

  readonly empty = computed(() => {
    this.changes();
    return Object.values(this.lists).every((l) => l.length === 0)
      && this.addInstruments().length === 0 && this.removeInstruments().length === 0;
  });
  readonly people = computed(() => {
    const f = this.facets();
    return [...new Set([...(f?.artists ?? []), ...(f?.composers ?? [])].map((v) => v.value))].sort();
  });

  values(kind: 'genres' | 'tags' | 'artists' | 'composers'): string[] {
    return (this.facets()?.[kind] ?? []).map((v) => v.value);
  }

  /** The chip lists are plain arrays: tell the signals that something changed */
  touch(): void {
    this.changes.update((n) => n + 1);
  }

  apply(): void {
    const body: BulkUpdate = { pieceIds: this.ids() };
    for (const [key, list] of Object.entries(this.lists) as [ListKey, string[]][]) {
      if (list.length) body[key] = list;
    }
    if (this.addInstruments().length) body.addInstruments = this.addInstruments();
    if (this.removeInstruments().length) body.removeInstruments = this.removeInstruments();
    this.saving.set(true);
    this.error.set('');
    this.api.bulkUpdatePieces({ bulkUpdate: body }).subscribe({
      next: (r) => {
        this.saving.set(false);
        this.done.emit(r.updated);
      },
      error: (e: HttpErrorResponse) => {
        this.saving.set(false);
        this.error.set($localize`Fehler: ${(e.error as Problem | undefined)?.detail ?? e.message}:detail:`);

      },
    });
  }
}
