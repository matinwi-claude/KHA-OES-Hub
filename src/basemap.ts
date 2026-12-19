import L from 'leaflet';

// Esri World Imagery: free to use without an API key.
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';
const ATTR =
  'Imagery &copy; <a href="https://www.esri.com/">Esri</a> &mdash; Esri, Maxar, Earthstar Geographics, and the GIS user community';

// Imagery is available to level 18 almost everywhere; Leaflet upscales beyond that.
const TILE_OPTS = { maxNativeZoom: 18, maxZoom: 19 };

/** Satellite imagery base map without labels. */
export const basemap = () =>
  L.tileLayer(`${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`, {
    ...TILE_OPTS,
    attribution: ATTR,
  });

/** Boundaries and place labels drawn above the overlays. */
export function labels(map: L.Map) {
  if (!map.getPane('labels')) {
    const pane = map.createPane('labels');
    pane.style.zIndex = '460';
    pane.style.pointerEvents = 'none';
  }
  return L.tileLayer(`${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`, {
    ...TILE_OPTS,
    pane: 'labels',
  });
}
