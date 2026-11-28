export const RENO = { lat: 39.5296, lon: -119.8138, station: 'KRNO' } as const;

/** fetch JSON with a timeout; throws on HTTP errors so callers can fall back. */
export async function getJSON<T = any>(url: string, timeoutMs = 20000): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(t);
  }
}

export async function getText(url: string, timeoutMs = 20000): Promise<string> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`${res.status} for ${url}`);
    return await res.text();
  } finally {
    clearTimeout(t);
  }
}

/** Run `fn` now and every `ms`, skipping runs while the tab is hidden and catching up when it returns. */
export function every(ms: number, fn: () => unknown): void {
  let last = 0;
  const run = () => {
    last = Date.now();
    Promise.resolve(fn()).catch((e) => console.warn(e));
  };
  run();
  setInterval(() => {
    if (!document.hidden) run();
  }, ms);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - last > ms) run();
  });
}

export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

const pacific = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles',
  hour: 'numeric',
  minute: '2-digit',
  timeZoneName: 'short',
});
const pacificDay = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

export const fmtTime = (d: Date | number) => pacific.format(d);
export const fmtDayTime = (d: Date | number) => pacificDay.format(d);

export function compass(deg: number | null | undefined): string {
  if (deg == null || Number.isNaN(deg)) return '';
  const pts = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return pts[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
}

export const fmtInt = (n: number) => Math.round(n).toLocaleString('en-US');
