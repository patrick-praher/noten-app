import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, input, OnDestroy, output, signal, viewChild } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatSliderModule } from '@angular/material/slider';
import { PieceMedia } from '../api';
import { audioUrl, clock, loopTarget, percent, SPEEDS, YOUTUBE_ORIGIN, youTubeCommand, youTubeEmbedUrl } from './media';

/**
 * Play along with a recording or a YouTube video (#31): slower or faster at the same pitch,
 * jump back and forth, loop a passage A–B. YouTube is only contacted after "Video laden".
 */
@Component({
  selector: 'app-play-along',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatButtonToggleModule, MatIconModule, MatSliderModule],
  template: `
    <header>
      <h2 i18n>Mitspielen</h2>
      <button mat-icon-button (click)="close()" i18n-aria-label aria-label="Schließen"><mat-icon>close</mat-icon></button>
    </header>

    @if (media().length > 1) {
      <div class="choices" role="radiogroup" i18n-aria-label aria-label="Aufnahme">
        @for (m of media(); track m.id) {
          <button mat-stroked-button role="radio" [attr.aria-checked]="m.id === current()?.id" [class.on]="m.id === current()?.id"
                  (click)="select(m)">
            <mat-icon>{{ m.kind === 'YOUTUBE' ? 'smart_display' : 'audio_file' }}</mat-icon> {{ m.title }}
          </button>
        }
      </div>
    } @else if (current(); as m) {
      <p class="title"><mat-icon inline>{{ m.kind === 'YOUTUBE' ? 'smart_display' : 'audio_file' }}</mat-icon> {{ m.title }}</p>
    }

    @if (current(); as m) {
      @if (m.kind === 'AUDIO') {
        <audio #audio [src]="src()" preload="metadata" (loadedmetadata)="loaded()" (timeupdate)="tick()"
               (play)="playing.set(true)" (pause)="playing.set(false)" (ended)="playing.set(false)"></audio>
        <div class="seek">
          <span>{{ clock(time()) }}</span>
          <mat-slider class="slider" min="0" [max]="duration() || 1" step="1">
            <input matSliderThumb [value]="time()" (valueChange)="seek($event)" i18n-aria-label aria-label="Position" />
          </mat-slider>
          <span>{{ clock(duration()) }}</span>
        </div>
        <div class="transport">
          <button mat-icon-button (click)="skip(-5)" i18n-aria-label aria-label="5 Sekunden zurück"><mat-icon>replay_5</mat-icon></button>
          <button mat-fab class="play" (click)="toggle()" [attr.aria-label]="playing() ? pauseLabel : playLabel">
            <mat-icon>{{ playing() ? 'pause' : 'play_arrow' }}</mat-icon>
          </button>
          <button mat-icon-button (click)="skip(5)" i18n-aria-label aria-label="5 Sekunden vor"><mat-icon>forward_5</mat-icon></button>
        </div>
        <div class="loop">
          <button mat-stroked-button (click)="setA()" [class.on]="loopA() !== null">A {{ loopA() === null ? '' : clock(loopA()!) }}</button>
          <button mat-stroked-button (click)="setB()" [class.on]="loopB() !== null" [disabled]="loopA() === null">B {{ loopB() === null ? '' : clock(loopB()!) }}</button>
          @if (loopA() !== null) {
            <button mat-icon-button (click)="clearLoop()" i18n-aria-label aria-label="Schleife aufheben"><mat-icon>clear</mat-icon></button>
          }
          <span class="hint" i18n>Schleife</span>
        </div>
      } @else if (consent()) {
        <iframe #video [src]="embed()" (load)="videoLoaded()" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen
                i18n-title title="YouTube-Video"></iframe>
      } @else {
        <div class="consent">
          <p i18n>Das Video wird von YouTube geladen (youtube-nocookie.com). Dabei werden Daten an YouTube übertragen.</p>
          <button mat-flat-button (click)="consent.set(true)"><mat-icon>smart_display</mat-icon> <ng-container i18n>Video laden</ng-container></button>
        </div>
      }
      @if (m.kind === 'AUDIO' || consent()) {
        <mat-button-toggle-group class="speeds" [value]="speed()" (change)="setSpeed($event.value)" i18n-aria-label aria-label="Geschwindigkeit">
          @for (s of speeds; track s) {
            <mat-button-toggle [value]="s">{{ percent(s) }}</mat-button-toggle>
          }
        </mat-button-toggle-group>
      }
    }
  `,
  styles: `
    :host { display: block; position: absolute; right: 12px; bottom: 64px; z-index: 2; width: min(420px, calc(100% - 24px));
      max-height: calc(100% - 140px); overflow: auto;
      padding: 8px 16px 12px; border-radius: 16px; background: var(--mat-sys-surface); color: var(--mat-sys-on-surface);
      box-shadow: var(--mat-sys-level3); user-select: none; }
    header { display: flex; align-items: center; justify-content: space-between; }
    h2 { margin: 0; font-size: 1.2rem; }
    .choices { display: flex; flex-wrap: wrap; gap: 6px; margin: 4px 0 8px; }
    .choices button { max-width: 100%; }
    .on { background: var(--mat-sys-secondary-container); color: var(--mat-sys-on-secondary-container); }
    .title { margin: 4px 0 8px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .seek { display: flex; align-items: center; gap: 8px; font-variant-numeric: tabular-nums; font-size: .875rem; }
    .slider { flex: 1; margin: 0; }
    .transport { display: flex; align-items: center; justify-content: center; gap: 24px; }
    .loop { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
    .loop .hint { color: var(--mat-sys-on-surface-variant); font-size: .875rem; }
    iframe { display: block; width: 100%; aspect-ratio: 16 / 9; border: 0; border-radius: 8px; background: black; }
    .consent p { margin: 4px 0 8px; font-size: .875rem; color: var(--mat-sys-on-surface-variant); }
    .speeds { display: flex; margin-top: 12px; }
    .speeds mat-button-toggle { flex: 1; }
  `,
})
export class PlayAlong implements OnDestroy {
  private readonly sanitizer = inject(DomSanitizer);

