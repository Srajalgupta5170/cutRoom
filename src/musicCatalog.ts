export interface MusicCategory {
  id: string
  label: string
  search: string
  mood: string
}

export interface CatalogTrack {
  id: string
  title: string
  artist: string
  url: string
  sourceName: string
  sourcePage: string
  duration: number
  mood: string
  category: string
  licenseName: string
  licenseUrl: string
  creditText: string
  requiresCredit: boolean
}

export const MUSIC_CATEGORIES: MusicCategory[] = [
  { id: 'bollywood', label: 'Bollywood-style', search: 'Bollywood instrumental music', mood: 'Bright, cinematic' },
  { id: 'indian-classical', label: 'Indian classical and fusion', search: 'Indian classical raga instrumental', mood: 'Expressive, traditional' },
  { id: 'devotional', label: 'Devotional', search: 'bhajan devotional instrumental', mood: 'Peaceful, spiritual' },
  { id: 'punjabi', label: 'Punjabi / dhol beats', search: 'Punjabi dhol instrumental', mood: 'Festive, energetic' },
  { id: 'lofi', label: 'Lo-fi', search: 'lo-fi music instrumental', mood: 'Relaxed, mellow' },
  { id: 'edm', label: 'EDM', search: 'electronic dance music', mood: 'High energy' },
  { id: 'hip-hop', label: 'Hip-hop', search: 'hip-hop instrumental beat', mood: 'Confident, rhythmic' },
  { id: 'cinematic', label: 'Cinematic', search: 'cinematic orchestral music', mood: 'Dramatic, expansive' },
  { id: 'upbeat-pop', label: 'Upbeat pop', search: 'upbeat pop music', mood: 'Upbeat, positive' },
  { id: 'sad', label: 'Sad / emotional', search: 'sad emotional piano music', mood: 'Reflective, emotional' },
  { id: 'sound-effects', label: 'Sound effects', search: 'sound effect ambience', mood: 'Atmospheric' },
]

const COMMONS_API = 'https://commons.wikimedia.org/w/api.php'

function readText(value: unknown) {
  if (typeof value !== 'string') return ''
  return new DOMParser().parseFromString(value, 'text/html').body.textContent?.trim() ?? ''
}

function allowedLicense(name: string) {
  const normalized = name.toLowerCase()
  return /\bcc0\b|public domain/.test(normalized)
}

function parseDuration(value: unknown) {
  if (typeof value !== 'string') return 0
  const parts = value.trim().split(':').map(Number)
  if (!parts.length || parts.some((part) => !Number.isFinite(part))) return 0
  return parts.reduce((total, part) => total * 60 + part, 0)
}

export async function searchMusicCatalog(category: MusicCategory, query: string, signal?: AbortSignal): Promise<CatalogTrack[]> {
  const params = new URLSearchParams({
    action: 'query',
    generator: 'search',
    gsrsearch: `filetype:audio ${category.search} ${query}`.trim(),
    gsrnamespace: '6',
    gsrlimit: '30',
    prop: 'imageinfo',
    iiprop: 'url|mime|extmetadata|commonmetadata',
    format: 'json',
    origin: '*',
  })
  const response = await fetch(`${COMMONS_API}?${params}`, { signal })
  if (!response.ok) throw new Error('The music catalog could not be reached. Try again or add a file from your device.')
  const payload = await response.json() as { query?: { pages?: Record<string, CommonsPage> } }
  const pages = Object.values(payload.query?.pages ?? {})

  return pages.flatMap((page) => {
    const info = page.imageinfo?.[0]
    if (!info || !(info.mime.startsWith('audio/') || info.mime === 'application/ogg')) return []
    const metadata = info.extmetadata ?? {}
    const licenseName = readText(metadata.LicenseShortName?.value)
    if (!allowedLicense(licenseName)) return []
    const artist = readText(metadata.Artist?.value) || readText(metadata.Credit?.value) || 'Unknown artist'
    const title = page.title.replace(/^File:/, '').replace(/\.[^.]+$/, '').replaceAll('_', ' ')
    const requiresCredit = false
    const creditText = readText(metadata.Credit?.value) || `${title} by ${artist} — ${licenseName}`
    const length = info.commonmetadata?.find((item) => /^(length|duration)$/i.test(item.name))?.value

    return [{
      id: String(page.pageid),
      title,
      artist,
      url: info.url,
      sourceName: 'Wikimedia Commons',
      sourcePage: info.descriptionurl,
      duration: parseDuration(length),
      mood: category.mood,
      category: category.label,
      licenseName,
      licenseUrl: readText(metadata.LicenseUrl?.value),
      creditText,
      requiresCredit,
    }]
  })
}

interface CommonsPage {
  pageid: number
  title: string
  imageinfo?: Array<{
    url: string
    descriptionurl: string
    mime: string
    extmetadata?: Record<string, { value?: string }>
    commonmetadata?: Array<{ name: string; value?: string }>
  }>
}