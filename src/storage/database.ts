import type {
  AppSettings,
  BrowserCapabilities,
  ProjectRecord,
  StorageEstimateInfo,
} from '../types';
import { getSubtitleTemplate } from '../engine/subtitle-engine';
import { generateId } from '../utils/format';

const DB_NAME = 'clipforge_ai_db';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const STORE_BLOBS = 'video_blobs';
const STORE_SETTINGS = 'settings';

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  uiLanguage: 'en',
  defaultResolution: '1080p',
  defaultClipDuration: 30,
  defaultSubtitleTemplate: 'karaoke-highlight',
  defaultCropMode: 'face-focus',
  lowMemoryMode: false,
  storeVideoInIndexedDB: true,
  selectedWhisperModel: 'whisper-tiny-en',
  maxImportSizeMb: 2048,
  maxVideoDurationMin: 60,
};

export function createNewProjectRecord(
  title: string,
  settings: AppSettings = DEFAULT_SETTINGS
): ProjectRecord {
  const now = Date.now();
  return {
    id: generateId('proj'),
    title: title.trim() || 'Untitled Project',
    createdAt: now,
    updatedAt: now,
    videoMeta: null,
    hasStoredBlob: false,
    transcript: [],
    transcriptLanguage: 'auto',
    sceneChanges: [],
    analysisConfig: {
      targetDuration: settings.defaultClipDuration,
      minDuration: Math.max(10, Math.round(settings.defaultClipDuration * 0.65)),
      maxDuration: Math.min(120, Math.round(settings.defaultClipDuration * 1.3)),
      language: 'auto',
      enableFaceDetection: true,
      maxClips: settings.lowMemoryMode ? 4 : 6,
    },
    clips: [],
    exportConfig: {
      aspectRatio: '9:16',
      resolution: settings.defaultResolution,
      format: 'mp4',
      quality: settings.lowMemoryMode ? 'draft' : 'standard',
      burnSubtitles: true,
      exportSrt: true,
      exportVtt: false,
      includeAudio: true,
      filenamePrefix: 'freeclipmaker',
    },
    activeClipId: null,
  };
}

export function detectBrowserCapabilities(): BrowserCapabilities {
  const hasWindow = typeof window !== 'undefined';
  const hasNav = typeof navigator !== 'undefined';
  const hasMediaRecorder = hasWindow && typeof MediaRecorder !== 'undefined';

  return {
    webAssembly: typeof WebAssembly === 'object',
    webWorkers: hasWindow && typeof Worker !== 'undefined',
    indexedDB: hasWindow && typeof indexedDB !== 'undefined',
    opfs: hasNav && typeof navigator.storage?.getDirectory === 'function',
    mediaRecorder: hasMediaRecorder,
    getUserMedia: hasNav && typeof navigator.mediaDevices?.getUserMedia === 'function',
    getDisplayMedia: hasNav && typeof navigator.mediaDevices?.getDisplayMedia === 'function',
    webCodecs: hasWindow && typeof (window as unknown as { VideoEncoder?: unknown }).VideoEncoder === 'function',
    crossOriginIsolated: hasWindow && Boolean(window.crossOriginIsolated),
    cacheApi: hasWindow && typeof caches !== 'undefined',
    mp4MediaRecorder:
      hasMediaRecorder &&
      (MediaRecorder.isTypeSupported('video/mp4') ||
        MediaRecorder.isTypeSupported('video/mp4;codecs=avc1')),
    webmMediaRecorder:
      hasMediaRecorder &&
      (MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus') ||
        MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus') ||
        MediaRecorder.isTypeSupported('video/webm')),
  };
}

export async function getStorageEstimate(): Promise<StorageEstimateInfo> {
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      return {
        usageBytes: est.usage ?? 0,
        quotaBytes: est.quota ?? 0,
        supported: true,
      };
    } catch {
      // ignore
    }
  }
  return { usageBytes: 0, quotaBytes: 0, supported: false };
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser context.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS, { keyPath: 'projectId' });
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB.'));
  });
}

export async function loadSettings(): Promise<AppSettings> {
  try {
    const db = await openDatabase();
    return await new Promise<AppSettings>((resolve) => {
      const tx = db.transaction(STORE_SETTINGS, 'readonly');
      const req = tx.objectStore(STORE_SETTINGS).get('app_settings');
      req.onsuccess = () => {
        const stored = req.result?.data;
        resolve(stored ? { ...DEFAULT_SETTINGS, ...stored } : { ...DEFAULT_SETTINGS });
      };
      req.onerror = () => resolve({ ...DEFAULT_SETTINGS });
    });
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SETTINGS, 'readwrite');
    tx.objectStore(STORE_SETTINGS).put({ id: 'app_settings', data: settings });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to save settings.'));
  });
}

export async function listProjects(): Promise<ProjectRecord[]> {
  try {
    const db = await openDatabase();
    return await new Promise<ProjectRecord[]>((resolve) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).getAll();
      req.onsuccess = () => {
        const rows = (req.result || []) as ProjectRecord[];
        rows.sort((a, b) => b.updatedAt - a.updatedAt);
        resolve(rows);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function saveProject(project: ProjectRecord): Promise<void> {
  const db = await openDatabase();
  const updated: ProjectRecord = { ...project, updatedAt: Date.now() };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).put(updated);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to save project in IndexedDB.'));
  });
}

export async function saveProjectVideoBlob(projectId: string, blob: Blob): Promise<boolean> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_BLOBS, 'readwrite');
      tx.objectStore(STORE_BLOBS).put({ projectId, blob, savedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to store video blob.'));
    });
    return true;
  } catch {
    return false;
  }
}

export async function loadProjectVideoBlob(projectId: string): Promise<Blob | null> {
  try {
    const db = await openDatabase();
    return await new Promise<Blob | null>((resolve) => {
      const tx = db.transaction(STORE_BLOBS, 'readonly');
      const req = tx.objectStore(STORE_BLOBS).get(projectId);
      req.onsuccess = () => resolve(req.result?.blob ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function deleteProject(projectId: string): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_PROJECTS, STORE_BLOBS], 'readwrite');
    tx.objectStore(STORE_PROJECTS).delete(projectId);
    tx.objectStore(STORE_BLOBS).delete(projectId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to delete project.'));
  });
}

export async function clearAllProjects(): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_PROJECTS, STORE_BLOBS], 'readwrite');
    tx.objectStore(STORE_PROJECTS).clear();
    tx.objectStore(STORE_BLOBS).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to clear project history.'));
  });
}

export function buildDefaultClipStyle(settings: AppSettings) {
  return getSubtitleTemplate(settings.defaultSubtitleTemplate);
}
