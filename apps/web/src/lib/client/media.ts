/** Browser-only helpers to read what a file is before it is uploaded. */

export interface MediaInfo {
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
}

const EMPTY: MediaInfo = { width: null, height: null, durationSeconds: null };

/** Pixel size of an image. Null when the browser cannot decode it (TIFF outside Safari). */
export async function readImageInfo(file: Blob): Promise<MediaInfo> {
  if (typeof createImageBitmap !== "function") return EMPTY;
  try {
    const bitmap = await createImageBitmap(file);
    const info = { width: bitmap.width, height: bitmap.height, durationSeconds: null };
    bitmap.close();
    return info;
  } catch {
    return EMPTY;
  }
}

/** Frame size and duration of a video, read from its metadata only. */
export function readVideoInfo(file: Blob, timeoutMs = 15_000): Promise<MediaInfo> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    const done = (info: MediaInfo) => {
      clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
      resolve(info);
    };
    const timer = setTimeout(() => done(EMPTY), timeoutMs);
    video.preload = "metadata";
    video.muted = true;
    video.onloadedmetadata = () =>
      done({
        width: video.videoWidth || null,
        height: video.videoHeight || null,
        durationSeconds: Number.isFinite(video.duration) ? video.duration : null,
      });
    video.onerror = () => done(EMPTY);
    video.src = url;
  });
}

/** "2.4 MB", "812 KB" */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  const mb = bytes / (1024 * 1024);
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}