  readonly pieceId = input.required<string>();
  readonly media = input.required<PieceMedia[]>();
  readonly closed = output<void>();

  readonly speeds = SPEEDS;
  readonly clock = clock;
  readonly percent = percent;
  readonly playLabel = $localize`Abspielen`;
  readonly pauseLabel = $localize`Pause`;

  private readonly chosen = signal<string | null>(null);
  readonly current = computed(() => this.media().find((m) => m.id === this.chosen()) ?? this.media()[0]);
  readonly src = computed(() => {
    const m = this.current();
    return m?.kind === 'AUDIO' ? audioUrl(this.pieceId(), m.id) : '';
  });
  readonly embed = computed<SafeResourceUrl>(() => {
    const m = this.current();
    // a fixed origin and an id checked by the server (11 characters [A-Za-z0-9_-])
    return this.sanitizer.bypassSecurityTrustResourceUrl(m?.kind === 'YOUTUBE' ? youTubeEmbedUrl(m, location.origin) : 'about:blank');
  });

  readonly consent = signal(false);
  readonly playing = signal(false);
  readonly time = signal(0);
  readonly duration = signal(0);
  readonly speed = signal(1);
  readonly loopA = signal<number | null>(null);
  readonly loopB = signal<number | null>(null);

  private readonly audio = viewChild<ElementRef<HTMLAudioElement>>('audio');
  private readonly video = viewChild<ElementRef<HTMLIFrameElement>>('video');

  constructor() {
    // a new recording starts at the beginning, without a loop, at the chosen speed
    effect(() => {
      this.src();
      this.time.set(0);
      this.duration.set(0);
      this.clearLoop();
    });
  }

  select(m: PieceMedia): void {
    this.audio()?.nativeElement.pause();
    this.chosen.set(m.id);
  }

  close(): void {
    this.audio()?.nativeElement.pause();
    this.closed.emit();
  }

  loaded(): void {
    const a = this.audio()?.nativeElement;
    if (!a) return;
    this.duration.set(Number.isFinite(a.duration) ? a.duration : 0);
    a.playbackRate = this.speed();
    a.preservesPitch = true;
  }

  tick(): void {
    const a = this.audio()?.nativeElement;
    if (!a) return;
    const back = loopTarget(a.currentTime, this.loopA(), this.loopB());
    if (back !== null && !a.paused) a.currentTime = back;
    this.time.set(a.currentTime);
  }

  toggle(): void {
    const a = this.audio()?.nativeElement;
    if (!a) return;
    if (a.paused) {
      const start = this.loopA();
      if (start !== null && this.loopB() !== null && (a.currentTime < start || a.currentTime >= this.loopB()!)) a.currentTime = start;
      void a.play().catch(() => this.playing.set(false));
    } else {
      a.pause();
    }
  }

  seek(seconds: number): void {
    const a = this.audio()?.nativeElement;
    if (a) a.currentTime = seconds;
    this.time.set(seconds);
  }

  skip(delta: number): void {
    const a = this.audio()?.nativeElement;
    if (a) this.seek(Math.max(0, Math.min(this.duration() || a.currentTime + delta, a.currentTime + delta)));
  }

  setA(): void {
    this.loopA.set(this.audio()?.nativeElement.currentTime ?? 0);
    if (this.loopB() !== null && this.loopB()! <= this.loopA()!) this.loopB.set(null);
  }

  setB(): void {
    const t = this.audio()?.nativeElement.currentTime ?? 0;
    if (this.loopA() !== null && t > this.loopA()!) {
      this.loopB.set(t);
      this.seek(this.loopA()!);
    }
  }

  clearLoop(): void {
    this.loopA.set(null);
    this.loopB.set(null);
  }

  setSpeed(speed: number): void {
    this.speed.set(speed);
    const a = this.audio()?.nativeElement;
    if (a) a.playbackRate = speed;
    this.sendToVideo('setPlaybackRate', [speed]);
  }

  videoLoaded(): void {
    // the player answers commands once it knows we listen
    this.video()?.nativeElement.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1 }), YOUTUBE_ORIGIN);
    if (this.speed() !== 1) setTimeout(() => this.sendToVideo('setPlaybackRate', [this.speed()]), 800);
  }

  private sendToVideo(func: string, args: unknown[]): void {
    this.video()?.nativeElement.contentWindow?.postMessage(youTubeCommand(func, args), YOUTUBE_ORIGIN);
  }

  ngOnDestroy(): void {
    this.audio()?.nativeElement.pause();
  }
}
