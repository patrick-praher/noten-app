import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { firstValueFrom } from 'rxjs';
import { NameDialog, NameDialogData } from '../shared/name-dialog';
import { AnnotationStore } from './annotation-store';
import { COLORS, HIGHLIGHT_COLORS, STAMPS, Tool } from './annotations';

/** Tools for drawing on the sheets (#19): shown at the bottom while drawing. */
@Component({
  selector: 'app-ink-toolbar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatIconModule, MatMenuModule, MatTooltipModule],
  template: `
    <div class="bar" role="toolbar" i18n-aria-label aria-label="Zeichenwerkzeuge">
      @for (t of tools; track t.id) {
        <button mat-icon-button [class.on]="store.tool() === t.id" [attr.aria-pressed]="store.tool() === t.id"
                [attr.aria-label]="t.label" [matTooltip]="t.label" (click)="store.tool.set(t.id)"><mat-icon>{{ t.icon }}</mat-icon></button>
      }
      <button mat-button class="stamp" [class.on]="store.tool() === 'stamp'" [matMenuTriggerFor]="stamps"
              [attr.aria-label]="stampLabel()">{{ store.stamp() }}</button>
      <mat-menu #stamps="matMenu" class="stamp-menu">
        <div class="stamp-grid">
          @for (s of stampList; track s) {
            <button mat-button (click)="pickStamp(s)">{{ s }}</button>
          }
        </div>
      </mat-menu>
      <span class="sep"></span>
      @for (c of colors(); track c) {
        <button type="button" class="swatch" [class.on]="currentColor() === c" [attr.aria-pressed]="currentColor() === c"
                [style.--swatch]="c" [attr.aria-label]="colorLabel(c)" (click)="setColor(c)"><span></span></button>
      }
      <span class="sep"></span>
      <button mat-icon-button [disabled]="!store.canUndo()" (click)="store.undo()" i18n-aria-label aria-label="Rückgängig"><mat-icon>undo</mat-icon></button>
      <button mat-icon-button [disabled]="!store.canRedo()" (click)="store.redo()" i18n-aria-label aria-label="Wiederholen"><mat-icon>redo</mat-icon></button>
      <button mat-icon-button [matMenuTriggerFor]="layers" i18n-aria-label aria-label="Ebenen"><mat-icon>layers</mat-icon></button>
      <mat-menu #layers="matMenu">
        @for (l of store.currentLayers(); track l.id) {
          <div class="layer">
            <button mat-icon-button (click)="$event.stopPropagation(); store.setVisible(l.id, !l.visible)"
                    [attr.aria-label]="visibilityLabel(l.name, l.visible)"><mat-icon>{{ l.visible ? 'visibility' : 'visibility_off' }}</mat-icon></button>
            <button mat-menu-item role="menuitemradio" [attr.aria-checked]="store.activeLayer() === l.id" (click)="store.activeLayer.set(l.id)">
              <mat-icon>{{ store.activeLayer() === l.id ? 'radio_button_checked' : 'radio_button_unchecked' }}</mat-icon> {{ l.name }}
            </button>
          </div>
        }
        <button mat-menu-item (click)="addLayer()"><mat-icon>add</mat-icon> <ng-container i18n>Ebene hinzufügen</ng-container></button>
        <button mat-menu-item (click)="renameLayer()"><mat-icon>edit</mat-icon> <ng-container i18n>Ebene umbenennen</ng-container></button>
        @if (store.currentLayers().length > 1) {
          <button mat-menu-item (click)="store.removeLayer(store.activeLayer())"><mat-icon>delete</mat-icon> <ng-container i18n>Ebene mit Zeichnungen löschen</ng-container></button>
        }
      </mat-menu>
      <button mat-flat-button (click)="done.emit()"><mat-icon>check</mat-icon> <ng-container i18n>Fertig</ng-container></button>
    </div>
  `,
  styles: `
    :host { position: absolute; bottom: 16px; left: 50%; transform: translateX(-50%); z-index: 3; max-width: calc(100% - 16px); }
    .bar { display: flex; align-items: center; gap: 2px; padding: 4px 8px; border-radius: 28px; overflow-x: auto;
      background: var(--mat-sys-surface-container-high); box-shadow: var(--mat-sys-level3); }
    .on { background: var(--mat-sys-secondary-container); color: var(--mat-sys-on-secondary-container); }
    .stamp { min-width: 48px; height: 48px; font-family: 'Times New Roman', serif; font-style: italic; font-weight: 700; font-size: 18px; }
    .sep { width: 1px; height: 28px; margin: 0 4px; background: var(--mat-sys-outline-variant); flex: none; }
    .swatch { flex: none; width: 48px; height: 48px; border: none; border-radius: 50%; padding: 0; background: transparent; cursor: pointer;
      display: grid; place-items: center; }
    .swatch span { width: 24px; height: 24px; border-radius: 50%; background: var(--swatch); box-shadow: 0 0 0 1px rgba(0, 0, 0, .25); }
    .swatch.on span { box-shadow: 0 0 0 3px var(--mat-sys-surface-container-high), 0 0 0 5px var(--mat-sys-primary); }
    .layer { display: flex; align-items: center; }
    .stamp-grid { display: grid; grid-template-columns: repeat(5, 48px); padding: 4px 8px; }
    .stamp-grid button { min-width: 48px; height: 48px; padding: 0; font-family: 'Times New Roman', serif; font-style: italic; font-weight: 700; font-size: 18px; }
  `,
})
export class InkToolbar {
  readonly store = inject(AnnotationStore);
  private readonly dialog = inject(MatDialog);
  readonly done = output<void>();

