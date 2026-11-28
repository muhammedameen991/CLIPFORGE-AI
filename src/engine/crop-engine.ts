import type {
  AspectRatio,
  CropConfig,
  CropKeyframe,
  ResolutionPreset,
} from '../types';
import { clamp } from '../utils/format';

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export interface OutputDimensions {
  width: number;
  height: number;
}

export function getOutputDimensions(
  aspectRatio: AspectRatio,
  resolution: ResolutionPreset,
  sourceWidth = 1920,
  sourceHeight = 1080
): OutputDimensions {
  if (resolution === 'original') {
    const sw = Math.max(2, Math.round(sourceWidth / 2) * 2);
    const sh = Math.max(2, Math.round(sourceHeight / 2) * 2);
    if (aspectRatio === '9:16') {
      const h = sh >= 720 ? sh : 1280;
      const w = Math.round((h * 9) / 16 / 2) * 2;
      return { width: w, height: h };
    }
    if (aspectRatio === '1:1') {
      const s = Math.min(sw, sh);
      return { width: s, height: s };
    }
    return { width: sw, height: sh };
  }

  const is720 = resolution === '720p';
  switch (aspectRatio) {
    case '9:16':
      return is720 ? { width: 720, height: 1280 } : { width: 1080, height: 1920 };
    case '1:1':
      return is720 ? { width: 720, height: 720 } : { width: 1080, height: 1080 };
    case '16:9':
      return is720 ? { width: 1280, height: 720 } : { width: 1920, height: 1080 };
  }
}

export function getTargetAspectFloat(aspectRatio: AspectRatio): number {
  switch (aspectRatio) {
    case '9:16':
      return 9 / 16;
    case '1:1':
      return 1;
    case '16:9':
      return 16 / 9;
  }
}

/**
 * Smooths raw face-detection keyframes using exponential moving average (EMA)
 * and clamps rapid jumps to prevent unstable camera movement.
 */
export function smoothFaceKeyframes(
  keyframes: CropKeyframe[],
  alpha = 0.28,
  maxDeltaPerSec = 0.25
): CropKeyframe[] {
  if (keyframes.length === 0) return [];
  const sorted = [...keyframes].sort((a, b) => a.time - b.time);
  const smoothed: CropKeyframe[] = [{ ...sorted[0] }];

  for (let i = 1; i < sorted.length; i++) {
    const prev = smoothed[i - 1];
    const curr = sorted[i];
    const dt = Math.max(0.05, curr.time - prev.time);
    const maxStep = maxDeltaPerSec * dt;

    const rawDx = (curr.centerX - prev.centerX) * alpha;
    const rawDy = (curr.centerY - prev.centerY) * alpha;

    const dx = clamp(rawDx, -maxStep, maxStep);
    const dy = clamp(rawDy, -maxStep, maxStep);

    smoothed.push({
      time: curr.time,
      centerX: clamp(prev.centerX + dx, 0, 1),
      centerY: clamp(prev.centerY + dy, 0, 1),
    });
  }
  return smoothed;
}

/**
 * Interpolates a normalized focus center (cx, cy in [0, 1]) at a given source video timestamp.
 * Falls back gracefully to center (0.5, 0.5) if no face keyframes are available.
 */
export function sampleCropAnchor(
  crop: CropConfig,
  sourceTime: number
): { centerX: number; centerY: number } {
  if (crop.mode === 'manual') {
    return {
      centerX: clamp(crop.manualX, 0, 1),
      centerY: clamp(crop.manualY, 0, 1),
    };
  }

  if (crop.mode === 'face-focus' && crop.faceKeyframes.length > 0) {
    const frames = crop.faceKeyframes;
    if (sourceTime <= frames[0].time) {
      return { centerX: frames[0].centerX, centerY: frames[0].centerY };
    }
    const last = frames[frames.length - 1];
    if (sourceTime >= last.time) {
      return { centerX: last.centerX, centerY: last.centerY };
    }
    for (let i = 0; i < frames.length - 1; i++) {
      const a = frames[i];
      const b = frames[i + 1];
      if (sourceTime >= a.time && sourceTime <= b.time) {
        const span = Math.max(0.001, b.time - a.time);
        const t = (sourceTime - a.time) / span;
        return {
          centerX: a.centerX + (b.centerX - a.centerX) * t,
          centerY: a.centerY + (b.centerY - a.centerY) * t,
        };
      }
    }
  }

  return { centerX: 0.5, centerY: 0.5 };
}

/**
 * Computes the exact source crop rectangle in pixels for cover-style cropping
 * (center, face-focus, manual) given source dimensions and target aspect ratio.
 */
