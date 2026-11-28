import { Trash2, RefreshCw } from 'lucide-react';
import { StudioLayout } from '../components/StudioLayout';
import { ModelManagerPanel } from '../components/ModelManagerPanel';
import { useStudio } from '../context/StudioContext';
import { SUBTITLE_TEMPLATES } from '../engine/subtitle-engine';
import { formatBytes } from '../utils/format';
import type { AppSettings, CropMode, ResolutionPreset, SubtitleTemplateId } from '../types';

export function SettingsPage() {
  const {
    settings,
    storageEstimate,
    projects,
    updateSettings,
    clearHistory,
    refreshStorageAndModels,
    addToast,
  } = useStudio();

  return (
    <StudioLayout
      title="Settings"
      subtitle="Configure local defaults, performance optimization, speech models, and browser storage"
    >
      <div className="max-w-4xl mx-auto space-y-6">
        {/* General & Defaults */}
        <section className="cf-surface rounded-2xl p-6 space-y-5">
          <h2 className="font-display font-bold text-base">Appearance &amp; Editor Defaults</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="set-theme" className="block text-xs text-[#525D73] dark:text-[#929BAD]">
                Theme
              </label>
              <select
                id="set-theme"
                value={settings.theme}
                onChange={(e) =>
                  updateSettings({ theme: e.target.value as AppSettings['theme'] })
                }
                className="w-full px-3 py-2 rounded-lg text-sm bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1]"
              >
                <option value="dark">Dark (Default)</option>
                <option value="light">Light</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="set-lang" className="block text-xs text-[#525D73] dark:text-[#929BAD]">
                Interface Language
              </label>
              <select
                id="set-lang"
                value={settings.uiLanguage}
                onChange={(e) =>
                  updateSettings({ uiLanguage: e.target.value as AppSettings['uiLanguage'] })
                }
                className="w-full px-3 py-2 rounded-lg text-sm bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1]"
              >
                <option value="en">English</option>
                <option value="ml">Malayalam</option>
                <option value="hi">Hindi</option>
                <option value="ar">Arabic</option>
                <option value="ta">Tamil</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="set-res" className="block text-xs text-[#525D73] dark:text-[#929BAD]">
                Default Export Resolution
              </label>
              <select
                id="set-res"
                value={settings.defaultResolution}
                onChange={(e) =>
                  updateSettings({ defaultResolution: e.target.value as ResolutionPreset })
                }
                className="w-full px-3 py-2 rounded-lg text-sm bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1]"
              >
                <option value="1080p">1080p (1080×1920)</option>
                <option value="720p">720p (720×1280)</option>
                <option value="original">Original Height</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="set-dur" className="block text-xs text-[#525D73] dark:text-[#929BAD]">
                Default Clip Duration
              </label>
              <select
                id="set-dur"
                value={settings.defaultClipDuration}
                onChange={(e) =>
                  updateSettings({
                    defaultClipDuration: Number(e.target.value) as AppSettings['defaultClipDuration'],
                  })
                }
                className="w-full px-3 py-2 rounded-lg text-sm bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1]"
              >
                <option value={15}>15 seconds</option>
                <option value={30}>30 seconds</option>
                <option value={45}>45 seconds</option>
                <option value={60}>60 seconds</option>
                <option value={90}>90 seconds</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="set-crop" className="block text-xs text-[#525D73] dark:text-[#929BAD]">
                Default Crop Mode
              </label>
              <select
                id="set-crop"
                value={settings.defaultCropMode}
                onChange={(e) =>
                  updateSettings({ defaultCropMode: e.target.value as CropMode })
                }
                className="w-full px-3 py-2 rounded-lg text-sm bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1]"
              >
                <option value="face-focus">Face Focus</option>
                <option value="center">Center Crop</option>
                <option value="manual">Manual Crop</option>
                <option value="fit-blur">Fit with Blurred Background</option>
                <option value="fit-solid">Fit with Solid Background</option>
                <option value="split">Split Layout</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="set-tpl" className="block text-xs text-[#525D73] dark:text-[#929BAD]">
                Default Subtitle Template
              </label>
              <select
                id="set-tpl"
                value={settings.defaultSubtitleTemplate}
                onChange={(e) =>
                  updateSettings({
                    defaultSubtitleTemplate: e.target.value as SubtitleTemplateId,
                  })
                }
                className="w-full px-3 py-2 rounded-lg text-sm bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1]"
              >
                {SUBTITLE_TEMPLATES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* Performance & Low-Memory Mode */}
        <section className="cf-surface rounded-2xl p-6 space-y-4">
          <h2 className="font-display font-bold text-base">Performance &amp; Privacy Storage</h2>

          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.lowMemoryMode}
              onChange={(e) => {
                updateSettings({ lowMemoryMode: e.target.checked });
                addToast({
                  type: 'info',
                  title: e.target.checked ? 'Low-Memory Mode enabled' : 'Low-Memory Mode disabled',
                });
              }}
              className="mt-1 rounded accent-[#7965FF]"
            />
            <div>
              <span className="text-sm font-semibold">Low-Memory Mode (Recommended for 8 GB RAM / Core i3)</span>
              <p className="text-xs text-[#525D73] dark:text-[#929BAD] mt-0.5 leading-relaxed">
                Reduces live preview canvas resolution, caps 1080p renders to 720p, samples fewer scene/face frames, and limits batch clip count to prevent out-of-memory browser tab crashes.
              </p>
            </div>
          </label>

          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.storeVideoInIndexedDB}
              onChange={(e) => updateSettings({ storeVideoInIndexedDB: e.target.checked })}
              className="mt-1 rounded accent-[#7965FF]"
            />
            <div>
              <span className="text-sm font-semibold">Cache Uploaded Videos in Local IndexedDB</span>
              <p className="text-xs text-[#525D73] dark:text-[#929BAD] mt-0.5 leading-relaxed">
                Allows reopening projects without re-selecting the local video file (for videos under 500 MB, or 180 MB in Low-Memory Mode). Disable to keep only metadata in IndexedDB.
              </p>
            </div>
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-black/10 dark:border-white/[0.06]">
            <div className="space-y-1.5">
              <label htmlFor="set-max-size" className="block text-xs text-[#525D73] dark:text-[#929BAD]">
                Maximum Import File / URL Size
              </label>
              <select
                id="set-max-size"
                value={settings.maxImportSizeMb}
                onChange={(e) =>
                  updateSettings({ maxImportSizeMb: Number(e.target.value) })
                }
                className="w-full px-3 py-2 rounded-lg text-sm bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1]"
              >
                <option value={250}>250 MB (Strict Low-RAM)</option>
                <option value={500}>500 MB (Safe Laptop Default)</option>
                <option value={1024}>1024 MB (1 GB)</option>
                <option value={2048}>2048 MB (2 GB)</option>
                <option value={4096}>4096 MB (4 GB Browser Max)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="set-max-dur" className="block text-xs text-[#525D73] dark:text-[#929BAD]">
                Recommended Video Duration Limit
              </label>
              <select
                id="set-max-dur"
                value={settings.maxVideoDurationMin}
                onChange={(e) =>
                  updateSettings({ maxVideoDurationMin: Number(e.target.value) })
                }
                className="w-full px-3 py-2 rounded-lg text-sm bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1]"
              >
                <option value={15}>15 minutes</option>
                <option value={30}>30 minutes</option>
                <option value={60}>60 minutes</option>
                <option value={120}>120 minutes</option>
              </select>
            </div>
          </div>
        </section>

        {/* Model Manager */}
        <section className="cf-surface rounded-2xl p-6 space-y-4">
          <h2 className="font-display font-bold text-base">Local Speech Recognition Models</h2>
          <ModelManagerPanel />
        </section>

        {/* Storage Management */}
        <section className="cf-surface rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-base">Local Storage Management</h2>
              <p className="text-xs text-[#525D73] dark:text-[#929BAD] font-mono tabular-nums mt-0.5">
                {storageEstimate.supported
                  ? `Used: ${formatBytes(storageEstimate.usageBytes)} / Quota: ${formatBytes(storageEstimate.quotaBytes)} · ${projects.length} stored projects`
                  : `${projects.length} stored projects`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={refreshStorageAndModels}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-black/5 dark:bg-white/[0.06]"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={clearHistory}
                disabled={projects.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-rose-400 hover:bg-rose-500/10 disabled:opacity-40"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Clear All Projects</span>
              </button>
            </div>
          </div>
        </section>
      </div>
    </StudioLayout>
  );
}
