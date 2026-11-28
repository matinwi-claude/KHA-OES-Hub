import L from 'leaflet';
import { RENO, getJSON, every, esc, fmtTime, fmtDayTime, compass } from './util';
import { WindParticles, fetchWindGrid } from './wind';
import { basemap, labels } from './basemap';

export interface WeatherState {
  alerts: any[]; // NWS alert features for Reno
  obs: any | null; // NWS latest observation properties
}
type Listener = (s: WeatherState) => void;
const state: WeatherState = { alerts: [], obs: null };
const listeners: Listener[] = [];
export const onWeather = (fn: Listener) => listeners.push(fn);
const emit = () => listeners.forEach((fn) => fn(state));

const NWS = 'https://api.weather.gov';
const kmhToMph = (v: number | null) => (v == null ? null : v * 0.621371);

/**
 * NOAA WPC national forecast chart (fronts, pressure centres) from NOAA's ArcGIS map service.
 * Rendered per tile through the MapServer export endpoint.
 */
const WPC_CHART = 'https://mapservices.weather.noaa.gov/vector/rest/services/outlooks/natl_fcst_wx_chart/MapServer';

class ArcGISExportLayer extends L.TileLayer {
  constructor(private base: string, private layerIds: string | null, opts: L.TileLayerOptions) {
    super('', opts);
  }
  setLayerIds(ids: string | null) {
    this.layerIds = ids;
    this.redraw();
  }
  getTileUrl(c: L.Coords): string {
    const size = this.getTileSize();
    const nw = this._map.unproject(c.scaleBy(size), c.z);
    const se = this._map.unproject(c.add([1, 1]).scaleBy(size), c.z);
    const a = L.CRS.EPSG3857.project(nw);
    const b = L.CRS.EPSG3857.project(se);
    const params = new URLSearchParams({
      bbox: [a.x, b.y, b.x, a.y].join(','),
      bboxSR: '3857',
      imageSR: '3857',
      size: `${size.x},${size.y}`,
      format: 'png32',
      transparent: 'true',
      dpi: '96',
      f: 'image',
    });
    if (this.layerIds) params.set('layers', `show:${this.layerIds}`);
    return `${this.base}/export?${params}`;
  }
}

/** Pick the Day 1 front / pressure-centre layers out of the WPC chart service, if we can read its layer list. */
async function pickFrontLayers(): Promise<string | null> {
  try {
    const meta = await getJSON<any>(`${WPC_CHART}?f=json`);
    const layers: any[] = meta.layers ?? [];
    const byId = new Map(layers.map((l) => [l.id, l]));
    const day1 = layers.find((l) => /day\s*1/i.test(l.name) && l.subLayerIds?.length);
    const collect = (l: any): any[] => (l.subLayerIds?.length ? l.subLayerIds.flatMap((id: number) => collect(byId.get(id))) : [l]);
    const pool = day1 ? collect(day1) : layers.filter((l) => !l.subLayerIds?.length);
    const fronts = pool.filter((l) => /front|pressure|high|low|trough|isobar/i.test(l?.name ?? ''));
    const chosen = fronts.length ? fronts : pool;
    return chosen.length ? chosen.map((l) => l.id).join(',') : null;
  } catch (e) {
    console.warn('WPC layer list unavailable, drawing whole chart', e);
    return null;
  }
}

export function initWeather() {
  const map = L.map('wx-map', {
    center: [RENO.lat, RENO.lon],
    zoom: 6,
    minZoom: 4,
    maxZoom: 10,
    zoomControl: true,
    attributionControl: true,
    worldCopyJump: true,
  });
  basemap().addTo(map);
  new ResizeObserver(() => map.invalidateSize()).observe(map.getContainer());

  // Radar (NEXRAD base reflectivity mosaic, Iowa Environmental Mesonet tile cache of NOAA data)
  const radar = L.tileLayer('https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913/{z}/{x}/{y}.png', {
    opacity: 0.6,
    zIndex: 3,
    attribution: 'Radar: NOAA NEXRAD via IEM',
  }).addTo(map);
  // bust the tile cache every 5 minutes so the radar stays current
  every(5 * 60_000, () => radar.setUrl(`https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913/{z}/{x}/{y}.png?t=${Date.now()}`));

  const fronts = new ArcGISExportLayer(WPC_CHART, null, {
    opacity: 0.95,
    zIndex: 4,
    attribution: 'Fronts: NOAA WPC',
  }).addTo(map);
  pickFrontLayers().then((ids) => ids && fronts.setLayerIds(ids));
  every(30 * 60_000, () => fronts.redraw());

  labels(map).addTo(map);

  const alertLayer = L.geoJSON(undefined, {
    style: (f) => ({
      color: alertColor(f?.properties?.severity),
      weight: 1.5,
      fillOpacity: 0.12,
    }),
    onEachFeature: (f, layer) => {
      const p = f.properties ?? {};
      layer.bindPopup(
        `<strong>${esc(p.event)}</strong><br>${esc(p.areaDesc)}<br><span class="muted">Until ${p.ends || p.expires ? esc(fmtDayTime(new Date(p.ends || p.expires))) : 'further notice'}</span>`,
      );
    },
  }).addTo(map);

  const wind = new WindParticles().addTo(map);

  L.circleMarker([RENO.lat, RENO.lon], { radius: 6, color: '#fff', weight: 2, fillColor: '#3aa0ff', fillOpacity: 1 })
    .bindTooltip('Reno', { permanent: true, direction: 'right', className: 'city-label', offset: [6, 0] })
    .addTo(map);

  L.control
    .layers(undefined, { 'Wind flow': wind, Radar: radar, 'Fronts (WPC)': fronts, 'NWS alerts': alertLayer }, { collapsed: true, position: 'topright' })
    .addTo(map);

  document.getElementById('wx-legend')!.innerHTML = `
    <div class="legend-row"><span class="swatch line" style="--c:#cdebff"></span>Wind flow (10 m)</div>
    <div class="legend-row"><span class="swatch" style="--c:#2bd36b"></span><span class="swatch" style="--c:#f5d000"></span><span class="swatch" style="--c:#ff3b30"></span>Radar</div>
    <div class="legend-row"><span class="swatch line" style="--c:#3a7bff"></span><span class="swatch line" style="--c:#ff3b30"></span>Fronts</div>`;

  every(30 * 60_000, async () => {
    try {
      wind.setGrid(await fetchWindGrid());
    } catch (e) {
      console.warn('wind grid failed', e);
    }
  });

  every(5 * 60_000, async () => {
    try {
      const fc = await getJSON<any>(`${NWS}/alerts/active?area=NV,CA`);
      alertLayer.clearLayers();
      alertLayer.addData({ ...fc, features: (fc.features ?? []).filter((f: any) => f.geometry) });
    } catch (e) {
      console.warn('alert polygons failed', e);
    }
  });

  every(5 * 60_000, refreshConditions);
  every(30 * 60_000, refreshForecast);

  const clock = document.getElementById('wx-clock')!;
  const tick = () => (clock.textContent = fmtTime(new Date()));
  tick();
  setInterval(tick, 15_000);
}

