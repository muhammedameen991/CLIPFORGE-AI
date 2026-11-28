import { FaceDetector, FilesetResolver } from '@mediapipe/tasks-vision';
import type { CropKeyframe } from '../types';
import { smoothFaceKeyframes } from './crop-engine';

let detectorPromise: Promise<FaceDetector> | null = null;

async function getFaceDetector(): Promise<FaceDetector> {
  if (!detectorPromise) {
    detectorPromise = (async () => {
      const vision = await FilesetResolver.forVisionTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm'
      );
      return FaceDetector.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath:
            'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
          delegate: 'CPU',
        },
        runningMode: 'IMAGE',
        minDetectionConfidence: 0.5,
      });
    })();
  }
  return detectorPromise;
}

export interface FaceTrackOptions {
  sampleIntervalSec?: number;
  maxSamples?: number;
  signal?: AbortSignal;
  onProgress?: (pct: number) => void;
}

/**
 * Runs MediaPipe FaceDetector across sampled video timestamps and returns
 * smoothed normalized crop keyframes. Returns [] cleanly if unavailable or no face found.
 */
export async function trackFacesInVideo(
  objectUrl: string,
  startTime: number,
  endTime: number,
  options: FaceTrackOptions = {}
): Promise<{ keyframes: CropKeyframe[]; supported: boolean; error?: string }> {
  const { sampleIntervalSec = 1.0, maxSamples = 90, signal, onProgress } = options;

  let detector: FaceDetector;
  try {
    detector = await getFaceDetector();
  } catch (err) {
    return {
      keyframes: [],
      supported: false,
      error: err instanceof Error ? err.message : 'MediaPipe FaceDetector failed to load.',
    };
  }

  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return { keyframes: [], supported: false };

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('Face tracker load timeout')), 12000);
      video.onloadeddata = () => {
        window.clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('Video failed to load for face tracking'));
      };
      video.src = objectUrl;
    });

    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 360;
    const scale = Math.min(1, 480 / vw);
    canvas.width = Math.max(2, Math.round(vw * scale));
    canvas.height = Math.max(2, Math.round(vh * scale));

    const span = Math.max(1, endTime - startTime);
    const effectiveInterval = Math.max(sampleIntervalSec, span / maxSamples);
    const rawKeyframes: CropKeyframe[] = [];
    const total = Math.max(1, Math.ceil(span / effectiveInterval));
    let idx = 0;

    for (let t = startTime; t <= endTime; t += effectiveInterval) {
      if (signal?.aborted) {
        throw new DOMException('Face detection cancelled', 'AbortError');
      }

      await new Promise<void>((resolve) => {
        const timeout = window.setTimeout(() => resolve(), 1500);
        video.onseeked = () => {
          window.clearTimeout(timeout);
          resolve();
        };
        video.currentTime = Math.min(t, Math.max(0, (video.duration || endTime) - 0.05));
      });

      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const result = detector.detect(canvas);
      const detections = result.detections ?? [];

      if (detections.length > 0) {
        // Choose largest / highest-confidence face
        const primary = detections.reduce((best, curr) => {
          const bArea = (best.boundingBox?.width ?? 0) * (best.boundingBox?.height ?? 0);
          const cArea = (curr.boundingBox?.width ?? 0) * (curr.boundingBox?.height ?? 0);
          return cArea > bArea ? curr : best;
        }, detections[0]);

        const box = primary.boundingBox;
        if (box) {
          const cx = (box.originX + box.width / 2) / canvas.width;
          const cy = (box.originY + box.height / 2) / canvas.height;
          rawKeyframes.push({
            time: Number(t.toFixed(2)),
            centerX: Math.max(0.05, Math.min(0.95, cx)),
            centerY: Math.max(0.05, Math.min(0.95, cy)),
          });
        }
      }

      idx++;
      onProgress?.(Math.min(100, Math.round((idx / total) * 100)));
    }

    return {
      keyframes: smoothFaceKeyframes(rawKeyframes),
      supported: true,
    };
  } finally {
    video.removeAttribute('src');
    video.load();
  }
}
