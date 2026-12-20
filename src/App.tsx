import { useEffect, useEffectEvent, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import {
  AudioLines, Clapperboard, ChevronDown, CircleHelp, Download, ExternalLink, Film, FolderOpen,
  Gauge, ImagePlus, Layers3, Minus, Music2, Pause, Play, Plus, Redo2,
  Scissors, Settings2, Sparkles, Split, Sun, Moon, Trash2, Type,
  Undo2, Volume2, VolumeX, X,
} from 'lucide-react'
import './App.css'
import './sunsetTheme.css'
import { FilterLibraryPanel } from './FilterLibraryPanel'
import { MusicLibrary } from './MusicLibrary'
import { DEFAULT_EQUALIZER, useEditorStore, type Clip, type EqualizerSettings, type MusicAsset } from './editorStore'
import { composeFilterCss, VIDEO_FILTERS, type FilterAdjustments, type VideoFilter } from './filterLibrary'
import type { CatalogTrack } from './musicCatalog'

type Panel = 'media' | 'music' | 'text' | 'effects'
const defaultAdjustments: FilterAdjustments = { brightness: 100, contrast: 100, saturation: 100 }

function formatTime(seconds: number) {
  const safeSeconds = Math.max(0, seconds)
  const minutes = Math.floor(safeSeconds / 60)
  const remainder = Math.floor(safeSeconds % 60)
  const frames = Math.floor((safeSeconds % 1) * 30)
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}:${String(frames).padStart(2, '0')}`
}

function getMusicGain(track: MusicAsset, position: number) {
  const start = track.trimStart ?? 0
  const end = track.trimEnd ?? track.duration
  const localTime = Math.max(0, position)
  const length = Math.max(0.01, end - start)
  const fadeIn = Math.max(0, track.fadeIn ?? 0)
  const fadeOut = Math.max(0, track.fadeOut ?? 0)
  const fadeInGain = fadeIn > 0 ? Math.min(1, localTime / fadeIn) : 1
  const fadeOutGain = fadeOut > 0 ? Math.min(1, Math.max(0, (length - localTime) / fadeOut)) : 1
  return Math.min(fadeInGain, fadeOutGain)
}

interface EqualizerNodes {
  bass: BiquadFilterNode
  mid: BiquadFilterNode
  treble: BiquadFilterNode
  output: GainNode
}

interface PreviewAudioGraph {
  context: AudioContext
  nodes: EqualizerNodes
}

function connectEqualizer(context: AudioContext, source: AudioNode, destination: AudioNode, settings: EqualizerSettings) {
  const bass = context.createBiquadFilter()
  bass.type = 'lowshelf'
  bass.frequency.value = 120
  const mid = context.createBiquadFilter()
  mid.type = 'peaking'
  mid.frequency.value = 1000
  mid.Q.value = 0.8
  const treble = context.createBiquadFilter()
  treble.type = 'highshelf'
  treble.frequency.value = 6000
  const output = context.createGain()
  source.connect(bass)
  bass.connect(mid)
  mid.connect(treble)
  treble.connect(output)
  output.connect(destination)
  const nodes = { bass, mid, treble, output }
  setEqualizer(nodes, context, settings)
  return nodes
}

function setEqualizer(nodes: EqualizerNodes, context: AudioContext, settings: EqualizerSettings) {
  nodes.bass.gain.setTargetAtTime(settings.bass, context.currentTime, 0.02)
  nodes.mid.gain.setTargetAtTime(settings.mid, context.currentTime, 0.02)
  nodes.treble.gain.setTargetAtTime(settings.treble, context.currentTime, 0.02)
}

function locateClip(clips: Clip[], position: number) {
  let start = 0
  for (const clip of clips) {
    const duration = clip.trimEnd - clip.trimStart
    if (position < start + duration || clip === clips.at(-1)) return { clip, start, duration }
    start += duration
  }
  return null
}

function getVideoMetadata(file: File): Promise<Clip | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const video = document.createElement('video')
    video.preload = 'metadata'
    let settled = false
    const timeoutId = window.setTimeout(() => fail(), 8000)
    const cleanup = () => {
      window.clearTimeout(timeoutId)
      video.removeEventListener('durationchange', probeDuration)
      video.removeEventListener('seeked', probeDuration)
      video.onerror = null
      video.onloadedmetadata = null
    }
    const fail = () => {
      if (settled) return
      settled = true
      cleanup()
      URL.revokeObjectURL(url)
      resolve(null)
    }
    const finish = (duration: number) => {
      if (settled) return
      if (!Number.isFinite(duration) || duration <= 0) {
        fail()
        return
      }
      settled = true
      cleanup()
      const createClip = () => {
        let thumbnail = ''
        try {
          const canvas = document.createElement('canvas')
          canvas.width = 320
          canvas.height = 180
          canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height)
          thumbnail = canvas.toDataURL('image/jpeg', 0.72)
        } catch {
          thumbnail = ''
        }
        video.pause()
        video.removeAttribute('src')
        video.load()
        resolve({ id: crypto.randomUUID(), name: file.name, url, thumbnail, duration, trimStart: 0, trimEnd: duration, size: file.size, filterId: 'natural', filterIntensity: 0, filterAdjustments: defaultAdjustments })
      }
      video.currentTime = 0
      if (video.readyState >= 2) createClip()
      else video.addEventListener('loadeddata', createClip, { once: true })
    }
    function probeDuration() {
      if (Number.isFinite(video.duration) && video.duration > 0) finish(video.duration)
    }
    video.onloadedmetadata = () => {
      if (Number.isFinite(video.duration) && video.duration > 0) {
        finish(video.duration)
        return
      }
      if (video.duration === Infinity) {
        video.addEventListener('durationchange', probeDuration)
        video.addEventListener('seeked', probeDuration)
        try { video.currentTime = Number.MAX_SAFE_INTEGER } catch { fail() }
        return
      }
      fail()
    }
    video.onerror = fail
    video.src = url
  })
}

function getAudioMetadata(file: File) {
  return new Promise<{ name: string; url: string; duration: number; size: number } | null>((resolve) => {
    const url = URL.createObjectURL(file)
    const audio = new Audio()
    audio.preload = 'metadata'
    audio.onloadedmetadata = () => resolve({ name: file.name, url, duration: audio.duration, size: file.size })
    audio.onerror = () => {
      URL.revokeObjectURL(url)
      resolve(null)
    }
    audio.src = url
  })
}

function App() {
  const clips = useEditorStore((state) => state.clips)
  const selectedClipId = useEditorStore((state) => state.selectedClipId)
  const playhead = useEditorStore((state) => state.playhead)
  const playing = useEditorStore((state) => state.playing)
  const zoom = useEditorStore((state) => state.zoom)
  const music = useEditorStore((state) => state.music)
  const titleText = useEditorStore((state) => state.titleText)
  const undoStack = useEditorStore((state) => state.undoStack)
  const redoStack = useEditorStore((state) => state.redoStack)
  const seekVersion = useEditorStore((state) => state.seekVersion)
  const addClips = useEditorStore((state) => state.addClips)
  const setMusic = useEditorStore((state) => state.setMusic)
  const updateMusic = useEditorStore((state) => state.updateMusic)
  const selectClip = useEditorStore((state) => state.selectClip)
  const removeClip = useEditorStore((state) => state.removeClip)
  const reorderClip = useEditorStore((state) => state.reorderClip)
  const splitAtPlayhead = useEditorStore((state) => state.splitAtPlayhead)
  const updateTrim = useEditorStore((state) => state.updateTrim)
  const updateClipAppearance = useEditorStore((state) => state.updateClipAppearance)
  const seekTo = useEditorStore((state) => state.seekTo)
  const setPlayhead = useEditorStore((state) => state.setPlayhead)
  const setPlaying = useEditorStore((state) => state.setPlaying)
  const setZoom = useEditorStore((state) => state.setZoom)
  const setTitleText = useEditorStore((state) => state.setTitleText)
  const undo = useEditorStore((state) => state.undo)
  const redo = useEditorStore((state) => state.redo)

  const [panel, setPanel] = useState<Panel>('media')
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false)
  const [mobilePropertiesOpen, setMobilePropertiesOpen] = useState(false)
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try { return localStorage.getItem('cutroom-theme') === 'light' ? 'light' : 'dark' }
    catch { return 'dark' }
  })
  const [filterId, setFilterId] = useState('natural')
  const [filterIntensity, setFilterIntensity] = useState(0)
  const [filterAdjustments, setFilterAdjustments] = useState<FilterAdjustments>(defaultAdjustments)
  const [titleStyle, setTitleStyle] = useState<'classic' | 'clean'>('classic')
  const [projectName, setProjectName] = useState('Sunday in the city')
  const [helpOpen, setHelpOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [musicSelected, setMusicSelected] = useState(false)
  const [draggedClipId, setDraggedClipId] = useState<string | null>(null)
  const [isExporting, setIsExporting] = useState(false)
  const [exportProgress, setExportProgress] = useState(0)
  const [exportMessage, setExportMessage] = useState('')
  const [muted, setMuted] = useState(false)
  const [volume, setVolume] = useState(0.85)
  const [playbackRate, setPlaybackRate] = useState(1)
  const videoRef = useRef<HTMLVideoElement>(null)
  const audioRef = useRef<HTMLAudioElement>(null)
  const previewAudioGraphRef = useRef<PreviewAudioGraph | null>(null)
  const videoInputRef = useRef<HTMLInputElement>(null)
  const audioInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#1b1326' : '#fff6ef')
    try { localStorage.setItem('cutroom-theme', theme) } catch { /* Storage can be unavailable in private contexts. */ }
  }, [theme])

  const totalDuration = clips.reduce((total, clip) => total + clip.trimEnd - clip.trimStart, 0)
  const clipInfo = locateClip(clips, playhead)
  const activeClip = clipInfo?.clip
  const activeClipStart = clipInfo?.start ?? 0
  const activeClipDuration = clipInfo?.duration ?? 0
  const activeClipRef = useRef(activeClip)
  activeClipRef.current = activeClip
  const playheadRef = useRef(playhead)
  playheadRef.current = playhead
  const selectedClip = clips.find((clip) => clip.id === selectedClipId) ?? null
  const appearanceClip = selectedClip ?? activeClip ?? null
  const currentFilterId = appearanceClip?.filterId ?? filterId
  const currentFilterIntensity = appearanceClip?.filterIntensity ?? filterIntensity
  const currentAdjustments = appearanceClip?.filterAdjustments ?? filterAdjustments
  const musicEqualizer = music?.equalizer ?? DEFAULT_EQUALIZER
  const previewFilter = composeFilterCss(VIDEO_FILTERS.find((filter) => filter.id === currentFilterId), currentFilterIntensity, currentAdjustments)
  const selectedIndex = selectedClip ? clips.findIndex((clip) => clip.id === selectedClip.id) : -1
  const rulerMarks = useMemo(() => {
    const markCount = Math.max(7, Math.ceil(Math.max(totalDuration, 30) / 5) + 1)
    return Array.from({ length: Math.min(markCount, 100) }, (_, index) => index * 5)
  }, [totalDuration])

  function getPreviewAudioGraph() {
    const audio = audioRef.current
    if (!audio || !('AudioContext' in window)) return null
    if (previewAudioGraphRef.current) return previewAudioGraphRef.current
    const context = new AudioContext()
    try {
      const source = context.createMediaElementSource(audio)
      const nodes = connectEqualizer(context, source, context.destination, music?.equalizer ?? DEFAULT_EQUALIZER)
      nodes.output.gain.value = muted ? 0 : volume * 0.72
      previewAudioGraphRef.current = { context, nodes }
      return previewAudioGraphRef.current
    } catch {
      void context.close()
      return null
    }
  }

  function updatePreviewMusicGain(position?: number) {
    const audio = audioRef.current
    if (!audio || !music) return
    const trackPosition = position ?? Math.max(0, audio.currentTime - (music.trimStart ?? 0))
    const gain = muted ? 0 : volume * 0.72 * getMusicGain(music, trackPosition)
    const graph = previewAudioGraphRef.current
    if (graph) {
      audio.volume = 1
      audio.muted = false
      graph.nodes.output.gain.setTargetAtTime(gain, graph.context.currentTime, 0.02)
    } else {
      audio.volume = gain
      audio.muted = muted
    }
  }

  function choosePanel(nextPanel: Panel) {
    setMobilePropertiesOpen(false)
    setPanel(nextPanel)
    setMobilePanelOpen((isOpen) => panel === nextPanel ? !isOpen : true)
  }

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const currentClip = activeClipRef.current
    if (!currentClip) {
      video.pause()
      video.removeAttribute('src')
      video.load()
      return
    }
    if (video.dataset.clipId !== currentClip.id) {
      video.dataset.clipId = currentClip.id
      video.src = currentClip.url
      video.load()
    }
    const syncPosition = () => {
      const latestClip = activeClipRef.current
      if (!latestClip) return
      const localTime = latestClip.trimStart + Math.max(0, playheadRef.current - activeClipStart)
      video.currentTime = Math.min(localTime, latestClip.trimEnd)
    }
    if (video.readyState >= 1) syncPosition()
    else video.addEventListener('loadedmetadata', syncPosition, { once: true })
    return () => video.removeEventListener('loadedmetadata', syncPosition)
  }, [activeClip?.id, activeClip?.url, activeClip?.trimStart, activeClipStart, seekVersion])

  useEffect(() => {
    const video = videoRef.current
    const audio = audioRef.current
    if (video) video.volume = volume
    if (video) video.muted = muted
    if (audio && music) {
      const position = Math.max(0, audio.currentTime - (music.trimStart ?? 0))
      const gain = muted ? 0 : volume * 0.72 * getMusicGain(music, position)
      const graph = previewAudioGraphRef.current
      if (graph) {
        audio.volume = 1
        audio.muted = false
        graph.nodes.output.gain.setTargetAtTime(gain, graph.context.currentTime, 0.02)
      } else {
        audio.volume = gain
        audio.muted = muted
      }
    }
  }, [muted, volume, music])

  useEffect(() => () => {
    void previewAudioGraphRef.current?.context.close()
    previewAudioGraphRef.current = null
  }, [])

  useEffect(() => {
    const graph = previewAudioGraphRef.current
    if (graph) setEqualizer(graph.nodes, graph.context, musicEqualizer)
  }, [musicEqualizer])

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = playbackRate
  }, [playbackRate])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target
      if (target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable="true"]')) return
      const modifier = event.metaKey || event.ctrlKey
      if (modifier && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        if (event.shiftKey) redo()
        else undo()
      } else if (modifier && event.key.toLowerCase() === 'y') {
        event.preventDefault()
        redo()
      } else if (event.code === 'Space' && clips.length) {
        event.preventDefault()
        if (playhead >= totalDuration) seekTo(0)
        setPlaying(!useEditorStore.getState().playing)
      } else if ((event.key === 'Delete' || event.key === 'Backspace') && selectedClipId) {
        removeClip(selectedClipId)
      } else if (event.key === 'Escape') {
        setHelpOpen(false)
        setExportOpen(false)
        setMobilePanelOpen(false)
        setMobilePropertiesOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [clips.length, playhead, redo, removeClip, seekTo, selectedClipId, setPlaying, totalDuration, undo])

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    if (!music?.url) {
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      return
    }
    audio.crossOrigin = 'anonymous'
    audio.src = music.url
    audio.load()
    const seekToTrim = () => { audio.currentTime = music.trimStart ?? 0 }
    if (audio.readyState >= 1) seekToTrim()
    else audio.addEventListener('loadedmetadata', seekToTrim, { once: true })
    return () => audio.removeEventListener('loadedmetadata', seekToTrim)
  }, [music?.url, music?.trimStart])

  const synchronizePlayback = useEffectEvent(() => {
    const video = videoRef.current
    const audio = audioRef.current
    if (playing && activeClip) {
      void video?.play().catch(() => setPlaying(false))
      const trackStart = music?.trimStart ?? 0
      const trackLength = music ? (music.trimEnd ?? music.duration) - trackStart : 0
      if (audio && music && playhead < trackLength) {
        const graph = getPreviewAudioGraph()
        if (graph) void graph.context.resume()
        audio.currentTime = Math.min(trackStart + playhead, music.trimEnd ?? music.duration)
        updatePreviewMusicGain(playhead)
        void audio.play().catch(() => undefined)
      }
    } else {
      video?.pause()
      audio?.pause()
    }
  })

  useEffect(() => {
    synchronizePlayback()
  }, [playing, activeClip?.id])

  const synchronizeMusicSeek = useEffectEvent(() => {
    const audio = audioRef.current
    if (audio && music && !playing) {
      const trackStart = music.trimStart ?? 0
      const trackLength = (music.trimEnd ?? music.duration) - trackStart
      if (playhead < trackLength) {
        audio.currentTime = Math.min(trackStart + playhead, music.trimEnd ?? music.duration)
        updatePreviewMusicGain(playhead)
      }
      else audio.pause()
    }
  })

  useEffect(() => {
    synchronizeMusicSeek()
  }, [seekVersion, music?.url])

  function onMusicTimeUpdate() {
    const audio = audioRef.current
    if (!audio || !music) return
    const trackStart = music.trimStart ?? 0
    const trackEnd = music.trimEnd ?? music.duration
    const position = audio.currentTime - trackStart
    if (audio.currentTime >= trackEnd) {
      audio.pause()
      return
    }
    updatePreviewMusicGain(position)
  }

  function onVideoTimeUpdate() {
    const video = videoRef.current
    if (!video || !activeClip) return
    if (video.currentTime >= activeClip.trimEnd - 0.04) {
      const nextPosition = activeClipStart + activeClipDuration
      if (nextPosition < totalDuration - 0.04) seekTo(nextPosition + 0.001)
      else {
        setPlayhead(totalDuration)
        setPlaying(false)
      }
      return
    }
    setPlayhead(activeClipStart + Math.max(0, video.currentTime - activeClip.trimStart))
  }

  async function importVideos(files: FileList | null) {
    if (!files) return
    const imported = await Promise.all(Array.from(files).filter((file) => file.type.startsWith('video/')).map(getVideoMetadata))
    const validClips = imported.filter((clip): clip is Clip => clip !== null)
    if (validClips.length) addClips(validClips)
    if (validClips.length !== files.length) setExportMessage('Some files could not be opened as video.')
    if (videoInputRef.current) videoInputRef.current.value = ''
  }

  async function importMusic(files: FileList | null) {
    const file = files?.[0]
    if (!file) return
    const asset = await getAudioMetadata(file)
    if (asset) {
      setMusic({
        ...asset,
        id: crypto.randomUUID(),
        artist: 'Your audio',
        category: 'Device import',
        sourceName: 'Device import',
        licenseName: 'User-provided',
        creditText: '',
        requiresCredit: false,
        trimStart: 0,
        trimEnd: asset.duration,
        fadeIn: 0,
        fadeOut: 0,
        equalizer: DEFAULT_EQUALIZER,
      })
      setMusicSelected(true)
      selectClip(null)
    }
    if (audioInputRef.current) audioInputRef.current.value = ''
  }

  function openMusicPicker() {
    const picker = document.createElement('input')
    picker.type = 'file'
    picker.accept = 'audio/*'
    picker.onchange = () => { void importMusic(picker.files) }
    picker.click()
  }

  function addCatalogTrack(track: CatalogTrack) {
    const asset: MusicAsset = {
      id: track.id,
      name: track.title,
      url: track.url,
      duration: track.duration,
      size: 0,
      artist: track.artist,
      mood: track.mood,
      category: track.category,
      sourceName: track.sourceName,
      sourcePage: track.sourcePage,
      licenseName: track.licenseName,
      licenseUrl: track.licenseUrl,
      creditText: track.creditText,
      requiresCredit: track.requiresCredit,
      trimStart: 0,
      trimEnd: track.duration,
      fadeIn: 0,
      fadeOut: 0,
      equalizer: DEFAULT_EQUALIZER,
    }
    setMusic(asset)
    setMusicSelected(true)
    selectClip(null)
    seekTo(0)
  }

  function changeMusicEqualizer(equalizer: EqualizerSettings) {
    if (music) updateMusic({ equalizer })
  }

  function onTimelineClick(event: MouseEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect()
    const gutterWidth = Number.parseFloat(getComputedStyle(event.currentTarget).getPropertyValue('--timeline-gutter')) || 80
    const time = Math.max(0, (event.clientX - bounds.left + event.currentTarget.scrollLeft - gutterWidth) / zoom)
    seekTo(Math.min(time, totalDuration))
  }

  function onClipDrop(targetId: string) {
    if (draggedClipId && draggedClipId !== targetId) reorderClip(draggedClipId, targetId)
    setDraggedClipId(null)
  }

  function applyFilter(filter: VideoFilter) {
    setFilterId(filter.id)
    setFilterIntensity(100)
    if (appearanceClip) updateClipAppearance(appearanceClip.id, { filterId: filter.id, filterIntensity: 100, filterAdjustments: currentAdjustments })
  }

  function changeFilterIntensity(value: number) {
    setFilterIntensity(value)
    if (appearanceClip) updateClipAppearance(appearanceClip.id, { filterId: currentFilterId, filterIntensity: value, filterAdjustments: currentAdjustments })
  }

  function changeFilterAdjustment(key: keyof FilterAdjustments, value: number) {
    const updated = { ...currentAdjustments, [key]: value }
    setFilterAdjustments(updated)
    if (appearanceClip) updateClipAppearance(appearanceClip.id, { filterId: currentFilterId, filterIntensity: currentFilterIntensity, filterAdjustments: updated })
  }

  async function exportVideo() {
    if (!clips.length || isExporting) return
    if (!('MediaRecorder' in window) || !HTMLCanvasElement.prototype.captureStream) {
      setExportMessage('This browser does not support local video export. Try a current version of Chrome or Edge.')
      return
    }
    setPlaying(false)
    setIsExporting(true)
    setExportProgress(0)
    setExportMessage('Preparing render…')
    const canvas = document.createElement('canvas')
    canvas.width = 1920
    canvas.height = 1080
    const context = canvas.getContext('2d')
    if (!context) {
      setIsExporting(false)
      setExportMessage('Could not create the video canvas.')
      return
    }
    const output = canvas.captureStream(30)
    const exportVideo = document.createElement('video')
    exportVideo.playsInline = true
    const exportAudio = music ? new Audio() : null
    if (exportAudio && music) {
      exportAudio.crossOrigin = 'anonymous'
      exportAudio.src = music.url
    }
    const musicStart = music?.trimStart ?? 0
    const musicEnd = music?.trimEnd ?? music?.duration ?? 0
    const musicLength = musicEnd - musicStart
    const audioContext = 'AudioContext' in window ? new AudioContext() : null
    let recorder: MediaRecorder | null = null
    let exportMusicNodes: EqualizerNodes | null = null
    let animationId = 0
    try {
      if (audioContext) {
        const destination = audioContext.createMediaStreamDestination()
        const videoSource = audioContext.createMediaElementSource(exportVideo)
        videoSource.connect(destination)
        if (exportAudio) {
          const musicSource = audioContext.createMediaElementSource(exportAudio)
          exportMusicNodes = connectEqualizer(audioContext, musicSource, destination, music?.equalizer ?? DEFAULT_EQUALIZER)
          exportMusicNodes.output.gain.value = 0.72
          exportAudio.volume = 1
        }
        destination.stream.getAudioTracks().forEach((track) => output.addTrack(track))
        await audioContext.resume()
      }
      const mimeCandidates = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/mp4']
      const mimeType = mimeCandidates.find((candidate) => MediaRecorder.isTypeSupported(candidate) && exportVideo.canPlayType(candidate) !== '')
        ?? mimeCandidates.find((candidate) => MediaRecorder.isTypeSupported(candidate))
      recorder = new MediaRecorder(output, mimeType ? { mimeType } : undefined)
      const chunks: BlobPart[] = []
      const recordingDone = new Promise<Blob>((resolve, reject) => {
        recorder!.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data) }
        recorder!.onstop = () => resolve(new Blob(chunks, { type: recorder!.mimeType || 'video/webm' }))
        recorder!.onerror = () => reject(new Error('The browser could not finish this export.'))
      })
      recorder.start(250)
      let timelineOffset = 0
      for (const clip of clips) {
        const clipFilter = VIDEO_FILTERS.find((filter) => filter.id === clip.filterId) ?? VIDEO_FILTERS.find((filter) => filter.id === filterId)
        const clipIntensity = clip.filterIntensity ?? (clip.filterId ? 0 : filterIntensity)
        const clipAdjustments = clip.filterAdjustments ?? filterAdjustments
        const exportFilter = composeFilterCss(clipFilter, clipIntensity, clipAdjustments)
        exportVideo.src = clip.url
        exportVideo.load()
        await new Promise<void>((resolve, reject) => {
          if (exportVideo.readyState >= 1) resolve()
          else {
            exportVideo.onloadedmetadata = () => resolve()
            exportVideo.onerror = () => reject(new Error(`Could not read ${clip.name}.`))
          }
        })
        exportVideo.currentTime = clip.trimStart
        await new Promise<void>((resolve) => {
          if (Math.abs(exportVideo.currentTime - clip.trimStart) < 0.01) resolve()
          else exportVideo.onseeked = () => resolve()
        })
        if (exportAudio && timelineOffset < musicLength) {
          exportAudio.currentTime = Math.min(musicStart + timelineOffset, musicEnd)
          await exportAudio.play().catch(() => undefined)
        }
        await exportVideo.play()
        while (exportVideo.currentTime < clip.trimEnd && !exportVideo.ended) {
          context.fillStyle = '#090b09'
          context.fillRect(0, 0, canvas.width, canvas.height)
          const scale = Math.max(canvas.width / exportVideo.videoWidth, canvas.height / exportVideo.videoHeight)
          const width = exportVideo.videoWidth * scale
          const height = exportVideo.videoHeight * scale
          context.save()
          context.filter = exportFilter
          context.drawImage(exportVideo, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height)
          context.restore()
          if (titleText) {
            context.font = titleStyle === 'classic' ? '600 58px "DM Sans", sans-serif' : '500 64px "Space Grotesk", sans-serif'
            context.textAlign = 'center'
            context.textBaseline = 'bottom'
            context.fillStyle = 'rgba(0, 0, 0, 0.42)'
            context.fillText(titleText, canvas.width / 2 + 2, canvas.height - 70 + 2, canvas.width - 180)
            context.fillStyle = '#fff'
            context.fillText(titleText, canvas.width / 2, canvas.height - 70, canvas.width - 180)
          }
          const elapsed = timelineOffset + exportVideo.currentTime - clip.trimStart
          setExportProgress(Math.min(99, Math.round((elapsed / totalDuration) * 100)))
          if (exportAudio && music && elapsed < musicLength) {
            const musicGain = 0.72 * getMusicGain(music, elapsed)
            if (audioContext && exportMusicNodes) exportMusicNodes.output.gain.setTargetAtTime(musicGain, audioContext.currentTime, 0.02)
            else exportAudio.volume = musicGain
          }
          await new Promise<void>((resolve) => { animationId = requestAnimationFrame(() => resolve()) })
        }
        exportVideo.pause()
        timelineOffset += clip.trimEnd - clip.trimStart
      }
      if (exportAudio) exportAudio.pause()
      recorder.stop()
      const blob = await recordingDone
      const extension = blob.type.includes('mp4') ? 'mp4' : 'webm'
      const downloadUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = downloadUrl
      link.download = `${projectName.trim() || 'untitled-project'}.${extension}`
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 30_000)
      setExportProgress(100)
      setExportMessage('Export ready')
    } catch (error) {
      if (recorder?.state === 'recording') recorder.stop()
      setExportMessage(error instanceof Error ? error.message : 'Export failed. Try a shorter project.')
    } finally {
      cancelAnimationFrame(animationId)
      exportVideo.pause()
      if (exportAudio) exportAudio.pause()
      output.getTracks().forEach((track) => track.stop())
      await audioContext?.close().catch(() => undefined)
      setIsExporting(false)
    }
  }

  return (
    <main className="editor-shell" data-theme={theme}>
      <header className="topbar">
        <div className="brand-lockup"><div className="brand-mark"><Clapperboard size={17} strokeWidth={2.2} /></div><span className="brand-name">cut<span>room</span></span><span className="brand-divider" /><span className="workspace-label">STUDIO</span></div>
        <div className="project-title-wrap"><input aria-label="Project name" className="project-name" value={projectName} onChange={(event) => setProjectName(event.target.value)} /><span className="saved-status"><i /> Session only</span></div>
        <div className="topbar-actions"><button className="icon-button top-icon" title="Undo" aria-label="Undo" disabled={!undoStack.length} onClick={undo}><Undo2 size={17} /></button><button className="icon-button top-icon" title="Redo" aria-label="Redo" disabled={!redoStack.length} onClick={redo}><Redo2 size={17} /></button><button className="icon-button theme-toggle" title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`} aria-pressed={theme === 'light'} onClick={() => setTheme((value) => value === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}</button><span className="topbar-separator" /><button className="help-button" title="Help" onClick={() => setHelpOpen(true)}><CircleHelp size={17} /><span>Help</span></button><button className="export-button" onClick={() => setExportOpen(true)} disabled={!clips.length || isExporting}><Download size={15} />{isExporting ? `Rendering ${exportProgress}%` : 'Export'}</button></div>
      </header>
      <section className={`workbench ${panel === 'music' ? 'music-open' : ''} ${mobilePanelOpen ? 'mobile-panel-open' : ''} ${mobilePropertiesOpen ? 'mobile-properties-open' : ''}`}>
        <aside className="asset-sidebar">
          <nav className="panel-tabs" aria-label="Editor panels"><button className={panel === 'media' ? 'panel-tab active' : 'panel-tab'} onClick={() => choosePanel('media')}><Film size={17} /><span>Media</span></button><button className={panel === 'music' ? 'panel-tab active' : 'panel-tab'} onClick={() => choosePanel('music')}><Music2 size={17} /><span>Music</span></button><button className={panel === 'text' ? 'panel-tab active' : 'panel-tab'} onClick={() => choosePanel('text')}><Type size={17} /><span>Text</span></button><button className={panel === 'effects' ? 'panel-tab active' : 'panel-tab'} onClick={() => choosePanel('effects')}><Sparkles size={17} /><span>Effects</span></button></nav>
          {panel === 'media' && <div className="sidebar-content"><div className="section-heading"><div><span className="eyebrow">PROJECT</span><h2>Media library</h2></div><button className="icon-button small" title="Import media" onClick={() => videoInputRef.current?.click()}><Plus size={16} /></button></div><button className="import-dropzone" onClick={() => videoInputRef.current?.click()}><span className="drop-icon"><ImagePlus size={20} /></span><span className="drop-title">Import video</span><span className="drop-subtitle">MP4, MOV, WebM</span></button><input ref={videoInputRef} className="visually-hidden" type="file" accept="video/*" multiple onChange={(event) => void importVideos(event.target.files)} /><div className="media-list-heading"><span>Clips <b>{clips.length}</b></span><button className="text-action" onClick={() => audioInputRef.current?.click()}><Plus size={13} /> Add audio</button></div><input ref={audioInputRef} className="visually-hidden" type="file" accept="audio/*" onChange={(event) => void importMusic(event.target.files)} /><div className="media-grid">{clips.map((clip) => <button key={clip.id} className={`media-item ${selectedClipId === clip.id ? 'selected' : ''}`} onClick={() => { selectClip(clip.id); seekTo(clips.slice(0, clips.indexOf(clip)).reduce((sum, item) => sum + item.trimEnd - item.trimStart, 0)) }}><span className="media-thumb" style={{ backgroundImage: clip.thumbnail ? `url(${clip.thumbnail})` : undefined }}><span className="media-duration">{formatTime(clip.trimEnd - clip.trimStart).slice(0, 5)}</span></span><span className="media-name">{clip.name}</span></button>)}{!clips.length && <div className="empty-library"><FolderOpen size={22} /><span>Your imported clips<br />will appear here.</span></div>}</div>{music && <div className="music-asset"><Music2 size={15} /><span>{music.name}</span><button aria-label="Remove music" className="bare-icon" onClick={() => setMusic(null)}><X size={14} /></button></div>}</div>}
          {panel === 'music' && <MusicLibrary onAddTrack={addCatalogTrack} onImportDevice={openMusicPicker} music={music} onEqualizerChange={changeMusicEqualizer} />}
          {panel === 'text' && <div className="sidebar-content"><div className="section-heading"><div><span className="eyebrow">OVERLAY</span><h2>Text</h2></div><Type size={18} /></div><label className="field-label" htmlFor="title-overlay">Title text</label><textarea id="title-overlay" className="text-entry" rows={3} value={titleText} onChange={(event) => setTitleText(event.target.value)} placeholder="Type a title for your video" /><div className="text-style-row"><button className={`style-chip ${titleStyle === 'classic' ? 'active' : ''}`} aria-pressed={titleStyle === 'classic'} onClick={() => setTitleStyle('classic')}>Aa <span>Classic</span></button><button className={`style-chip ${titleStyle === 'clean' ? 'active' : ''}`} aria-pressed={titleStyle === 'clean'} onClick={() => setTitleStyle('clean')}>Aa <span>Clean</span></button></div><p className="panel-note">The title appears over the full edit and is included in export.</p></div>}
          {panel === 'effects' && <FilterLibraryPanel clip={appearanceClip} selectedFilterId={currentFilterId} intensity={currentFilterIntensity} adjustments={currentAdjustments} onSelect={applyFilter} onIntensityChange={changeFilterIntensity} onAdjustmentChange={changeFilterAdjustment} />}
          <div className="sidebar-footer"><Layers3 size={15} /><span>Current session</span><span className="footer-status">Not saved</span></div>
        </aside>
        <section className="stage-area">
          <div className="stage-toolbar"><div className="stage-mode"><span className="mode-dot" /> Preview <span className="toolbar-slash">/</span> <span className="muted">16:9</span></div><div className="stage-tools"><span className="quality-badge">1080p</span><button className="mobile-properties-button" aria-expanded={mobilePropertiesOpen} onClick={() => { setMobilePanelOpen(false); setMobilePropertiesOpen((open) => !open) }}><Settings2 size={14} /><span>Properties</span></button></div></div>
          <div className="preview-well"><div className="preview-frame">{activeClip ? <video ref={videoRef} className="preview-video" playsInline onTimeUpdate={onVideoTimeUpdate} style={{ filter: previewFilter, visibility: 'visible' }} /> : <div className="preview-empty"><div className="preview-empty-mark"><Clapperboard size={25} /></div><span className="preview-empty-title">Your story starts here</span><span className="preview-empty-copy">Add a clip to begin editing</span><button className="preview-import" onClick={() => videoInputRef.current?.click()}><Plus size={15} /> Import media</button></div>}{activeClip && titleText && <div className={`preview-title-overlay title-${titleStyle}`}>{titleText}</div>}<div className="preview-safe-guide" /></div><audio ref={audioRef} crossOrigin="anonymous" onTimeUpdate={onMusicTimeUpdate} /><div className="preview-caption"><span>{activeClip?.name ?? 'No clip selected'}</span><span>{activeClip ? `${selectedIndex >= 0 ? `Clip ${selectedIndex + 1}` : 'Preview'}  ·  ${formatTime(activeClipDuration)}` : 'Add media to your project'}</span></div></div>
          <div className="transport-bar"><div className="transport-left"><button className="icon-button small" title="Toggle audio mute" onClick={() => setMuted((value) => !value)}>{muted ? <VolumeX size={16} /> : <Volume2 size={16} />}</button><input aria-label="Preview volume" className="volume-range" type="range" min="0" max="1" step="0.01" value={volume} onChange={(event) => setVolume(Number(event.target.value))} /><span className="transport-separator" /><button className="icon-button small" title="Change preview speed" onClick={() => setPlaybackRate((rate) => rate >= 2 ? 0.5 : rate + 0.5)}><Gauge size={16} /></button><span className="speed-value">{playbackRate}×</span></div><div className="transport-center"><button className="icon-button transport-play" aria-label={playing ? 'Pause' : 'Play'} onClick={() => { if (!clips.length) return; if (playhead >= totalDuration) seekTo(0); setPlaying(!playing) }}>{playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}</button><span className="transport-time"><strong>{formatTime(playhead)}</strong><span> / </span>{formatTime(totalDuration)}</span></div><div className="transport-right"><button className="icon-button small" title="Add track" onClick={openMusicPicker}><AudioLines size={17} /></button></div></div>
          <section className="timeline-section"><div className="timeline-topline"><div className="timeline-heading"><span>Timeline</span><span className="timeline-duration">{formatTime(totalDuration)}</span></div><div className="timeline-actions"><button className="timeline-tool" title="Split clip at playhead" disabled={!activeClip || playhead <= activeClipStart + 0.1 || playhead >= activeClipStart + activeClipDuration - 0.1} onClick={splitAtPlayhead}><Split size={15} /><span>Split</span></button><button className="timeline-tool" title="Remove selected clip" disabled={!selectedClip} onClick={() => selectedClip && removeClip(selectedClip.id)}><Trash2 size={15} /><span>Delete</span></button><span className="timeline-divider" /><button className="icon-button small" aria-label="Zoom out" onClick={() => setZoom(Math.max(28, zoom - 8))}><Minus size={15} /></button><input aria-label="Timeline zoom" className="zoom-range" type="range" min="28" max="100" value={zoom} onChange={(event) => setZoom(Number(event.target.value))} /><button className="icon-button small" aria-label="Zoom in" onClick={() => setZoom(Math.min(100, zoom + 8))}><Plus size={15} /></button></div></div>
            <div className="timeline-scroller" onClick={onTimelineClick}><div className="timeline-canvas" style={{ width: `${Math.max(620, (Math.max(totalDuration, 30) + 2) * zoom)}px` }}><div className="ruler-row"><div className="track-gutter ruler-gutter"><span>00:00</span></div><div className="ruler-track">{rulerMarks.map((mark) => <span key={mark} className="ruler-mark" style={{ left: `${mark * zoom}px` }}>{mark === 0 ? '' : `${String(Math.floor(mark / 60)).padStart(2, '0')}:${String(mark % 60).padStart(2, '0')}`}</span>)}</div></div>
              <div className="track-row video-track"><div className="track-gutter"><Film size={14} /><span>Video</span></div><div className="track-content">{clips.map((clip) => { const width = Math.max(74, (clip.trimEnd - clip.trimStart) * zoom); return <div key={clip.id} draggable className={`timeline-clip ${selectedClipId === clip.id ? 'selected' : ''} ${draggedClipId === clip.id ? 'dragging' : ''}`} style={{ width: `${width}px` }} onClick={(event) => { event.stopPropagation(); selectClip(clip.id); seekTo(clips.slice(0, clips.indexOf(clip)).reduce((sum, item) => sum + item.trimEnd - item.trimStart, 0)) }} onDragStart={() => setDraggedClipId(clip.id)} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); event.stopPropagation(); onClipDrop(clip.id) }} onDragEnd={() => setDraggedClipId(null)}><div className="clip-thumbnails" style={{ backgroundImage: clip.thumbnail ? `url(${clip.thumbnail})` : undefined }} /><div className="clip-label"><span>{clip.name}</span><span>{formatTime(clip.trimEnd - clip.trimStart).slice(0, 5)}</span></div><span className="clip-handle left" /><span className="clip-handle right" /></div> })}{!clips.length && <button className="track-empty" onClick={(event) => { event.stopPropagation(); videoInputRef.current?.click() }}><Plus size={14} /> Drop video clips here</button>}</div></div>
              <div className="track-row audio-track"><div className="track-gutter"><Music2 size={14} /><span>Audio</span></div><div className="track-content">{music ? <div className={`audio-clip ${musicSelected ? 'selected' : ''}`} style={{ width: `${Math.max(110, Math.min((music.trimEnd ?? music.duration) - (music.trimStart ?? 0), Math.max(totalDuration, 6)) * zoom)}px` }} onClick={(event) => { event.stopPropagation(); setMusicSelected(true); selectClip(null) }}><div className="waveform" aria-hidden="true">{Array.from({ length: 64 }, (_, index) => <i key={index} style={{ height: `${18 + ((index * 19 + music.name.length * 7) % 32)}%` }} />)}</div><span><Music2 size={12} />{music.name}</span><button className="audio-remove" title="Remove audio" onClick={(event) => { event.stopPropagation(); setMusic(null); setMusicSelected(false) }}><X size={13} /></button></div> : <button className="track-empty audio-empty" onClick={(event) => { event.stopPropagation(); openMusicPicker() }}><Plus size={14} /> Add a music track</button>}</div></div>
              {clips.length > 0 && <div className={`playhead-line ${playing ? 'is-playing' : ''}`} style={{ '--playhead-position': `${playhead * zoom}px` } as CSSProperties}><span className="playhead-cap" /></div>}</div></div>
            <div className="timeline-bottom"><span><span className="key-hint">⌘</span> Z to undo</span><span>{clips.length} {clips.length === 1 ? 'clip' : 'clips'}{music ? ' · 1 audio track' : ''}</span></div>
          </section>
        </section>
        <aside className={`inspector ${musicSelected && music ? 'music-selected' : ''}`}><div className="inspector-heading"><div><span className="eyebrow">PROPERTIES</span><h2>{selectedClip ? 'Clip settings' : musicSelected && music ? 'Music settings' : 'Project settings'}</h2></div><Settings2 size={17} /></div>
          {selectedClip ? <><div className="inspector-media"><div className="inspector-thumb" style={{ backgroundImage: selectedClip.thumbnail ? `url(${selectedClip.thumbnail})` : undefined }} /><div className="inspector-file"><strong>{selectedClip.name}</strong><span>{(selectedClip.size / (1024 * 1024)).toFixed(1)} MB · {formatTime(selectedClip.duration).slice(0, 5)}</span></div></div><div className="inspector-group"><div className="group-title"><span>Trim</span><Scissors size={14} /></div><label className="number-field"><span>In</span><input type="number" min="0" max={Math.max(0, selectedClip.trimEnd - 0.1)} step="0.1" value={selectedClip.trimStart.toFixed(1)} onChange={(event) => updateTrim(selectedClip.id, 'start', Number(event.target.value))} /><span className="field-unit">sec</span></label><label className="number-field"><span>Out</span><input type="number" min={selectedClip.trimStart + 0.1} max={selectedClip.duration} step="0.1" value={selectedClip.trimEnd.toFixed(1)} onChange={(event) => updateTrim(selectedClip.id, 'end', Number(event.target.value))} /><span className="field-unit">sec</span></label><div className="trim-range"><span style={{ left: `${(selectedClip.trimStart / selectedClip.duration) * 100}%`, right: `${100 - (selectedClip.trimEnd / selectedClip.duration) * 100}%` }} /></div><div className="range-labels"><span>00:00</span><span>{formatTime(selectedClip.duration).slice(0, 5)}</span></div></div><div className="inspector-group"><div className="group-title"><span>Position</span><Layers3 size={14} /></div><div className="position-value"><span>Sequence</span><strong>{String(selectedIndex + 1).padStart(2, '0')}</strong></div><div className="position-value"><span>Duration</span><strong>{formatTime(selectedClip.trimEnd - selectedClip.trimStart).slice(0, 5)}</strong></div></div><button className="remove-clip-button" onClick={() => removeClip(selectedClip.id)}><Trash2 size={14} /> Remove clip</button></> : <div className="project-inspector"><div className="project-inspector-icon"><Clapperboard size={20} /></div><span className="project-inspector-title">Edit settings</span><div className="position-value"><span>Canvas</span><strong>16:9</strong></div><div className="position-value"><span>Frame rate</span><strong>30 fps</strong></div><div className="position-value"><span>Resolution</span><strong>1080p</strong></div><button className="setting-row"><span>Color profile</span><span>Rec. 709 <ChevronDown size={13} /></span></button><button className="setting-row"><span>Autosave</span><span className="toggle-on"><i /></span></button></div>}
          {musicSelected && music && <div className="music-properties"><div className="inspector-media"><div className="inspector-thumb music-inspector-icon"><Music2 size={19} /></div><div className="inspector-file"><strong>{music.name}</strong><span>{music.artist ?? music.sourceName ?? 'Device audio'}</span></div></div><div className="inspector-group"><div className="group-title"><span>Trim</span><Scissors size={14} /></div><label className="number-field"><span>In</span><input type="number" min="0" max={(music.trimEnd ?? music.duration) - 0.1} step="0.1" value={(music.trimStart ?? 0).toFixed(1)} onChange={(event) => updateMusic({ trimStart: Math.max(0, Math.min(Number(event.target.value), (music.trimEnd ?? music.duration) - 0.1)) })} /><span className="field-unit">sec</span></label><label className="number-field"><span>Out</span><input type="number" min={(music.trimStart ?? 0) + 0.1} max={music.duration} step="0.1" value={(music.trimEnd ?? music.duration).toFixed(1)} onChange={(event) => updateMusic({ trimEnd: Math.max((music.trimStart ?? 0) + 0.1, Math.min(music.duration, Number(event.target.value))) })} /><span className="field-unit">sec</span></label></div><div className="inspector-group"><div className="group-title"><span>Fades</span><AudioLines size={14} /></div><label className="number-field"><span>Fade in</span><input type="number" min="0" max="10" step="0.1" value={(music.fadeIn ?? 0).toFixed(1)} onChange={(event) => updateMusic({ fadeIn: Math.max(0, Math.min(10, Number(event.target.value))) })} /><span className="field-unit">sec</span></label><label className="number-field"><span>Fade out</span><input type="number" min="0" max="10" step="0.1" value={(music.fadeOut ?? 0).toFixed(1)} onChange={(event) => updateMusic({ fadeOut: Math.max(0, Math.min(10, Number(event.target.value))) })} /><span className="field-unit">sec</span></label></div>{music.requiresCredit && <div className="music-credit-card"><span className="eyebrow">LICENSE CREDIT</span><p>{music.creditText}</p><a href={music.sourcePage} target="_blank" rel="noreferrer">Open source page <ExternalLink size={11} /></a></div>}<button className="remove-clip-button" onClick={() => { setMusic(null); setMusicSelected(false) }}><Trash2 size={14} /> Remove music</button></div>}
          <div className="inspector-bottom"><span><span className="privacy-dot" />Session only</span></div>
        </aside>
      </section>
      {exportOpen && <div className="dialog-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) setExportOpen(false) }}><section className="help-dialog export-dialog" role="dialog" aria-modal="true" aria-labelledby="export-title"><div className="help-dialog-heading"><div><span className="eyebrow">FINAL CHECK</span><h2 id="export-title">Export video</h2></div><button className="icon-button small" aria-label="Close export" onClick={() => setExportOpen(false)}><X size={16} /></button></div><div className="export-summary"><span>Resolution</span><strong>1920 × 1080 · 30 fps</strong></div><div className="export-summary"><span>Format</span><strong>Browser supported</strong></div>{music?.requiresCredit && <div className="music-credit-card export-credit"><span className="eyebrow">REQUIRED MUSIC CREDIT</span><p>{music.creditText}</p><a href={music.sourcePage} target="_blank" rel="noreferrer">{music.sourceName} · {music.licenseName} <ExternalLink size={11} /></a></div>}<p className="panel-note">The track’s source license is shown here for review. Confirm its terms before publishing.</p><button className="export-confirm-button" disabled={!clips.length || isExporting} onClick={() => { setExportOpen(false); void exportVideo() }}><Download size={15} /> Render and download</button></section></div>}
      {(exportMessage || isExporting) && <div className={`toast ${isExporting ? 'toast-progress' : ''}`} role="status">{isExporting ? <span className="toast-spinner" /> : exportMessage === 'Export ready' ? <Download size={15} /> : <CircleHelp size={15} />}<span>{isExporting ? `Rendering your edit · ${exportProgress}%` : exportMessage}</span>{isExporting ? <span className="toast-progress-track"><i style={{ width: `${exportProgress}%` }} /></span> : <button className="bare-icon" aria-label="Dismiss message" onClick={() => setExportMessage('')}><X size={14} /></button>}</div>}
      {helpOpen && <div className="dialog-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) setHelpOpen(false) }}><section className="help-dialog" role="dialog" aria-modal="true" aria-labelledby="help-title"><div className="help-dialog-heading"><div><span className="eyebrow">QUICK HELP</span><h2 id="help-title">Studio shortcuts</h2></div><button className="icon-button small" aria-label="Close help" onClick={() => setHelpOpen(false)}><X size={16} /></button></div><div className="shortcut-row"><span>Play / pause</span><kbd>Space</kbd></div><div className="shortcut-row"><span>Undo</span><kbd>Ctrl / Cmd + Z</kbd></div><div className="shortcut-row"><span>Redo</span><kbd>Ctrl / Cmd + Shift + Z</kbd></div><div className="shortcut-row"><span>Remove selected clip</span><kbd>Delete</kbd></div><p className="panel-note">Imported media stays in this browser session. Export downloads a rendered video file.</p></section></div>}
    </main>
  )
}

export default App
