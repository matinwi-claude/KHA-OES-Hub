import L from 'leaflet';

const ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>';

/** Dark base map without labels, so weather and fire overlays read clearly. */
export const basemap = () =>
  L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_nolabels/{z}/{x}/{y}{r}.png', {
    subdomains: 'abcd',
    maxZoom: 19,
    attribution: ATTR,
  });

/** Place labels drawn above the overlays. */
export function labels(map: L.Map) {
  if (!map.getPane('labels')) {
    const pane = map.createPane('labels');
    pane.style.zIndex = '460';
    pane.style.pointerEvents = 'none';
  }
  return L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_only_labels/{z}/{x}/{y}{r}.png', {
    subdomains: 'abcd',
    maxZoom: 19,
    pane: 'labels',
  });
}
