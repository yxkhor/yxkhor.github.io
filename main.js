(() => {
  // Years since the first job, May 2009
  const words = ['Seventeen', 'Eighteen', 'Nineteen', 'Twenty', 'Twenty-one', 'Twenty-two', 'Twenty-three', 'Twenty-four', 'Twenty-five'];
  const now = new Date();
  const years = now.getFullYear() - 2009 - (now.getMonth() < 4 ? 1 : 0);
  if (words[years - 17]) document.querySelector('[data-years]').textContent = words[years - 17];

  const stage = document.querySelector('.stage');
  const [light, text] = stage.querySelectorAll('canvas');
  const button = document.querySelector('.mode');
  const ctx = light.getContext && light.getContext('2d'), ink = ctx && text.getContext('2d');
  if (!ink) return;
  const { depth, drawLight, drawText } = window.flight;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const mouse = matchMedia('(hover: hover) and (pointer: fine)');
  const stops = [...document.querySelectorAll('.stop')];

  let w = 0, h = 0, marks = [], queued = false, last = 0;
  let pos = null;                      // scroll position as the camera sees it, eased
  const look = { x: 0, y: 0, tx: 0, ty: 0 };
  let rich = null, canvas3d = null;    // the Three.js version, once it is ready
  let mode = 'light', fading = 0, ratio = 1, chosen = false;

  const home = () => w > 900 ? -2.9 : -3.1;
  const dpr = () => devicePixelRatio || 1;

  // Each job is a mark on the page. Between two marks the camera flies between their years.
  function measure() {
    w = stage.clientWidth;
    h = stage.clientHeight;
    const d = Math.min(2, dpr());
    [[light, ctx], [text, ink]].forEach(([c, x]) => {
      c.width = Math.round(w * d);
      c.height = Math.round(h * d);
      x.setTransform(d, 0, 0, d, 0, 0);
    });
    if (rich) rich.size(w, h, ratio = Math.min(ratio, bestRatio()));
    marks = [{ y: 0, z: home(), span: null }, ...stops.map(s => {
      const r = s.getBoundingClientRect();
      return {
        y: r.top + scrollY + r.height / 2 - innerHeight / 2,
        z: depth(+s.dataset.to) - 2.2,
        span: [+s.dataset.from, +s.dataset.to],
      };
    })];
    ask();
  }

  function where(y) {
    let i = marks.findIndex(m => m.y > y);
    if (i < 0) i = marks.length;
    const a = marks[Math.max(0, i - 1)], b = marks[i];
    let t = b && i ? (y - a.y) / (b.y - a.y) : 0;
    t = t * t * (3 - 2 * t);
    return { cam: b ? a.z + (b.z - a.z) * t : a.z, a: a.span, b: b ? b.span : a.span, t };
  }

  function frame(time) {
    queued = false;
    const gap = last ? time - last : 0, dt = gap && gap < 100 ? gap : 1000 / 60;
    last = time;
    // The same pace on a 60 Hz and a 120 Hz screen
    const ease = 1 - Math.exp(-dt / 95);
    const target = still.matches ? 0 : scrollY, before = pos;
    pos = pos === null || still.matches ? target : pos + (target - pos) * ease;
    look.x += (look.tx - look.x) * ease * .6;
    look.y += (look.ty - look.y) * ease * .6;
    const moving = Math.abs(target - pos) > .3, looking = Math.hypot(look.tx - look.x, look.ty - look.y) > .0008;
    if (!moving) pos = target;

    const s = where(pos), end = marks[marks.length - 1].y + h * 1.5;
    s.ox = look.x; s.oy = look.y;
    s.labels = Math.max(0, 1 - (s.cam - home()) / .7);
    s.speed = before === null || !moving ? 0 : Math.min(3, Math.abs(where(before).cam - s.cam) / dt * 180);
    if (Math.min(pos, scrollY) < end) {
      if (mode === 'light' || fading) drawLight(ctx, w, h, s);
      if (rich && (mode === 'rich' || fading)) rich.draw(s);
      drawText(ink, w, h, s);
      if (mode === 'rich' && gap && gap < 250) pace(gap);
    }
    if (moving || looking || fading) ask(); else last = 0;
  }
  function ask() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(frame);
  }

  // ---- Which version ----
  // Light is what everyone starts with. Rich replaces it only where the device can carry it.

  const bestRatio = () => Math.min(dpr(), 2, Math.max(1, Math.sqrt(3.4e6 / (w * h || 1))));

  function context(strict) {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: strict });
    return gl && { c, gl };
  }

  // Before anything is downloaded: a slow or metered line, little memory,
  // a browser from before 2023, or no graphics chip all mean light.
  function fit() {
    const net = navigator.connection || {};
    if (net.saveData || /2g|3g/.test(net.effectiveType || '')) return null;
    if (navigator.deviceMemory && navigator.deviceMemory < 4) return null;
    if (!('popover' in HTMLElement.prototype)) return null;
    const probe = context(true);
    if (!probe) return null;
    if (!mouse.matches && probe.gl.getParameter(probe.gl.MAX_TEXTURE_SIZE) < 8192) return null;
    return probe;
  }

  const load = src => new Promise((ok, no) => {
    if (document.querySelector(`script[src="${src}"]`)) return ok();
    const tag = document.createElement('script');
    tag.src = src;
    tag.onload = ok;
    tag.onerror = () => { tag.remove(); no(new Error(src)); };
    document.body.append(tag);
  });

  let starting = false;
  async function goRich(forced) {
    if (mode === 'rich' || starting) return;
    if (rich) return show('rich');
    const made = forced ? context(false) : fit();
    if (!made) return label(forced ? '3D isn’t available in this browser' : null);
    starting = true;
    if (forced) label('Loading 3D');
    try {
      await load('lib/three-0.187.0.js');
      await load('scene3d.js');
      canvas3d = made.c;
      canvas3d.className = 'rich';
      canvas3d.addEventListener('webglcontextlost', e => { e.preventDefault(); drop(); });
      const scene = window.flight3d(canvas3d, made.gl);
      ratio = bestRatio();
      scene.size(w, h, ratio);
      // Try it out of sight first. Too slow at full sharpness, then at plain sharpness: stay light.
      const trial = { ...where(marks[Math.min(2, marks.length - 1)].y), labels: 0 };
      if (!forced && scene.time(trial) > 13) {
        scene.size(w, h, ratio = 1);
        if (scene.time(trial) > 13) { scene.dispose(); canvas3d = null; return label(); }
      }
      rich = scene;
      stage.insertBefore(canvas3d, text);
      show('rich');
    } catch (e) {
      canvas3d = null;
      label(forced ? '3D couldn’t load' : null);
    } finally {
      starting = false;
    }
  }

  // Both versions share one camera, so one can fade into the other mid-flight
  function show(next) {
    mode = next;
    gaps = [];
    clearTimeout(fading);
    if (canvas3d) {
      canvas3d.getBoundingClientRect();
      canvas3d.style.opacity = next === 'rich' ? 1 : 0;
    }
    fading = setTimeout(() => { fading = 0; ask(); }, 750);
    label();
    ask();
  }

  // The graphics chip was taken away: the light version is already underneath
  function drop() {
    if (canvas3d) canvas3d.remove();
    rich = canvas3d = null;
    show('light');
  }

  // While it runs: if half of the last 40 frames took over 24 ms, lower the sharpness, and if that isn't enough go light
  let gaps = [];
  function pace(gap) {
    if (fading) return;
    gaps.push(gap);
    if (gaps.length < 40) return;
    const slow = gaps.sort((a, b) => a - b)[20] > 24;
    gaps = [];
    if (!slow) return;
    if (ratio > 1) rich.size(w, h, ratio = Math.max(1, ratio * .7));
    else if (!chosen) show('light');
  }

  function label(note) {
    button.hidden = still.matches;
    button.textContent = note || (mode === 'rich' ? 'Turn 3D off' : 'Turn 3D on');
  }
  button.addEventListener('click', () => {
    chosen = true;
    if (mode === 'rich') show('light'); else goRich(true);
  });

  // ---- Start ----
  addEventListener('scroll', () => { if (!still.matches) ask(); }, { passive: true });
  addEventListener('pointermove', e => {
    if (!mouse.matches || still.matches || scrollY > marks[marks.length - 1].y + h) return;
    look.tx = (e.clientX / innerWidth - .5) * .22;
    look.ty = (e.clientY / innerHeight - .5) * .12;
    ask();
  }, { passive: true });
  const calm = () => {
    if (still.matches) { look.tx = look.ty = look.x = look.y = 0; if (mode === 'rich') show('light'); }
    label();
    measure();
  };
  still.addEventListener('change', calm);
  new ResizeObserver(measure).observe(document.querySelector('.flight'));
  document.fonts?.load('500 16px "Mona Sans"').then(ask);
  calm();

  const later = () => (window.requestIdleCallback || (f => setTimeout(f, 300)))(() => { if (!still.matches && !chosen) goRich(false); });
  if (document.readyState === 'complete') later(); else addEventListener('load', later);
})();
