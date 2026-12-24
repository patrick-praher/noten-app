import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { Tuning } from '../api';
import { tuningInfo, TUNINGS } from '../chords/tunings';
import { detectPitch, level, median, midiOf, nearestNote, nearestString, noteName } from './pitch';

export interface TunerData {
  tuning?: Tuning;
}

const A4_KEY = 'notenbank.tuner.a4';
const BUFFER = 4096;
const INTERVAL_MS = 60;
const SILENCE = 0.008;
const HOLD_MS = 1500;

type State = 'starting' | 'listening' | 'denied' | 'unsupported';

/**
 * Chromatic tuner (#32): listens on the microphone, shows the nearest note with a cents needle
 * and which string of the chosen tuning it is.
 */
@Component({
  selector: 'app-tuner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatDialogModule, MatButtonModule, MatIconModule, MatSelectModule],
  template: `
    <h2 mat-dialog-title i18n>Stimmgerät</h2>
    <mat-dialog-content>
      @switch (state()) {
        @case ('denied') {
          <p class="message"><mat-icon>mic_off</mat-icon> <ng-container i18n>Kein Zugriff auf das Mikrofon. Erlaube es in den Einstellungen des Browsers für diese Seite.</ng-container></p>
        }
        @case ('unsupported') {
          <p class="message"><mat-icon>mic_off</mat-icon> <ng-container i18n>Dieser Browser kann nicht auf das Mikrofon zugreifen.</ng-container></p>
        }
        @default {
          <div class="gauge" [class.in-tune]="inTune()" [class.idle]="!reading()" role="meter" aria-valuemin="-50" aria-valuemax="50"
               [attr.aria-valuenow]="reading() ? round(reading()!.cents) : null" [attr.aria-valuetext]="valueText()">
            <svg viewBox="0 0 200 110" aria-hidden="true">
              <path d="M20 100 A80 80 0 0 1 180 100" class="arc" />
              <path [attr.d]="greenZone" class="zone" />
              @for (t of ticks; track t) {
                <line [attr.x1]="tick(t, 80).x" [attr.y1]="tick(t, 80).y" [attr.x2]="tick(t, t % 25 === 0 ? 68 : 74).x"
                      [attr.y2]="tick(t, t % 25 === 0 ? 68 : 74).y" class="tick" />
              }
              <line x1="100" y1="100" [attr.x2]="needle().x" [attr.y2]="needle().y" class="needle" />
              <circle cx="100" cy="100" r="5" class="hub" />
            </svg>
            <div class="note">
              @if (reading(); as r) {
                <span class="name">{{ r.name }}<sub>{{ r.octave }}</sub></span>
                <span class="cents">{{ centsLabel() }}</span>
                <span class="hz">{{ r.frequency.toFixed(1) }} Hz</span>
              } @else {
                <span class="hint">@if (state() === 'starting') { <ng-container i18n>Mikrofon wird gestartet …</ng-container> } @else { <ng-container i18n>Spiel einen Ton oder eine Saite an</ng-container> }</span>
              }
            </div>
          </div>
        }
      }

      <div class="strings" role="list" i18n-aria-label aria-label="Saiten">
        @for (s of strings(); track $index) {
          <span role="listitem" class="string" [class.on]="stringIndex() === $index" [class.in-tune]="stringIndex() === $index && inTune()">{{ s }}</span>
        }
      </div>

      <div class="options">
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label i18n>Stimmung</mat-label>
          <mat-select [value]="tuning()" (valueChange)="tuning.set($event)">
            @for (t of tunings; track t.id) { <mat-option [value]="t.id">{{ t.label }} · {{ t.notes }}</mat-option> }
          </mat-select>
        </mat-form-field>
        <div class="a4">
          <span i18n>Kammerton a′</span>
          <button mat-icon-button (click)="setA4(a4() - 1)" [disabled]="a4() <= 415" i18n-aria-label aria-label="Kammerton tiefer"><mat-icon>remove</mat-icon></button>
          <span class="a4-value">{{ a4() }} Hz</span>
          <button mat-icon-button (click)="setA4(a4() + 1)" [disabled]="a4() >= 466" i18n-aria-label aria-label="Kammerton höher"><mat-icon>add</mat-icon></button>
        </div>
      </div>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close i18n>Schließen</button>
    </mat-dialog-actions>
  `,
  styles: `
    :host { display: block; }
    mat-dialog-content { display: flex; flex-direction: column; align-items: center; gap: 12px; min-width: min(380px, 80vw); }
    .message { display: flex; gap: 8px; align-items: center; max-width: 340px; }
    .gauge { position: relative; width: 100%; max-width: 340px; }
    svg { display: block; width: 100%; }
    .arc { fill: none; stroke: var(--mat-sys-outline-variant); stroke-width: 10; }
    .zone { fill: none; stroke: #43a047; stroke-width: 10; }
    .tick { stroke: var(--mat-sys-on-surface-variant); stroke-width: 1.5; }
    .needle { stroke: var(--mat-sys-error); stroke-width: 3; stroke-linecap: round; transition: all 80ms linear; }
    .in-tune .needle { stroke: #2e7d32; }
    .idle .needle { stroke: var(--mat-sys-outline); }
    .hub { fill: var(--mat-sys-on-surface); }
    .note { display: flex; flex-direction: column; align-items: center; margin-top: -6px; min-height: 96px; }
    .name { font-size: 48px; font-weight: 700; line-height: 1; }
    .name sub { font-size: 20px; font-weight: 500; }
    .in-tune .name { color: #2e7d32; }
    .cents { font: var(--mat-sys-title-medium); }
    .hz, .hint { font: var(--mat-sys-body-medium); color: var(--mat-sys-on-surface-variant); }
    .hint { margin-top: 24px; text-align: center; }
    .strings { display: flex; gap: 8px; }
    .string { display: grid; place-items: center; width: 48px; height: 48px; border-radius: 50%; font-weight: 600;
      border: 2px solid var(--mat-sys-outline-variant); color: var(--mat-sys-on-surface-variant); }
    .string.on { border-color: var(--mat-sys-primary); color: var(--mat-sys-primary); }
    .string.in-tune { background: #2e7d32; border-color: #2e7d32; color: white; }
    .options { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; justify-content: center; }
    .a4 { display: flex; align-items: center; gap: 2px; }
    .a4-value { min-width: 56px; text-align: center; font-variant-numeric: tabular-nums; }
  `,
})
export class TunerDialog implements OnInit {
  private readonly data = inject<TunerData | null>(MAT_DIALOG_DATA, { optional: true });

