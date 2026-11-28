import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type {
  AppSettings,
  BrowserCapabilities,
  ModelCacheStatus,
  PageId,
  ProjectRecord,
  StorageEstimateInfo,
  VideoMetadata,
} from '../types';
import {
  buildDefaultClipStyle,
  clearAllProjects,
  createNewProjectRecord,
  DEFAULT_SETTINGS,
  deleteProject,
  detectBrowserCapabilities,
  getStorageEstimate,
  listProjects,
  loadProjectVideoBlob,
  loadSettings,
  saveProject,
  saveProjectVideoBlob,
  saveSettings,
} from '../storage/database';
import {
  clearAllOpfsMedia,
  deleteOpfsFile,
  readOpfsFile,
} from '../storage/opfs';
import {
  deleteModelFromCache,
  downloadWhisperModel,
  getWhisperModel,
  inspectModelCacheStatus,
  WHISPER_MODELS,
} from '../engine/transcription';
import { generateId } from '../utils/format';
import type { ToastItem } from '../components/Toast';

interface StudioContextValue {
  currentPage: PageId;
  navigate: (page: PageId) => void;
  uploadMode: 'file' | 'url' | 'embed';
  setUploadMode: (mode: 'file' | 'url' | 'embed') => void;
  projects: ProjectRecord[];
  activeProject: ProjectRecord | null;
  sourceFile: File | Blob | null;
  sourceUrl: string | null;
  settings: AppSettings;
  capabilities: BrowserCapabilities;
  storageEstimate: StorageEstimateInfo;
  modelStatuses: Record<string, ModelCacheStatus>;
  toasts: ToastItem[];
  isReady: boolean;
  addToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
  createProject: (title: string, goTo?: PageId) => Promise<ProjectRecord>;
  openProject: (projectId: string, goTo?: PageId) => Promise<void>;
  renameProject: (projectId: string, title: string) => Promise<void>;
  removeProject: (projectId: string) => Promise<void>;
  clearHistory: () => Promise<void>;
  attachVideoToProject: (
    file: File | Blob,
    metadata: VideoMetadata,
    objectUrl: string,
    options?: { createInitialClip?: boolean; clipTitle?: string }
  ) => Promise<void>;
  removeVideoFromProject: () => Promise<void>;
  updateActiveProject: (updater: (prev: ProjectRecord) => ProjectRecord) => Promise<void>;
  updateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  refreshStorageAndModels: () => Promise<void>;
  downloadModel: (modelId: string) => Promise<void>;
  cancelModelDownload: (modelId: string) => void;
  deleteModel: (modelId: string) => Promise<void>;
}

const StudioContext = createContext<StudioContextValue | null>(null);

function getInitialPage(): PageId {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') return 'dashboard';
    const hash = window.location.hash.replace('#', '') as PageId;
    const validPages: PageId[] = [
      'landing',
      'dashboard',
      'new-project',
      'upload',
      'recorder',
      'analysis',
      'clips',
      'editor',
      'subtitles',
      'export',
      'history',
      'settings',
      'privacy',
    ];
    if (validPages.includes(hash)) return hash;
  }
  return 'landing';
}

