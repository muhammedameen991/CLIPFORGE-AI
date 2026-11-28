export interface SceneDetectionOptions {
  sampleIntervalSec?: number;
  threshold?: number;
  signal?: AbortSignal;
  onProgress?: (pct: number) => void;
}

/**
 * Detects visual scene-change timestamps by sampling frames onto a tiny 64x36 canvas
 * and comparing mean absolute luminance/RGB difference between consecutive frames.
 */
export async function detectSceneChanges(
  objectUrl: string,
  duration: number,
  options: SceneDetectionOptions = {}
): Promise<number[]> {
  const {
    sampleIntervalSec = duration > 600 ? 2.0 : 1.0,
    threshold = 26,
    signal,
    onProgress,
  } = options;

  if (!Number.isFinite(duration) || duration <= 2) {
    return [];
  }

  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 36;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('Scene detector load timeout')), 12000);
      video.onloadeddata = () => {
        window.clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('Failed to load video for scene detection'));
      };
      video.src = objectUrl;
    });

    const cuts: number[] = [];
    let prevPixels: Uint8ClampedArray | null = null;
    const totalSteps = Math.max(1, Math.floor(duration / sampleIntervalSec));
    let step = 0;

    for (let t = 0; t < duration - 0.25; t += sampleIntervalSec) {
      if (signal?.aborted) {
        throw new DOMException('Analysis cancelled', 'AbortError');
      }

      await new Promise<void>((resolve) => {
        const timeout = window.setTimeout(() => resolve(), 1500);
        video.onseeked = () => {
          window.clearTimeout(timeout);
          resolve();
        };
        video.currentTime = t;
      });

      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const curr = ctx.getImageData(0, 0, canvas.width, canvas.height).data;

      if (prevPixels) {
        let diffSum = 0;
        const pixelCount = curr.length / 4;
        for (let i = 0; i < curr.length; i += 4) {
          diffSum +=
            (Math.abs(curr[i] - prevPixels[i]) +
              Math.abs(curr[i + 1] - prevPixels[i + 1]) +
              Math.abs(curr[i + 2] - prevPixels[i + 2])) /
            3;
        }
        const meanDiff = diffSum / pixelCount;
        if (meanDiff >= threshold) {
          if (cuts.length === 0 || t - cuts[cuts.length - 1] >= 2.0) {
            cuts.push(Number(t.toFixed(2)));
          }
        }
      }

      prevPixels = new Uint8ClampedArray(curr);
      step++;
      onProgress?.(Math.min(100, Math.round((step / totalSteps) * 100)));
    }

    return cuts;
  } finally {
    video.removeAttribute('src');
    video.load();
  }
}
