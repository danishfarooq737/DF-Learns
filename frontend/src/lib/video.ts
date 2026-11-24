/**
 * Video URL helpers for the lesson player. Video lessons only ever
 * carry YouTube/Vimeo URLs (the backend allowlists those hosts), so
 * these parsers only need to handle those two platforms.
 */

/** Extracts the YouTube video id from a watch, shorts, live or youtu.be URL. */
export function extractYouTubeVideoId(url: string): string | null {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    return null;
  }
  const host = parsedUrl.hostname.toLowerCase();
  if (host === 'youtu.be') {
    const videoId = parsedUrl.pathname.replace(/^\//, '');
    return videoId === '' ? null : videoId;
  }
  if (host === 'youtube.com' || host === 'www.youtube.com') {
    if (parsedUrl.pathname === '/watch') {
      const videoId = parsedUrl.searchParams.get('v');
      return videoId === null || videoId === '' ? null : videoId;
    }
    const pathMatch = parsedUrl.pathname.match(/^\/(shorts|live|embed)\/([^/?#]+)/);
    if (pathMatch !== null) {
      return pathMatch[2] as string;
    }
  }
  return null;
}

/** Extracts the numeric Vimeo video id from a vimeo.com or player URL. */
export function extractVimeoVideoId(url: string): string | null {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    return null;
  }
  const host = parsedUrl.hostname.toLowerCase();
  if (host === 'vimeo.com' || host === 'www.vimeo.com') {
    const pathMatch = parsedUrl.pathname.match(/^\/(\d+)/);
    return pathMatch === null ? null : (pathMatch[1] as string);
  }
  if (host === 'player.vimeo.com') {
    const pathMatch = parsedUrl.pathname.match(/^\/video\/(\d+)/);
    return pathMatch === null ? null : (pathMatch[1] as string);
  }
  return null;
}

export interface VideoEmbed {
  /** 'youtube' | 'vimeo' | null when the URL is neither platform. */
  platform: 'youtube' | 'vimeo' | null;
  /** The iframe src for the embed player. */
  embedUrl: string;
  /** The platform video id (for the player API), or null. */
  videoId: string | null;
}

/**
 * Builds the embed player URL for a lesson video URL. YouTube embeds
 * use the privacy-enhanced domain with JS API enabled (needed for the
 * resume-position tracking); Vimeo uses its player domain.
 */
export function toVideoEmbed(url: string): VideoEmbed {
  const youTubeVideoId = extractYouTubeVideoId(url);
  if (youTubeVideoId !== null) {
    return {
      platform: 'youtube',
      embedUrl: `https://www.youtube-nocookie.com/embed/${youTubeVideoId}?enablejsapi=1&rel=0`,
      videoId: youTubeVideoId,
    };
  }
  const vimeoVideoId = extractVimeoVideoId(url);
  if (vimeoVideoId !== null) {
    return {
      platform: 'vimeo',
      embedUrl: `https://player.vimeo.com/video/${vimeoVideoId}`,
      videoId: vimeoVideoId,
    };
  }
  return { platform: null, embedUrl: url, videoId: null };
}
