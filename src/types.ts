export type PageId =
  | 'landing'
  | 'dashboard'
  | 'new-project'
  | 'upload'
  | 'recorder'
  | 'analysis'
  | 'clips'
  | 'editor'
  | 'subtitles'
  | 'export'
  | 'history'
  | 'settings'
  | 'privacy';

export type AspectRatio = '9:16' | '1:1' | '16:9';
export type ResolutionPreset = '720p' | '1080p' | 'original';
export type ExportFormat = 'mp4' | 'webm';
export type RenderQuality = 'draft' | 'standard' | 'high';

export type CropMode =
  | 'center'
  | 'face-focus'
  | 'manual'
  | 'fit-blur'
  | 'fit-solid'
  | 'split';

export type SubtitleTemplateId =
  | 'classic-white'
  | 'bold-yellow'
  | 'modern-minimal'
  | 'karaoke-highlight'
  | 'gaming-captions'
  | 'podcast-captions'
  | 'clean-documentary'
  | 'gradient-accent'
  | 'custom';

export interface SubtitleStyle {
  templateId: SubtitleTemplateId;
  fontFamily: string;
  fontWeight: '500' | '600' | '700' | '800';
  fontSize: number; // relative to 1080p height (e.g. 44 - 72)
  textColor: string;
  highlightColor: string;
  backgroundColor: string;
  backgroundOpacity: number; // 0 to 1
  outlineColor: string;
  outlineWidth: number;
  shadowBlur: number;
  positionY: number; // 0.1 to 0.9 (fraction of frame height, default ~0.78)
  maxCharsPerLine: number;
  wordHighlight: boolean;
  uppercase: boolean;
}

export interface TranscriptWord {
  text: string;
  start: number; // seconds relative to source video
  end: number;
}

export interface TranscriptCue {
  id: string;
  start: number; // seconds relative to source video
  end: number;
  text: string;
  words?: TranscriptWord[];
}

export interface CropKeyframe {
  time: number; // seconds relative to source video
  centerX: number; // 0..1 normalized in source frame
  centerY: number; // 0..1 normalized in source frame
}

export interface CropConfig {
  mode: CropMode;
  manualX: number; // 0..1 normalized horizontal anchor
  manualY: number; // 0..1 normalized vertical anchor
  zoom: number; // 1.0 to 2.0
  backgroundColor: string; // for fit-solid / split
  faceKeyframes: CropKeyframe[];
}

export interface VideoMetadata {
  fileName: string;
  fileSize: number;
  mimeType: string;
  duration: number; // seconds
  width: number;
  height: number;
  fps: number | null;
  hasAudio: boolean;
  sourceType: 'upload' | 'recording' | 'url' | 'embed-capture';
  sourceUrl?: string;
  embedProvider?: string;
  opfsFileName?: string;
  decodableInBrowser: boolean;
}

export interface AnalysisConfig {
  targetDuration: 15 | 30 | 45 | 60 | 90 | 'custom';
  minDuration: number;
  maxDuration: number;
  language: string; // 'auto' | 'en' | 'ml' | 'hi' | 'ar' | 'ta' | ...
  enableFaceDetection: boolean;
  maxClips: number;
}

export interface ClipCandidateMeta {
  score: number;
  reasons: string[];
  speechDensity: number;
  audioEnergy: number;
  sceneAligned: boolean;
  hasFace: boolean;
}

export interface GeneratedClip {
  id: string;
  projectId: string;
  title: string;
  startTime: number; // seconds in source video
  endTime: number; // seconds in source video
  thumbnailDataUrl: string | null;
  crop: CropConfig;
  subtitleStyle: SubtitleStyle;
  cues: TranscriptCue[]; // clip-local or source-referenced cues (stored in source video seconds)
  audioVolume?: number; // 0..2 gain multiplier (default 1)
  analysisMeta: ClipCandidateMeta;
  exportStatus: 'not-exported' | 'rendering' | 'exported' | 'error';
  lastExportedAt?: number;
  lastExportedFormat?: ExportFormat;
}

export interface ExportConfig {
  aspectRatio: AspectRatio;
  resolution: ResolutionPreset;
  format: ExportFormat;
  quality: RenderQuality;
  burnSubtitles: boolean;
  exportSrt: boolean;
  exportVtt: boolean;
  includeAudio: boolean;
  filenamePrefix: string;
}

export interface ProjectRecord {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  videoMeta: VideoMetadata | null;
  hasStoredBlob: boolean;
  transcript: TranscriptCue[];
  transcriptLanguage: string;
  sceneChanges: number[];
  analysisConfig: AnalysisConfig;
  clips: GeneratedClip[];
  exportConfig: ExportConfig;
  activeClipId: string | null;
}

export interface AppSettings {
  theme: 'dark' | 'light';
  uiLanguage: 'en' | 'ml' | 'hi' | 'ar' | 'ta';
  defaultResolution: ResolutionPreset;
  defaultClipDuration: 15 | 30 | 45 | 60 | 90;
  defaultSubtitleTemplate: SubtitleTemplateId;
  defaultCropMode: CropMode;
  lowMemoryMode: boolean;
  storeVideoInIndexedDB: boolean;
  selectedWhisperModel: string;
  maxImportSizeMb: number;
  maxVideoDurationMin: number;
}

export interface WhisperModelInfo {
  id: string;
  name: string;
  hfModelId: string;
  sizeLabel: string;
  sizeBytesApprox: number;
  description: string;
  multilingual: boolean;
  recommendedForLowMemory: boolean;
  license: string;
}

export interface ModelCacheStatus {
  modelId: string;
  downloaded: boolean;
  downloading: boolean;
  progress: number; // 0..100
  statusText: string;
  cachedBytes: number;
  error: string | null;
}

export interface BrowserCapabilities {
  webAssembly: boolean;
  webWorkers: boolean;
  indexedDB: boolean;
  opfs: boolean;
  mediaRecorder: boolean;
  getUserMedia: boolean;
  getDisplayMedia: boolean;
  webCodecs: boolean;
  crossOriginIsolated: boolean;
  cacheApi: boolean;
  mp4MediaRecorder: boolean;
  webmMediaRecorder: boolean;
}

export interface StorageEstimateInfo {
  usageBytes: number;
  quotaBytes: number;
  supported: boolean;
}
