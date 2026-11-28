import React, { useState } from 'react';
import { Upload, Video, Link2, Globe, ArrowRight } from 'lucide-react';
import { StudioLayout } from '../components/StudioLayout';
import { useStudio } from '../context/StudioContext';
import { SUBTITLE_TEMPLATES } from '../engine/subtitle-engine';
import { TRANSCRIPTION_LANGUAGES } from '../engine/transcription';
import type { CropMode, SubtitleTemplateId } from '../types';

export function NewProjectPage() {
  const { settings, createProject, updateActiveProject, setUploadMode } = useStudio();

  const [title, setTitle] = useState(`Project ${new Date().toLocaleDateString()}`);
  const [duration, setDuration] = useState<15 | 30 | 45 | 60 | 90>(settings.defaultClipDuration);
  const [language, setLanguage] = useState('auto');
  const [cropMode, setCropMode] = useState<CropMode>(settings.defaultCropMode);
  const [subtitleTemplate, setSubtitleTemplate] = useState<SubtitleTemplateId>(
    settings.defaultSubtitleTemplate
  );
  const [destination, setDestination] = useState<'upload' | 'url' | 'embed' | 'recorder'>('upload');
  const [submitting, setSubmitting] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || submitting) return;
    setSubmitting(true);
    try {
      if (destination === 'url') {
        setUploadMode('url');
      } else if (destination === 'embed') {
        setUploadMode('embed');
      } else if (destination === 'upload') {
        setUploadMode('file');
      }
      await createProject(title.trim(), destination === 'recorder' ? 'recorder' : 'upload');
      await updateActiveProject((prev) => ({
        ...prev,
        transcriptLanguage: language,
        analysisConfig: {
          ...prev.analysisConfig,
          targetDuration: duration,
          minDuration: Math.max(10, Math.round(duration * 0.65)),
          maxDuration: Math.min(120, Math.round(duration * 1.3)),
          language,
        },
      }));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <StudioLayout
      title="New Project"
      subtitle="Set up your project configuration before importing or recording video"
    >
      <form onSubmit={handleCreate} className="max-w-2xl mx-auto cf-surface rounded-2xl p-6 space-y-6">
        <div className="space-y-1.5">
          <label htmlFor="project-title" className="block text-sm font-semibold">
            Project Title
          </label>
          <input
            id="project-title"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Founder Interview Episode 12"
            className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1] focus:outline-none focus:border-[#7965FF]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="target-duration" className="block text-sm font-semibold">
              Target Clip Duration
            </label>
            <select
              id="target-duration"
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value) as 15 | 30 | 45 | 60 | 90)}
              className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1] focus:outline-none focus:border-[#7965FF]"
            >
              <option value={15}>15 seconds</option>
              <option value={30}>30 seconds</option>
              <option value={45}>45 seconds</option>
              <option value={60}>60 seconds</option>
              <option value={90}>90 seconds</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="spoken-lang" className="block text-sm font-semibold">
              Spoken Language
            </label>
            <select
              id="spoken-lang"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1] focus:outline-none focus:border-[#7965FF]"
            >
              {TRANSCRIPTION_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="default-crop" className="block text-sm font-semibold">
              Default Vertical Framing
            </label>
            <select
              id="default-crop"
              value={cropMode}
              onChange={(e) => setCropMode(e.target.value as CropMode)}
              className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1] focus:outline-none focus:border-[#7965FF]"
            >
              <option value="face-focus">Face Focus (MediaPipe)</option>
              <option value="center">Center Crop</option>
              <option value="manual">Manual Position</option>
              <option value="fit-blur">Fit with Blurred Background</option>
              <option value="fit-solid">Fit with Solid Background</option>
              <option value="split">Split Layout (Face + Full Frame)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="default-template" className="block text-sm font-semibold">
              Subtitle Template
            </label>
            <select
              id="default-template"
              value={subtitleTemplate}
              onChange={(e) => setSubtitleTemplate(e.target.value as SubtitleTemplateId)}
              className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-black/5 dark:bg-[#090B10] border border-black/10 dark:border-white/[0.1] focus:outline-none focus:border-[#7965FF]"
            >
              {SUBTITLE_TEMPLATES.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-2">
          <span className="block text-sm font-semibold">Video Source</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setDestination('upload')}
              className={`p-4 rounded-xl border text-left flex items-center gap-3 transition-colors ${
                destination === 'upload'
                  ? 'border-[#7965FF] bg-[#7965FF]/10'
                  : 'border-black/10 dark:border-white/[0.08] hover:bg-black/5 dark:hover:bg-white/[0.04]'
              }`}
            >
              <Upload className="w-5 h-5 text-[#7965FF] shrink-0" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold">Upload File</p>
                <p className="text-xs text-[#525D73] dark:text-[#929BAD]">MP4, MOV, WebM</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setDestination('url')}
              className={`p-4 rounded-xl border text-left flex items-center gap-3 transition-colors ${
                destination === 'url'
                  ? 'border-[#24D6A5] bg-[#24D6A5]/10'
                  : 'border-black/10 dark:border-white/[0.08] hover:bg-black/5 dark:hover:bg-white/[0.04]'
              }`}
            >
              <Link2 className="w-5 h-5 text-[#24D6A5] shrink-0" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold">Direct URL</p>
                <p className="text-xs text-[#525D73] dark:text-[#929BAD]">CORS MP4 / WebM</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setDestination('embed')}
              className={`p-4 rounded-xl border text-left flex items-center gap-3 transition-colors ${
                destination === 'embed'
                  ? 'border-[#7965FF] bg-[#7965FF]/10'
                  : 'border-black/10 dark:border-white/[0.08] hover:bg-black/5 dark:hover:bg-white/[0.04]'
              }`}
            >
              <Globe className="w-5 h-5 text-[#7965FF] shrink-0" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold">Embed &amp; Capture</p>
                <p className="text-xs text-[#525D73] dark:text-[#929BAD]">YouTube / Vimeo Embed</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setDestination('recorder')}
              className={`p-4 rounded-xl border text-left flex items-center gap-3 transition-colors ${
                destination === 'recorder'
                  ? 'border-[#24D6A5] bg-[#24D6A5]/10'
                  : 'border-black/10 dark:border-white/[0.08] hover:bg-black/5 dark:hover:bg-white/[0.04]'
              }`}
            >
              <Video className="w-5 h-5 text-[#24D6A5] shrink-0" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold">Record</p>
                <p className="text-xs text-[#525D73] dark:text-[#929BAD]">Camera or Screen</p>
              </div>
            </button>
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            disabled={submitting || !title.trim()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#7965FF] text-white hover:bg-[#6852F5] disabled:opacity-50 transition-colors"
          >
            <span>{submitting ? 'Creating…' : 'Create Project & Continue'}</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </form>
    </StudioLayout>
  );
}
