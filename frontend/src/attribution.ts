function parseEnvBool(v: unknown, defaultValue: boolean): boolean {
  if (typeof v !== 'string') return defaultValue
  const n = v.trim().toLowerCase()
  if (n === 'true' || n === '1' || n === 'yes' || n === 'on') return true
  if (n === 'false' || n === '0' || n === 'no' || n === 'off') return false
  return defaultValue
}

export const showMapAttribution = parseEnvBool(import.meta.env.VITE_SHOW_MAP_ATTRIBUTION, true)
export const showLeafletPrefix = parseEnvBool(import.meta.env.VITE_SHOW_LEAFLET_PREFIX, false)
export const mapAttributionHtml = (import.meta.env.VITE_MAP_ATTRIBUTION_HTML as string | undefined) || '&copy; Leaflet ; &copy; SoberCoding'
