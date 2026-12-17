import L from 'leaflet';
import { getJSON, every, esc, fmtDayTime, fmtInt, fmtTime } from './util';
import { basemap, labels } from './basemap';

/** NIFC WFIGS: current wildland fire incident locations (public, no key). */
const WFIGS =
  'https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Incident_Locations_Current/FeatureServer/0/query';

export interface Fire {
  id: string;
  name: string;
  state: string;
  acres: number | null;
  contained: number | null;
  behavior: string; // Minimal | Moderate | Active | Extreme | Unknown
  discovered: number | null;
  updated: number | null;
  lat: number;
  lon: number;
}

/** Intensity levels from WFIGS "FireBehaviorGeneral", highest first. */
export const INTENSITY: { key: string; label: string; color: string }[] = [
  { key: 'Extreme', label: 'Extreme', color: '#ff2d55' },
  { key: 'Active', label: 'Active', color: '#ff7a1a' },
  { key: 'Moderate', label: 'Moderate', color: '#ffc23d' },
  { key: 'Minimal', label: 'Minimal', color: '#fff1b8' },
  { key: 'Unknown', label: 'Not reported', color: '#8f9bb0' },
];
const colorFor = (b: string) => (INTENSITY.find((i) => i.key === b) ?? INTENSITY[4]).color;
const rank = (b: string) => {
  const i = INTENSITY.findIndex((x) => x.key === b);
  return i < 0 ? INTENSITY.length : i;
};

function normalize(f: any): Fire | null {
  const raw = f.properties ?? f.attributes ?? {};
  const p: Record<string, any> = {};
  for (const k of Object.keys(raw)) p[k.toLowerCase()] = raw[k];
  const [lon, lat] = f.geometry?.coordinates ?? [f.geometry?.x, f.geometry?.y];
  if (typeof lat !== 'number' || typeof lon !== 'number') return null;
  const type = String(p.incidenttypecategory ?? 'WF').toUpperCase();
  if (type !== 'WF') return null; // skip prescribed burns and other incident types
  const behaviorRaw = String(p.firebehaviorgeneral ?? '').trim();
  const behavior = INTENSITY.some((i) => i.key === behaviorRaw) ? behaviorRaw : 'Unknown';
  const num = (v: any) => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
  return {
    id: String(p.irwinid ?? p.uniquefireidentifier ?? p.objectid ?? `${lat},${lon}`),
    name: titleCase(String(p.incidentname ?? 'Unnamed fire').trim()),
    state: String(p.poostate ?? '').replace(/^US-/, ''),
    acres: num(p.incidentsize ?? p.dailyacres ?? p.calculatedacres),
    contained: num(p.percentcontained),
    behavior,
    discovered: num(p.firediscoverydatetime),
    updated: num(p.modifiedondatetime_dt ?? p.modifiedondatetime),
    lat,
    lon,
  };
}

async function fetchFires(): Promise<Fire[]> {
  const out: Fire[] = [];
  const pageSize = 2000;
  for (let page = 0; page < 6; page++) {
    const params = new URLSearchParams({
      where: '1=1',
      outFields: '*',
      outSR: '4326',
      f: 'geojson',
      resultOffset: String(page * pageSize),
      resultRecordCount: String(pageSize),
    });
    const fc = await getJSON<any>(`${WFIGS}?${params}`, 30000);
    if (fc.error) throw new Error(fc.error.message ?? 'WFIGS error');
    const feats: any[] = fc.features ?? [];
    for (const f of feats) {
      const fire = normalize(f);
      if (fire) out.push(fire);
    }
    const more = fc.exceededTransferLimit || fc.properties?.exceededTransferLimit;
    if (!more || feats.length === 0) break;
  }
  return out;
}

