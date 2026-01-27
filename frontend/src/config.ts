// 运行时配置读取逻辑：
// 1) 优先读取 window.__APP_CONFIG__（用于 Nginx 注入，不需要重新构建前端）
// 2) 其次读取 localStorage（用于在页面里临时设置/保存 apikey）
// 3) 最后使用默认值
export type AppConfig = {
  apiKey: string
  apiBaseUrl: string
  tileUrlTemplate: string
  tileAttributionText: string
  nominatimAttributionText: string
  overpassAttributionText: string
}

type WindowWithConfig = Window & {
  __APP_CONFIG__?: Partial<AppConfig>
}

function readWindowConfig(): Partial<AppConfig> {
  const w = window as WindowWithConfig
  return w.__APP_CONFIG__ ?? {}
}

function readLocalStorageApiKey(): string | undefined {
  try {
    const v = localStorage.getItem('osm_api_key')
    return v === null ? undefined : v
  } catch {
    return undefined
  }
}

function readLocalStorageApiBaseUrl(): string | undefined {
  try {
    const v = localStorage.getItem('osm_api_base_url')
    return v === null ? undefined : v
  } catch {
    return undefined
  }
}

export function saveApiKeyToLocalStorage(apiKey: string): void {
  try {
    localStorage.setItem('osm_api_key', apiKey)
  } catch {
    return
  }
}

export function saveApiBaseUrlToLocalStorage(apiBaseUrl: string): void {
  try {
    localStorage.setItem('osm_api_base_url', apiBaseUrl)
  } catch {
    return
  }
}

export function normalizeBaseUrl(input: string): string {
  const trimmed = input.trim()
  if (trimmed.length === 0) return ''
  try {
    const u = new URL(trimmed)
    const normalized = u.origin
    return normalized
  } catch {
    return trimmed.replace(/\/+$/, '')
  }
}

export function resolveApiBaseOrigin(apiBaseUrl: string): string {
  const normalized = normalizeBaseUrl(apiBaseUrl)
  if (normalized.length === 0) return window.location.origin
  if (/^https?:\/\//i.test(normalized)) {
    return normalized
  }
  return window.location.origin
}

export function loadConfig(): AppConfig {
  const wcfg = readWindowConfig()
  const apiKeyFromStorage = readLocalStorageApiKey()
  const apiBaseUrlFromStorage = readLocalStorageApiBaseUrl()

  // apikey 为空时，/api/* 请求会被 Nginx 拦截返回 401（这是预期行为）。
  const apiKey =
    (typeof wcfg.apiKey === 'string' && wcfg.apiKey.length > 0 ? wcfg.apiKey : undefined) ??
    apiKeyFromStorage ??
    ''

  const apiBaseUrl =
    (typeof wcfg.apiBaseUrl === 'string' && wcfg.apiBaseUrl.length > 0 ? wcfg.apiBaseUrl : undefined) ??
    apiBaseUrlFromStorage ??
    ''

  // 统一从 Nginx 暴露的 /tiles/ 读取瓦片，避免跨域与 apikey 头部问题。
  const baseOrigin = resolveApiBaseOrigin(apiBaseUrl)
  const defaultTileTemplate =
    baseOrigin === window.location.origin ? '/tiles/{z}/{x}/{y}.png' : `${baseOrigin}/tiles/{z}/{x}/{y}.png`

  const tileUrlTemplate =
    (typeof wcfg.tileUrlTemplate === 'string' && wcfg.tileUrlTemplate.length > 0
      ? wcfg.tileUrlTemplate
      : undefined) ?? defaultTileTemplate

  const tileAttributionText =
    (typeof wcfg.tileAttributionText === 'string' && wcfg.tileAttributionText.length > 0
      ? wcfg.tileAttributionText
      : undefined) ?? '© OpenStreetMap Tile'
  const nominatimAttributionText =
    (typeof wcfg.nominatimAttributionText === 'string' && wcfg.nominatimAttributionText.length > 0
      ? wcfg.nominatimAttributionText
      : undefined) ?? '© Nominatim'
  const overpassAttributionText =
    (typeof wcfg.overpassAttributionText === 'string' && wcfg.overpassAttributionText.length > 0
      ? wcfg.overpassAttributionText
      : undefined) ?? '© Overpass API'

  return {
    apiKey,
    apiBaseUrl,
    tileUrlTemplate,
    tileAttributionText,
    nominatimAttributionText,
    overpassAttributionText,
  }
}