export function computeSourceCropRect(
  sourceWidth: number,
  sourceHeight: number,
  targetAspectRatio: AspectRatio,
  anchorX = 0.5,
  anchorY = 0.5,
  zoom = 1
): CropRect {
  const safeW = Math.max(2, sourceWidth);
  const safeH = Math.max(2, sourceHeight);
  const targetAspect = getTargetAspectFloat(targetAspectRatio);
  const sourceAspect = safeW / safeH;
  const safeZoom = clamp(zoom, 1, 2.5);

  let baseW: number;
  let baseH: number;

  if (sourceAspect > targetAspect) {
    // Source is wider than target (e.g., 16:9 -> 9:16)
    baseH = safeH;
    baseW = safeH * targetAspect;
  } else {
    // Source is taller or equal (e.g., 9:16 -> 9:16 or 9:16 -> 1:1)
    baseW = safeW;
    baseH = safeW / targetAspect;
  }

  const sw = Math.max(2, Math.round(baseW / safeZoom));
  const sh = Math.max(2, Math.round(baseH / safeZoom));

  const cx = clamp(anchorX, 0, 1) * safeW;
  const cy = clamp(anchorY, 0, 1) * safeH;

  const sx = Math.round(clamp(cx - sw / 2, 0, Math.max(0, safeW - sw)));
  const sy = Math.round(clamp(cy - sh / 2, 0, Math.max(0, safeH - sh)));

  return { sx, sy, sw, sh };
}

/**
 * Draws one video frame onto a target 2D canvas using the configured crop mode.
 */
export function renderVideoFrameWithCrop(
  ctx: CanvasRenderingContext2D,
  source: HTMLVideoElement | HTMLCanvasElement | ImageBitmap,
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
  aspectRatio: AspectRatio,
  crop: CropConfig,
  sourceTime: number
): void {
  ctx.save();
  ctx.clearRect(0, 0, targetWidth, targetHeight);

  if (crop.mode === 'fit-blur' || crop.mode === 'fit-solid') {
    if (crop.mode === 'fit-blur') {
      ctx.save();
      ctx.filter = 'blur(26px) brightness(0.65)';
      const bgRect = computeSourceCropRect(sourceWidth, sourceHeight, aspectRatio, 0.5, 0.5, 1.05);
      ctx.drawImage(
        source,
        bgRect.sx,
        bgRect.sy,
        bgRect.sw,
        bgRect.sh,
        -24,
        -24,
        targetWidth + 48,
        targetHeight + 48
      );
      ctx.restore();
    } else {
      ctx.fillStyle = crop.backgroundColor || '#090B10';
      ctx.fillRect(0, 0, targetWidth, targetHeight);
    }

    const scale = Math.min(targetWidth / sourceWidth, targetHeight / sourceHeight);
    const drawW = sourceWidth * scale;
    const drawH = sourceHeight * scale;
    const dx = (targetWidth - drawW) / 2;
    const dy = (targetHeight - drawH) / 2;
    ctx.drawImage(source, 0, 0, sourceWidth, sourceHeight, dx, dy, drawW, drawH);
    ctx.restore();
    return;
  }

  if (crop.mode === 'split') {
    // Top half: zoomed speaker / focal crop; bottom half: full frame context
    const halfH = Math.floor(targetHeight / 2);
    const topAnchor = sampleCropAnchor(
      { ...crop, mode: crop.faceKeyframes.length > 0 ? 'face-focus' : 'manual' },
      sourceTime
    );
    const topAspect = targetWidth / halfH;
    const srcAspect = sourceWidth / sourceHeight;
    let sw = sourceWidth;
    let sh = sourceHeight;
    if (srcAspect > topAspect) {
      sw = Math.round(sourceHeight * topAspect);
    } else {
      sh = Math.round(sourceWidth / topAspect);
    }
    const sx = Math.round(clamp(topAnchor.centerX * sourceWidth - sw / 2, 0, sourceWidth - sw));
    const sy = Math.round(clamp(topAnchor.centerY * sourceHeight - sh / 2, 0, sourceHeight - sh));
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, targetWidth, halfH);

    // Bottom half: fit full original video over dark background
    ctx.fillStyle = crop.backgroundColor || '#090B10';
    ctx.fillRect(0, halfH, targetWidth, targetHeight - halfH);
    const bottomH = targetHeight - halfH;
    const fitScale = Math.min(targetWidth / sourceWidth, bottomH / sourceHeight);
    const drawW = sourceWidth * fitScale;
    const drawH = sourceHeight * fitScale;
    const dx = (targetWidth - drawW) / 2;
    const dy = halfH + (bottomH - drawH) / 2;
    ctx.drawImage(source, 0, 0, sourceWidth, sourceHeight, dx, dy, drawW, drawH);

    // Crisp 2px divider
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(0, halfH - 1, targetWidth, 2);
    ctx.restore();
    return;
  }

  // Center, Face-Focus, or Manual cover crop
  const anchor = sampleCropAnchor(crop, sourceTime);
  const rect = computeSourceCropRect(
    sourceWidth,
    sourceHeight,
    aspectRatio,
    anchor.centerX,
    anchor.centerY,
    crop.zoom
  );

  ctx.drawImage(
    source,
    rect.sx,
    rect.sy,
    rect.sw,
    rect.sh,
    0,
    0,
    targetWidth,
    targetHeight
  );
  ctx.restore();
}
