import { API_BASE } from '../app.config';
import { PieceMedia } from '../api';

/** Play-along media (#31): URLs and small helpers. */

export const SPEEDS = [0.5, 0.75, 0.9, 1, 1.25] as const;
export const YOUTUBE_ORIGIN = 'https://www.youtube-nocookie.com';

export function audioUrl(pieceId: string, mediaId: string): string {
  return `${API_BASE}/pieces/${pieceId}/media/${mediaId}/content`;
}

/** Privacy-enhanced embed; the JS API is on so the speed can be set by postMessage. */
export function youTubeEmbedUrl(m: Pick<PieceMedia, 'videoId' | 'start'>, origin: string): string {
  const params = new URLSearchParams({ enablejsapi: '1', playsinline: '1', rel: '0', origin });
  if (m.start) params.set('start', String(m.start));
  return `${YOUTUBE_ORIGIN}/embed/${encodeURIComponent(m.videoId ?? '')}?${params}`;
}

/** A command for the YouTube iframe player, e.g. setPlaybackRate. */
export function youTubeCommand(func: string, args: unknown[] = []): string {
  return JSON.stringify({ event: 'command', func, args });
}

/** 75 → "1:15", 3723 → "1:02:03". */
export function clock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

export function percent(speed: number): string {
  return `${Math.round(speed * 100)} %`;
}

/** Where to jump back to when a loop A–B is set and B is passed; null to keep playing. */
export function loopTarget(time: number, a: number | null, b: number | null): number | null {
  if (a === null || b === null || b <= a) return null;
  return time >= b || time < a - 0.5 ? a : null;
}

/** A link the server will accept, checked early to give a quick hint. */
export function looksLikeYouTube(url: string): boolean {
  const s = url.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return true;
  try {
    const host = new URL(s.includes('://') ? s : `https://${s}`).hostname.toLowerCase();
    return ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be',
      'youtube-nocookie.com', 'www.youtube-nocookie.com'].includes(host);
  } catch {
    return false;
  }
}
