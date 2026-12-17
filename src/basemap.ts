import L from 'leaflet';

// Esri Dark Gray Canvas: free to use without an API key, dark styling to match the dashboard.
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas';
const ATTR =
  'Tiles &copy; <a href="https://www.esri.com/">Esri</a> &mdash; Esri, HERE, Garmin, &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, and the GIS user community';

// Dark Gray Canvas tiles exist reliably to level 16; Leaflet upscales beyond that.
const TILE_OPTS = { maxNativeZoom: 16, maxZoom: 19 };

/** Dark base map without labels, so weather and fire overlays read clearly. */
export const basemap = () =>
  L.tileLayer(`${ESRI}/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`, {
    ...TILE_OPTS,
    attribution: ATTR,
  });

/** Place labels drawn above the overlays. */
export function labels(map: L.Map) {
  if (!map.getPane('labels')) {
    const pane = map.createPane('labels');
    pane.style.zIndex = '460';
    pane.style.pointerEvents = 'none';
  }
  return L.tileLayer(`${ESRI}/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}`, {
    ...TILE_OPTS,
    pane: 'labels',
  });
}
