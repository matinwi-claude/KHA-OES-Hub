import { RENO, getJSON, getText, every, esc, compass } from './util';
import { onWeather } from './weather';

type Priority = 'Critical' | 'High';

interface Source {
  id: string;
  info: string;
  source: string;
  url: string;
  priority: Priority;
  icon: string; // inline SVG path data (24x24 viewBox)
}

/** The tracked-information table. Each row opens its source in a new tab. */
const SOURCES: Source[] = [
  {
    id: 'warnings',
    info: 'Severe weather warnings',
    source: 'National Weather Service API',
    url: 'https://www.weather.gov/rev/',
    priority: 'Critical',
    icon: 'M12 3 2 20h20L12 3Zm0 6v5m0 3v.5',
  },
  {
    id: 'wind',
    info: 'Wind speed, direction and gusts',
    source: 'NOAA',
    url: `https://forecast.weather.gov/MapClick.php?lat=${RENO.lat}&lon=${RENO.lon}&FcstType=graphical`,
    priority: 'Critical',
    icon: 'M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7',
  },
  {
    id: 'radar',
    info: 'Weather radar and precipitation',
    source: 'NOAA nowCOAST',
    url: 'https://nowcoast.noaa.gov/',
    priority: 'High',
    icon: 'M12 12 19 5M12 3a9 9 0 1 0 9 9M12 7a5 5 0 1 0 5 5',
  },
  {
    id: 'metar',
    info: 'Aviation weather and METARs',
    source: 'Aviation Weather Center',
    url: `https://aviationweather.gov/data/metar/?id=${RENO.station}&hours=0&decoded=yes`,
    priority: 'Critical',
    icon: 'M2 13l8-2 4-8h2l-2 8 6 1 2-3h2l-1 5 1 5h-2l-2-3-6 1 2 8h-2l-4-8-8-2v-2Z',
  },
  {
    id: 'lightning',
    info: 'Lightning strikes',
    source: 'NOAA NESDIS',
    url: 'https://www.star.nesdis.noaa.gov/GOES/sector.php?sat=G18&sector=psw',
    priority: 'High',
    icon: 'M13 2 4 14h7l-1 8 9-12h-7l1-8Z',
  },
  {
    id: 'hurricane',
    info: 'Hurricane tracks and forecasts',
    source: 'National Hurricane Center',
    url: 'https://www.nhc.noaa.gov/',
    priority: 'High',
    icon: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm0-6c-5 0-8 3-8 6m8 12c5 0 8-3 8-6M4 9c0 3 3 5 8 3m8 3c0-3-3-5-8-3',
  },
  {
    id: 'aqi',
    info: 'Air quality and smoke',
    source: 'AirNow',
    url: 'https://www.airnow.gov/?city=Reno&state=NV&country=USA',
    priority: 'High',
    icon: 'M3 15h13a3 3 0 1 0-3-3M5 19h9M3 11h6',
  },
];

const ORDER: Priority[] = ['Critical', 'High'];

export function initSources() {
  const list = document.getElementById('source-list')!;
  const sorted = [...SOURCES].sort((a, b) => ORDER.indexOf(a.priority) - ORDER.indexOf(b.priority));
  list.innerHTML = sorted
    .map(
      (s) => `<li>
        <a class="source" href="${s.url}" target="_blank" rel="noopener">
          <svg class="src-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${s.icon}"/></svg>
          <span class="src-main">
            <span class="src-info">${esc(s.info)}</span>
            <span class="src-status" id="status-${s.id}">${esc(s.source)}</span>
          </span>
          <span class="prio prio-${s.priority.toLowerCase()}">${s.priority}</span>
          <span class="src-link">${esc(s.source)} <span aria-hidden="true">↗</span></span>
        </a>
      </li>`,
    )
    .join('');

  const set = (id: string, html: string, tone: 'ok' | 'warn' | 'bad' | '' = '') => {
    const el = document.getElementById(`status-${id}`);
    if (!el) return;
    el.innerHTML = html;
    el.dataset.tone = tone;
  };

  set('radar', 'Radar overlay on the Reno weather map');
  set('lightning', 'GOES-West lightning mapper imagery');

  onWeather(({ alerts, obs }) => {
    if (alerts.length) {
      const sev = alerts.some((a) => ['Extreme', 'Severe'].includes(a.properties.severity));
      set('warnings', `${alerts.length} active: ${esc(alerts.map((a) => a.properties.event).slice(0, 2).join(', '))}`, sev ? 'bad' : 'warn');
    } else set('warnings', 'No active alerts for Reno', 'ok');

    if (obs) {
      const mph = (v: number | null | undefined) => (v == null ? null : Math.round(v * 0.621371));
      const ws = mph(obs.windSpeed?.value);
      const wg = mph(obs.windGust?.value);
      if (ws != null) {
        set('wind', `${compass(obs.windDirection?.value)} ${ws} mph${wg ? `, gusts ${wg} mph` : ''} at KRNO`, (wg ?? ws) >= 35 ? 'bad' : (wg ?? ws) >= 25 ? 'warn' : '');
      }
    }
  });

  every(10 * 60_000, async () => {
    try {
      const raw = (await getText(`https://aviationweather.gov/api/data/metar?ids=${RENO.station}&format=raw`)).trim();
      if (raw) set('metar', `<code>${esc(raw.split('\n')[0])}</code>`);
    } catch {
      /* leave the source name; the link still works */
    }
  });

  every(30 * 60_000, async () => {
    try {
      const d = await getJSON<any>('https://www.nhc.noaa.gov/CurrentStorms.json');
      const storms: any[] = d.activeStorms ?? [];
      set('hurricane', storms.length ? `${storms.length} active: ${esc(storms.map((s) => `${s.classification} ${s.name}`).join(', '))}` : 'No active tropical cyclones', storms.length ? 'warn' : 'ok');
    } catch {
      /* leave the source name */
    }
  });

  every(30 * 60_000, async () => {
    try {
      const d = await getJSON<any>(
        `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${RENO.lat}&longitude=${RENO.lon}&current=us_aqi,pm2_5`,
      );
      const aqi = d.current?.us_aqi;
      if (aqi == null) return;
      const [label, tone] =
        aqi <= 50 ? ['Good', 'ok'] : aqi <= 100 ? ['Moderate', ''] : aqi <= 150 ? ['Unhealthy for sensitive groups', 'warn'] : ['Unhealthy', 'bad'];
      set('aqi', `US AQI ${Math.round(aqi)} · ${label} <span class="muted">(model estimate)</span>`, tone as any);
    } catch {
      /* leave the source name */
    }
  });
}
