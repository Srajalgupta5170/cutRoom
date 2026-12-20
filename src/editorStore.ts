import { create } from 'zustand'
import type { FilterAdjustments } from './filterLibrary'

export interface EqualizerSettings {
  bass: number
  mid: number
  treble: number
}

export const DEFAULT_EQUALIZER: EqualizerSettings = { bass: 0, mid: 0, treble: 0 }

export interface Clip {
  id: string
  name: string
  url: string
  thumbnail: string
  duration: number
  trimStart: number
  trimEnd: number
  size: number
  filterId?: string
  filterIntensity?: number
  filterAdjustments?: FilterAdjustments
}

export interface MusicAsset {
  name: string
  url: string
  duration: number
  size: number
  id?: string
  artist?: string
  mood?: string
  category?: string
  sourceName?: string
  sourcePage?: string
  licenseName?: string
  licenseUrl?: string
  creditText?: string
  requiresCredit?: boolean
  trimStart?: number
  trimEnd?: number
  fadeIn?: number
  fadeOut?: number
  equalizer?: EqualizerSettings
}

interface Snapshot {
  clips: Clip[]
  selectedClipId: string | null
}

interface EditorState {
  clips: Clip[]
  selectedClipId: string | null
  playhead: number
  seekVersion: number
  playing: boolean
  zoom: number
  music: MusicAsset | null
  titleText: string
  undoStack: Snapshot[]
  redoStack: Snapshot[]
  addClips: (clips: Clip[]) => void
  setMusic: (music: MusicAsset | null) => void
  updateMusic: (updates: Partial<MusicAsset>) => void
  selectClip: (id: string | null) => void
  removeClip: (id: string) => void
  reorderClip: (id: string, targetId: string) => void
  splitAtPlayhead: () => void
  updateTrim: (id: string, edge: 'start' | 'end', value: number) => void
  updateClipAppearance: (id: string, updates: Pick<Clip, 'filterId' | 'filterIntensity' | 'filterAdjustments'>) => void
  seekTo: (position: number) => void
  setPlayhead: (position: number) => void
  setPlaying: (playing: boolean) => void
  setZoom: (zoom: number) => void
  setTitleText: (text: string) => void
  undo: () => void
  redo: () => void
}

function saveHistory(state: EditorState, clips: Clip[], selectedClipId = state.selectedClipId) {
  return {
    clips,
    selectedClipId,
    undoStack: [...state.undoStack, { clips: state.clips, selectedClipId: state.selectedClipId }].slice(-60),
    redoStack: [],
  }
}

export const useEditorStore = create<EditorState>((set, get) => ({
  clips: [],
  selectedClipId: null,
  playhead: 0,
  seekVersion: 0,
  playing: false,
  zoom: 52,
  music: null,
  titleText: '',
  undoStack: [],
  redoStack: [],
  addClips: (newClips) => set((state) => ({
    ...saveHistory(state, [...state.clips, ...newClips], newClips.at(-1)?.id ?? state.selectedClipId),
    playhead: state.clips.reduce((total, clip) => total + clip.trimEnd - clip.trimStart, 0),
    seekVersion: state.seekVersion + 1,
  })),
  setMusic: (music) => set({ music }),
  updateMusic: (updates) => set((state) => state.music ? { music: { ...state.music, ...updates } } : state),
  selectClip: (id) => set({ selectedClipId: id }),
  removeClip: (id) => set((state) => {
    const removedIndex = state.clips.findIndex((clip) => clip.id === id)
    const removedStart = state.clips.slice(0, removedIndex).reduce((total, clip) => total + clip.trimEnd - clip.trimStart, 0)
    const removedDuration = state.clips[removedIndex]?.trimEnd - state.clips[removedIndex]?.trimStart || 0
    const clips = state.clips.filter((clip) => clip.id !== id)
    return {
      ...saveHistory(state, clips, state.selectedClipId === id ? clips[0]?.id ?? null : state.selectedClipId),
      playhead: Math.min(state.playhead > removedStart ? state.playhead - removedDuration : state.playhead, clips.reduce((total, clip) => total + clip.trimEnd - clip.trimStart, 0)),
      seekVersion: state.seekVersion + 1,
    }
  }),
  reorderClip: (id, targetId) => set((state) => {
    const from = state.clips.findIndex((clip) => clip.id === id)
    const to = state.clips.findIndex((clip) => clip.id === targetId)
    if (from < 0 || to < 0 || from === to) return state
    const clips = [...state.clips]
    const [moved] = clips.splice(from, 1)
    clips.splice(to, 0, moved)
    return saveHistory(state, clips)
  }),
  splitAtPlayhead: () => {
    const state = get()
    let start = 0
    const index = state.clips.findIndex((clip) => {
      const end = start + clip.trimEnd - clip.trimStart
      const containsPlayhead = state.playhead > start + 0.1 && state.playhead < end - 0.1
      if (!containsPlayhead) start = end
      return containsPlayhead
    })
    if (index < 0) return
    const clip = state.clips[index]
    const splitAt = clip.trimStart + state.playhead - start
    const first = { ...clip, trimEnd: splitAt }
    const second = { ...clip, id: crypto.randomUUID(), trimStart: splitAt, name: `${clip.name} (split)` }
    const clips = [...state.clips]
    clips.splice(index, 1, first, second)
    set(saveHistory(state, clips, second.id))
  },
  updateTrim: (id, edge, value) => set((state) => {
    const clips = state.clips.map((clip) => {
      if (clip.id !== id) return clip
      const safeValue = Math.max(0, Math.min(clip.duration, value))
      if (edge === 'start') return { ...clip, trimStart: Math.min(safeValue, clip.trimEnd - 0.1) }
      return { ...clip, trimEnd: Math.max(safeValue, clip.trimStart + 0.1) }
    })
    return saveHistory(state, clips)
  }),
  updateClipAppearance: (id, updates) => set((state) => {
    if (!state.clips.some((clip) => clip.id === id)) return state
    return saveHistory(state, state.clips.map((clip) => clip.id === id ? { ...clip, ...updates } : clip))
  }),
  seekTo: (position) => set((state) => ({ playhead: Math.max(0, position), seekVersion: state.seekVersion + 1 })),
  setPlayhead: (position) => set({ playhead: Math.max(0, position) }),
  setPlaying: (playing) => set({ playing }),
  setZoom: (zoom) => set({ zoom: Math.max(28, Math.min(100, zoom)) }),
  setTitleText: (titleText) => set({ titleText }),
  undo: () => set((state) => {
    const previous = state.undoStack.at(-1)
    if (!previous) return state
    return { ...previous, undoStack: state.undoStack.slice(0, -1), redoStack: [...state.redoStack, { clips: state.clips, selectedClipId: state.selectedClipId }] }
  }),
  redo: () => set((state) => {
    const next = state.redoStack.at(-1)
    if (!next) return state
    return { ...next, undoStack: [...state.undoStack, { clips: state.clips, selectedClipId: state.selectedClipId }], redoStack: state.redoStack.slice(0, -1) }
  }),
}))