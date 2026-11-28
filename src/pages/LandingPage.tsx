import {
  ArrowRight,
  Scissors,
  Subtitles,
  Crop,
  Cpu,
  Palette,
  Download,
  ShieldCheck,
  Film,
  Mic,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';

const FEATURES = [
  {
    num: '01.',
    title: 'AI Clip Detection',
    icon: Scissors,
    span: 'md:col-span-2',
    description:
      'Analyzes speech continuity, sentence completion, audio energy peaks, silence pauses, and visual scene transitions to surface structured vertical clip candidates without random guessing.',
  },
  {
    num: '02.',
    title: 'Automatic Subtitles',
    icon: Subtitles,
    span: 'md:col-span-1',
    description:
      'Runs local Whisper speech recognition in a Web Worker with word-level timestamps, multi-language support, inline editing, and SRT/VTT export.',
  },
  {
    num: '03.',
    title: 'Smart Vertical Cropping',
    icon: Crop,
    span: 'md:col-span-1',
    description:
      'Supports Center Crop, MediaPipe Face Focus tracking with smooth damping, Manual drag framing, Blurred Background fit, and Split Layout.',
  },
  {
    num: '04.',
    title: 'Browser-Based Video Processing',
    icon: Cpu,
    span: 'md:col-span-2',
    description:
      'Powered by WebAssembly FFmpeg, Web Audio API, Canvas, and MediaPipe directly on your CPU. Your raw footage never leaves your computer.',
  },
  {
    num: '05.',
    title: 'Custom Subtitle Styles',
    icon: Palette,
    span: 'md:col-span-1',
    description:
      'Switch between 8 curated templates including Karaoke Highlight, Bold Yellow, and Clean Documentary—or tune colors, fonts, safe-area position, and outline thickness.',
  },
  {
    num: '06.',
    title: 'Free Local Exports',
    icon: Download,
    span: 'md:col-span-2',
    description:
      'Render real MP4 (H.264/AAC) or WebM clips with burned-in captions, download individual SRT/VTT files, or bundle all clips into a local ZIP archive with zero subscription fees.',
  },
];

export function LandingPage() {
  const { navigate } = useStudio();

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[#090B10] text-[#F5F7FF] flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 h-16 border-b border-white/[0.08] bg-[#090B10]/90 backdrop-blur-md">
        <div className="max-w-[1280px] mx-auto h-full px-6 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => navigate('landing')}
            className="font-display font-bold text-lg tracking-tight text-[#F5F7FF] whitespace-nowrap shrink-0"
          >
            FreeClipMaker
          </button>

          <nav aria-label="Primary" className="hidden md:flex items-center gap-7 text-sm font-medium text-[#929BAD]">
            <button
              type="button"
              onClick={() => scrollToSection('features')}
              className="hover:text-[#F5F7FF] transition-colors whitespace-nowrap shrink-0"
            >
              Features
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('workflow')}
              className="hover:text-[#F5F7FF] transition-colors whitespace-nowrap shrink-0"
            >
              Workflow
            </button>
            <button
              type="button"
              onClick={() => navigate('privacy')}
              className="hover:text-[#F5F7FF] transition-colors whitespace-nowrap shrink-0"
            >
              Privacy
            </button>
            <button
              type="button"
              onClick={() => navigate('dashboard')}
              className="hover:text-[#F5F7FF] transition-colors whitespace-nowrap shrink-0"
            >
              Dashboard
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => navigate('dashboard')}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#7965FF] text-white hover:bg-[#8B79FF] transition-colors whitespace-nowrap shrink-0"
            >
              Start Creating
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section className="max-w-[1280px] mx-auto px-6 pt-14 pb-20 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <p className="text-xs font-medium tracking-wide text-[#24D6A5]">
                One Long Video. Unlimited Possibilities.
              </p>

              <h1
                className="font-display font-extrabold tracking-tight text-[#F5F7FF] leading-[1.08]"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.75rem)', textWrap: 'balance' }}
              >
                Your Long Videos Deserve More Views.
              </h1>

              <p className="text-base sm:text-lg text-[#929BAD] leading-relaxed max-w-xl">
                Turn long videos into engaging vertical clips with automatic captions, smart framing and powerful local video processing.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => navigate('dashboard')}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-lg text-sm font-semibold bg-[#7965FF] text-white hover:bg-[#8B79FF] transition-colors whitespace-nowrap"
                >
                  <span>Start Creating</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('features')}
                  className="px-6 py-3 rounded-lg text-sm font-semibold bg-[#151B27] border border-white/[0.08] text-[#F5F7FF] hover:bg-white/[0.06] transition-colors whitespace-nowrap"
                >
                  Explore Features
                </button>
              </div>

              <div className="pt-4 border-t border-white/[0.08] flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#929BAD]">
                <span>100% On-Device Processing</span>
                <span aria-hidden="true">·</span>
                <span>No Account Required</span>
                <span aria-hidden="true">·</span>
                <span>YouTube Shorts, Reels &amp; TikTok 9:16</span>
              </div>
            </div>

            {/* Original UI-Element Video-to-Shorts Architectural Illustration */}
            <div className="lg:col-span-6">
              <div
                aria-label="Diagram illustrating long horizontal video timeline converting into vertical 9:16 captioned clips"
                className="rounded-2xl bg-[#10141D] border border-white/[0.08] p-5 space-y-4"
              >
                {/* Source 16:9 Timeline Schematic */}
                <div className="rounded-xl bg-[#151B27] border border-white/[0.08] p-4 space-y-3">
                  <div className="flex items-center justify-between text-xs text-[#929BAD]">
                    <span className="font-medium text-[#F5F7FF] flex items-center gap-2">
                      <Film className="w-3.5 h-3.5 text-[#7965FF]" aria-hidden="true" />
                      Source 16:9 Timeline
                    </span>
                    <span className="font-mono tabular-nums">12:40 · 1920×1080</span>
                  </div>

                  {/* Audio waveform & segment highlight bars */}
                  <div className="h-12 rounded-lg bg-[#090B10] border border-white/[0.06] px-2 flex items-center gap-1 overflow-hidden">
                    {[
                      24, 42, 70, 88, 65, 30, 18, 22, 60, 92, 80, 55, 72, 40, 16, 20, 68, 86, 94,
                      76, 48, 28, 14, 58, 82, 74, 62, 34, 20, 66, 84, 50,
                    ].map((h, i) => {
                      const inClip = (i >= 1 && i <= 5) || (i >= 8 && i <= 13) || (i >= 16 && i <= 21);
                      return (
                        <div
                          key={i}
                          className={`flex-1 rounded-xs ${
                            inClip ? 'bg-[#7965FF]' : 'bg-white/15'
                          }`}
                          style={{ height: `${h}%` }}
                        />
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums">
                    <div className="rounded-md bg-[#7965FF]/15 border border-[#7965FF]/30 px-2 py-1 text-[#F5F7FF] text-center whitespace-nowrap">
                      00:18–00:48
                    </div>
                    <div className="rounded-md bg-[#24D6A5]/15 border border-[#24D6A5]/30 px-2 py-1 text-[#F5F7FF] text-center whitespace-nowrap">
                      02:10–02:55
                    </div>
                    <div className="rounded-md bg-[#7965FF]/15 border border-[#7965FF]/30 px-2 py-1 text-[#F5F7FF] text-center whitespace-nowrap">
                      06:04–06:34
                    </div>
                  </div>
                </div>

                {/* Output Vertical 9:16 Frames */}
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { label: 'Face Focus', time: '0:30', caption: 'LOCAL WASM PIPELINE', accent: '#7965FF' },
                    { label: 'Karaoke Sync', time: '0:45', caption: 'NO CLOUD UPLOADS', accent: '#24D6A5' },
                    { label: 'Blur Fit 9:16', time: '0:30', caption: 'EXPORT READY MP4', accent: '#7965FF' },
                  ].map((card) => (
                    <div
                      key={card.label}
                      className="aspect-[9/14] rounded-xl bg-[#151B27] border border-white/[0.08] p-3 flex flex-col justify-between"
                    >
                      <div className="flex items-center justify-between text-[10px] text-[#929BAD]">
                        <span className="truncate">{card.label}</span>
                        <span className="font-mono tabular-nums">{card.time}</span>
                      </div>

                      {/* Face bounding frame schematic */}
                      <div className="flex-1 my-2 rounded-lg bg-[#090B10] border border-white/[0.06] flex items-center justify-center relative">
                        <div
                          className="w-10 h-12 rounded-md border border-dashed"
                          style={{ borderColor: card.accent }}
                        />
                      </div>

                      {/* Synchronized caption plate */}
                      <div className="rounded-md bg-[#090B10] px-2 py-1.5 text-center">
                        <p className="text-[10px] font-bold tracking-tight text-[#F5F7FF] leading-tight">
                          {card.caption}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Workflow Overview */}
        <section id="workflow" className="border-y border-white/[0.08] bg-[#10141D]">
          <div className="max-w-[1280px] mx-auto px-6 py-16">
            <div className="max-w-2xl mb-10">
              <h2 className="font-display font-bold text-2xl sm:text-3xl tracking-tight">
                Built for Real Local Execution
              </h2>
              <p className="text-sm sm:text-base text-[#929BAD] mt-2">
                Every stage runs inside your browser tab using Web Workers, WebAssembly, and IndexedDB—avoiding upload queues, server fees, or third-party cloud retention.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
              {[
                {
                  step: 'Step 01',
                  title: 'Import or Record',
                  desc: 'Drop MP4, MOV, WebM, or MKV files, fetch a CORS-enabled video URL, or capture camera and screen.',
                  icon: Mic,
                },
                {
                  step: 'Step 02',
                  title: 'Transcribe & Analyze',
                  desc: 'Extract 16 kHz audio, run local Whisper speech-to-text, detect scene cuts, and score candidate intervals.',
                  icon: Cpu,
                },
                {
                  step: 'Step 03',
                  title: 'Reframe & Style',
                  desc: 'Trim handles on the timeline, position 9:16 speaker crops, and pick from 8 synchronized subtitle templates.',
                  icon: Palette,
                },
                {
                  step: 'Step 04',
                  title: 'Render & Export',
                  desc: 'Encode MP4 or WebM locally via FFmpeg.wasm with burned captions, SRT/VTT files, and ZIP batch export.',
                  icon: Download,
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.step}
                    className="rounded-xl bg-[#151B27] border border-white/[0.08] p-5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between text-xs text-[#929BAD]">
                      <span className="font-mono tabular-nums">{item.step}</span>
                      <Icon className="w-4 h-4 text-[#7965FF]" aria-hidden="true" />
                    </div>
                    <h3 className="font-display font-semibold text-base text-[#F5F7FF]">
                      {item.title}
                    </h3>
                    <p className="text-xs text-[#929BAD] leading-relaxed">{item.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Feature Asymmetric Bento Grid */}
        <section id="features" className="max-w-[1280px] mx-auto px-6 py-20">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <h2 className="font-display font-bold text-2xl sm:text-3xl tracking-tight">
                Core Capabilities
              </h2>
              <p className="text-sm sm:text-base text-[#929BAD] mt-2 max-w-xl">
                Complete browser-native tooling for converting podcasts, tutorials, and talks into short vertical edits.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('dashboard')}
              className="inline-flex items-center gap-2 text-sm font-semibold text-[#24D6A5] hover:underline whitespace-nowrap shrink-0"
            >
              <span>Open Studio Dashboard</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <div
                  key={f.num}
                  className={`${f.span} rounded-xl bg-[#151B27] border border-white/[0.08] p-6 flex flex-col justify-between gap-4`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs text-[#929BAD] tabular-nums">{f.num}</span>
                    <Icon className="w-5 h-5 text-[#7965FF]" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="font-display font-bold text-lg text-[#F5F7FF]">{f.title}</h3>
                    <p className="text-sm text-[#929BAD] mt-2 leading-relaxed">{f.description}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Local Privacy & Zero-Cost Architecture Note */}
        <section className="max-w-[1280px] mx-auto px-6 pb-20">
          <div className="rounded-2xl bg-[#10141D] border border-white/[0.08] p-6 sm:p-8 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#24D6A5]">
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                <span>Private by Architecture</span>
              </div>
              <h2 className="font-display font-bold text-xl sm:text-2xl">
                Video processing happens strictly on your device.
              </h2>
              <p className="text-sm text-[#929BAD] leading-relaxed">
                FreeClipMaker never uploads your videos to remote servers or paid AI APIs. Speech models are downloaded only when you request them and cached locally in your browser. Performance depends on your device RAM and CPU.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => navigate('privacy')}
                className="px-4 py-2.5 rounded-lg text-sm font-medium bg-[#151B27] border border-white/[0.08] hover:bg-white/[0.06] transition-colors whitespace-nowrap"
              >
                Read Privacy &amp; Limits
              </button>
              <button
                type="button"
                onClick={() => navigate('new-project')}
                className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#7965FF] text-white hover:bg-[#8B79FF] transition-colors whitespace-nowrap"
              >
                Create Project
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/[0.08] bg-[#090B10]">
        <div className="max-w-[1280px] mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#929BAD]">
          <span>FreeClipMaker · Local Browser Video-to-Shorts Studio</span>
          <div className="flex items-center gap-6">
            <button type="button" onClick={() => navigate('dashboard')} className="hover:text-[#F5F7FF]">
              Dashboard
            </button>
            <button type="button" onClick={() => navigate('settings')} className="hover:text-[#F5F7FF]">
              Settings
            </button>
            <button type="button" onClick={() => navigate('privacy')} className="hover:text-[#F5F7FF]">
              About &amp; Privacy
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
