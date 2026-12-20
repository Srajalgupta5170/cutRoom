# Cutroom Studio

A browser-first video editor prototype built with React, TypeScript, Vite, Zustand, and browser media APIs.

## Run locally

Use a current Node.js version supported by Vite 8. From this directory:

```bash
npm install
npm run dev
```

Open the local URL printed by Vite, normally `http://localhost:5173/`. Use `localhost` rather than `127.0.0.1`; the dev server can bind to IPv6 localhost.

Create a production build with `npm run build`. Run the configured linter with `npm run lint`. There is not yet a dedicated automated test suite. A current Chrome or Edge browser is recommended for preview and export.

## Editing workflow

1. Import one or more local video clips from Media.
2. Select clips on the timeline to trim, split, remove, reorder, and undo or redo edits.
3. Use Effects for the 24-filter library, filter intensity, and brightness, contrast, and saturation adjustments.
4. Add one music track from the CC0/public-domain catalog or import an audio file. In Music, adjust bass, mid, and treble with the three-band equalizer; trim and fade the track in its properties.
5. Add a title overlay from Text, then use Export to render a 1080p, 30 fps video locally.

## Features

- Multiple video clips with preview playback, timeline seeking, trimming, splitting, deletion, reordering, and undo/redo.
- Preview volume, mute, and playback-speed controls. Playback speed changes the preview; it is not a speed-ramp or export-time remapping control.
- 24 CSS filters in six groups, with search, favorites, per-clip settings, intensity, and brightness/contrast/saturation adjustments.
- Music catalog search and 15-second previews. Catalog results are restricted to CC0 or public-domain candidates; check each source page before publishing. Device-imported audio is user-provided and is not license-checked.
- A per-track three-band equalizer: bass shelf at 120 Hz, mid peak at 1 kHz, and treble shelf at 6 kHz. Each band ranges from -12 dB to +12 dB. The same Web Audio processing is used for preview and export.
- Music trim, fade-in, and fade-out controls.
- Classic and clean title styles, rendered in the preview and export.
- Persistent light/dark theme and filter favorites. Project media and edits remain in the current page session only.
- Responsive phone layout with mobile Properties and panel views.
- Local 1080p/30 fps Canvas and MediaRecorder export. The app prefers a format the current browser reports as both recordable and playable, then falls back to a recordable format.

## Technology

- React and TypeScript for the editor interface and interactions.
- Zustand for in-memory clips, music, timeline state, and edit history.
- HTML video/audio elements and the File API for local media import and preview.
- CSS filters for preview and Canvas 2D for the rendered video frames.
- Web Audio API `BiquadFilterNode` and `GainNode` for music EQ and level/fade processing.
- Canvas `captureStream()` and `MediaRecorder` for local export.
- Wikimedia Commons API for the open-license catalog; `lucide-react` for interface icons.

## Data and limitations

Media is processed in the browser and is not uploaded. Filter favorites and the theme use browser storage; project name, imported files, timeline edits, music, and equalizer settings are session-only and are cleared on refresh. Accounts, cloud projects, server-side rendering, WebCodecs, captions, transitions, keyframes, speed ramps, LUT import, and AI tools are not implemented.
