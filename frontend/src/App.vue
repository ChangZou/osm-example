<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import MapView, { type MapMarker } from './components/MapView.vue'
import { loadConfig, resolveApiBaseOrigin, saveApiBaseUrlToLocalStorage, saveApiKeyToLocalStorage } from './config'
import { mapAttributionHtml, showMapAttribution } from './attribution'
import { nominatimReverseByLatLon, nominatimSearchByName } from './api/nominatim'
import { buildNearbyPoiQuery, overpassInterpreter, type OverpassElement } from './api/overpass'

type LatLon = { lat: number; lon: number }

const cfg = loadConfig()

const apiKey = ref(cfg.apiKey)
watch(
  apiKey,
  (v) => {
    saveApiKeyToLocalStorage(v)
  },
  { flush: 'post' },
)

const apiBaseUrl = ref(cfg.apiBaseUrl)
watch(
  apiBaseUrl,
  (v) => {
    saveApiBaseUrlToLocalStorage(v)
  },
  { flush: 'post' },
)

const tileUrlTemplate = ref(cfg.tileUrlTemplate)
const tileTemplateTouched = ref(false)
const tileAttributionText = ref(cfg.tileAttributionText)
const nominatimAttributionText = ref(cfg.nominatimAttributionText)
const overpassAttributionText = ref(cfg.overpassAttributionText)

const apiBaseOrigin = computed(() => resolveApiBaseOrigin(apiBaseUrl.value))
watch(
  apiBaseOrigin,
  (origin) => {
    if (tileTemplateTouched.value) return
    tileUrlTemplate.value =
      origin === window.location.origin ? '/tiles/{z}/{x}/{y}.png' : `${origin}/tiles/{z}/{x}/{y}.png`
  },
  { flush: 'post' },
)


const center = ref<LatLon>({ lat: 32.0603, lon: 118.7969 })
const zoom = ref(12)

const picked = ref<LatLon | null>(null)

const activeTab = ref<'search' | 'reverse' | 'feature'>('search')
const globalError = ref<string | null>(null)

const searchQuery = ref('')
const searchLoading = ref(false)
const searchResults = ref<Array<{ id: string; name: string; lat: number; lon: number }>>([])

const reverseLoading = ref(false)
const reverseResult = ref<{ name: string; addressText?: string } | null>(null)

const featureRadius = ref(300)
const featureLoading = ref(false)
const featureResults = ref<
  Array<{ id: string; title: string; lat: number; lon: number; kindLabel?: string; kindValue?: string; tags?: Record<string, string> }>
>([])

const markers = computed<MapMarker[]>(() => {
  const all: MapMarker[] = []

  if (picked.value) {
    all.push({
      id: 'picked',
      lat: picked.value.lat,
      lon: picked.value.lon,
      title: `选中点：${formatLatLon(picked.value)}`,
      kind: 'picked',
    })
  }

  for (const r of searchResults.value) {
    all.push({
      id: r.id,
      lat: r.lat,
      lon: r.lon,
      title: r.name,
      kind: 'search',
    })
  }

  for (const f of featureResults.value) {
    all.push({
      id: f.id,
      lat: f.lat,
      lon: f.lon,
      title: f.title,
      kind: 'poi',
    })
  }

  return all
})

function onMapClick(payload: LatLon): void {
  picked.value = payload
  reverseResult.value = null
  globalError.value = null
}

async function runSearch(): Promise<void> {
  globalError.value = null
  searchResults.value = []

  const q = searchQuery.value.trim()
  if (!q) return

  if (!ensureApiKey()) return

  searchLoading.value = true
  try {
    const resp = await nominatimSearchByName({
      query: q,
      apiKey: apiKey.value,
      apiBaseOrigin: apiBaseOrigin.value,
      limit: 10,
    })

    searchResults.value = resp.map((it) => ({
      id: String(it.place_id),
      name: it.display_name,
      lat: Number(it.lat),
      lon: Number(it.lon),
    }))
  } catch (e) {
    globalError.value = toErrorMessage(e, '地理位置搜索失败')
  } finally {
    searchLoading.value = false
  }
}

function pickSearchResult(item: { lat: number; lon: number }): void {
  center.value = { lat: item.lat, lon: item.lon }
  zoom.value = 16
}

async function runReverse(): Promise<void> {
  globalError.value = null
  reverseResult.value = null

  if (!picked.value) {
    globalError.value = '请先在地图上点击选择一个坐标点'
    return
  }

  if (!ensureApiKey()) return

  reverseLoading.value = true
  try {
    const resp = await nominatimReverseByLatLon({
      lat: picked.value.lat,
      lon: picked.value.lon,
      apiKey: apiKey.value,
      apiBaseOrigin: apiBaseOrigin.value,
    })

    const addressText = resp.address ? formatAddress(resp.address) : undefined

    reverseResult.value = {
      name: resp.display_name,
      addressText,
    }
  } catch (e) {
    globalError.value = toErrorMessage(e, '反向地理编码失败')
  } finally {
    reverseLoading.value = false
  }
}

