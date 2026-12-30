// The rich version, in Three.js. Loaded only on devices that main.js finds fit for it.
// Light here only adds up, so nothing needs sorting, and every movement follows the scroll position:
// when the page rests the picture rests, and scrolling back runs it backwards.
window.flight3d = (canvas, context) => {
  const T = window.THREE;
  const { NOW, FIRST, LAST, STEP, NEAR, HALF_W, HALF_H, START, SKILLS, depth, view, frameLight } = window.flight;
  const YEARS = LAST - FIRST + 1;
  const FLOOR = HALF_H + .1;
  const rgb = hex => new T.Vector3(...[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255));

  const renderer = new T.WebGLRenderer({ canvas, context, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = 'srgb-linear';     // colours below are already screen colours
  const scene = new T.Scene(), camera = new T.Camera();

  const u = {
    uSize: { value: new T.Vector2(1, 1) },   // screen in CSS pixels
    uV: { value: new T.Vector2() },          // vanishing point on the screen
    uEye: { value: new T.Vector2() },
    uF: { value: 1 }, uCam: { value: 0 }, uSpeed: { value: 0 },
    uA: { value: new T.Vector3() }, uB: { value: new T.Vector3() }, uT: { value: 0 },
    uLit: { value: new Float32Array(YEARS) },
  };

  // The same projection as the light version, written for the graphics chip
  const COMMON = `
    precision highp float;
    uniform vec2 uSize, uV, uEye;
    uniform float uF, uCam, uSpeed, uT, uFlip;
    uniform vec3 uA, uB;
    float fog(float z) { return pow(clamp(1.06 - (z - uCam) / 17., 0., 1.), 1.5); }
    vec2 toScreen(vec3 p) { return uV + (p.xy - uEye) * uF / (p.z - uCam); }
    vec4 toClip(vec2 s, float d) { return vec4((s / uSize * 2. - 1.) * vec2(1., -1.) * d, 0., d); }
    float flip(float y) { return mix(y, ${(2 * FLOOR).toFixed(3)} - y, uFlip); }
    float span(vec3 s, float y) { return mix(1., clamp((y - s.x) / .3 + .5, 0., 1.) * clamp((s.y - y) / .3 + .5, 0., 1.), s.z); }
    float beamLight(float z) { float y = ${NOW}. - z / ${STEP}; return mix(span(uA, y), span(uB, y), uT); }
    float mirror(float y) { return mix(1., .42 * exp(-max(0., y - ${FLOOR.toFixed(3)}) * 1.3), uFlip); }
  `;
  const quad = (extra, count) => {
    const g = new T.InstancedBufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    Object.entries(extra).forEach(([k, [size, data]]) => g.setAttribute(k, new T.InstancedBufferAttribute(new Float32Array(data), size)));
    g.instanceCount = count;
    return g;
  };
  const add = (geometry, vertex, fragment, order, mirrored) => (mirrored ? [1, 0] : [0]).forEach(flip => {
    const material = new T.ShaderMaterial({
      uniforms: { ...u, uFlip: { value: flip } },
      vertexShader: COMMON + vertex, fragmentShader: COMMON + fragment,
      transparent: true, depthTest: false, depthWrite: false, side: 2,
      blending: order === 0 ? T.NoBlending : T.AdditiveBlending,
    });
    const mesh = new T.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = order + (flip ? 0 : .5);
    scene.add(mesh);
  });

  // Air: light gathers at the vanishing point and spreads in soft shafts
  add(quad({}, 1), `
    void main() { gl_Position = vec4(position.xy, 0., 1.); }`, `
    uniform float uRatio;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    float noise(float x) { float i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(hash(vec2(i, 3.)), hash(vec2(i + 1., 3.)), f); }
    void main() {
      vec2 px = vec2(gl_FragCoord.x, 0.) / uRatio;
      px.y = uSize.y - gl_FragCoord.y / uRatio;
      vec2 d = (px - uV) / uF;
      float r = length(d), a = atan(d.y, d.x);
      float shaft = noise(a * 5. + 40. + uCam * .22) * noise(a * 13. + 90. - uCam * .16);
      vec3 c = vec3(.027, .039, .086);
      c += vec3(.045, .085, .27) * exp(-r * 3.) * .85;
      c += vec3(.30, .44, .85) * exp(-r * 17.) * .42;
      c += vec3(.08, .14, .36) * shaft * exp(-r * 1.8) * smoothstep(.02, .3, r) * .8;
      c += (hash(gl_FragCoord.xy) - .5) / 200.;
      gl_FragColor = vec4(c, 1.);
    }`, 0);
  scene.children[0].material.uniforms.uRatio = u.uRatio = { value: 1 };

  // Frames: panes of glass. A sheen crosses each one as you come close.
  const PAD = .3;
  add(quad({ aYear: [1, [...Array(YEARS).keys()]] }, YEARS), `
    attribute float aYear;
    uniform float uLit[${YEARS}];
    varying vec2 vP;
    varying float vLit, vA, vPx, vD;
    void main() {
      float z = (${NOW - FIRST - 1}. - aYear) * ${STEP}, d = z - uCam;
      vP = position.xy * vec2(${(HALF_W + PAD).toFixed(3)}, ${(HALF_H + PAD).toFixed(3)});
      vLit = uLit[int(aYear + .5)];
      vD = d; vPx = d / uF;
      vA = fog(z) * clamp((d - ${NEAR}) / .9, 0., 1.);
      if (vA <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
      gl_Position = toClip(toScreen(vec3(vP.x, flip(vP.y), z)), d);
    }`, `
    varying vec2 vP;
    varying float vLit, vA, vPx, vD;
    void main() {
      vec2 q = abs(vP) - vec2(${HALF_W}, ${HALF_H});
      float e = length(max(q, 0.)) + min(max(q.x, q.y), 0.);
      float w = mix(.55, .95, vLit) * vPx;
      float line = 1. - smoothstep(w, w + vPx, abs(e));
      float soft = exp(-abs(e) * 26.) * mix(.03, .2, vLit) + exp(-abs(e) * 6.) * mix(.006, .045, vLit);
      float inside = step(e, 0.);
      float s = vP.x * .55 + vP.y - (vD * .75 - 2.1);
      float sheen = exp(-s * s * 7.) * smoothstep(4.6, 1.6, vD) * inside;
      vec3 c = mix(vec3(.40, .49, .78) * .5, vec3(.80, .87, 1.) * .92, vLit) * line;
      c += vec3(.36, .50, .95) * soft;
      c += vec3(.24, .36, .85) * inside * mix(.014, .034, vLit);
      c += vec3(.55, .68, 1.) * sheen * mix(.08, .17, vLit);
      gl_FragColor = vec4(c * vA * mirror(flip(vP.y)), 1.);
    }`, 1, true);

  // Each pane has thickness: four lit sides running back into the picture
  const DEEP = .13, wall = new T.InstancedBufferGeometry(), wp = [], wi = [];
  [[-1, -1, 1, -1, .75], [1, -1, 1, 1, .5], [1, 1, -1, 1, 1], [-1, 1, -1, -1, .35]].forEach(([x0, y0, x1, y1, shade], i) => {
    wp.push(x0, y0, shade, x1, y1, shade, x1, y1, -shade, x0, y0, -shade);   // a minus marks the far edge
    wi.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  });
  wall.setAttribute('position', new T.BufferAttribute(new Float32Array(wp), 3));
  wall.setIndex(wi);
  wall.setAttribute('aYear', new T.InstancedBufferAttribute(new Float32Array(Array(YEARS).keys()), 1));
  wall.instanceCount = YEARS;
  add(wall, `
    attribute float aYear;
    uniform float uLit[${YEARS}];
    varying float vK, vBack, vX;
    void main() {
      float far = step(position.z, 0.), z = (${NOW - FIRST - 1}. - aYear) * ${STEP} + far * ${DEEP}, d = z - uCam;
      float a = fog(z) * clamp((d - ${NEAR}) / .9, 0., 1.);
      if (a <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
      float y = flip(position.y * ${HALF_H});
      vK = abs(position.z) * a * mix(.16, .62, uLit[int(aYear + .5)]) * mirror(y);
      vBack = far; vX = position.x * position.y;
      gl_Position = toClip(toScreen(vec3(position.x * ${HALF_W}, y, z)), d);
    }`, `
    varying float vK, vBack, vX;
    void main() {
      float g = mix(.75, .16, vBack) + smoothstep(.93, 1., vBack) * .7;
      gl_FragColor = vec4(vec3(.42, .56, 1.) * vK * g * (.8 + .2 * vX), 1.);
    }`, 2, true);

  // Beams: a hard bright core in a soft halo, with pulses that run ahead of the camera
  const CUTS = 72, beam = new T.InstancedBufferGeometry(), pos = [], index = [];
  for (let i = 0; i <= CUTS; i++) {
    pos.push(i / CUTS, -1, 0, i / CUTS, 1, 0);
    if (i < CUTS) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  beam.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3));
  beam.setIndex(index);
  beam.setAttribute('aBeam', new T.InstancedBufferAttribute(new Float32Array(SKILLS.flatMap((s, i) => [s.x, s.y, depth(s.since), i])), 4));
  beam.setAttribute('aColor', new T.InstancedBufferAttribute(new Float32Array(SKILLS.flatMap(s => rgb(s.color).toArray())), 3));
  beam.instanceCount = SKILLS.length;
  add(beam, `
    attribute vec4 aBeam;
    attribute vec3 aColor;
    varying vec3 vC;
    varying float vS, vZ, vR, vId;
    void main() {
      float z0 = max(${START}, uCam + ${NEAR});
      if (z0 >= aBeam.z) { gl_Position = vec4(2., 2., 2., 1.); return; }
      float z = mix(z0, aBeam.z, position.x * position.x), d = z - uCam;
      float y = flip(aBeam.y);
      vec2 p = toScreen(vec3(aBeam.x, y, z)), q = toScreen(vec3(aBeam.x, y, z + .05));
      vec2 n = normalize(q - p + vec2(1e-5, 0.));
      float r = uF * .0125 / d;
      p += vec2(-n.y, n.x) * position.y * max(r * 9., 5.);
      vS = position.y; vZ = z; vR = max(r, .45) / max(r * 9., 5.); vC = aColor; vId = aBeam.w;
      gl_Position = toClip(p, d);
    }`, `
    varying vec3 vC;
    varying float vS, vZ, vR, vId;
    void main() {
      float s = abs(vS), edge = max(vR * .3, .015);
      float lit = beamLight(vZ);
      float wave = .5 + .5 * cos(vZ * 2.6 - uCam * 4.2 + vId * 2.4);
      float pulse = pow(wave, 22.) * (.35 + .65 * lit);
      float core = 1. - smoothstep(vR - edge, vR + edge, s), near = smoothstep(.32, 1.15, vZ - uCam);
      float halo = (exp(-s * 5.) * .22 + exp(-s * 16.) * .4) * (1. - s) * (1. - s);
      core = mix(core, halo, uFlip * .7);
      vec3 c = vC * core * mix(.34, .84, lit) + vC * halo * (mix(.2, .7, lit) + pulse * .9);
      c += vec3(1.) * core * pulse * .6;
      gl_FragColor = vec4(c * near * fog(vZ) * mirror(flip(0.) - .4), 1.);
    }`, 3, true);

  // Sparks where a skill passes through a year, and where each beam sets out
  const spark = [], tint = [];
  SKILLS.forEach(s => {
    const c = rgb(s.color).toArray();
    spark.push(s.x, s.y, START, -1); tint.push(...c);
    for (let i = 0; i < YEARS; i++) if (depth(FIRST + i + 1) < depth(s.since)) { spark.push(s.x, s.y, depth(FIRST + i + 1), i); tint.push(...c); }
  });
  add(quad({ aSpot: [4, spark], aColor: [3, tint] }, spark.length / 4), `
    attribute vec4 aSpot;
    attribute vec3 aColor;
    uniform float uLit[${YEARS}];
    varying vec2 vQ;
    varying vec3 vC;
    void main() {
      float d = aSpot.z - uCam, lit = aSpot.w < 0. ? .8 : uLit[int(aSpot.w + .5)];
      float a = fog(aSpot.z) * clamp((d - ${NEAR}) / .5, 0., 1.);
      if (a <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
      vQ = position.xy;
      vC = aColor * a * mix(.3, 1.15, lit) * mix(1., .25, uFlip);
      vec2 p = toScreen(vec3(aSpot.x, flip(aSpot.y), aSpot.z)) + position.xy * uF / d * .3;
      gl_Position = toClip(p, d);
    }`, `
    varying vec2 vQ;
    varying vec3 vC;
    void main() {
      float r = length(vQ), fade = max(0., 1. - r);
      float flare = exp(-abs(vQ.y) * 60.) * exp(-abs(vQ.x) * 4.);
      gl_FragColor = vec4(vC * (exp(-r * 22.) * 1.1 + exp(-r * 4.5) * .2 + flare * .5) * fade * (2. - fade), 1.);
    }`, 4, true);

  // Dust: hangs still, and draws out into streaks at speed
  let seed = 7;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const DUST = 620, dust = [];
  for (let i = 0; i < DUST; i++) dust.push(-2.9 + rnd() * 5.8, -1.7 + rnd() * 2.7, rnd() * 15, .35 + rnd() * .65);
  add(quad({ aDust: [4, dust] }, DUST), `
    attribute vec4 aDust;
    varying float vA;
    varying vec2 vQ;
    void main() {
      float z = uCam + .5 + mod(aDust.z - uCam, 15.);
      float len = .012 + min(1.6, abs(uSpeed) * .55);
      vec2 a = toScreen(vec3(aDust.xy, z)), b = toScreen(vec3(aDust.xy, z + len));
      vec2 n = b - a; float l = length(n);
      n = l > .001 ? n / l : vec2(1., 0.);
      float r = clamp(uF * .0022 / (z - uCam), .55, 1.7) * (.6 + aDust.w * .7);
      vec2 p = (position.x < 0. ? a - n * r : b + n * r) + vec2(-n.y, n.x) * position.y * r;
      vQ = position.xy;
      vA = aDust.w * fog(z) * smoothstep(.5, 1.6, z - uCam) * smoothstep(15.4, 12., z - uCam) / (1. + l * .02);
      gl_Position = toClip(p, 1.);
    }`, `
    varying float vA;
    varying vec2 vQ;
    void main() { gl_FragColor = vec4(vec3(.66, .78, 1.) * vA * .8 * (1. - vQ.y * vQ.y), 1.); }`, 5);

  let w = 0, h = 0;
  const setSpan = (v, s) => s ? v.set(s[0], s[1], 1) : v.set(0, 0, 0);
  return {
    size(width, height, ratio) {
      w = width; h = height;
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      u.uRatio.value = ratio;
    },
    draw(s) {
      const v = view(w, h, s);
      u.uSize.value.set(w, h);
      u.uV.value.set(v.vx, v.vy);
      u.uEye.value.set(v.ex, v.ey);
      u.uF.value = v.f;
      u.uCam.value = s.cam;
      u.uSpeed.value = s.speed || 0;
      u.uT.value = s.t;
      setSpan(u.uA.value, s.a);
      setSpan(u.uB.value, s.b);
      for (let i = 0; i < YEARS; i++) u.uLit.value[i] = frameLight(s, FIRST + i);
      renderer.render(scene, camera);
    },
    // Time a real frame: reading a pixel back makes the browser wait until the chip has finished
    time(s) {
      const gl = renderer.getContext(), px = new Uint8Array(4);
      const wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      this.draw(s); wait(); this.draw(s); wait();
      const t = performance.now();
      for (let i = 0; i < 4; i++) { this.draw(s); wait(); }
      return (performance.now() - t) / 4;
    },
    dispose() { renderer.dispose(); },
  };
};
