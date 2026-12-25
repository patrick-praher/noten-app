import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { Bookmark, LinkPoint } from '../api';
import { sortBookmarks } from './marks';

/** Lists bookmarks and jump marks of the piece; adding and removing them (#21). */
@Component({
  selector: 'app-marks-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatButtonToggleModule, MatIconModule],
  template: `
    <header>
      <h2 i18n>Lesezeichen &amp; Sprünge</h2>
      <button mat-icon-button (click)="closed.emit()" i18n-aria-label aria-label="Schließen"><mat-icon>close</mat-icon></button>
    </header>

    <h3 i18n>Lesezeichen</h3>
    @if (sorted().length) {
      <ul>
        @for (b of sorted(); track $index) {
          <li>
            <button mat-button class="go" (click)="go.emit(b.page)">
              <mat-icon>bookmark</mat-icon> {{ b.name }} <span class="page" i18n>S. {{ b.page + 1 }}</span>
            </button>
            <button mat-icon-button (click)="removeBookmark.emit(b)" [attr.aria-label]="removeLabel(b.name)"><mat-icon>delete</mat-icon></button>
          </li>
        }
      </ul>
    } @else {
      <p class="hint" i18n>Noch keine Lesezeichen.</p>
    }
    <button mat-stroked-button (click)="addBookmark.emit()"><mat-icon>bookmark_add</mat-icon> {{ addLabel() }}</button>

    <h3 i18n>Sprungmarken</h3>
    @if (links().length) {
      <ul>
        @for (l of links(); track $index; let i = $index) {
          <li>
            <button mat-button class="go" (click)="go.emit(l.page)">
              <mat-icon>turn_slight_left</mat-icon> {{ l.label || jump }}
              <span class="page" i18n>S. {{ l.page + 1 }} → S. {{ l.targetPage + 1 }}</span>
            </button>
            <mat-button-toggle-group [value]="l.pass ?? 1" (change)="setPass.emit({ index: i, pass: $event.value })"
                                     hideSingleSelectionIndicator [attr.aria-label]="passLabel(l)">
              <mat-button-toggle [value]="1" i18n-title title="Pedal springt beim ersten Mal">1.</mat-button-toggle>
              <mat-button-toggle [value]="2" i18n-title title="Pedal springt beim zweiten Mal">2.</mat-button-toggle>
            </mat-button-toggle-group>
            <button mat-icon-button (click)="removeLink.emit(i)" [attr.aria-label]="removeLabel(l.label || jump)"><mat-icon>delete</mat-icon></button>
          </li>
        }
      </ul>
    } @else {
      <p class="hint" i18n>Für Wiederholungen, D.C./D.S. und Coda: Tippe die Marke an (oder drücke das Pedal), dann springt die Ansicht zum Ziel.</p>
    }
    <button mat-stroked-button (click)="addLink.emit()"><mat-icon>add_link</mat-icon> <ng-container i18n>Sprungmarke setzen</ng-container></button>
    @if (links().length) {
      <p class="hint" i18n>Das Pedal folgt einer Marke beim 1. oder 2. Mal, wenn die Seite vorwärts verlassen wird – bei D.S. al Coda: D.S. beim 1., „To Coda“ beim 2. Mal.</p>
    }
  `,
  styles: `
    :host { display: block; position: absolute; top: 72px; right: 12px; z-index: 2; width: min(440px, calc(100% - 24px));
      max-height: calc(100% - 96px); overflow: auto; padding: 8px 16px 16px; border-radius: 16px;
      background: var(--mat-sys-surface); color: var(--mat-sys-on-surface); box-shadow: var(--mat-sys-level3); user-select: none; }
    @media (max-width: 600px) { :host { top: 112px; max-height: calc(100% - 136px); } } /* below the two-row bar */
    header { display: flex; align-items: center; justify-content: space-between; }
    h2 { margin: 0; font-size: 1.2rem; }
    h3 { margin: 16px 0 4px; font: var(--mat-sys-title-small); }
    ul { list-style: none; margin: 0 0 8px; padding: 0; }
    li { display: flex; align-items: center; gap: 4px; }
    .go { flex: 1; justify-content: flex-start; min-height: 48px; }
    .page { margin-left: 8px; color: var(--mat-sys-on-surface-variant); font-weight: 400; }
    .hint { color: var(--mat-sys-on-surface-variant); font-size: .9rem; }
  `,
})
export class MarksPanel {
  readonly bookmarks = input.required<Bookmark[]>();
  readonly links = input.required<LinkPoint[]>();
  /** first page shown now (0-based) */
  readonly page = input.required<number>();

  readonly closed = output<void>();
  readonly go = output<number>();
  readonly addBookmark = output<void>();
  readonly removeBookmark = output<Bookmark>();
  readonly addLink = output<void>();
  readonly removeLink = output<number>();
  readonly setPass = output<{ index: number; pass: number }>();

  readonly sorted = computed(() => sortBookmarks(this.bookmarks()));
  readonly addLabel = computed(() => $localize`Lesezeichen auf Seite ${this.page() + 1}:page:`);
  readonly jump = $localize`Sprung`;
  readonly removeLabel = (name: string) => $localize`${name}:name: löschen`;
  readonly passLabel = (l: LinkPoint) => $localize`Pedal springt bei ${l.label || this.jump}:name:`;
}
