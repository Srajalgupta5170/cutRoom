export interface VideoFilter {
  id: string
  name: string
  group: string
  filter: string
}

export interface FilterAdjustments {
  brightness: number
  contrast: number
  saturation: number
}

export const FILTER_GROUPS = ['Everyday', 'Warm and cool', 'Film and retro', 'Black and white', 'Moody', 'Food and travel'] as const

export const VIDEO_FILTERS: VideoFilter[] = [
  { id: 'natural', name: 'Natural', group: 'Everyday', filter: 'saturate(1.04) contrast(1.02)' },
  { id: 'bright-daylight', name: 'Bright daylight', group: 'Everyday', filter: 'brightness(1.12) saturate(1.08)' },
  { id: 'soft-portrait', name: 'Soft portrait', group: 'Everyday', filter: 'brightness(1.04) contrast(0.94) saturate(0.92)' },
  { id: 'crisp-detail', name: 'Crisp detail', group: 'Everyday', filter: 'contrast(1.12) saturate(1.06)' },
  { id: 'golden-hour', name: 'Golden hour', group: 'Warm and cool', filter: 'sepia(0.16) saturate(1.2) brightness(1.04)' },
  { id: 'peach-glow', name: 'Peach glow', group: 'Warm and cool', filter: 'sepia(0.1) hue-rotate(-6deg) saturate(1.12)' },
  { id: 'cool-breeze', name: 'Cool breeze', group: 'Warm and cool', filter: 'hue-rotate(10deg) saturate(0.92) brightness(1.02)' },
  { id: 'moonlight', name: 'Moonlight', group: 'Warm and cool', filter: 'hue-rotate(190deg) saturate(0.8) brightness(0.95)' },
  { id: '35mm-film', name: '35mm film', group: 'Film and retro', filter: 'sepia(0.1) contrast(1.05) saturate(0.9)' },
  { id: 'vintage-fade', name: 'Vintage fade', group: 'Film and retro', filter: 'sepia(0.25) contrast(0.85) brightness(1.08)' },
  { id: 'soft-vhs', name: 'Soft VHS', group: 'Film and retro', filter: 'saturate(0.85) contrast(0.95) hue-rotate(-4deg)' },
  { id: 'cross-process', name: 'Cross process', group: 'Film and retro', filter: 'hue-rotate(12deg) saturate(1.2) contrast(1.08)' },
  { id: 'classic-mono', name: 'Classic mono', group: 'Black and white', filter: 'grayscale(1) contrast(1.05)' },
  { id: 'high-contrast', name: 'High contrast', group: 'Black and white', filter: 'grayscale(1) contrast(1.4)' },
  { id: 'noir', name: 'Noir', group: 'Black and white', filter: 'grayscale(1) brightness(0.93) contrast(1.55)' },
  { id: 'silver-gelatin', name: 'Silver gelatin', group: 'Black and white', filter: 'grayscale(1) brightness(1.12) contrast(0.92)' },
  { id: 'cinematic', name: 'Cinematic', group: 'Moody', filter: 'contrast(1.12) saturate(0.82) brightness(0.96)' },
  { id: 'teal-shadows', name: 'Teal shadows', group: 'Moody', filter: 'hue-rotate(168deg) saturate(0.9) contrast(1.08)' },
  { id: 'deep-blue', name: 'Deep blue', group: 'Moody', filter: 'hue-rotate(195deg) saturate(0.9) brightness(0.92)' },
  { id: 'dusty-rose', name: 'Dusty rose', group: 'Moody', filter: 'sepia(0.12) hue-rotate(315deg) saturate(0.9)' },
  { id: 'fresh-plate', name: 'Fresh plate', group: 'Food and travel', filter: 'saturate(1.2) brightness(1.04)' },
  { id: 'tropical', name: 'Tropical', group: 'Food and travel', filter: 'saturate(1.35) hue-rotate(-8deg)' },
  { id: 'street-market', name: 'Street market', group: 'Food and travel', filter: 'contrast(1.12) saturate(1.22)' },
  { id: 'desert-road', name: 'Desert road', group: 'Food and travel', filter: 'sepia(0.18) saturate(1.08) brightness(1.02)' },
]

function blendCssFilter(filter: string, intensity: number) {
  const strength = Math.max(0, Math.min(1, intensity / 100))
  if (!strength) return ''
  return filter.replace(/([a-z-]+)\(([^)]+)\)/g, (_match, name: string, rawValue: string) => {
    const value = Number.parseFloat(rawValue)
    if (!Number.isFinite(value)) return `${name}(${rawValue})`
    if (name === 'brightness' || name === 'contrast' || name === 'saturate') {
      return `${name}(${1 + (value - 1) * strength})`
    }
    if (name === 'hue-rotate') return `${name}(${value * strength}deg)`
    if (name === 'blur') return `${name}(${value * strength}px)`
    if (name === 'grayscale' || name === 'sepia' || name === 'invert') return `${name}(${value * strength})`
    return `${name}(${rawValue})`
  })
}

export function composeFilterCss(filter: VideoFilter | undefined, intensity: number, adjustments: FilterAdjustments) {
  const selectedFilter = filter ? blendCssFilter(filter.filter, intensity) : ''
  const adjustFilter = `brightness(${adjustments.brightness / 100}) contrast(${adjustments.contrast / 100}) saturate(${adjustments.saturation / 100})`
  return [selectedFilter, adjustFilter].filter(Boolean).join(' ') || 'none'
}