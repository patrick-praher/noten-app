import { clock, loopTarget, looksLikeYouTube, percent, youTubeCommand, youTubeEmbedUrl } from './media';

describe('media helpers', () => {
  it('formats times', () => {
    expect(clock(0)).toBe('0:00');
    expect(clock(75.9)).toBe('1:15');
    expect(clock(3723)).toBe('1:02:03');
    expect(clock(NaN)).toBe('0:00');
  });

  it('builds the privacy-enhanced embed URL', () => {
    const url = new URL(youTubeEmbedUrl({ videoId: 'abcDEF123_-', start: 42 }, 'https://notenbank.example'));
    expect(url.origin).toBe('https://www.youtube-nocookie.com');
    expect(url.pathname).toBe('/embed/abcDEF123_-');
    expect(url.searchParams.get('start')).toBe('42');
    expect(url.searchParams.get('enablejsapi')).toBe('1');
    expect(url.searchParams.get('origin')).toBe('https://notenbank.example');
    expect(new URL(youTubeEmbedUrl({ videoId: 'abcDEF123_-' }, 'x')).searchParams.has('start')).toBe(false);
    expect(JSON.parse(youTubeCommand('setPlaybackRate', [0.75]))).toEqual({ event: 'command', func: 'setPlaybackRate', args: [0.75] });
  });

  it('loops between A and B', () => {
    expect(loopTarget(10, 5, 12)).toBeNull();
    expect(loopTarget(12.1, 5, 12)).toBe(5);
    expect(loopTarget(2, 5, 12)).toBe(5);
    expect(loopTarget(12.1, 5, null)).toBeNull();
    expect(loopTarget(12.1, 12, 5)).toBeNull();
  });

  it('recognises YouTube links', () => {
    expect(looksLikeYouTube('https://youtu.be/abcDEF123_-')).toBe(true);
    expect(looksLikeYouTube('youtube.com/watch?v=abcDEF123_-')).toBe(true);
    expect(looksLikeYouTube('abcDEF123_-')).toBe(true);
    expect(looksLikeYouTube('https://example.com/watch?v=abcDEF123_-')).toBe(false);
    expect(percent(0.75)).toBe('75 %');
  });
});
