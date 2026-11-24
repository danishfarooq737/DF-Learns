import { useEffect, useRef, useState } from 'react';

/**
 * Minimal typed surface of the YouTube IFrame API — just enough for
 * playback-position tracking. The full API is untyped here on purpose;
 * `any` is avoided by declaring only the members this hook uses.
 */
export interface YouTubePlayer {
  getCurrentTime(): number;
  getPlayerState(): number;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  destroy(): void;
}

export interface YouTubePlayerEvent {
  target: YouTubePlayer;
  data: number;
}

interface YouTubeApi {
  Player: new (
    elementId: string,
    options: {
      videoId: string;
      events: {
        onReady: (event: YouTubePlayerEvent) => void;
        onStateChange: (event: YouTubePlayerEvent) => void;
      };
    },
  ) => YouTubePlayer;
  PlayerState: { PLAYING: number; PAUSED: number; ENDED: number };
}

declare global {
  interface Window {
    YT?: YouTubeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let youTubeApiPromise: Promise<YouTubeApi | null> | null = null;

/** Loads the YouTube IFrame API script once; resolves null when it cannot load. */
function loadYouTubeApi(): Promise<YouTubeApi | null> {
  if (youTubeApiPromise !== null) {
    return youTubeApiPromise;
  }
  youTubeApiPromise = new Promise<YouTubeApi | null>((resolve) => {
    if (typeof window === 'undefined') {
      resolve(null);
      return;
    }
    if (window.YT !== undefined && window.YT.Player !== undefined) {
      resolve(window.YT);
      return;
    }
    const previousReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (previousReady !== undefined) {
        previousReady();
      }
      resolve(window.YT ?? null);
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.onerror = () => resolve(null);
    document.head.appendChild(script);
    // If the API never calls back (offline / blocked), give up after 10s
    // instead of leaving the player in limbo — the plain iframe fallback
    // is used instead.
    window.setTimeout(() => {
      resolve(window.YT ?? null);
    }, 10_000);
  });
  return youTubeApiPromise;
}

export interface UseYouTubePlayerOptions {
  /** The YouTube video id, or null when the lesson is not a YouTube video. */
  videoId: string | null;
  /** Resume point in seconds (0 = start). Applied once when ready. */
  initialPositionSeconds: number;
  /** Called with the current playback position (throttled by the caller). */
  onPositionChange: (positionSeconds: number) => void;
}

/**
 * Creates a YouTube player in the `player-<videoId>` element and tracks
 * the playback position while the video plays. Returns whether the API
 * player is live — when it is not (API blocked/failed), the caller
 * renders a plain embed iframe instead.
 */
export function useYouTubePlayer({
  videoId,
  initialPositionSeconds,
  onPositionChange,
}: UseYouTubePlayerOptions): { isPlayerReady: boolean } {
  const [isPlayerReady, setIsPlayerReady] = useState(false);
  const playerRef = useRef<YouTubePlayer | null>(null);
  const seekAppliedRef = useRef(false);
  const positionCallbackRef = useRef(onPositionChange);

  useEffect(() => {
    positionCallbackRef.current = onPositionChange;
  }, [onPositionChange]);

  useEffect(() => {
    if (videoId === null) {
      return undefined;
    }
    let isCancelled = false;
    let pollTimer: number | undefined;
    seekAppliedRef.current = false;
    setIsPlayerReady(false);

    void loadYouTubeApi().then((youTubeApi) => {
      if (isCancelled || youTubeApi === undefined || youTubeApi === null) {
        return;
      }
      const player = new youTubeApi.Player(`youtube-player-${videoId}`, {
        videoId,
        events: {
          onReady: (event) => {
            if (isCancelled) {
              return;
            }
            if (!seekAppliedRef.current && initialPositionSeconds > 0) {
              event.target.seekTo(initialPositionSeconds, true);
              seekAppliedRef.current = true;
            }
            setIsPlayerReady(true);
            // Poll the position while playing; the callback throttles saves.
            pollTimer = window.setInterval(() => {
              try {
                if (event.target.getPlayerState() === youTubeApi.PlayerState.PLAYING) {
                  positionCallbackRef.current(Math.floor(event.target.getCurrentTime()));
                }
              } catch {
                // The player is gone — the interval is cleared on cleanup.
              }
            }, 5000);
          },
          onStateChange: (event) => {
            if (isCancelled) {
              return;
            }
            if (
              event.data === youTubeApi.PlayerState.PAUSED ||
              event.data === youTubeApi.PlayerState.ENDED
            ) {
              try {
                positionCallbackRef.current(Math.floor(event.target.getCurrentTime()));
              } catch {
                // The player is gone — nothing left to save.
              }
            }
          },
        },
      });
      playerRef.current = player;
    });

    return () => {
      isCancelled = true;
      if (pollTimer !== undefined) {
        window.clearInterval(pollTimer);
      }
      if (playerRef.current !== null) {
        try {
          playerRef.current.destroy();
        } catch {
          // Destroying an already-destroyed player is harmless.
        }
        playerRef.current = null;
      }
    };
  }, [videoId, initialPositionSeconds]);

  return { isPlayerReady };
}
