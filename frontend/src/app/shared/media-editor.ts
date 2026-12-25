import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { MediaService, PieceMedia } from '../api';
import { looksLikeYouTube } from './media';

/**
 * Recordings and YouTube videos of a piece (#31), on the edit page: list, upload, add a link,
 * remove. Lives inside the piece form, so it uses no ngModel and stops Enter from submitting.
 */
@Component({
  selector: 'app-media-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, MatProgressBarModule],
  template: `
    <h2 i18n>Aufnahmen & Videos</h2>
    @if (busy()) { <mat-progress-bar mode="indeterminate" /> }
    <ul>
      @for (m of media(); track m.id) {
        <li>
          <mat-icon>{{ m.kind === 'YOUTUBE' ? 'smart_display' : 'audio_file' }}</mat-icon>
          <span class="title">{{ m.title }}</span>
          <button mat-icon-button type="button" (click)="remove(m)" [attr.aria-label]="removeLabel(m)"><mat-icon>delete</mat-icon></button>
        </li>
      } @empty {
        <li class="hint" i18n>Zum Mitspielen im Viewer: Audiodatei hochladen oder YouTube-Link einfügen.</li>
      }
    </ul>
    <input #audio type="file" accept="audio/mpeg,audio/mp4,audio/x-m4a,audio/aac,audio/ogg,audio/wav,.mp3,.m4a,.ogg,.wav" hidden
           (change)="upload(audio)" />
    <button mat-stroked-button type="button" (click)="audio.click()" [disabled]="busy()">
      <mat-icon>upload</mat-icon> <ng-container i18n>Audiodatei hochladen</ng-container>
    </button>
    <mat-form-field appearance="outline" subscriptSizing="dynamic" class="link">
      <mat-label i18n>YouTube-Link</mat-label>
      <input matInput type="url" inputmode="url" [value]="link()" (input)="link.set(linkInput.value)" #linkInput
             (keydown.enter)="$event.preventDefault(); addLink()" />
      <button matSuffix mat-icon-button type="button" (click)="addLink()" [disabled]="busy() || !link().trim()"
              i18n-aria-label aria-label="Video hinzufügen"><mat-icon>add_link</mat-icon></button>
      @if (linkError()) { <mat-hint class="error">{{ linkError() }}</mat-hint> }
    </mat-form-field>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 8px; margin-top: 16px; }
    h2 { margin: 0; font-size: 1rem; }
    ul { list-style: none; margin: 0; padding: 0; }
    li { display: flex; align-items: center; gap: 8px; min-height: 48px; }
    li mat-icon { color: var(--mat-sys-on-surface-variant); flex: none; }
    .title { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .hint { color: var(--mat-sys-on-surface-variant); font-size: .875rem; }
    .link { width: 100%; }
    .error { color: var(--mat-sys-error); }
  `,
})
export class MediaEditor {
  private readonly api = inject(MediaService);
  private readonly snack = inject(MatSnackBar);

  readonly pieceId = input.required<string>();
  readonly media = signal<PieceMedia[]>([]);
  readonly busy = signal(false);
  readonly link = signal('');
  readonly linkError = signal('');

  constructor() {
    effect(() => {
      const id = this.pieceId();
      firstValueFrom(this.api.listMedia({ pieceId: id })).then((m) => this.media.set(m), () => this.media.set([]));
    });
  }

  removeLabel(m: PieceMedia): string {
    return $localize`${m.title}:title: entfernen`;
  }

  async upload(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    await this.run(async () => {
      const m = await firstValueFrom(this.api.uploadAudio({ pieceId: this.pieceId(), file }));
      this.media.update((list) => [...list, m]);
    }, $localize`Das ist keine Audiodatei (MP3, M4A, OGG oder WAV).`);
  }

  async addLink(): Promise<void> {
    const url = this.link().trim();
    if (!url) return;
    if (!looksLikeYouTube(url)) {
      this.linkError.set($localize`Bitte einen Link von youtube.com oder youtu.be einfügen.`);
      return;
    }
    this.linkError.set('');
    await this.run(async () => {
      const m = await firstValueFrom(this.api.addVideoLink({ pieceId: this.pieceId(), videoLinkInput: { url, title: $localize`YouTube-Video` } }));
      this.media.update((list) => [...list, m]);
      this.link.set('');
    }, $localize`Bitte einen Link von youtube.com oder youtu.be einfügen.`);
  }

  async remove(m: PieceMedia): Promise<void> {
    await this.run(async () => {
      await firstValueFrom(this.api.deleteMedia({ pieceId: this.pieceId(), mediaId: m.id }));
      this.media.update((list) => list.filter((x) => x.id !== m.id));
    });
  }

  private async run(action: () => Promise<void>, invalid?: string): Promise<void> {
    this.busy.set(true);
    try {
      await action();
    } catch (e) {
      const status = e instanceof HttpErrorResponse ? e.status : 0;
      const text = invalid && (status === 400 || status === 415) ? invalid : $localize`Das hat nicht geklappt – bitte noch einmal versuchen.`;
      this.snack.open(text, 'OK', { duration: 6000 });
    } finally {
      this.busy.set(false);
    }
  }
}
