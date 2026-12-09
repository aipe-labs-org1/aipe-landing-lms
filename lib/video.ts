import "server-only";
import { createHash } from "node:crypto";

const TOKEN_TTL_SECONDS = 4 * 60 * 60;

/**
 * Embed URL for a lesson video.
 * - Default: Bunny Stream with token authentication. Each URL is signed per page view and
 *   expires in 4 hours, so a copied link stops working. Needs BUNNY_LIBRARY_ID and BUNNY_TOKEN_KEY,
 *   and "Embed view token authentication" switched on in the Bunny library's Security settings.
 * - "youtube:<id>": unlisted YouTube fallback. Anyone with the link can watch it (accepted risk).
 * - "loom:<id>": Loom share/embed id. Anyone with the link can watch it (accepted risk, like YouTube).
 * Lessons without their own id fall back to PLACEHOLDER_VIDEO_ID (same prefixes allowed), so one
 * setting fills every unrecorded lesson until real videos are added.
 * Returns null when the video can't be embedded (missing id or env vars).
 */
export function videoEmbedUrl(videoId: string | undefined, now = Date.now()): string | null {
  videoId = videoId || process.env.PLACEHOLDER_VIDEO_ID || undefined;
  if (!videoId) return null;
  if (videoId.startsWith("youtube:")) {
    return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId.slice(8))}?rel=0&modestbranding=1`;
  }
  if (videoId.startsWith("loom:")) {
    return `https://www.loom.com/embed/${encodeURIComponent(videoId.slice(5))}?hide_owner=true&hide_share=true&hideEmbedTopBar=true`;
  }
  const library = process.env.BUNNY_LIBRARY_ID;
  const key = process.env.BUNNY_TOKEN_KEY;
  if (!library || !key) return null;
  const expires = Math.floor(now / 1000) + TOKEN_TTL_SECONDS;
  const token = createHash("sha256").update(key + videoId + expires).digest("hex");
  const params = new URLSearchParams({ token, expires: String(expires), autoplay: "false", preload: "true", responsive: "true" });
  return `https://iframe.mediadelivery.net/embed/${encodeURIComponent(library)}/${encodeURIComponent(videoId)}?${params}`;
}
