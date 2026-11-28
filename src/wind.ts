import L from 'leaflet';
import { getJSON } from './util';

/**
 * Animated wind particles over a Leaflet map.
 * Wind comes from Open-Meteo (free, no key): current 10 m wind on a 2° grid around Reno.
 */

export interface WindGrid {
  lat0: number; // southern edge
  lon0: number; // western edge
  step: number;
  nLat: number;
  nLon: number;
  u: Float32Array; // mph, + east
  v: Float32Array; // mph, + north
  speed: Float32Array;
  time?: string;
}

// 2° spacing keeps one refresh at 80 locations, well inside Open-Meteo's free daily allowance.
export const WIND_BOUNDS = { south: 32, north: 46, west: -128, east: -110, step: 2 };

export async function fetchWindGrid(): Promise<WindGrid> {
  const { south, north, west, east, step } = WIND_BOUNDS;
  const lats: number[] = [];
  const lons: number[] = [];
  const nLat = Math.round((north - south) / step) + 1;
  const nLon = Math.round((east - west) / step) + 1;
  for (let i = 0; i < nLat; i++) {
    for (let j = 0; j < nLon; j++) {
      lats.push(south + i * step);
      lons.push(west + j * step);
    }
  }
  const url =
    'https://api.open-meteo.com/v1/forecast' +
    `?latitude=${lats.join(',')}&longitude=${lons.join(',')}` +
    '&current=wind_speed_10m,wind_direction_10m&wind_speed_unit=mph&timezone=GMT';
  const data = await getJSON<any>(url, 30000);
  const rows: any[] = Array.isArray(data) ? data : [data];
  const n = nLat * nLon;
  const u = new Float32Array(n);
  const v = new Float32Array(n);
  const speed = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const c = rows[k]?.current;
    const s = Number(c?.wind_speed_10m ?? 0);
    const dir = (Number(c?.wind_direction_10m ?? 0) * Math.PI) / 180; // direction wind blows FROM
    u[k] = -s * Math.sin(dir);
    v[k] = -s * Math.cos(dir);
    speed[k] = s;
  }
  return { lat0: south, lon0: west, step, nLat, nLon, u, v, speed, time: rows[0]?.current?.time };
}

/** Bilinear sample; returns null outside the grid. */
export function sampleWind(g: WindGrid, lat: number, lon: number): [number, number] | null {
  const fi = (lat - g.lat0) / g.step;
  const fj = (lon - g.lon0) / g.step;
  if (fi < 0 || fj < 0 || fi > g.nLat - 1 || fj > g.nLon - 1) return null;
  const i = Math.min(Math.floor(fi), g.nLat - 2);
  const j = Math.min(Math.floor(fj), g.nLon - 2);
  const di = fi - i;
  const dj = fj - j;
  const k00 = i * g.nLon + j;
  const k01 = k00 + 1;
  const k10 = k00 + g.nLon;
  const k11 = k10 + 1;
  const lerp = (a: Float32Array) =>
    a[k00] * (1 - di) * (1 - dj) + a[k01] * (1 - di) * dj + a[k10] * di * (1 - dj) + a[k11] * di * dj;
  return [lerp(g.u), lerp(g.v)];
}

const COLORS = ['rgba(160,210,255,0.75)', 'rgba(205,235,255,0.85)', 'rgba(255,255,255,0.95)', 'rgba(255,224,120,0.95)', 'rgba(255,150,90,1)'];
const BREAKS = [5, 12, 20, 30]; // mph

interface Particle {
  x: number;
  y: number;
  age: number;
  max: number;
}

export class WindParticles extends L.Layer {
  private grid: WindGrid | null = null;
  private canvas!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private particles: Particle[] = [];
  private raf = 0;
  private lmap!: L.Map;
  private moving = false;
  private reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  setGrid(g: WindGrid) {
    this.grid = g;
    if (this.lmap) this.reset();
  }

  onAdd(map: L.Map) {
    this.lmap = map;
    this.canvas = L.DomUtil.create('canvas', 'wind-canvas') as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d')!;
    map.getContainer().appendChild(this.canvas);
    map.on('movestart zoomstart', this.onMoveStart, this);
    map.on('moveend zoomend resize', this.reset, this);
    this.reset();
    return this;
  }

