import { computed, inject, Injectable, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom, Subject } from 'rxjs';
import { API_BASE } from '../app.config';
import { BandService, PiecesService } from '../api';

/** Band mode (#35): one tablet leads, the others follow; a phone turns the leader's pages. */

export type BandRole = 'leader' | 'follower' | 'remote';
export type Direction = 'next' | 'prev';

export interface BandState {
  pieceId: string;
  title: string;
  kind: 'SHEET' | 'CHORD_SHEET';
  page: number;
  scroll?: number;
}

export interface BandMembers {
  leaderOnline: boolean;
  followers: number;
  remotes: number;
}

/** Where a follower should be: a piece of their own library, at the leader's page. */
export interface FollowTarget {
  pieceId: string;
  page: number;
  scroll?: number;
}

const STORAGE = 'notenbank.band';
const RETRY_MS = [1000, 2000, 5000, 10000];
export const CODE_PATTERN = /^[A-HJKMNP-Z2-9]{6}$/;

export function normalizeCode(code: string): string {
  return code.replace(/\s+/g, '').toUpperCase();
}

export function liveUrl(code: string, role: BandRole, loc: Pick<Location, 'protocol' | 'host'> = location): string {
  const scheme = loc.protocol === 'https:' ? 'wss' : 'ws';
  return `${scheme}://${loc.host}${API_BASE}/band/sessions/${encodeURIComponent(code)}/live?role=${role}`;
}

export function joinUrl(code: string, origin = location.origin): string {
  return `${origin}/band/${code}`;
}

/** The viewer route of a piece. */
export function viewerPath(id: string, kind: BandState['kind']): string {
  return kind === 'CHORD_SHEET' ? `/pieces/${id}/chords` : `/pieces/${id}/play`;
}

export function sameState(a: BandState | null, b: BandState): boolean {
  return !!a && a.pieceId === b.pieceId && a.page === b.page && a.kind === b.kind
    && Math.abs((a.scroll ?? 0) - (b.scroll ?? 0)) < 0.005;
}

