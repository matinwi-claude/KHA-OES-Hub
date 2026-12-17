import { esc } from './util';

interface Tool {
  name: string;
  desc: string;
  url: string;
  icon: string; // inner SVG markup, 24x24 viewBox, stroked
}

const TOOLS: Tool[] = [
  {
    name: 'Endurance',
    desc: 'Flight endurance planner',
    url: 'https://endurance.dev.khaero.com',
    // stopwatch
    icon: '<circle cx="12" cy="13" r="8"/><path d="M12 13V9M9 2h6M12 2v3M19 6l1.5-1.5"/>',
  },
  {
    name: 'Range Estimator',
    desc: 'Mission range calculator',
    url: 'https://range-estimator.khaero.com/',
    // range rings with a bearing line
    icon: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/><path d="M12 12l6-6"/>',
  },
  {
    name: 'K1000 Interactive',
    desc: 'K1000 digital twin',
    url: 'https://k1000-2d-viewer.matin-winiarski.workers.dev/',
    // fixed-wing aircraft, top view
    icon: '<path d="M12 2.5c.8 0 1.2.8 1.2 2v5l8.3 3v2l-8.3-1.6v4.6l2.6 1.8v1.6L12 20l-3.8 1v-1.6l2.6-1.8v-4.6L2.5 14.5v-2l8.3-3v-5c0-1.2.4-2 1.2-2Z"/>',
  },
  {
    name: 'Khaero Internal Records',
    desc: 'Internal data records',
    url: 'https://jc.khaero.com/#/data/records',
    // database cylinder
    icon: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  },
];

export function initTools() {
  document.getElementById('tool-grid')!.innerHTML = TOOLS.map(
    (t) => `<a class="tool" href="${t.url}" target="_blank" rel="noopener">
      <span class="tool-icon"><svg viewBox="0 0 24 24" aria-hidden="true">${t.icon}</svg></span>
      <span class="tool-name">${esc(t.name)}</span>
      <span class="tool-desc">${esc(t.desc)}</span>
    </a>`,
  ).join('');
}