  onRemove(map: L.Map) {
    cancelAnimationFrame(this.raf);
    map.off('movestart zoomstart', this.onMoveStart, this);
    map.off('moveend zoomend resize', this.reset, this);
    this.canvas.remove();
    return this;
  }

  private onMoveStart() {
    this.moving = true;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  private reset() {
    this.moving = false;
    const size = this.lmap.getSize();
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = size.x * dpr;
    this.canvas.height = size.y * dpr;
    this.canvas.style.width = `${size.x}px`;
    this.canvas.style.height = `${size.y}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.clearRect(0, 0, size.x, size.y);
    const count = Math.min(2200, Math.round((size.x * size.y) / 450));
    this.particles = Array.from({ length: count }, () => this.spawn({ x: 0, y: 0, age: 0, max: 0 }, true));
    cancelAnimationFrame(this.raf);
    if (this.reduced) this.drawStatic();
    else this.raf = requestAnimationFrame(this.frame);
  }

  private spawn(p: Particle, randomAge = false): Particle {
    const size = this.lmap.getSize();
    p.x = Math.random() * size.x;
    p.y = Math.random() * size.y;
    p.max = 60 + Math.random() * 70;
    p.age = randomAge ? Math.random() * p.max : 0;
    return p;
  }

  private windAt(x: number, y: number): [number, number] | null {
    if (!this.grid) return null;
    const ll = this.lmap.containerPointToLatLng([x, y]);
    return sampleWind(this.grid, ll.lat, ll.lng);
  }

  private frame = () => {
    this.raf = requestAnimationFrame(this.frame);
    if (this.moving || document.hidden || !this.grid) return;
    const { ctx } = this;
    const size = this.lmap.getSize();
    // fade previous trails
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = 'rgba(0,0,0,0.93)';
    ctx.fillRect(0, 0, size.x, size.y);
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineWidth = 1.2;
    // pixel speed scales gently with zoom so trails read at every scale
    const k = 0.045 * Math.pow(1.25, this.lmap.getZoom() - 6);
    const buckets: number[][] = COLORS.map(() => []);
    for (const p of this.particles) {
      const w = this.windAt(p.x, p.y);
      if (!w || p.age++ > p.max) {
        this.spawn(p);
        continue;
      }
      const nx = p.x + w[0] * k;
      const ny = p.y - w[1] * k;
      const s = Math.hypot(w[0], w[1]);
      let b = 0;
      while (b < BREAKS.length && s > BREAKS[b]) b++;
      buckets[b].push(p.x, p.y, nx, ny);
      p.x = nx;
      p.y = ny;
      if (nx < 0 || ny < 0 || nx > size.x || ny > size.y) this.spawn(p);
    }
    buckets.forEach((seg, b) => {
      if (!seg.length) return;
      ctx.strokeStyle = COLORS[b];
      ctx.beginPath();
      for (let i = 0; i < seg.length; i += 4) {
        ctx.moveTo(seg[i], seg[i + 1]);
        ctx.lineTo(seg[i + 2], seg[i + 3]);
      }
      ctx.stroke();
    });
  };

  /** Reduced-motion fallback: a static field of arrows. */
  private drawStatic() {
    if (!this.grid) return;
    const { ctx } = this;
    const size = this.lmap.getSize();
    ctx.clearRect(0, 0, size.x, size.y);
    ctx.lineWidth = 1.4;
    for (let y = 20; y < size.y; y += 40) {
      for (let x = 20; x < size.x; x += 40) {
        const w = this.windAt(x, y);
        if (!w) continue;
        const s = Math.hypot(w[0], w[1]);
        if (s < 0.5) continue;
        const len = Math.min(18, 5 + s * 0.6);
        const ux = w[0] / s;
        const uy = -w[1] / s;
        let b = 0;
        while (b < BREAKS.length && s > BREAKS[b]) b++;
        ctx.strokeStyle = COLORS[b];
        ctx.beginPath();
        ctx.moveTo(x - ux * len * 0.5, y - uy * len * 0.5);
        const hx = x + ux * len * 0.5;
        const hy = y + uy * len * 0.5;
        ctx.lineTo(hx, hy);
        ctx.lineTo(hx - ux * 4 - uy * 3, hy - uy * 4 + ux * 3);
        ctx.moveTo(hx, hy);
        ctx.lineTo(hx - ux * 4 + uy * 3, hy - uy * 4 - ux * 3);
        ctx.stroke();
      }
    }
  }
}
