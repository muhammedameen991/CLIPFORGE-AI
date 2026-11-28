import React, { useState } from 'react';
import { Upload, AlertTriangle } from 'lucide-react';
import { probeVideoMetadata, validateVideoFile } from '../engine/video-loader';
import { useStudio } from '../context/StudioContext';

export function ReattachVideoPrompt() {
  const { activeProject, attachVideoToProject, navigate, addToast } = useStudio();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    const check = validateVideoFile(file);
    if (!check.valid) {
      setError(check.error || 'Invalid video file.');
      return;
    }
    setLoading(true);
    try {
      const { metadata, objectUrl } = await probeVideoMetadata(file, file.name, 'upload');
      await attachVideoToProject(file, metadata, objectUrl);
      addToast({ type: 'success', title: 'Video re-attached', message: file.name });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load video.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="cf-surface rounded-xl p-6 max-w-xl mx-auto text-center space-y-4">
      <div className="w-11 h-11 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center mx-auto">
        <AlertTriangle className="w-5 h-5" aria-hidden="true" />
      </div>
      <div className="space-y-1.5">
        <h2 className="font-display font-bold text-lg">
          {activeProject?.videoMeta
            ? `Re-attach "${activeProject.videoMeta.fileName}"`
            : 'No video attached to this project'}
        </h2>
        <p className="text-sm text-[#525D73] dark:text-[#929BAD]">
          {activeProject?.videoMeta
            ? 'This project metadata was loaded from IndexedDB, but the source video binary is not cached locally. Select the original video file or upload a new one.'
            : 'Upload a video file or record one in the Live Recording Studio to begin editing.'}
        </p>
      </div>

      {error && <p className="text-xs text-rose-400">{error}</p>}

      <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
        <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-[#7965FF] text-white hover:bg-[#6852F5] transition-colors">
          <Upload className="w-4 h-4" aria-hidden="true" />
          <span>{loading ? 'Loading video…' : 'Select Local Video'}</span>
          <input
            type="file"
            accept="video/*,.mp4,.mov,.webm,.mkv"
            onChange={handleFile}
            className="sr-only"
            disabled={loading}
          />
        </label>
        <button
          type="button"
          onClick={() => navigate('recorder')}
          className="px-4 py-2 rounded-lg text-sm font-medium bg-black/5 dark:bg-white/[0.06] hover:bg-black/10 dark:hover:bg-white/[0.12] transition-colors"
        >
          Open Recording Studio
        </button>
      </div>
    </div>
  );
}
