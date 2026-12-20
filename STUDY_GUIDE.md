# Cutroom Studio Study Guide

This guide maps each current editor feature to the technology that powers it and the source files to read first.

## Feature map

| Feature | Tools and APIs | Main source | What to study |
| --- | --- | --- | --- |
| App shell and panels | React, TypeScript, Lucide icons, CSS | `src/App.tsx`, `src/App.css`, `src/sunsetTheme.css` | Component state, event handlers, responsive layout, accessible labels |
| Dev server and build | Vite 8, TypeScript project build | `package.json`, `vite.config.ts`, `tsconfig*.json` | `npm run dev`, `npm run build`, and `npm run lint` |
| Project and edit history | Zustand | `src/editorStore.ts` | Store actions, snapshots, undo/redo, clip ordering |
| Video import | File API, `URL.createObjectURL`, HTML video metadata, Canvas thumbnail | `src/App.tsx` | `getVideoMetadata`, import validation, thumbnail generation |
| Preview playback | HTML `<video>` and `<audio>` elements | `src/App.tsx` | Active clip lookup, playhead synchronization, trim boundaries |
| Timeline editing | React events, HTML drag/drop, Zustand history | `src/App.tsx`, `src/editorStore.ts` | Split, trim, delete, reorder, selection, and seeking |
| Video looks | CSS `filter`, shared filter composition, Canvas 2D context filters | `src/filterLibrary.ts`, `src/FilterLibraryPanel.tsx`, `src/App.tsx` | Filter definitions, intensity scaling, per-clip values, preview/export parity |
| Open-license music | Wikimedia Commons API, `fetch`, HTML audio preview | `src/musicCatalog.ts`, `src/MusicLibrary.tsx` | Catalog filtering, license metadata, source links, device imports |
| Music equalizer | Web Audio API `BiquadFilterNode` and `GainNode` | `src/App.tsx`, `src/MusicLibrary.tsx`, `src/editorStore.ts` | Low shelf at 120 Hz, peaking mid at 1 kHz, high shelf at 6 kHz; per-track settings from -12 to +12 dB |
| Music trims and fades | HTML audio timing, Web Audio gain automation | `src/App.tsx`, `src/editorStore.ts` | Track boundaries, fade envelopes, and gain updates |
| Title overlay | React/CSS preview overlay, Canvas 2D text | `src/App.tsx`, `src/App.css`, `src/sunsetTheme.css` | Title style state and export drawing |
| Video export | Canvas `captureStream()`, Web Audio API, `MediaRecorder`, Blob URLs | `src/App.tsx` | Frame rendering, audio mixing, MIME capability selection, download lifetime |
| Theme and favorites | CSS variables, `localStorage` | `src/App.tsx`, `src/FilterLibraryPanel.tsx`, `src/sunsetTheme.css` | Persistent presentation preferences versus session-only edit data |

## Equalizer signal path

The selected music asset stores three gain values in `MusicAsset.equalizer`. The Music panel edits those values and the Zustand store keeps them for the current page session. During preview, the audio element feeds a low-shelf, peaking, and high-shelf filter chain, then a gain node connected to the audio destination. During export, a matching chain processes the music source before it is mixed into the MediaRecorder stream. Music trim and fade controls adjust playback position and gain; the equalizer changes tone, not overall loudness.

## Suggested reading order

1. `src/editorStore.ts` to understand the data model and edit history.
2. `src/App.tsx` to follow import, preview, timeline, audio processing, and export.
3. `src/MusicLibrary.tsx` and `src/musicCatalog.ts` to understand catalog search, licensing labels, and equalizer controls.
4. `src/filterLibrary.ts` and `src/FilterLibraryPanel.tsx` to study filter composition and per-clip adjustments.
5. `src/sunsetTheme.css` and `src/App.css` to trace the visual system and responsive layout.

## Local checks

From the `client` directory:

```bash
npm run build
npm run lint
npm run dev
```

There is no dedicated test runner configured yet. A useful manual check is to import a short MP4 and an audio file, adjust EQ, play the timeline, export, then import the exported file back into the editor.