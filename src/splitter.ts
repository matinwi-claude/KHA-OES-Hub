/**
 * Draggable vertical dividers. Each one sets a CSS custom property on its
 * container, so the layout itself stays in CSS. Sizes are remembered in
 * localStorage; double-click a divider to reset it. Arrow keys work too.
 */
interface SplitOpts {
  handle: HTMLElement;
  container: HTMLElement;
  /** CSS property to set on the container */
  prop: string;
  /** turn the pointer's x (px from the container's left edge) and the container width into a value */
  fromPointer: (x: number, width: number) => number;
  /** value -> CSS string */
  format: (v: number) => string;
  min: number;
  max: number;
  initial: number;
  /** keyboard step; sign says which way ArrowRight moves the value */
  step: number;
  storageKey: string;
}

function makeSplitter(o: SplitOpts) {
  const clamp = (v: number) => Math.min(o.max, Math.max(o.min, v));
  let value = o.initial;
  const saved = Number(localStorage.getItem(o.storageKey));
  if (saved) value = clamp(saved);

  const apply = (v: number, save = true) => {
    value = clamp(v);
    o.container.style.setProperty(o.prop, o.format(value));
    o.handle.setAttribute('aria-valuenow', String(Math.round(value)));
    if (save) localStorage.setItem(o.storageKey, String(value));
  };
  o.handle.setAttribute('aria-valuemin', String(o.min));
  o.handle.setAttribute('aria-valuemax', String(o.max));
  apply(value, false);

  o.handle.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    o.handle.setPointerCapture(e.pointerId);
    document.body.classList.add('resizing');
    o.handle.classList.add('active');
    const move = (ev: PointerEvent) => {
      // measure the content box, so the container's own padding doesn't count
      const r = o.container.getBoundingClientRect();
      const cs = getComputedStyle(o.container);
      const pl = parseFloat(cs.paddingLeft) || 0;
      const pr = parseFloat(cs.paddingRight) || 0;
      apply(o.fromPointer(ev.clientX - r.left - pl, r.width - pl - pr));
    };
    const up = (ev: PointerEvent) => {
      o.handle.releasePointerCapture(ev.pointerId);
      o.handle.removeEventListener('pointermove', move);
      o.handle.removeEventListener('pointerup', up);
      o.handle.removeEventListener('pointercancel', up);
      document.body.classList.remove('resizing');
      o.handle.classList.remove('active');
    };
    o.handle.addEventListener('pointermove', move);
    o.handle.addEventListener('pointerup', up);
    o.handle.addEventListener('pointercancel', up);
  });
  o.handle.addEventListener('dblclick', () => {
    apply(o.initial, false);
    localStorage.removeItem(o.storageKey);
  });
  o.handle.addEventListener('keydown', (e) => {
    const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    apply(value + dir * o.step);
  });
}

export function initSplitters() {
  // Between the wildfire panel and the weather panel: share of the row given to the wildfires, in %.
  const dash = document.querySelector<HTMLElement>('.dash')!;
  makeSplitter({
    handle: document.getElementById('split-panels')!,
    container: dash,
    prop: '--fires-share',
    fromPointer: (x, w) => (x / w) * 100,
    format: (v) => `${v}`,
    min: 30,
    max: 78,
    initial: 60,
    step: 2,
    storageKey: 'oes.split.panels',
  });

  // Between the wildfire map and its "largest fires" column: the column's width in px.
  const body = document.querySelector<HTMLElement>('.fires-body')!;
  makeSplitter({
    handle: document.getElementById('split-fires-side')!,
    container: body,
    prop: '--side-w',
    fromPointer: (x, w) => w - x,
    format: (v) => `${v}px`,
    min: 220,
    max: 600,
    initial: 300,
    step: -20, // ArrowRight narrows the column
    storageKey: 'oes.split.firesSide',
  });
}
