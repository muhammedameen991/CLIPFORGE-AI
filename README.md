# FreeClipMaker

**One Long Video. Unlimited Possibilities.**

FreeClipMaker is a privacy-first, browser-based AI video-to-shorts editing studio. All audio extraction, speech recognition, scene detection, face tracking, vertical reframing, subtitle rendering, and MP4/WebM encoding execute locally on your device using WebAssembly, Web Workers, Canvas, Web Audio API, and IndexedDB—with zero external processing servers, paid APIs, or account requirements.

## Core Capabilities

- **Local Video Import & Live Recording**: Drag-and-drop MP4, MOV, WebM, and MKV files, or record camera and microphone directly via `getUserMedia` + `MediaRecorder`.
- **On-Device Speech Recognition**: Local Whisper inference via `@huggingface/transformers` (ONNX Runtime Web) inside a dedicated Web Worker, with explicit user-initiated model downloads, Cache API storage, multilingual support (English, Malayalam, Hindi, Arabic, Tamil, Spanish, French, German, Japanese), and SRT/VTT export.
- **Deterministic AI Clip Detection**: Combines transcript cues, sentence completeness, audio RMS activity, silence boundaries, visual scene cuts, and optional MediaPipe Face Detection with overlap deduplication.
- **Smart Vertical Framing**: Center Crop, MediaPipe Face Focus with smooth keyframe damping, Manual Drag Crop, Blurred Background Fit, Solid Background Fit, and Split Layout.
- **Clip & Subtitle Editors**: Interactive timeline with trim handles, zoom, undo/redo history, 8 subtitle templates (including word-level Karaoke Highlight), and custom typography/color/safe-area controls.
- **Local Export Center**: Render MP4 (H.264/AAC) or WebM clips via lazy-loaded `@ffmpeg/ffmpeg` (with MediaRecorder fallback), export standalone `.srt`/`.vtt` files, or bundle multiple clips into a `.zip` archive via `JSZip`.
- **Low-Memory Mode**: Built-in optimizations for 8 GB RAM / Core i3 systems.

## Local Installation

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

### Build & Unit Tests

```bash
# Run pure logic unit tests
npx --yes tsx --test src/**/*.test.ts

# Typecheck and production build
npm run lint
npm run build
```

## Deployment

### Vercel (Static Deployment)

This repository includes `vercel.json` configured for static Vite output (`dist/`) and credentialless cross-origin isolation headers:

1. Push the repository to GitHub.
2. Import the repository in [Vercel](https://vercel.com/).
3. Keep the default Vite preset (`npm run build`, output directory `dist`).
4. Deploy—no serverless functions or environment secrets are required.

### GitHub Pages

1. Build with `npm run build` (set `base` in `vite.config.ts` to `/<repo-name>/` if deploying to a project subpath).
2. Publish the `dist/` directory via GitHub Actions or `gh-pages`.

## Browser Compatibility

| Feature | Chrome / Edge (Desktop) | Firefox (Desktop) | Mobile Browsers |
| :--- | :--- | :--- | :--- |
| Local Video Upload & Preview | Full | Full | Full |
| Live Camera/Mic Recording | Full | Full | Supported (HTTPS) |
| Whisper WASM Transcription | Full | Full | Memory-limited |
| FFmpeg.wasm MP4 Rendering | Full (single-thread core) | Full (single-thread core) | Best on short clips |
| MediaPipe Face Detection | Full | Full | Supported |
| IndexedDB Persistence | Full | Full | Supported |

**Hardware Recommendation**: For 15–30 minute source videos, desktop Chrome or Firefox with 8 GB+ RAM is recommended. Enable **Low-Memory Mode** in Settings on lower-spec laptops.
