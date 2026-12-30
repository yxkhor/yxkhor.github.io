(() => {
  // Years since the first job, May 2009
  const words = ['Seventeen', 'Eighteen', 'Nineteen', 'Twenty', 'Twenty-one', 'Twenty-two', 'Twenty-three', 'Twenty-four', 'Twenty-five'];
  const now = new Date();
  const years = now.getFullYear() - 2009 - (now.getMonth() < 4 ? 1 : 0);
  if (words[years - 17]) document.querySelector('[data-years]').textContent = words[years - 17];

  const stage = document.querySelector('.stage');
  const [light, text] = stage.querySelectorAll('canvas');
  const ctx = light.getContext && light.getContext('2d'), ink = ctx && text.getContext('2d');
  if (!ink) return;
  const { depth, drawLight, drawText } = window.flight;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const mouse = matchMedia('(hover: hover) and (pointer: fine)');
  const stops = [...document.querySelectorAll('.stop')];

  let w = 0, h = 0, marks = [], queued = false, last = 0;
  let pos = null, seen = null;         // scroll position as the camera sees it, eased
  const look = { x: 0, y: 0, tx: 0, ty: 0 };
  let rich = null, canvas3d = null;    // the Three.js version, once it is ready
  let mode = 'light', fading = 0, ratio = 1;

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
    if (rich) { rich.size(w, h, ratio = Math.min(ratio, bestRatio())); newSize(); }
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
    seen = s;
    if (Math.min(pos, scrollY) < end) {
      if (mode === 'light' || fading) drawLight(ctx, w, h, s);
      if (rich && (mode === 'rich' || fading)) rich.draw(s);
      drawText(ink, w, h, s);
      if (gap && gap < 250) pace(gap);
    }
    if (moving || looking || fading) return ask();
    last = 0;
    rest();
  }
  function ask() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(frame);
  }

  // ---- Which version ----
  // Everyone starts on light. Rich fades in where the device can carry it, and the choice stays open:
  // rich steps down when it runs slowly, and comes back once the device has shown that it runs smoothly again.

  const FAST = 10, ENOUGH = 13;        // ms a trial frame may take: to come back, and to start
  const SLOW = 24;                     // ms between frames that counts as slow
  let falls = 0, wait = 20000, retryAt = 0;   // each fall to light doubles the wait; the third ends it
  let gaps = [], smooth = false, resting = 0, starting = false, area = 0;

  const bestRatio = () => Math.min(dpr(), 2, Math.max(1, Math.sqrt(3.4e6 / (w * h || 1))));

  // Before anything is downloaded: a slow or metered line, little memory,
  // a browser from before 2023, or no graphics chip all mean light.
  function fit() {
    const net = navigator.connection || {};
    if (!window.THREE && (net.saveData || /2g|3g/.test(net.effectiveType || ''))) return null;   // may change, so ask again later
    falls += 3;                        // the rest can't change during a visit, so a no here is final
    if (navigator.deviceMemory && navigator.deviceMemory < 4) return null;
    if (!('popover' in HTMLElement.prototype)) return null;
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
    if (!gl || (!mouse.matches && gl.getParameter(gl.MAX_TEXTURE_SIZE) < 8192)) return null;
    falls -= 3;
    return { c, gl };
  }

  const load = src => new Promise((ok, no) => {
    if (document.querySelector(`script[src="${src}"]`)) return ok();
    const tag = document.createElement('script');
    tag.src = src;
    tag.onload = ok;
    tag.onerror = () => { tag.remove(); no(new Error(src)); };
    document.body.append(tag);
  });

  function stepDown() {
    smooth = false;
    retryAt = performance.now() + wait;
  }

  async function build() {
    if (rich || starting || still.matches || falls > 2) return;
    starting = true;
    try {
      const made = fit();
      if (!made) return;
      await load('lib/three-0.187.0.js');
      await load('scene3d.js');
      made.c.className = 'rich';
      const scene = window.flight3d(made.c, made.gl);
      made.c.addEventListener('webglcontextlost', e => { e.preventDefault(); if (canvas3d === made.c) { falls++; stepDown(); wait *= 2; drop(); } });
      rich = scene;
      canvas3d = made.c;
      stage.insertBefore(canvas3d, text);
      // Try it out of sight first, at full sharpness and then at plain sharpness. Too slow: stay light for now.
      const trial = { ...where(marks[Math.min(2, marks.length - 1)].y), labels: 0 };
      if (tryAt(bestRatio(), ENOUGH, trial) || tryAt(1, ENOUGH, trial)) { if (!still.matches) show('rich'); }
      else fall();
    } catch (e) {
      falls = 3;                       // a file is missing: light for this visit
      if (rich) drop();
    } finally {
      starting = false;
    }
  }

  function tryAt(r, limit, state) {
    rich.size(w, h, ratio = r);
    return rich.time(state) <= limit;
  }

  // Both versions share one camera, so one can fade into the other mid-flight
  function show(next) {
    mode = next;
    gaps = [];
    smooth = false;
    clearTimeout(fading);
    if (canvas3d) {
      canvas3d.getBoundingClientRect();
      canvas3d.style.opacity = next === 'rich' ? 1 : 0;
    }
    fading = setTimeout(() => { fading = 0; ask(); }, 750);
    ask();
  }

  function fall() {
    falls++;
    stepDown();
    wait *= 2;
    if (mode === 'rich') show('light');
    if (falls > 2) setTimeout(() => { if (rich && mode === 'light') drop(); }, 800);
  }

  // The graphics chip was taken away, or 3D is over for this visit: light carries on at once
  function drop() {
    const lost = mode === 'rich';
    const old = canvas3d, scene = rich;
    if (seen) drawLight(ctx, w, h, seen);
    rich = canvas3d = null;
    if (old) old.remove();
    if (scene) scene.dispose();
    if (lost) show('light');
  }

  // Watch the pace of every 40 moving frames, in either version
  function pace(gap) {
    if (fading) return;
    gaps.push(gap);
    if (gaps.length < 40) return;
    smooth = gaps.sort((a, b) => a - b)[20] <= SLOW;
    gaps = [];
    if (smooth || mode === 'light') return;
    if (ratio > 1) { rich.size(w, h, ratio = Math.max(1, ratio * .7)); stepDown(); }
    else fall();
  }

  // A way back up is only tried while the page is still, after a wait, and once recent scrolling ran smoothly.
  // The trial must beat a tighter limit than the one for starting, so the two versions can't trade places in a loop.
  function rest() {
    clearTimeout(resting);
    resting = setTimeout(() => {
      if (queued || fading || still.matches || document.hidden || falls > 2 || !smooth || performance.now() < retryAt || !seen) return;
      if (!rich) return build();
      if (mode === 'light') {
        if (tryAt(1, FAST, seen)) show('rich'); else fall();
      } else if (ratio < bestRatio()) {
        const was = ratio;
        if (!tryAt(Math.min(bestRatio(), was / .7), FAST, seen)) { rich.size(w, h, ratio = was); stepDown(); }
        ask();
      }
    }, 500);
  }

  // A clearly different window or screen is a new question, so the answer may come sooner
  function newSize() {
    const now = w * h * dpr() ** 2;
    if (area && Math.abs(now / area - 1) > .25) { wait = 20000; retryAt = Math.min(retryAt, performance.now() + 2000); gaps = []; }
    area = now;
  }

  // ---- Start ----
  addEventListener('scroll', () => { if (!still.matches) ask(); }, { passive: true });
  addEventListener('pointermove', e => {
    if (!mouse.matches || still.matches || scrollY > marks[marks.length - 1].y + h) return;
    look.tx = (e.clientX / innerWidth - .5) * .22;
    look.ty = (e.clientY / innerHeight - .5) * .12;
    ask();
  }, { passive: true });

  const later = () => (window.requestIdleCallback || (f => setTimeout(f, 300)))(build);
  still.onchange = () => {
    look.tx = look.ty = look.x = look.y = 0;
    if (still.matches) { if (mode === 'rich') show('light'); }
    else if (rich) { if (falls < 3 && performance.now() >= retryAt) show('rich'); }
    else later();
    measure();
  };
  if (navigator.connection && navigator.connection.addEventListener) navigator.connection.addEventListener('change', () => { if (!rich && document.readyState === 'complete') later(); });
  // Moving the window to a sharper or plainer screen changes no sizes, so ask for that separately
  let screenIs;
  (function watchScreen() {
    screenIs = matchMedia(`(resolution: ${dpr()}dppx)`);
    screenIs.onchange = () => { screenIs.onchange = null; watchScreen(); measure(); };
  })();
  new ResizeObserver(measure).observe(document.querySelector('.flight'));
  document.fonts?.load('500 16px "Mona Sans"').then(ask);
  measure();
  if (document.readyState === 'complete') later(); else addEventListener('load', later);
})();