/** Feed names often arrive in all caps ("PORCUPINE RIDGE"): show them as "Porcupine Ridge". */
function titleCase(name: string) {
  if (name !== name.toUpperCase()) return name; // already mixed case, leave it alone
  return name.toLowerCase().replace(/(^|[\s\-/(])([a-z])/g, (_, pre, c) => pre + c.toUpperCase());
}

const radiusFor = (acres: number | null) => Math.max(3.5, Math.min(28, 3 + Math.sqrt(acres ?? 0) / 11));

export function initFires() {
  const map = L.map('fire-map', {
    center: [39.5, -98.5],
    zoom: 4,
    minZoom: 3,
    maxZoom: 12,
    worldCopyJump: true,
  });
  basemap().addTo(map);
  labels(map).addTo(map);
  // Keep the contiguous US in view whatever the panel size
  const fitUS = () => map.fitBounds([[24.5, -125], [49.5, -66.5]], { animate: false });
  fitUS();
  new ResizeObserver(() => map.invalidateSize()).observe(map.getContainer());

  const layer = L.layerGroup().addTo(map);

  // "Whole US" button under the zoom control
  const ResetCtl = L.Control.extend({
    onAdd() {
      const b = L.DomUtil.create('button', 'leaflet-bar reset-view');
      b.type = 'button';
      b.title = 'Show the whole US';
      b.textContent = 'US';
      L.DomEvent.disableClickPropagation(b);
      b.addEventListener('click', fitUS);
      return b;
    },
  });
  new ResetCtl({ position: 'topleft' }).addTo(map);

  document.getElementById('fire-legend')!.innerHTML =
    '<div class="legend-title">Intensity (fire behavior)</div>' +
    INTENSITY.map((i) => `<div class="legend-row"><span class="swatch dot" style="--c:${i.color}"></span>${i.label}</div>`).join('') +
    '<div class="legend-note">Circle size = acres burned</div>';

  const stats = document.getElementById('fire-stats')!;
  const top = document.getElementById('fire-top')!;
  const updated = document.getElementById('fire-updated')!;

  every(5 * 60_000, async () => {
    let fires: Fire[];
    try {
      fires = await fetchFires();
    } catch (e) {
      console.warn('fires failed', e);
      stats.innerHTML = '<span class="muted">Fire feed unavailable, retrying in 5 min</span>';
      return;
    }
    layer.clearLayers();
    // draw small and calm fires first so large, intense ones sit on top
    const ordered = [...fires].sort((a, b) => rank(b.behavior) - rank(a.behavior) || (a.acres ?? 0) - (b.acres ?? 0));
    for (const f of ordered) {
      const m = L.circleMarker([f.lat, f.lon], {
        radius: radiusFor(f.acres),
        color: colorFor(f.behavior),
        weight: 1,
        opacity: 0.95,
        fillColor: colorFor(f.behavior),
        fillOpacity: f.behavior === 'Unknown' ? 0.35 : 0.55,
      });
      m.bindPopup(popupHtml(f));
      m.bindTooltip(`${esc(f.name)} · ${f.acres == null ? '? ac' : `${fmtInt(f.acres)} ac`}`, { direction: 'top' });
      m.addTo(layer);
      (m as any).fireId = f.id;
    }

    const totalAcres = fires.reduce((s, f) => s + (f.acres ?? 0), 0);
    const hot = fires.filter((f) => f.behavior === 'Extreme' || f.behavior === 'Active').length;
    stats.innerHTML = `
      <span class="stat"><b>${fmtInt(fires.length)}</b> incidents</span>
      <span class="stat"><b>${fmtInt(totalAcres)}</b> acres</span>
      <span class="stat"><b>${fmtInt(hot)}</b> active or extreme</span>`;

    const largest = [...fires].sort((a, b) => (b.acres ?? 0) - (a.acres ?? 0)).slice(0, 8);
    top.innerHTML =
      '<div class="card-title">Largest active fires</div>' +
      (largest.length
        ? '<ol>' +
          largest
            .map(
              (f, i) => `<li><button type="button" data-i="${i}">
                <span class="dot" style="--c:${colorFor(f.behavior)}"></span>
                <span class="nm">${esc(f.name)}${f.state ? ` <span class="muted">${esc(f.state)}</span>` : ''}</span>
                <span class="ac">${f.acres == null ? '?' : fmtInt(f.acres)} ac</span>
              </button></li>`,
            )
            .join('') +
          '</ol>'
        : '<div class="muted">No active wildfires reported</div>');
    top.querySelectorAll<HTMLButtonElement>('button[data-i]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const f = largest[Number(btn.dataset.i)];
        map.flyTo([f.lat, f.lon], 8, { duration: 0.8 });
        layer.eachLayer((l: any) => l.fireId === f.id && l.openPopup());
      }),
    );
    updated.textContent = `Updated ${fmtTime(new Date())}`;
  });

}

function popupHtml(f: Fire) {
  const row = (k: string, v: string) => `<tr><th>${k}</th><td>${v}</td></tr>`;
  return `<div class="fire-pop">
    <div class="pop-title">${esc(f.name)}${f.state ? `, ${esc(f.state)}` : ''}</div>
    <table>
      ${row('Size', f.acres == null ? 'Not reported' : `${fmtInt(f.acres)} acres`)}
      ${row('Intensity', `<span class="dot" style="--c:${colorFor(f.behavior)}"></span>${f.behavior === 'Unknown' ? 'Not reported' : esc(f.behavior)}`)}
      ${row('Contained', f.contained == null ? 'Not reported' : `${Math.round(f.contained)}%`)}
      ${f.discovered ? row('Discovered', esc(fmtDayTime(f.discovered))) : ''}
      ${f.updated ? row('Last update', esc(fmtDayTime(f.updated))) : ''}
    </table>
  </div>`;
}