  readonly tools: { id: Tool; icon: string; label: string }[] = [
    { id: 'pen', icon: 'edit', label: $localize`Stift` },
    { id: 'highlighter', icon: 'ink_highlighter', label: $localize`Textmarker` },
    { id: 'eraser', icon: 'ink_eraser', label: $localize`Radierer` },
    { id: 'text', icon: 'title', label: $localize`Text` },
  ];
  readonly stampList = STAMPS;
  readonly colors = computed(() => (this.store.tool() === 'highlighter' ? HIGHLIGHT_COLORS : COLORS));
  readonly currentColor = computed(() => (this.store.tool() === 'highlighter' ? this.store.highlight() : this.store.color()));
  readonly stampLabel = computed(() => $localize`Stempel: ${this.store.stamp()}:stamp:`);

  private readonly colorNames: Record<string, string> = {
    '#1a1a1a': $localize`Schwarz`, '#d32f2f': $localize`Rot`, '#1565c0': $localize`Blau`, '#2e7d32': $localize`Grün`,
    '#ffeb3b': $localize`Gelb`, '#80deea': $localize`Türkis`, '#f48fb1': $localize`Rosa`, '#a5d6a7': $localize`Hellgrün`,
  };

  colorLabel(c: string): string {
    return $localize`Farbe ${this.colorNames[c] ?? c}:color:`;
  }

  visibilityLabel(name: string, visible: boolean): string {
    return visible ? $localize`${name}:name: ausblenden` : $localize`${name}:name: einblenden`;
  }

  setColor(c: string): void {
    if (this.store.tool() === 'highlighter') this.store.highlight.set(c);
    else this.store.color.set(c);
    if (this.store.tool() === 'eraser') this.store.tool.set('pen');
  }

  pickStamp(s: string): void {
    this.store.stamp.set(s);
    this.store.tool.set('stamp');
  }

  async addLayer(): Promise<void> {
    const name = await this.ask({ title: $localize`Neue Ebene`, action: $localize`Anlegen`, placeholder: $localize`z. B. Dirigent, Probe 12.3.` });
    if (name) this.store.addLayer(name.slice(0, 60));
  }

  async renameLayer(): Promise<void> {
    const layer = this.store.currentLayers().find((l) => l.id === this.store.activeLayer());
    if (!layer) return;
    const name = await this.ask({ title: $localize`Ebene umbenennen`, action: $localize`Speichern`, name: layer.name });
    if (name) this.store.renameLayer(layer.id, name.slice(0, 60));
  }

  private ask(data: NameDialogData): Promise<string | undefined> {
    return firstValueFrom(this.dialog.open<NameDialog, NameDialogData, string>(NameDialog, { data }).afterClosed()).then((s) => s?.trim() || undefined);
  }
}
