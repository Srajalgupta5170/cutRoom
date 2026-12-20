import { useEffect, useRef, useState } from 'react'
import { ExternalLink, Music2, Pause, Play, Plus, RotateCcw, Search, Upload } from 'lucide-react'
import { MUSIC_CATEGORIES, searchMusicCatalog, type CatalogTrack } from './musicCatalog'
import { DEFAULT_EQUALIZER, type EqualizerSettings, type MusicAsset } from './editorStore'

interface MusicLibraryProps {
  onAddTrack: (track: CatalogTrack) => void
  onImportDevice: () => void
  music: MusicAsset | null
  onEqualizerChange: (equalizer: EqualizerSettings) => void
}

const equalizerBands = [
  { id: 'bass', label: 'Bass', range: '120 Hz' },
  { id: 'mid', label: 'Mid', range: '1 kHz' },
  { id: 'treble', label: 'Treble', range: '6 kHz' },
] as const

function formatDuration(seconds: number) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '--:--'
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
}

function readTrackDuration(url: string) {
  return new Promise<number>((resolve) => {
    const audio = new Audio()
    audio.preload = 'metadata'
    audio.onloadedmetadata = () => resolve(Number.isFinite(audio.duration) ? audio.duration : 0)
    audio.onerror = () => resolve(0)
    audio.src = url
  })
}

export function MusicLibrary({ onAddTrack, onImportDevice, music, onEqualizerChange }: MusicLibraryProps) {
  const [categoryId, setCategoryId] = useState('lofi')
  const [query, setQuery] = useState('')
  const [tracks, setTracks] = useState<CatalogTrack[]>([])
  const [durations, setDurations] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [playingId, setPlayingId] = useState<string | null>(null)
  const previewRef = useRef<HTMLAudioElement | null>(null)
  const previewTimer = useRef<number | null>(null)
  const category = MUSIC_CATEGORIES.find((item) => item.id === categoryId) ?? MUSIC_CATEGORIES[0]

  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setLoading(true)
      setError('')
      try {
        const results = await searchMusicCatalog(category, query.trim(), controller.signal)
        setTracks(results)
        setDurations(Object.fromEntries(results.filter((track) => track.duration > 0).map((track) => [track.id, track.duration])))
        for (const track of results) {
          if (track.duration > 0) continue
          void readTrackDuration(track.url).then((duration) => {
            if (duration > 0) setDurations((current) => ({ ...current, [track.id]: duration }))
          })
        }
      } catch (reason) {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setTracks([])
        setError(reason instanceof Error ? reason.message : 'The music catalog could not be loaded.')
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }, 300)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [category, query])

  useEffect(() => () => {
    if (previewTimer.current !== null) window.clearTimeout(previewTimer.current)
    previewRef.current?.pause()
  }, [])

  function stopPreview() {
    if (previewTimer.current !== null) window.clearTimeout(previewTimer.current)
    previewTimer.current = null
    previewRef.current?.pause()
    previewRef.current = null
    setPlayingId(null)
  }

  async function togglePreview(track: CatalogTrack) {
    if (playingId === track.id) {
      stopPreview()
      return
    }
    stopPreview()
    const audio = new Audio(track.url)
    audio.preload = 'auto'
    audio.onended = stopPreview
    previewRef.current = audio
    setPlayingId(track.id)
    try {
      await audio.play()
      previewTimer.current = window.setTimeout(stopPreview, 15_000)
    } catch {
      setError('This source did not allow an in-browser preview. Open the source page or add a file from your device.')
      stopPreview()
    }
  }

  function addTrack(track: CatalogTrack) {
    const duration = durations[track.id] ?? track.duration
    if (!duration) return
    stopPreview()
    onAddTrack({ ...track, duration })
  }

  return (
    <div className="sidebar-content music-library">
      <div className="section-heading">
        <div><span className="eyebrow">OPEN LICENSE AUDIO</span><h2>Music library</h2></div>
        <button className="icon-button small" title="Add music from device" onClick={onImportDevice}><Upload size={15} /></button>
      </div>
      <button className="import-music-button" onClick={onImportDevice}><Upload size={14} /> Add music from device</button>
      {music && <section className="music-equalizer" aria-label="Music equalizer">
        <div className="music-equalizer-heading">
          <div><span className="eyebrow">TRACK PROCESSING</span><h3>Equalizer</h3></div>
          <button className="icon-button small" title="Reset equalizer" aria-label="Reset equalizer" onClick={() => onEqualizerChange(DEFAULT_EQUALIZER)}><RotateCcw size={15} /></button>
        </div>
        <div className="music-equalizer-bands">
          {equalizerBands.map((band) => {
            const value = music.equalizer?.[band.id] ?? 0
            return <label className="music-equalizer-band" key={band.id}>
              <span>{band.label}<small>{band.range}</small></span>
              <input aria-label={`${band.label} EQ`} type="range" min="-12" max="12" step="1" value={value} onChange={(event) => onEqualizerChange({ ...(music.equalizer ?? DEFAULT_EQUALIZER), [band.id]: Number(event.target.value) })} />
              <output>{value > 0 ? '+' : ''}{value} dB</output>
            </label>
          })}
        </div>
      </section>}
      <label className="music-search"><Search size={14} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search this category" aria-label="Search music" /></label>
      <label className="music-category-label" htmlFor="music-category">Category</label>
      <select id="music-category" className="music-category-select" value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
        {MUSIC_CATEGORIES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select>
      <div className="music-source-note">
        <span>Wikimedia Commons · CC0 / Public Domain only</span>
        <a href="https://commons.wikimedia.org/wiki/Commons:Licensing" target="_blank" rel="noreferrer" title="Wikimedia Commons licensing"><ExternalLink size={12} /> License policy</a>
      </div>
      {error && <div className="music-error" role="status">{error}</div>}
      <div className="music-track-list" aria-live="polite">
        {loading && <div className="music-list-state"><span className="music-loading-mark" />Searching open-license audio…</div>}
        {!loading && !tracks.length && !error && <div className="music-list-state"><Music2 size={20} /><span>No matching open-license audio found. Try another category or search, or add your own file.</span></div>}
        {!loading && tracks.map((track) => {
          const duration = durations[track.id] ?? track.duration
          return (
            <article className="music-track-card" data-category={track.category} key={track.id}>
              <div className="music-track-art"><Music2 size={17} /></div>
              <div className="music-track-info">
                <strong title={track.title}>{track.title}</strong>
                <span>{track.artist} · {formatDuration(duration)}</span>
                <small>{track.mood} · {track.licenseName}</small>
              </div>
              <div className="music-track-actions">
                <button className={`music-preview-button ${playingId === track.id ? 'is-playing' : ''}`} onClick={() => void togglePreview(track)} title="Preview 15 seconds" aria-label={`${playingId === track.id ? 'Stop' : 'Play'} 15-second preview of ${track.title}`}>
                  {playingId === track.id ? <Pause size={13} /> : <Play size={13} />}<span>15s</span>
                </button>
                <button className="music-add-button" onClick={() => addTrack(track)} disabled={!duration} title="Add track to timeline" aria-label={`Add ${track.title} to timeline`}><Plus size={15} /></button>
              </div>
              <a className="music-license-link" href={track.sourcePage} target="_blank" rel="noreferrer">{track.requiresCredit ? 'Credit required' : 'License details'} <ExternalLink size={10} /></a>
            </article>
          )
        })}
      </div>
      <p className="music-library-footer">Check each source page and license before publishing. Category and mood labels are editorial suggestions.</p>
    </div>
  )
}