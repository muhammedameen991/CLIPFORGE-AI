import { ShieldCheck, Cpu, HardDrive, Camera, AlertTriangle } from 'lucide-react';
import { StudioLayout } from '../components/StudioLayout';
import { useStudio } from '../context/StudioContext';

export function PrivacyPage() {
  const { capabilities } = useStudio();

  const capRows = [
    { name: 'WebAssembly (FFmpeg & Whisper)', supported: capabilities.webAssembly },
    { name: 'Web Workers (Background ASR)', supported: capabilities.webWorkers },
    { name: 'IndexedDB (Local Project Persistence)', supported: capabilities.indexedDB },
    { name: 'Cache API (Local Model Weights)', supported: capabilities.cacheApi },
    { name: 'MediaRecorder API (Live Studio)', supported: capabilities.mediaRecorder },
    { name: 'getUserMedia (Camera & Mic)', supported: capabilities.getUserMedia },
    { name: 'getDisplayMedia (Screen Recording)', supported: capabilities.getDisplayMedia },
    { name: 'Origin Private File System (OPFS)', supported: capabilities.opfs },
    { name: 'WebCodecs VideoEncoder', supported: capabilities.webCodecs },
    { name: 'Cross-Origin Isolated (SharedArrayBuffer)', supported: capabilities.crossOriginIsolated },
  ];

  return (
    <StudioLayout
      title="About & Privacy"
      subtitle="Zero-cost local architecture, open-source licenses, permissions, and hardware limits"
    >
      <div className="max-w-4xl mx-auto space-y-6">
        <section className="cf-surface rounded-2xl p-6 space-y-3">
          <div className="flex items-center gap-2 text-[#24D6A5] text-sm font-semibold">
            <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            <span>100% Client-Side Video Processing</span>
          </div>
          <h2 className="font-display font-bold text-lg">Your videos never leave your device</h2>
          <p className="text-sm text-[#525D73] dark:text-[#929BAD] leading-relaxed">
            FreeClipMaker runs audio extraction, speech recognition, scene detection, face detection, subtitle compositing, and MP4/WebM encoding directly in your web browser. No video files, audio tracks, or transcripts are uploaded to any external backend, cloud storage, or paid AI API.
          </p>
        </section>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <section className="cf-surface rounded-2xl p-5 space-y-2.5">
            <div className="flex items-center gap-2 font-display font-semibold text-base">
              <Cpu className="w-4 h-4 text-[#7965FF]" aria-hidden="true" />
              <span>Model Downloads &amp; Licenses</span>
            </div>
            <p className="text-xs text-[#525D73] dark:text-[#929BAD] leading-relaxed">
              Speech recognition models (OpenAI Whisper ONNX weights via Hugging Face Transformers.js, MIT License) and FFmpeg.wasm / MediaPipe Vision WASM binaries (Apache-2.0 / LGPL-2.1) are fetched only on demand from public CDNs and cached locally in your browser. Nothing is silently downloaded in the background.
            </p>
          </section>

          <section className="cf-surface rounded-2xl p-5 space-y-2.5">
            <div className="flex items-center gap-2 font-display font-semibold text-base">
              <HardDrive className="w-4 h-4 text-[#24D6A5]" aria-hidden="true" />
              <span>Local Storage &amp; Deletion</span>
            </div>
            <p className="text-xs text-[#525D73] dark:text-[#929BAD] leading-relaxed">
              Projects, clips, and preferences are stored in browser IndexedDB. Cached speech weights are stored in the Cache API. You can delete individual projects, clear all history, or delete cached models at any time from History or Settings. Clearing your browser site data also removes all local projects.
            </p>
          </section>

          <section className="cf-surface rounded-2xl p-5 space-y-2.5">
            <div className="flex items-center gap-2 font-display font-semibold text-base">
              <Camera className="w-4 h-4 text-[#7965FF]" aria-hidden="true" />
              <span>Browser Permissions</span>
            </div>
            <p className="text-xs text-[#525D73] dark:text-[#929BAD] leading-relaxed">
              Camera and microphone permissions are requested strictly when you initialize the Live Recording Studio. No background capture occurs, and permissions can be revoked anytime via your browser address bar.
            </p>
          </section>

          <section className="cf-surface rounded-2xl p-5 space-y-2.5">
            <div className="flex items-center gap-2 font-display font-semibold text-base">
              <AlertTriangle className="w-4 h-4 text-amber-400" aria-hidden="true" />
              <span>Device &amp; Heuristic Limitations</span>
            </div>
            <p className="text-xs text-[#525D73] dark:text-[#929BAD] leading-relaxed">
              Browser WebAssembly rendering is CPU- and RAM-bound. On 8 GB RAM laptops (e.g. Core i3) or mobile devices, enable Low-Memory Mode in Settings and work with shorter segments. Heuristic clip scoring detects speech continuity and scene transitions—it does not guarantee social media views or virality.
            </p>
          </section>
        </div>

        <section className="cf-surface rounded-2xl p-6 space-y-4">
          <h2 className="font-display font-bold text-base">Current Browser Runtime Diagnostics</h2>
          <div className="divide-y divide-black/10 dark:divide-white/[0.06]">
            {capRows.map((row) => (
              <div key={row.name} className="py-2.5 flex items-center justify-between text-xs">
                <span className="text-[#111625] dark:text-[#F5F7FF] font-medium">{row.name}</span>
                <span
                  className={`font-mono ${
                    row.supported ? 'text-[#24D6A5]' : 'text-amber-400'
                  }`}
                >
                  {row.supported ? 'Available' : 'Unavailable / Fallback'}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </StudioLayout>
  );
}
