<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import L from 'leaflet'
import iconRetinaUrl from 'leaflet/dist/images/marker-icon-2x.png'
import iconUrl from 'leaflet/dist/images/marker-icon.png'
import shadowUrl from 'leaflet/dist/images/marker-shadow.png'
import { mapAttributionHtml, showLeafletPrefix, showMapAttribution } from '../attribution'

// 地图展示组件（Leaflet）：
// - 使用 Nginx 暴露的 /tiles/{z}/{x}/{y}.png 作为默认瓦片源
// - 对外抛出 map-click 事件，供上层触发反查/POI 查询
export type MapMarker = {
  id: string
  lat: number
  lon: number
  title: string
  kind: 'search' | 'poi' | 'picked'
}

const props = defineProps<{
  tileUrlTemplate: string
  center: { lat: number; lon: number }
  zoom: number
  markers: MapMarker[]
}>()

const emit = defineEmits<{
  (e: 'map-click', payload: { lat: number; lon: number }): void
}>()

const containerRef = ref<HTMLDivElement | null>(null)
let map: L.Map | null = null
let tileLayer: L.TileLayer | null = null
let markerLayer: L.LayerGroup | null = null

const defaultIconProto = L.Icon.Default.prototype as any
if (defaultIconProto?._getIconUrl) {
  delete defaultIconProto._getIconUrl
}

L.Icon.Default.mergeOptions({
  iconRetinaUrl,
  iconUrl,
  shadowUrl,
})

const searchDotIcon = L.divIcon({
  className: 'marker-dot marker-dot--search',
  html: '',
  iconSize: [12, 12],
  iconAnchor: [6, 6],
  popupAnchor: [0, -6],
})

const poiDotIcon = L.divIcon({
  className: 'marker-dot marker-dot--poi',
  html: '',
  iconSize: [12, 12],
  iconAnchor: [6, 6],
  popupAnchor: [0, -6],
})

onMounted(() => {
  if (!containerRef.value) return

  // 初始化地图与底图图层
  map = L.map(containerRef.value, {
    zoomControl: true,
    attributionControl: showMapAttribution,
  }).setView([props.center.lat, props.center.lon], props.zoom)

  if (showMapAttribution) {
    map.attributionControl.setPrefix(showLeafletPrefix ? 'Leaflet' : false)
  }

  tileLayer = L.tileLayer(props.tileUrlTemplate, {
    maxZoom: 19,
    crossOrigin: true,
    attribution: mapAttributionHtml,
  })
  tileLayer.addTo(map)

  markerLayer = L.layerGroup()
  markerLayer.addTo(map)

  map.on('click', (evt: L.LeafletMouseEvent) => {
    emit('map-click', { lat: evt.latlng.lat, lon: evt.latlng.lng })
  })

  renderMarkers()
})

onBeforeUnmount(() => {
  if (map) {
    map.off()
    map.remove()
  }
  map = null
  tileLayer = null
  markerLayer = null
})

watch(
  () => props.tileUrlTemplate,
  (tpl) => {
    if (!map) return
    if (tileLayer) {
      map.removeLayer(tileLayer)
    }
    tileLayer = L.tileLayer(tpl, {
      maxZoom: 19,
      crossOrigin: true,
      attribution: mapAttributionHtml,
    })
    tileLayer.addTo(map)
  },
)

watch(
  () => [props.center.lat, props.center.lon, props.zoom] as const,
  ([lat, lon, zoom]) => {
    if (!map) return
    map.setView([lat, lon], zoom, { animate: true })
  },
)

watch(
  () => props.markers,
  () => renderMarkers(),
  { deep: true },
)

function renderMarkers(): void {
  if (!markerLayer) return
  markerLayer.clearLayers()

  for (const m of props.markers) {
    const icon = m.kind === 'picked' ? undefined : m.kind === 'poi' ? poiDotIcon : searchDotIcon
    const marker = L.marker([m.lat, m.lon], icon ? { icon } : undefined)
    marker.bindPopup(m.title)
    marker.addTo(markerLayer)
  }
}
</script>

<template>
  <div ref="containerRef" class="map" />
</template>

<style scoped>
.map {
  width: 100%;
  height: 100%;
  background: #f1f5f9;
}

:global(.marker-dot) {
  width: 12px;
  height: 12px;
  border-radius: 9999px;
  border: 2px solid #ffffff;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
}

:global(.marker-dot--search) {
  background: #2563eb;
}

:global(.marker-dot--poi) {
  background: #f97316;
}
</style>