function alertColor(sev?: string) {
  switch (sev) {
    case 'Extreme':
      return '#ff2d55';
    case 'Severe':
      return '#ff6b2d';
    case 'Moderate':
      return '#ffc23d';
    default:
      return '#7fb2ff';
  }
}

async function refreshConditions() {
  const box = document.getElementById('wx-now')!;
  const banner = document.getElementById('wx-alert-banner')!;
  const [obsR, alertsR] = await Promise.allSettled([
    getJSON<any>(`${NWS}/stations/${RENO.station}/observations/latest`),
    getJSON<any>(`${NWS}/alerts/active?point=${RENO.lat},${RENO.lon}`),
  ]);

  if (obsR.status === 'fulfilled') {
    const p = obsR.value.properties;
    state.obs = p;
    const tC = p.temperature?.value;
    const tF = tC == null ? null : tC * 1.8 + 32;
    const ws = kmhToMph(p.windSpeed?.value);
    const wg = kmhToMph(p.windGust?.value);
    const rh = p.relativeHumidity?.value;
    const pres = p.barometricPressure?.value; // Pa
    const vis = p.visibility?.value; // m
    box.innerHTML = `
      <div class="now-temp">${tF == null ? '--' : Math.round(tF)}<span>°F</span></div>
      <div class="now-desc">${esc(p.textDescription || '')}</div>
      <dl class="now-grid">
        <dt>Wind</dt><dd>${ws == null ? '--' : `${compass(p.windDirection?.value)} ${Math.round(ws)} mph`}</dd>
        <dt>Gusts</dt><dd>${wg == null ? 'none' : `${Math.round(wg)} mph`}</dd>
        <dt>Humidity</dt><dd>${rh == null ? '--' : `${Math.round(rh)}%`}</dd>
        <dt>Pressure</dt><dd>${pres == null ? '--' : `${(pres / 3386.39).toFixed(2)} inHg`}</dd>
        <dt>Visibility</dt><dd>${vis == null ? '--' : `${Math.round(vis / 1609.34)} mi`}</dd>
      </dl>
      <div class="now-meta">KRNO · ${p.timestamp ? esc(fmtTime(new Date(p.timestamp))) : ''}</div>`;
  } else {
    box.innerHTML = `<div class="now-desc">Current conditions unavailable</div><div class="now-meta">NWS KRNO</div>`;
  }

  if (alertsR.status === 'fulfilled') {
    state.alerts = alertsR.value.features ?? [];
    banner.innerHTML = state.alerts.length
      ? state.alerts
          .slice(0, 3)
          .map((a) => `<span class="alert-chip sev-${esc(a.properties.severity)}">${esc(a.properties.event)}</span>`)
          .join('')
      : '<span class="ok-chip">No active NWS alerts for Reno</span>';
  } else {
    banner.innerHTML = '<span class="muted">NWS alerts unavailable</span>';
  }
  emit();
}

let forecastUrl: string | null = null;
async function refreshForecast() {
  const el = document.getElementById('wx-forecast')!;
  try {
    if (!forecastUrl) {
      const pt = await getJSON<any>(`${NWS}/points/${RENO.lat},${RENO.lon}`);
      forecastUrl = pt.properties.forecast as string;
    }
    const fc = await getJSON<any>(forecastUrl);
    const periods: any[] = fc.properties?.periods ?? [];
    el.innerHTML = periods
      .slice(0, 4)
      .map(
        (p) => `<div class="fc">
          <div class="fc-name">${esc(p.name)}</div>
          <div class="fc-temp">${esc(p.temperature)}°</div>
          <div class="fc-short">${esc(p.shortForecast)}</div>
          <div class="fc-wind">${esc(p.windDirection)} ${esc(p.windSpeed)}</div>
        </div>`,
      )
      .join('');
  } catch (e) {
    console.warn('forecast failed', e);
    el.innerHTML = '<div class="muted">NWS forecast unavailable</div>';
  }
}