async function runFeatureQuery(): Promise<void> {
  globalError.value = null
  featureResults.value = []

  if (!picked.value) {
    globalError.value = '请先在地图上点击选择一个坐标点'
    return
  }

  if (!ensureApiKey()) return

  const radius = clampInt(featureRadius.value, 50, 3000)
  featureRadius.value = radius

  featureLoading.value = true
  try {
    const query = buildNearbyPoiQuery({
      lat: picked.value.lat,
      lon: picked.value.lon,
      radiusMeters: radius,
    })

    const resp = await overpassInterpreter({ query, apiKey: apiKey.value, apiBaseOrigin: apiBaseOrigin.value })
    featureResults.value = normalizeOverpassElements(resp.elements).slice(0, 50)
  } catch (e) {
    globalError.value = toErrorMessage(e, '特征/POI 查询失败')
  } finally {
    featureLoading.value = false
  }
}

function pickFeature(item: { lat: number; lon: number }): void {
  center.value = { lat: item.lat, lon: item.lon }
  zoom.value = 18
}

function ensureApiKey(): boolean {
  if (!apiKey.value || apiKey.value.trim().length === 0) {
    globalError.value = '未设置 apikey：请在左侧面板输入 apikey 后重试'
    return false
  }
  return true
}

function formatLatLon(p: LatLon): string {
  return `${p.lat.toFixed(6)}, ${p.lon.toFixed(6)}`
}

function clampInt(v: number, min: number, max: number): number {
  const n = Math.round(Number(v))
  if (Number.isNaN(n)) return min
  return Math.max(min, Math.min(max, n))
}

function formatAddress(address: Record<string, string>): string {
  const parts: string[] = []
  const keys = [
    'country',
    'state',
    'province',
    'city',
    'town',
    'village',
    'county',
    'suburb',
    'road',
    'house_number',
  ]

  for (const k of keys) {
    const v = address[k]
    if (v && v.trim().length > 0) {
      parts.push(v.trim())
    }
  }
  return parts.join(' ')
}

function normalizeOverpassElements(elements: OverpassElement[]): Array<{
  id: string
  title: string
  lat: number
  lon: number
  kindLabel?: string
  kindValue?: string
  tags?: Record<string, string>
}> {
  const out: Array<{
    id: string
    title: string
    lat: number
    lon: number
    kindLabel?: string
    kindValue?: string
    tags?: Record<string, string>
  }> = []

  const kindLabelMap: Record<string, string> = {
    bus_stop: '公交站',
    bank: '银行',
    cafe: '咖啡店',
    fast_food: '快餐',
    supermarket: '超市',
    hotel: '酒店',
    tea: '茶饮',
    post_box: '邮筒',
    parking_entrance: '停车场入口',
    parking_space: '停车位',
    electronics: '电子产品',
  }

  const kindKeys = ['public_transport', 'highway', 'amenity', 'tourism', 'shop', 'leisure', 'railway'] as const
  const nameKeys = ['name', 'name:zh', 'brand:zh', 'brand', 'name:en'] as const

  function pickFirst(tags: Record<string, string> | undefined, keys: readonly string[]): string | undefined {
    if (!tags) return undefined
    for (const k of keys) {
      const v = tags[k]
      if (typeof v === 'string' && v.trim().length > 0) return v.trim()
    }
    return undefined
  }

  function isAddressOnlyTags(tags: Record<string, string>): boolean {
    const keys = Object.keys(tags)
    if (keys.length === 0) return true
    for (const k of keys) {
      if (k === 'name' || k === 'name:zh' || k === 'name:en') return false
      if (k === 'brand' || k === 'brand:zh' || k === 'operator' || k === 'operator:zh') return false
      if (k === 'amenity' || k === 'shop' || k === 'tourism' || k === 'leisure' || k === 'highway' || k === 'public_transport')
        return false
      if (!k.startsWith('addr:') && k !== 'addr' && k !== 'contact:phone' && k !== 'phone') return false
    }
    return true
  }

  function detectKind(tags: Record<string, string>): { kindValue?: string; kindLabel?: string } {
    const kindValue = pickFirst(tags, kindKeys)
    if (!kindValue) return {}
    const label = kindLabelMap[kindValue] ?? kindValue
    return { kindValue, kindLabel: label }
  }
  for (const el of elements) {
    const lat = el.lat ?? el.center?.lat
    const lon = el.lon ?? el.center?.lon
    if (typeof lat !== 'number' || typeof lon !== 'number') continue

    const tags = el.tags
    if (!tags || Object.keys(tags).length === 0) continue
    if (isAddressOnlyTags(tags)) continue

    const displayName = pickFirst(tags, nameKeys)
    const { kindValue, kindLabel } = detectKind(tags)

    if (!displayName && !kindLabel) continue

    const title = displayName ?? kindLabel ?? `${el.type}/${el.id}`
    out.push({
      id: `${el.type}:${el.id}`,
      title,
      lat,
      lon,
      kindLabel,
      kindValue,
      tags,
    })
  }
  return out
}


