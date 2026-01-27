import { httpRequest } from './http'

// Nominatim 的 HTTP API（通过 Nginx 的 /api/nominatim/ 反代访问）。
export type NominatimSearchResult = {
  place_id: number
  licence?: string
  osm_type?: string
  osm_id?: number
  lat: string
  lon: string
  display_name: string
  class?: string
  type?: string
  importance?: number
  icon?: string
  boundingbox?: [string, string, string, string]
}

export type NominatimReverseResult = {
  place_id: number
  lat: string
  lon: string
  display_name: string
  address?: Record<string, string>
}

export async function nominatimSearchByName(params: {
  query: string
  apiKey: string
  apiBaseOrigin: string
  limit?: number
}): Promise<NominatimSearchResult[]> {
  const limit = params.limit ?? 10

  const url = new URL('/api/nominatim/search', params.apiBaseOrigin)
  // 使用 jsonv2 输出，字段更稳定，且方便前端直接展示。
  url.searchParams.set('q', params.query)
  url.searchParams.set('format', 'jsonv2')
  url.searchParams.set('addressdetails', '1')
  url.searchParams.set('limit', String(limit))

  return httpRequest<NominatimSearchResult[]>(url.toString(), {
    apiKey: params.apiKey,
    timeoutMs: 30000,
  })
}

export async function nominatimReverseByLatLon(params: {
  lat: number
  lon: number
  apiKey: string
  apiBaseOrigin: string
}): Promise<NominatimReverseResult> {
  const url = new URL('/api/nominatim/reverse', params.apiBaseOrigin)
  url.searchParams.set('lat', String(params.lat))
  url.searchParams.set('lon', String(params.lon))
  url.searchParams.set('format', 'jsonv2')
  url.searchParams.set('addressdetails', '1')

  return httpRequest<NominatimReverseResult>(url.toString(), {
    apiKey: params.apiKey,
    timeoutMs: 30000,
  })
}