  readonly tunings = TUNINGS;
  readonly ticks = [-50, -40, -30, -20, -10, 0, 10, 20, 30, 40, 50, -25, 25];
  readonly greenZone = arcPath(-5, 5, 80);

  readonly state = signal<State>('starting');
  readonly tuning = signal<Tuning>(this.data?.tuning ?? Tuning.STANDARD);
  readonly a4 = signal(readA4());
  readonly reading = signal<{ name: string; octave: number; cents: number; frequency: number; midi: number } | null>(null);

  readonly strings = computed(() => tuningInfo(this.tuning()).midi.map(noteName));
  readonly stringIndex = computed(() => {
    const r = this.reading();
    if (!r) return -1;
    const s = nearestString(r.frequency, tuningInfo(this.tuning()).midi, this.a4());
    // only when it is near that string: not for a note far away from every open string
    return s && Math.abs(s.cents) < 150 ? s.index : -1;
  });
  readonly inTune = computed(() => {
    const r = this.reading();
    return !!r && Math.abs(r.cents) <= 3;
  });
  readonly needle = computed(() => tickPoint(this.reading()?.cents ?? 0, 76));
  readonly centsLabel = computed(() => {
    const c = Math.round(this.reading()?.cents ?? 0);
    return `${c > 0 ? '+' : c < 0 ? '−' : '±'}${Math.abs(c)} ct`;
  });
  readonly valueText = computed(() => {
    const r = this.reading();
    return r ? `${r.name}${r.octave} ${this.centsLabel()}` : $localize`kein Ton`;
  });

  private context?: AudioContext;
  private stream?: MediaStream;
  private timer?: ReturnType<typeof setInterval>;
  private history: number[] = [];
  private lastHeard = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  ngOnInit(): void {
    void this.start();
  }

  round(v: number): number {
    return Math.round(v);
  }

  tick(cents: number, radius: number): { x: number; y: number } {
    return tickPoint(cents, radius);
  }

  setA4(value: number): void {
    this.a4.set(value);
    localStorage.setItem(A4_KEY, String(value));
    this.history = [];
  }

  private async start(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioContext === 'undefined') {
      this.state.set('unsupported');
      return;
    }
    try {
      // raw signal: no voice processing, it would bend the pitch and gate the decay
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
    } catch {
      this.state.set('denied');
      return;
    }
    this.context = new AudioContext();
    const source = this.context.createMediaStreamSource(this.stream);
    const analyser = this.context.createAnalyser();
    analyser.fftSize = BUFFER;
    source.connect(analyser);
    const buffer = new Float32Array(BUFFER);
    this.state.set('listening');
    this.timer = setInterval(() => this.listen(analyser, buffer), INTERVAL_MS);
  }

  private listen(analyser: AnalyserNode, buffer: Float32Array<ArrayBuffer>): void {
    analyser.getFloatTimeDomainData(buffer);
    const now = performance.now();
    const pitch = level(buffer) > SILENCE ? detectPitch(buffer, { sampleRate: analyser.context.sampleRate, minFrequency: 50, maxFrequency: 1400 }) : null;
    if (!pitch || pitch.clarity < 0.85) {
      if (now - this.lastHeard > HOLD_MS) {
        this.reading.set(null);
        this.history = [];
      }
      return;
    }
    this.lastHeard = now;
    const exact = midiOf(pitch.frequency, this.a4());
    // a new note: start over instead of averaging across notes
    if (this.history.length && Math.abs(exact - median(this.history)) > 0.5) this.history = [];
    this.history = [...this.history.slice(-4), exact];
    const steady = median(this.history);
    const frequency = this.a4() * 2 ** ((steady - 69) / 12);
    const note = nearestNote(frequency, this.a4());
    this.reading.set({ ...note, frequency });
  }

  private stop(): void {
    clearInterval(this.timer);
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.context?.close().catch(() => undefined);
  }
}

function readA4(): number {
  const v = Number(localStorage.getItem(A4_KEY));
  return v >= 415 && v <= 466 ? v : 440;
}

/** Point on the gauge for a cents value: −50 left, 0 up, +50 right. */
function tickPoint(cents: number, radius: number): { x: number; y: number } {
  const angle = (Math.max(-50, Math.min(50, cents)) / 50) * (Math.PI / 2);
  return { x: Math.round((100 + radius * Math.sin(angle)) * 10) / 10, y: Math.round((100 - radius * Math.cos(angle)) * 10) / 10 };
}

function arcPath(from: number, to: number, radius: number): string {
  const a = tickPoint(from, radius);
  const b = tickPoint(to, radius);
  return `M${a.x} ${a.y} A${radius} ${radius} 0 0 1 ${b.x} ${b.y}`;
}
