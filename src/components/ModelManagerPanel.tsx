import { Download, Trash2, XCircle, RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';
import { WHISPER_MODELS } from '../engine/transcription';
import { useStudio } from '../context/StudioContext';
import { formatBytes } from '../utils/format';

interface ModelManagerPanelProps {
  compact?: boolean;
}

export function ModelManagerPanel({ compact = false }: ModelManagerPanelProps) {
  const {
    settings,
    modelStatuses,
    storageEstimate,
    updateSettings,
    downloadModel,
    cancelModelDownload,
    deleteModel,
  } = useStudio();

  const availableBytes =
    storageEstimate.supported && storageEstimate.quotaBytes > 0
      ? Math.max(0, storageEstimate.quotaBytes - storageEstimate.usageBytes)
      : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#525D73] dark:text-[#929BAD]">
        <span>
          Models download on demand and remain cached locally in your browser Cache API.
        </span>
        {availableBytes !== null && (
          <span className="font-mono tabular-nums">
            Available browser storage: {formatBytes(availableBytes)}
          </span>
        )}
      </div>

      <div className={`grid gap-3 ${compact ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'}`}>
        {WHISPER_MODELS.map((model) => {
          const status = modelStatuses[model.id];
          const isSelected = settings.selectedWhisperModel === model.id;
          const isDownloaded = Boolean(status?.downloaded);
          const isDownloading = Boolean(status?.downloading);

          return (
            <div
              key={model.id}
              className={`rounded-xl p-4 transition-colors cf-surface ${
                isSelected ? 'ring-1 ring-[#7965FF]' : ''
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-[#111625] dark:text-[#F5F7FF] truncate">
                      {model.name}
                    </h3>
                  </div>
                  <p className="text-xs text-[#525D73] dark:text-[#929BAD] mt-0.5 font-mono tabular-nums">
                    {model.sizeLabel} · {model.multilingual ? 'Multilingual (99 languages)' : 'English only'} · {model.license}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => updateSettings({ selectedWhisperModel: model.id })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    isSelected
                      ? 'bg-[#7965FF] text-white'
                      : 'bg-black/5 dark:bg-white/[0.06] text-[#111625] dark:text-[#F5F7FF] hover:bg-black/10 dark:hover:bg-white/[0.12]'
                  }`}
                >
                  {isSelected ? 'Active Model' : 'Select'}
                </button>
              </div>

              <p className="text-xs text-[#525D73] dark:text-[#929BAD] mt-2 leading-relaxed">
                {model.description}
              </p>

              {isDownloading && (
                <div className="mt-3 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#929BAD] truncate max-w-[75%]">
                      {status.statusText}
                    </span>
                    <span className="font-mono tabular-nums text-[#7965FF]">
                      {status.progress}%
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-black/10 dark:bg-white/[0.08] overflow-hidden">
                    <div
                      className="h-full bg-[#7965FF] transition-all duration-200"
                      style={{ width: `${status.progress}%` }}
                    />
                  </div>
                </div>
              )}

              {status?.error && (
                <div className="mt-2.5 flex items-start gap-2 text-xs text-rose-400">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{status.error}</span>
                </div>
              )}

              <div className="mt-3.5 pt-3 border-t border-black/10 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs">
                  {isDownloaded ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#24D6A5]" aria-hidden="true" />
                      <span className="text-[#24D6A5] font-medium">
                        Cached ({formatBytes(status.cachedBytes || model.sizeBytesApprox)})
                      </span>
                    </>
                  ) : isDownloading ? (
                    <span className="text-[#7965FF] font-medium">Downloading…</span>
                  ) : (
                    <span className="text-[#525D73] dark:text-[#929BAD]">Not downloaded</span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {isDownloading ? (
                    <button
                      type="button"
                      onClick={() => cancelModelDownload(model.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-rose-500/15 text-rose-400 hover:bg-rose-500/25 transition-colors whitespace-nowrap"
                    >
                      <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      Cancel
                    </button>
                  ) : isDownloaded ? (
                    <>
                      <button
                        type="button"
                        onClick={() => downloadModel(model.id)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-black/5 dark:bg-white/[0.06] hover:bg-black/10 dark:hover:bg-white/[0.12] transition-colors whitespace-nowrap"
                      >
                        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                        Re-download
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteModel(model.id)}
                        aria-label={`Delete ${model.name}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-rose-400 hover:bg-rose-500/10 transition-colors whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Delete
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => downloadModel(model.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#7965FF] text-white hover:bg-[#6852F5] transition-colors whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      Download Model
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