function toErrorMessage(e: unknown, prefix: string): string {
  if (typeof e === 'object' && e && 'status' in e && 'url' in e) {
    const status = (e as { status: number }).status
    return `${prefix}（HTTP ${status}）`
  }
  if (e instanceof Error) {
    return `${prefix}：${e.message}`
  }
  return prefix
}
</script>

<template>
  <div class="app">
    <header class="header">
      <div class="title">OSM Web</div>
      <div class="subtitle">Nominatim / Tile Server / Overpass</div>
    </header>

    <div class="main">
      <aside class="panel">
        <div class="section">
          <div class="label">后端地址</div>
          <input v-model="apiBaseUrl" class="input" placeholder="例如：http://localhost:8088（留空表示同域）" />
          <div class="hint">本地调试时建议填 Nginx 地址，避免默认指向前端端口</div>
        </div>

        <div class="section">
          <div class="label">apikey</div>
          <input v-model="apiKey" class="input" placeholder="请输入 apikey（请求头 apikey）" />
        </div>

        <div class="section">
          <div class="label">瓦片地址</div>
          <input
            v-model="tileUrlTemplate"
            class="input"
            placeholder="/tiles/{z}/{x}/{y}.png"
            @input="tileTemplateTouched = true"
          />
          <div class="hint">建议保持默认：/tiles/{z}/{x}/{y}.png</div>
        </div>

        <div class="divider" />
        <div class="attribution">
          <div class="attribution-title">版权 / 数据来源</div>
          <div v-if="showMapAttribution" class="attribution-item">
            地图：<span v-html="mapAttributionHtml" />
          </div>
          <div class="attribution-item">瓦片：{{ tileAttributionText }}</div>
          <div class="attribution-item">Nominatim：{{ nominatimAttributionText }}</div>
          <div class="attribution-item">Overpass：{{ overpassAttributionText }}</div>
        </div>

        <div class="tabs">
          <button class="tab" :class="{ active: activeTab === 'search' }" @click="activeTab = 'search'">搜索</button>
          <button class="tab" :class="{ active: activeTab === 'reverse' }" @click="activeTab = 'reverse'">反查</button>
          <button class="tab" :class="{ active: activeTab === 'feature' }" @click="activeTab = 'feature'">要素</button>
        </div>

        <div v-if="globalError" class="error">{{ globalError }}</div>

        <div v-if="activeTab === 'search'" class="section">
          <div class="label">地理位置搜索</div>
          <div class="row">
            <input v-model="searchQuery" class="input" placeholder="输入名称，例如：南京 鼓楼区" @keyup.enter="runSearch" />
            <button class="btn" :disabled="searchLoading" @click="runSearch">{{ searchLoading ? '查询中...' : '搜索' }}</button>
          </div>

          <div class="list">
            <button v-for="r in searchResults" :key="r.id" class="list-item" @click="pickSearchResult(r)">
              <div class="list-title">{{ r.name }}</div>
              <div class="list-sub">{{ r.lat.toFixed(6) }}, {{ r.lon.toFixed(6) }}</div>
            </button>
          </div>
        </div>

        <div v-else-if="activeTab === 'reverse'" class="section">
          <div class="label">反向地理编码</div>
          <div class="hint">先在地图上点击选择坐标点</div>
          <div class="row">
            <div class="mono">{{ picked ? formatLatLon(picked) : '未选择' }}</div>
            <button class="btn" :disabled="reverseLoading" @click="runReverse">{{ reverseLoading ? '查询中...' : '反查' }}</button>
          </div>
          <div v-if="reverseResult" class="card">
            <div class="card-title">{{ reverseResult.name }}</div>
            <div v-if="reverseResult.addressText" class="card-sub">{{ reverseResult.addressText }}</div>
          </div>
        </div>

        <div v-else class="section">
          <div class="label">特征 / POI 查询</div>
          <div class="hint">以选中点为中心，查询附近 POI（Overpass around）</div>
          <div class="row">
            <input v-model.number="featureRadius" class="input" type="number" min="50" max="3000" step="50" />
            <button class="btn" :disabled="featureLoading" @click="runFeatureQuery">
              {{ featureLoading ? '查询中...' : '查询(米)' }}
            </button>
          </div>

          <div class="list">
            <button v-for="f in featureResults" :key="f.id" class="list-item" @click="pickFeature(f)">
              <div class="list-title">{{ f.title }}</div>
              <div class="list-sub">
                <span v-if="f.kindLabel">{{ f.kindLabel }} · </span>{{ f.lat.toFixed(6) }}, {{ f.lon.toFixed(6) }}
              </div>
            </button>
          </div>
        </div>
      </aside>

      <div class="map-wrap">
        <MapView
          :tile-url-template="tileUrlTemplate"
          :center="center"
          :zoom="zoom"
          :markers="markers"
          @map-click="onMapClick"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.app {
  height: 100vh;
  display: flex;
  flex-direction: column;
  color: #0f172a;
}

