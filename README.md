# KHA OES Hub

Emergency services dashboard for Kraus Hamdani Aerospace.

The page scrolls, top to bottom:

- **Header**: Kraus Hamdani logo and the current Reno time.
- **Active US wildfires**: live NIFC WFIGS current incident feed. Circle size is acres burned, colour is reported fire behavior (Minimal → Extreme). The side column lists the largest fires (click one to fly to it) and the legend. Refreshes every 5 minutes.
- **Reno weather**: one map with animated 10 m wind flow, NEXRAD radar, NOAA WPC fronts and NWS alert polygons; below it, current KRNO conditions next to the NWS forecast.
- **Tracked information**: each row links to its source with its priority.
- **KHA tools**: links to Endurance, Range Estimator, K1000 Interactive and Khaero Internal Records.

All data comes from free public services that need no API keys:

| Data | Source | Refresh |
| --- | --- | --- |
| Wildfires | NIFC WFIGS `WFIGS_Incident_Locations_Current` | 5 min |
| Conditions, alerts, forecast | api.weather.gov (station KRNO) | 5 / 5 / 30 min |
| Wind field | Open-Meteo (80-point 2° grid) | 30 min |
| Radar | NOAA NEXRAD mosaic via Iowa Environmental Mesonet tiles | 5 min |
| Fronts | NOAA WPC national forecast chart (mapservices.weather.noaa.gov) | 30 min |
| METAR | aviationweather.gov | 10 min |
| Tropical cyclones | NHC CurrentStorms.json | 30 min |
| Air quality (model estimate) | Open-Meteo air quality | 30 min |

Each panel fails on its own: if a feed is down, that panel says so and the rest keep working.

## Develop

```sh
npm install
npm run dev
```

## Deploy (Cloudflare Workers, static assets)

```sh
npx wrangler login
npm run deploy
```