export function StudioProvider({ children }: { children: React.ReactNode }) {
  const [currentPage, setCurrentPage] = useState<PageId>(getInitialPage);
  const [uploadMode, setUploadMode] = useState<'file' | 'url' | 'embed'>('file');
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [sourceFile, setSourceFile] = useState<File | Blob | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [capabilities] = useState<BrowserCapabilities>(() => detectBrowserCapabilities());
  const [storageEstimate, setStorageEstimate] = useState<StorageEstimateInfo>({
    usageBytes: 0,
    quotaBytes: 0,
    supported: false,
  });
  const [modelStatuses, setModelStatuses] = useState<Record<string, ModelCacheStatus>>({});
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [isReady, setIsReady] = useState(false);

  const sourceUrlRef = useRef<string | null>(null);
  const downloadAbortRefs = useRef<Record<string, AbortController>>({});

  const revokeSourceUrl = useCallback(() => {
    if (sourceUrlRef.current) {
      URL.revokeObjectURL(sourceUrlRef.current);
      sourceUrlRef.current = null;
    }
    setSourceUrl(null);
    setSourceFile(null);
  }, []);

  useEffect(() => {
    return () => {
      if (sourceUrlRef.current) {
        URL.revokeObjectURL(sourceUrlRef.current);
      }
    };
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = generateId('toast');
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      window.setTimeout(() => {
        dismissToast(id);
      }, 4500);
    },
    [dismissToast]
  );

  const refreshStorageAndModels = useCallback(async () => {
    const [est, ...statuses] = await Promise.all([
      getStorageEstimate(),
      ...WHISPER_MODELS.map((m) => inspectModelCacheStatus(m)),
    ]);
    setStorageEstimate(est);
    setModelStatuses((prev) => {
      const next: Record<string, ModelCacheStatus> = {};
      for (const s of statuses) {
        const existing = prev[s.modelId];
        if (existing?.downloading) {
          next[s.modelId] = existing;
        } else {
          next[s.modelId] = s;
        }
      }
      return next;
    });
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const [loadedSettings, loadedProjects] = await Promise.all([
        loadSettings(),
        listProjects(),
      ]);
      if (!mounted) return;
      setSettings(loadedSettings);
      document.documentElement.classList.toggle('dark', loadedSettings.theme === 'dark');
      setProjects(loadedProjects);
      if (loadedProjects.length > 0) {
        const latest = loadedProjects[0];
        setActiveProjectId(latest.id);
        let restoredBlob: Blob | null = null;
        if (latest.hasStoredBlob) {
          restoredBlob = await loadProjectVideoBlob(latest.id);
        }
        if (!restoredBlob && latest.videoMeta?.opfsFileName) {
          restoredBlob = await readOpfsFile(
            latest.videoMeta.opfsFileName,
            latest.videoMeta.fileName,
            latest.videoMeta.mimeType
          );
        }
        if (mounted && restoredBlob) {
          const url = URL.createObjectURL(restoredBlob);
          sourceUrlRef.current = url;
          setSourceFile(restoredBlob);
          setSourceUrl(url);
        }
      }
      await refreshStorageAndModels();
      if (mounted) setIsReady(true);
    })();
    return () => {
      mounted = false;
    };
  }, [refreshStorageAndModels]);

  const navigate = useCallback((page: PageId) => {
    setCurrentPage(page);
    if (typeof window !== 'undefined') {
      window.location.hash = page === 'landing' ? '' : page;
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;

  const createProject = useCallback(
    async (title: string, goTo: PageId = 'upload') => {
      revokeSourceUrl();
      const proj = createNewProjectRecord(title, settings);
      await saveProject(proj);
      setProjects((prev) => [proj, ...prev]);
      setActiveProjectId(proj.id);
      await refreshStorageAndModels();
      navigate(goTo);
      return proj;
    },
    [navigate, refreshStorageAndModels, revokeSourceUrl, settings]
  );

  const openProject = useCallback(
    async (projectId: string, goTo: PageId = 'clips') => {
      const target = projects.find((p) => p.id === projectId);
      if (!target) return;
      revokeSourceUrl();
      setActiveProjectId(projectId);

      let blob: Blob | null = null;
      if (target.hasStoredBlob) {
        blob = await loadProjectVideoBlob(projectId);
      }
      if (!blob && target.videoMeta?.opfsFileName) {
        blob = await readOpfsFile(
          target.videoMeta.opfsFileName,
          target.videoMeta.fileName,
          target.videoMeta.mimeType
        );
      }
      if (blob) {
        const url = URL.createObjectURL(blob);
        sourceUrlRef.current = url;
        setSourceFile(blob);
        setSourceUrl(url);
      }
      navigate(goTo);
    },
    [navigate, projects, revokeSourceUrl]
  );

  const renameProject = useCallback(async (projectId: string, title: string) => {
    const clean = title.trim();
    if (!clean) return;
    setProjects((prev) =>
      prev.map((p) => (p.id === projectId ? { ...p, title: clean, updatedAt: Date.now() } : p))
    );
    const existing = projects.find((p) => p.id === projectId);
    if (existing) {
      await saveProject({ ...existing, title: clean });
    }
  }, [projects]);

  const removeProject = useCallback(
    async (projectId: string) => {
      const target = projects.find((p) => p.id === projectId);
      if (activeProjectId === projectId) {
        revokeSourceUrl();
      }
      if (target?.videoMeta?.opfsFileName) {
        await deleteOpfsFile(target.videoMeta.opfsFileName);
      }
      await deleteProject(projectId);
      setProjects((prev) => {
        const next = prev.filter((p) => p.id !== projectId);
        if (activeProjectId === projectId) {
          setActiveProjectId(next[0]?.id ?? null);
        }
        return next;
      });
      await refreshStorageAndModels();
      addToast({ type: 'info', title: 'Project deleted', message: 'Removed from local browser storage.' });
    },
    [activeProjectId, addToast, projects, refreshStorageAndModels, revokeSourceUrl]
  );

  const clearHistory = useCallback(async () => {
    revokeSourceUrl();
    await clearAllProjects();
    await clearAllOpfsMedia();
    setProjects([]);
    setActiveProjectId(null);
    await refreshStorageAndModels();
    addToast({ type: 'info', title: 'Local history cleared' });
  }, [addToast, refreshStorageAndModels, revokeSourceUrl]);

  const updateActiveProject = useCallback(
    async (updater: (prev: ProjectRecord) => ProjectRecord) => {
      if (!activeProjectId) return;
      let updatedRecord: ProjectRecord | null = null;
      setProjects((prev) =>
        prev.map((p) => {
          if (p.id !== activeProjectId) return p;
          updatedRecord = { ...updater(p), updatedAt: Date.now() };
          return updatedRecord;
        })
      );
      if (updatedRecord) {
        await saveProject(updatedRecord);
        await refreshStorageAndModels();
      }
    },
    [activeProjectId, refreshStorageAndModels]
  );

  const attachVideoToProject = useCallback(
    async (
      file: File | Blob,
      metadata: VideoMetadata,
      objectUrl: string,
      options?: { createInitialClip?: boolean; clipTitle?: string }
    ) => {
      let targetId = activeProjectId;
      let targetProj = projects.find((p) => p.id === targetId) ?? null;

      if (!targetProj) {
        targetProj = createNewProjectRecord(
          metadata.fileName.replace(/\.[^.]+$/, '') || 'New Video Project',
          settings
        );
        targetId = targetProj.id;
      }

      if (sourceUrlRef.current && sourceUrlRef.current !== objectUrl) {
        URL.revokeObjectURL(sourceUrlRef.current);
      }
      sourceUrlRef.current = objectUrl;
      setSourceFile(file);
      setSourceUrl(objectUrl);

      if (targetProj.videoMeta?.opfsFileName && targetProj.videoMeta.opfsFileName !== metadata.opfsFileName) {
        await deleteOpfsFile(targetProj.videoMeta.opfsFileName);
      }

      // Persist video blob in IndexedDB if not already backed by OPFS and within safe size bounds
      const maxPersistBytes = settings.lowMemoryMode ? 180 * 1024 * 1024 : 500 * 1024 * 1024;
      let storedBlob = false;
      if (!metadata.opfsFileName && settings.storeVideoInIndexedDB && file.size <= maxPersistBytes) {
        storedBlob = await saveProjectVideoBlob(targetId!, file);
      }

      let initialClips: ProjectRecord['clips'] = [];
      let initialActiveClipId: string | null = null;
      if (options?.createInitialClip) {
        const clipId = generateId('clip');
        const clipDuration = Math.max(0.5, Number((metadata.duration || 5).toFixed(2)));
        initialClips = [
          {
            id: clipId,
            projectId: targetProj.id,
            title: options.clipTitle || 'Captured Segment',
            startTime: 0,
            endTime: clipDuration,
            thumbnailDataUrl: null,
            crop: {
              mode: settings.defaultCropMode,
              manualX: 0.5,
              manualY: 0.5,
              zoom: 1,
              backgroundColor: '#090B10',
              faceKeyframes: [],
            },
            subtitleStyle: buildDefaultClipStyle(settings),
            cues: [],
            audioVolume: 1,
            analysisMeta: {
              score: 100,
              reasons: ['Captured local segment'],
              speechDensity: 0,
              audioEnergy: 0,
              sceneAligned: false,
              hasFace: false,
            },
            exportStatus: 'not-exported',
          },
        ];
        initialActiveClipId = clipId;
      }

      const updated: ProjectRecord = {
        ...targetProj,
        updatedAt: Date.now(),
        videoMeta: metadata,
        hasStoredBlob: storedBlob,
        transcript: [],
        sceneChanges: [],
        clips: initialClips,
        activeClipId: initialActiveClipId,
      };

      await saveProject(updated);
      setProjects((prev) => {
        const exists = prev.some((p) => p.id === updated.id);
        return exists ? prev.map((p) => (p.id === updated.id ? updated : p)) : [updated, ...prev];
      });
      setActiveProjectId(updated.id);
      await refreshStorageAndModels();
    },
    [activeProjectId, projects, refreshStorageAndModels, settings]
  );

  const removeVideoFromProject = useCallback(async () => {
    const oldOpfs = activeProject?.videoMeta?.opfsFileName;
    revokeSourceUrl();
    if (oldOpfs) {
      await deleteOpfsFile(oldOpfs);
    }
    if (!activeProject) return;
    await updateActiveProject((prev) => ({
      ...prev,
      videoMeta: null,
      hasStoredBlob: false,
      transcript: [],
      sceneChanges: [],
      clips: [],
      activeClipId: null,
    }));
  }, [activeProject, revokeSourceUrl, updateActiveProject]);

  const updateSettings = useCallback(
    async (partial: Partial<AppSettings>) => {
      const next = { ...settings, ...partial };
      setSettings(next);
      document.documentElement.classList.toggle('dark', next.theme === 'dark');
      await saveSettings(next);
    },
    [settings]
  );

  const downloadModel = useCallback(
    async (modelId: string) => {
      const model = getWhisperModel(modelId);
      const controller = new AbortController();
      downloadAbortRefs.current[modelId] = controller;

      setModelStatuses((prev) => ({
        ...prev,
        [modelId]: {
          modelId,
          downloaded: false,
          downloading: true,
          progress: 2,
          statusText: 'Starting download…',
          cachedBytes: 0,
          error: null,
        },
      }));

      try {
        await downloadWhisperModel(
          model,
          (pct, statusText) => {
            setModelStatuses((prev) => ({
              ...prev,
              [modelId]: {
                modelId,
                downloaded: false,
                downloading: true,
                progress: pct,
                statusText,
                cachedBytes: 0,
                error: null,
              },
            }));
          },
          controller.signal
        );

        setModelStatuses((prev) => ({
          ...prev,
          [modelId]: {
            modelId,
            downloaded: true,
            downloading: false,
            progress: 100,
            statusText: 'Cached locally in browser',
            cachedBytes: model.sizeBytesApprox,
            error: null,
          },
        }));
        await refreshStorageAndModels();
        addToast({
          type: 'success',
          title: `${model.name} ready`,
          message: 'Model cached locally for offline-capable browser transcription.',
        });
      } catch (err) {
        const isAbort = err instanceof DOMException && err.name === 'AbortError';
        setModelStatuses((prev) => ({
          ...prev,
          [modelId]: {
            modelId,
            downloaded: false,
            downloading: false,
            progress: 0,
            statusText: isAbort ? 'Download cancelled' : 'Download failed',
            cachedBytes: 0,
            error: isAbort
              ? null
              : err instanceof Error
                ? err.message
                : 'Could not download model.',
          },
        }));
        if (!isAbort) {
          addToast({
            type: 'error',
            title: 'Model download failed',
            message: err instanceof Error ? err.message : 'Check your network connection and retry.',
          });
        }
      } finally {
        delete downloadAbortRefs.current[modelId];
      }
    },
    [addToast, refreshStorageAndModels]
  );

  const cancelModelDownload = useCallback((modelId: string) => {
    downloadAbortRefs.current[modelId]?.abort();
  }, []);

  const deleteModel = useCallback(
    async (modelId: string) => {
      const model = getWhisperModel(modelId);
      await deleteModelFromCache(model);
      await refreshStorageAndModels();
      addToast({ type: 'info', title: `${model.name} removed from browser cache` });
    },
    [addToast, refreshStorageAndModels]
  );

  return (
    <StudioContext.Provider
      value={{
        currentPage,
        navigate,
        uploadMode,
        setUploadMode,
        projects,
        activeProject,
        sourceFile,
        sourceUrl,
        settings,
        capabilities,
        storageEstimate,
        modelStatuses,
        toasts,
        isReady,
        addToast,
        dismissToast,
        createProject,
        openProject,
        renameProject,
        removeProject,
        clearHistory,
        attachVideoToProject,
        removeVideoFromProject,
        updateActiveProject,
        updateSettings,
        refreshStorageAndModels,
        downloadModel,
        cancelModelDownload,
        deleteModel,
      }}
    >
      {children}
    </StudioContext.Provider>
  );
}

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error('useStudio must be used inside StudioProvider');
  return ctx;
}