@Injectable({ providedIn: 'root' })
export class Band {
  private readonly api = inject(BandService);
  private readonly pieces = inject(PiecesService);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);

  readonly code = signal<string | null>(null);
  readonly role = signal<BandRole | null>(null);
  readonly connected = signal(false);
  readonly members = signal<BandMembers>({ leaderOnline: false, followers: 0, remotes: 0 });
  /** the leader's last position, as received (followers and remotes) */
  readonly state = signal<BandState | null>(null);
  readonly target = signal<FollowTarget | null>(null);
  readonly active = computed(() => this.code() !== null);
  /** page turns from phones, for the leader's viewer */
  readonly turns = new Subject<Direction>();

  private socket?: WebSocket;
  private retries = 0;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private published: BandState | null = null;
  /** leader piece id → piece id in this library (other accounts follow by title) */
  private readonly localIds = new Map<string, string | null>();

  constructor() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(STORAGE) ?? 'null') as { code: string; role: BandRole } | null;
      if (saved && CODE_PATTERN.test(saved.code)) this.open(saved.code, saved.role);
    } catch {
      sessionStorage.removeItem(STORAGE);
    }
  }

  /** Leads a new session. */
  async start(): Promise<string> {
    this.leave(false);
    const s = await firstValueFrom(this.api.createBandSession());
    this.open(s.code, 'leader');
    return s.code;
  }

  /** Joins an existing session; false when there is none with this code. */
  async join(code: string, role: Exclude<BandRole, 'leader'> | BandRole): Promise<boolean> {
    const c = normalizeCode(code);
    if (!CODE_PATTERN.test(c)) return false;
    try {
      const s = await firstValueFrom(this.api.getBandSession({ code: c }));
      if (role === 'leader' && !s.mine) return false;
    } catch (e) {
      if (e instanceof HttpErrorResponse && (e.status === 404 || e.status === 400)) return false;
      throw e;
    }
    this.leave(false);
    this.open(c, role);
    return true;
  }

  /** Leaves; the leader ends the session for everybody. */
  leave(end = true): void {
    const code = this.code();
    if (end && code && this.role() === 'leader') this.api.endBandSession({ code }).subscribe({ error: () => undefined });
    this.close();
  }

  /** The leader's position; sent when it changed. */
  publish(state: BandState): void {
    if (this.role() !== 'leader' || sameState(this.published, state)) return;
    this.published = state;
    this.send({ type: 'state', ...state });
  }

  turn(direction: Direction): void {
    this.send({ type: 'turn', direction });
  }

  private open(code: string, role: BandRole): void {
    this.code.set(code);
    this.role.set(role);
    this.published = null;
    sessionStorage.setItem(STORAGE, JSON.stringify({ code, role }));
    this.connect();
  }

  private close(): void {
    clearTimeout(this.retryTimer);
    const s = this.socket;
    this.socket = undefined;
    s?.close();
    this.code.set(null);
    this.role.set(null);
    this.connected.set(false);
    this.state.set(null);
    this.target.set(null);
    this.published = null;
    this.members.set({ leaderOnline: false, followers: 0, remotes: 0 });
    sessionStorage.removeItem(STORAGE);
  }

  private connect(): void {
    const code = this.code();
    const role = this.role();
    if (!code || !role) return;
    const ws = new WebSocket(liveUrl(code, role));
    this.socket = ws;
    ws.onopen = () => {
      this.connected.set(true);
      this.retries = 0;
      if (this.published) ws.send(JSON.stringify({ type: 'state', ...this.published }));
    };
    ws.onmessage = (e) => this.receive(String(e.data));
    ws.onclose = () => {
      if (this.socket !== ws) return; // left on purpose
      this.connected.set(false);
      this.retryTimer = setTimeout(() => this.connect(), RETRY_MS[Math.min(this.retries++, RETRY_MS.length - 1)]);
    };
  }

  private send(message: object): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  private receive(text: string): void {
    let msg: { type?: string } & Record<string, unknown>;
    try {
      msg = JSON.parse(text);
    } catch {
      return;
    }
    switch (msg.type) {
      case 'members':
        this.members.set({ leaderOnline: !!msg['leaderOnline'], followers: Number(msg['followers']) || 0, remotes: Number(msg['remotes']) || 0 });
        break;
      case 'turn':
        if (this.role() === 'leader' && (msg['direction'] === 'next' || msg['direction'] === 'prev')) this.turns.next(msg['direction']);
        break;
      case 'state': {
        const state = msg as unknown as BandState;
        this.state.set(state);
        if (this.role() === 'follower') void this.follow(state);
        break;
      }
      case 'ended':
        this.close();
        this.snack.open($localize`Die Band-Session ist beendet.`, 'OK', { duration: 5000 });
        break;
    }
  }

  /** Opens the leader's piece in this library and asks the viewer for the page. */
  private async follow(state: BandState): Promise<void> {
    const id = await this.localId(state);
    if (this.state() !== state) return; // a newer one came meanwhile
    if (!id) {
      this.target.set(null);
      this.snack.open($localize`„${state.title}:title:“ ist nicht in deiner Bibliothek.`, 'OK', { duration: 5000 });
      return;
    }
    this.target.set({ pieceId: id, page: state.page, scroll: state.scroll });
    const path = viewerPath(id, state.kind);
    if (!this.router.url.startsWith(path)) void this.router.navigateByUrl(path);
  }

  private async localId(state: BandState): Promise<string | null> {
    if (this.localIds.has(state.pieceId)) return this.localIds.get(state.pieceId)!;
    let id: string | null;
    try {
      id = (await firstValueFrom(this.pieces.getPiece({ pieceId: state.pieceId }))).id;
    } catch {
      try {
        const found = await firstValueFrom(this.pieces.listPieces({ q: state.title, size: 20 }));
        const title = state.title.trim().toLowerCase();
        id = found.items.find((p) => p.title.trim().toLowerCase() === title && p.type === state.kind)?.id ?? null;
      } catch {
        return null; // not cached: offline or a hiccup, try again with the next page
      }
    }
    this.localIds.set(state.pieceId, id);
    return id;
  }
}
