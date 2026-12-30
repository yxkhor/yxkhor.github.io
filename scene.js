// The career as a flight: one frame per year, one beam per skill.
// This file holds the shape of the scene, shared by both versions, and draws the light version.
(() => {
  const NOW = 2028, FIRST = 2009, LAST = 2027;
  const STEP = 1.05;                    // distance between two years
  const NEAR = .32;                     // closest thing the camera draws
  const HALF_W = 1.75, HALF_H = 1.02;   // half a frame
  const START = -.5;                    // where the beams begin, just ahead of the newest year
  const SKILLS = [
    { name: 'C# and .NET', color: '#ffffff', since: 2009.33 },
    { name: 'Databases', color: '#a9e4ff', since: 2011.5 },
    { name: 'Angular and TypeScript', color: '#4fc3ff', since: 2015.6 },
    { name: 'Cloud and DevOps', color: '#4c86ff', since: 2015.6 },
    { name: 'Integrations and APIs', color: '#3fe0c5', since: 2015.6 },
    { name: 'Leading people', color: '#ff6f91', since: 2020.75 },
    { name: 'Security', color: '#ffb454', since: 2020.75 },
  ];
  SKILLS.forEach((s, i) => {
    const u = i / (SKILLS.length - 1);
    s.x = -1.38 + u * 2.76;
    s.y = -.74 + u * 1.5;
  });

  const depth = year => (NOW - year) * STEP;
  const clamp = v => Math.max(0, Math.min(1, v));
  const mix = (a, b, t) => a + (b - a) * t;

  // Where the eye stands on a screen of this size. Both versions use it, so they line up exactly.
  function view(w, h, s) {
    const wide = w > 900;
    return {
      wide,
      f: wide ? Math.max(w * .62, h * .95) : Math.max(w * 1.02, h * .5),
      vx: w * (wide ? .69 : .56), vy: h * (wide ? .42 : .27),
      ex: (wide ? .28 : .1) + (s.ox || 0), ey: -.16 + (s.oy || 0),
    };
  }

  // Light moves from one job's years (a) to the next job's (b) as t goes from 0 to 1
  const inYears = (span, y) => clamp((y - span[0]) / .3 + .5) * clamp((span[1] - y) / .3 + .5);
  const overlap = (span, y) => clamp((Math.min(y + 1, span[1]) - Math.max(y, span[0])) * 2);
  const frameLight = (s, year) => mix(s.a ? overlap(s.a, year) : 0, s.b ? overlap(s.b, year) : 0, s.t);
  const beamLight = (s, year) => mix(s.a ? inYears(s.a, year) : 1, s.b ? inYears(s.b, year) : 1, s.t);

  // s: { cam, a, b, t, labels, ox, oy }
  function drawLight(ctx, w, h, s) {
    const { cam } = s, { f, vx, vy, ex, ey } = view(w, h, s);
    const at = (x, y, z) => { const k = f / (z - cam); return [vx + (x - ex) * k, vy + (y - ey) * k]; };
    const fog = z => clamp(1.06 - (z - cam) / 17) ** 1.5;
    const poly = pts => { ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); };
    const blade = (p0, p1, r0, r1) => {
      const dx = p1[0] - p0[0], dy = p1[1] - p0[1], n = Math.hypot(dx, dy) || 1, nx = -dy / n, ny = dx / n;
      poly([[p0[0] + nx * r0, p0[1] + ny * r0], [p1[0] + nx * r1, p1[1] + ny * r1], [p1[0] - nx * r1, p1[1] - ny * r1], [p0[0] - nx * r0, p0[1] - ny * r0]]);
      ctx.fill();
    };
    ctx.clearRect(0, 0, w, h);

    for (let year = FIRST; year <= LAST; year++) {
      const z = depth(year + 1);
      if (z - cam < NEAR) continue;
      const a = fog(z) * clamp((z - cam - NEAR) / .9), lit = frameLight(s, year);
      if (a <= 0) continue;
      poly([at(-HALF_W, -HALF_H, z), at(HALF_W, -HALF_H, z), at(HALF_W, HALF_H, z), at(-HALF_W, HALF_H, z)]);
      ctx.globalAlpha = a * mix(.045, .1, lit);
      ctx.fillStyle = '#5f86ff';
      ctx.fill();
      ctx.globalAlpha = a * mix(.34, .95, lit);
      ctx.strokeStyle = `rgb(${mix(125, 207, lit) | 0},${mix(146, 220, lit) | 0},${mix(216, 255, lit) | 0})`;
      ctx.lineWidth = mix(1, 1.5, lit);
      ctx.stroke();
    }

    SKILLS.forEach(k => {
      const end = depth(k.since);
      let z0 = Math.max(START, cam + NEAR);
      ctx.fillStyle = k.color;
      while (z0 < end) {
        const z1 = Math.min(end, z0 + Math.max(.1, (z0 - cam) * .12));
        const mid = (z0 + z1) / 2, a = fog(mid) * clamp((mid - cam - NEAR) / .8);
        if (a > .004) {
          const lit = beamLight(s, NOW - mid / STEP);
          const p0 = at(k.x, k.y, z0), p1 = at(k.x, k.y, z1);
          const r0 = f * .0125 / (z0 - cam), r1 = f * .0125 / (z1 - cam);
          ctx.globalAlpha = a * mix(.07, .16, lit);
          blade(p0, p1, r0 * 4, r1 * 4);
          ctx.globalAlpha = a * mix(.5, 1, lit);
          blade(p0, p1, r0, r1);
        }
        z0 = z1;
      }
    });
    ctx.globalAlpha = 1;
  }

  // Years and skill names sit on a layer of their own, above whichever version is showing
  function drawText(ctx, w, h, s) {
    const { cam } = s, { f, vx, vy, ex, ey, wide } = view(w, h, s);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#e6ecff';
    ctx.textAlign = 'right';
    for (let year = FIRST; year <= LAST; year++) {
      const d = depth(year + 1) - cam;
      if (d < NEAR) continue;
      const size = Math.min(22, f / d * (wide ? .085 : .13));
      if (size <= 11) continue;
      const a = clamp(1.06 - d / 17) ** 1.5 * clamp((d - NEAR) / .9) * clamp((size - 11) / 2);
      ctx.globalAlpha = a * mix(.7, 1, frameLight(s, year));
      ctx.font = `500 ${size.toFixed(1)}px "Mona Sans", sans-serif`;
      ctx.fillText(String(year), Math.min(vx + (HALF_W - ex) * f / d, w - 6) - size * .6, vy + (-HALF_H - ey) * f / d + size * 1.5);
    }
    if (s.labels > 0 && wide) {
      const size = Math.max(14, Math.min(17, w * .0115)), k = f / (START - cam);
      ctx.globalAlpha = s.labels;
      ctx.fillStyle = '#f2f5ff';
      ctx.font = `500 ${size}px "Mona Sans", sans-serif`;
      SKILLS.forEach(b => ctx.fillText(b.name, vx + (b.x - ex) * k - 20, vy + (b.y - ey) * k + size * .35));
    }
    ctx.globalAlpha = 1;
  }

  window.flight = { NOW, FIRST, LAST, STEP, NEAR, HALF_W, HALF_H, START, SKILLS, depth, view, frameLight, drawLight, drawText };
})();
