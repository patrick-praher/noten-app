import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatTooltip } from '@angular/material/tooltip';
import { SetlistPlay } from './setlist-play';

/** In the viewers while playing a setlist: position, previous and next piece. */
@Component({
  selector: 'app-setlist-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconButton, MatIcon, MatTooltip],
  template: `
    @if (play.active()) {
      <button mat-icon-button type="button" (click)="play.go(-1)" [disabled]="!play.previous()"
              [attr.aria-label]="previousLabel()"
              [matTooltip]="play.previous()?.title ?? ''"><mat-icon>skip_previous</mat-icon></button>
      <span class="info">
        <span class="name">{{ play.setlist()!.name }} · {{ play.position() }}</span>
        @if (play.notes(); as notes) { <span class="notes">{{ notes }}</span> }
        @else if (play.next(); as next) { <span class="next" i18n>Weiter: {{ next.title }}</span> }
        @else { <span class="next" i18n>Letztes Stück</span> }
      </span>
      <button mat-icon-button type="button" (click)="play.go(1)" [disabled]="!play.next()"
              [attr.aria-label]="nextLabel()"
              [matTooltip]="play.next()?.title ?? ''"><mat-icon>skip_next</mat-icon></button>
    }
  `,
  styles: `
    :host { display: inline-flex; align-items: center; min-width: 0; }
    :host:empty { display: none; }
    .info { display: flex; flex-direction: column; min-width: 0; line-height: 1.2; }
    .name { font: var(--mat-sys-label-large); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .next, .notes { font: var(--mat-sys-label-small); color: var(--mat-sys-on-surface-variant); white-space: nowrap;
                    overflow: hidden; text-overflow: ellipsis; max-width: 28ch; }
    .notes { color: var(--mat-sys-tertiary); }
  `,
})
export class SetlistBar {
  readonly play = inject(SetlistPlay);
  readonly previousLabel = computed(() => {
    const p = this.play.previous();
    return p ? $localize`Voriges Stück: ${p.title}:title:` : $localize`Voriges Stück`;
  });
  readonly nextLabel = computed(() => {
    const n = this.play.next();
    return n ? $localize`Nächstes Stück: ${n.title}:title:` : $localize`Nächstes Stück`;
  });

}
