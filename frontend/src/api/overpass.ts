import { httpRequest } from './http'

// Overpass API 的请求封装（通过 Nginx 的 /api/overpass/ 反代访问）。
export type OverpassElement = {
  type: 'node' | 'way' | 'relation'
  id: number
  lat?: number
  lon?: number
  center?: { lat: number; lon: number }
  tags?: Record<string, string>
}

export type OverpassResponse = {
  version: number
  generator: string
  osm3s?: Record<string, unknown>
  elements: OverpassElement[]
}

export function buildNearbyPoiQuery(params: {
  lat: number
  lon: number
  radiusMeters: number
}): string {
  const { lat, lon, radiusMeters } = params

  // 说明：
  // - around：以选中点为中心搜索半径范围内的要素
  // - out center：对 way/relation 返回 center 坐标，便于在地图上标注
  return `[out:json][timeout:25];
(
  node(around:${radiusMeters},${lat},${lon})[amenity];
  way(around:${radiusMeters},${lat},${lon})[amenity];
  relation(around:${radiusMeters},${lat},${lon})[amenity];
  node(around:${radiusMeters},${lat},${lon})[shop];
  way(around:${radiusMeters},${lat},${lon})[shop];
  relation(around:${radiusMeters},${lat},${lon})[shop];
  node(around:${radiusMeters},${lat},${lon})[tourism];
  way(around:${radiusMeters},${lat},${lon})[tourism];
  relation(around:${radiusMeters},${lat},${lon})[tourism];
);
out center 50;`
}

export async function overpassInterpreter(params: {
  query: string
  apiKey: string
  apiBaseOrigin: string
}): Promise<OverpassResponse> {
  const url = new URL('/api/overpass/api/interpreter', params.apiBaseOrigin)

  const form = new URLSearchParams()
  // Overpass 官方常用的 POST 形式：data=<overpassQL>
  form.set('data', params.query)

  return httpRequest<OverpassResponse>(url.toString(), {
    method: 'POST',
    apiKey: params.apiKey,
    timeoutMs: 120000,
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
    },
    body: form.toString(),
  })
}
