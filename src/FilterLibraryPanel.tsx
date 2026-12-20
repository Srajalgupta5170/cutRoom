import { useEffect, useMemo, useState } from 'react'
import { Search, Star } from 'lucide-react'
import { FILTER_GROUPS, VIDEO_FILTERS, composeFilterCss, type FilterAdjustments, type VideoFilter } from './filterLibrary'
import type { Clip } from './editorStore'

interface FilterLibraryPanelProps {
  clip: Clip | null
  selectedFilterId: string
  intensity: number
  adjustments: FilterAdjustments
  onSelect: (filter: VideoFilter) => void
  onIntensityChange: (value: number) => void
  onAdjustmentChange: (key: keyof FilterAdjustments, value: number) => void
}

const adjustmentRows: Array<{ key: keyof FilterAdjustments; label: string }> = [
  { key: 'brightness', label: 'Brightness' },
  { key: 'contrast', label: 'Contrast' },
  { key: 'saturation', label: 'Saturation' },
]

export function FilterLibraryPanel({ clip, selectedFilterId, intensity, adjustments, onSelect, onIntensityChange, onAdjustmentChange }: FilterLibraryPanelProps) {
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<string>('All')
  const [favorites, setFavorites] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('cutroom-filter-favorites') ?? '[]') as string[] }
    catch { return [] }
  })

  useEffect(() => {
    try { localStorage.setItem('cutroom-filter-favorites', JSON.stringify(favorites)) } catch { /* Local storage may be unavailable. */ }
  }, [favorites])

  const visibleFilters = useMemo(() => VIDEO_FILTERS.filter((filter) => {
    const matchesGroup = group === 'All' || filter.group === group
    const needle = query.trim().toLowerCase()
    return matchesGroup && (!needle || filter.name.toLowerCase().includes(needle) || filter.group.toLowerCase().includes(needle))
  }), [group, query])

  function toggleFavorite(id: string) {
    setFavorites((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id])
  }

  function renderCard(filter: VideoFilter) {
    const active = selectedFilterId === filter.id
    const previewFilter = composeFilterCss(filter, 100, { brightness: 100, contrast: 100, saturation: 100 })
    return (
      <article className={`filter-card ${active ? 'active' : ''}`} data-group={filter.group} key={filter.id}>
        <button className="filter-card-preview" aria-pressed={active} onClick={() => onSelect(filter)} title={`Apply ${filter.name}`}>
          <span className={`filter-thumbnail ${filter.group.toLowerCase().replaceAll(' ', '-')}`} style={{ backgroundImage: clip?.thumbnail ? `url(${clip.thumbnail})` : undefined, filter: previewFilter }}>
            {!clip?.thumbnail && <span className="sample-frame-shape" />}
            {active && <span className="filter-applied-mark">Applied</span>}
          </span>
          <span className="filter-card-title">{filter.name}</span>
          <span className="filter-card-group">{filter.group}</span>
        </button>
        <button className={`filter-favorite ${favorites.includes(filter.id) ? 'active' : ''}`} aria-label={`${favorites.includes(filter.id) ? 'Remove' : 'Add'} ${filter.name} ${favorites.includes(filter.id) ? 'from' : 'to'} favorites`} aria-pressed={favorites.includes(filter.id)} onClick={() => toggleFavorite(filter.id)}><Star size={15} fill={favorites.includes(filter.id) ? 'currentColor' : 'none'} /></button>
      </article>
    )
  }

  return (
    <div className="sidebar-content filter-library-panel">
      <div className="section-heading"><div><span className="eyebrow">COLOR ROOM</span><h2>Filters</h2></div><span className="filter-count">{VIDEO_FILTERS.length}</span></div>
      <section className="filter-adjustments">
        <div className="filter-subheading"><span>Adjustments</span><span className="filter-subheading-note">Always active</span></div>
        {adjustmentRows.map(({ key, label }) => <label className="filter-adjustment" key={key}><span>{label}</span><input aria-label={label} type="range" min="0" max="200" value={adjustments[key]} onChange={(event) => onAdjustmentChange(key, Number(event.target.value))} /><output>{adjustments[key]}%</output></label>)}
      </section>
      <label className="filter-search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a filter" aria-label="Search filters" /></label>
      <div className="filter-groups" role="group" aria-label="Filter categories">
        {['All', ...FILTER_GROUPS].map((item) => <button key={item} className={group === item ? 'active' : ''} aria-pressed={group === item} onClick={() => setGroup(item)}>{item}</button>)}
      </div>
      <div className="filter-grid">{visibleFilters.map(renderCard)}{!visibleFilters.length && <div className="filter-empty">No filters match that search.</div>}</div>
      <section className="filter-intensity">
        <div className="filter-subheading"><span>{VIDEO_FILTERS.find((filter) => filter.id === selectedFilterId)?.name ?? 'Filter strength'}</span><output>{intensity}%</output></div>
        <input aria-label="Filter intensity" type="range" min="0" max="100" value={intensity} onChange={(event) => onIntensityChange(Number(event.target.value))} />
      </section>
      {!clip && <p className="filter-hint">Import a clip to preview and apply filters.</p>}
    </div>
  )
}