.header {
  padding: 12px 16px;
  border-bottom: 1px solid #e2e8f0;
  background: #ffffff;
}

.title {
  font-size: 16px;
  font-weight: 700;
}

.subtitle {
  font-size: 12px;
  color: #64748b;
}

.main {
  flex: 1;
  min-height: 0;
  display: flex;
}

.panel {
  width: 380px;
  max-width: 45vw;
  border-right: 1px solid #e2e8f0;
  background: #ffffff;
  padding: 12px;
  overflow-y: auto;
  overflow-x: hidden;
  box-sizing: border-box;
}

.panel * {
  box-sizing: border-box;
}

.map-wrap {
  flex: 1;
  min-width: 0;
  min-height: 0;
}

.section {
  margin-bottom: 14px;
}

.divider {
  height: 1px;
  background: #e2e8f0;
  margin: 12px 0;
}

.attribution {
  font-size: 12px;
  color: #475569;
  line-height: 1.5;
}

.attribution-title {
  font-weight: 700;
  margin-bottom: 6px;
  color: #0f172a;
}

.attribution-item {
  margin-bottom: 6px;
}

.label {
  font-weight: 700;
  font-size: 13px;
  margin-bottom: 6px;
}

.hint {
  font-size: 12px;
  color: #64748b;
  margin-top: 4px;
}

.input {
  width: 100%;
  padding: 10px 10px;
  border: 1px solid #cbd5e1;
  border-radius: 10px;
  outline: none;
  font-size: 13px;
}

.row {
  display: flex;
  gap: 10px;
  align-items: center;
}

.btn {
  padding: 10px 12px;
  border: 1px solid #0ea5e9;
  background: #0ea5e9;
  color: #ffffff;
  border-radius: 10px;
  font-size: 13px;
  cursor: pointer;
  white-space: nowrap;
}

.btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.tabs {
  display: flex;
  gap: 8px;
  margin: 12px 0;
}

.tab {
  flex: 1;
  padding: 10px 10px;
  border-radius: 10px;
  border: 1px solid #cbd5e1;
  background: #f8fafc;
  cursor: pointer;
  font-size: 13px;
}

.tab.active {
  border-color: #0ea5e9;
  background: #e0f2fe;
}

.error {
  padding: 10px 10px;
  border-radius: 10px;
  border: 1px solid #fecaca;
  background: #fef2f2;
  color: #991b1b;
  font-size: 13px;
  margin-bottom: 12px;
}

.list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 10px;
}

.list-item {
  text-align: left;
  padding: 10px 10px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  cursor: pointer;
}

.list-item:hover {
  border-color: #94a3b8;
}

.list-title {
  font-size: 13px;
  font-weight: 700;
  overflow-wrap: anywhere;
}

.list-sub {
  margin-top: 4px;
  font-size: 12px;
  color: #64748b;
  overflow-wrap: anywhere;
}

.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace;
  font-size: 12px;
  color: #334155;
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
  flex: 1;
}

.card {
  margin-top: 10px;
  padding: 10px 10px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
}

.card-title {
  font-size: 13px;
  font-weight: 700;
}

.card-sub {
  margin-top: 6px;
  font-size: 12px;
  color: #334155;
}

@media (max-width: 900px) {
  .panel {
    width: 340px;
  }
}

@media (max-width: 760px) {
  .main {
    flex-direction: column;
  }

  .panel {
    width: 100%;
    max-width: none;
    border-right: none;
    border-bottom: 1px solid #e2e8f0;
  }

  .map-wrap {
    flex: 1;
  }
}
</style>
