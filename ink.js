// ─────────────────────────────────────────────────────────────
//  Ink skin: the same scene, redrawn as an etching on laid paper
// ─────────────────────────────────────────────────────────────
// A post-process over the existing render, so no geometry or material changes. The 3D scene is drawn
// into an offscreen target, then one full-screen pass turns it into ink:
//   · contour lines from colour, brightness and coverage edges (Sobel), slightly wobbled and "boiling"
//     a few times a second, like hand-inked animation
//   · engraving hatches whose strokes swell with darkness (one direction, then cross, then a third),
//     broken up along their length so they read as cut lines rather than a screen-door pattern
//   · the sky as horizontal engraved lines, thicker toward the top, solid-ish at night with stars left
//     as bare paper; rain as short diagonal strokes
//   · laid paper: mottling, fibres, chain lines, foxing spots and a burnt edge
// At Dusk (the palette's tint weight) a thin watercolour wash of the scene's own colours goes under the ink,
// for a Tolkien-map feel.
//
// Usage: const ink = createInk(THREE, renderer);
//        each frame: ink.begin() before the scene renders, ink.end(time, palette) after them.

export function createInk(THREE, renderer) {
  const db = renderer.getDrawingBufferSize(new THREE.Vector2());
  const rt = new THREE.WebGLRenderTarget(db.x, db.y, {
    type: THREE.HalfFloatType, samples: 4, depthBuffer: true, stencilBuffer: false,
  });

  const mat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, transparent: false,
    uniforms: {
      tScene: { value: rt.texture },
      uRes: { value: new THREE.Vector2(db.x, db.y) },
      uDpr: { value: renderer.getPixelRatio() },
      uTime: { value: 0 },
      uBoil: { value: 0 },
      uNight: { value: 0 },
      uDusk: { value: 0 },
      uRain: { value: 0 },
      uWash: { value: 0 },
      uFirst: { value: 0 },
      uSea: { value: new THREE.Color() },
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
    `,
    fragmentShader: /* glsl */`
      precision highp float;
      uniform sampler2D tScene;
      uniform vec2 uRes;
      uniform float uDpr, uTime, uBoil, uNight, uDusk, uRain, uWash, uFirst;
      uniform vec3 uSea;
      varying vec2 vUv;

      // sRGB-ish colours, written straight to the screen
      const vec3 PAPER = vec3(0.929, 0.890, 0.808);
      const vec3 PAPER_SHADE = vec3(0.820, 0.745, 0.612);
      const vec3 INK = vec3(0.145, 0.106, 0.078);
      const vec3 FOX = vec3(0.640, 0.470, 0.300);

      float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }

      // the scene, linear in, perceptual brightness out
      vec4 scene(vec2 uv) { return texture2D(tScene, uv); }
      float luma(vec3 c) { return pow(max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 0.0), 1.0 / 2.2); }

      // one family of engraved lines. p in CSS pixels, ang in radians, width 0..1 of the spacing
      float hatch(vec2 p, float ang, float spacing, float width, float wob) {
        vec2 d = vec2(cos(ang), sin(ang));
        float along = dot(p, d), across = dot(p, vec2(-d.y, d.x)) / spacing + wob;
        float row = floor(across);
        // each line breaks and thins along its length, differently per line
        float brk = noise(vec2(along / (spacing * 9.0), row * 7.3 + uBoil * 0.0));
        float w = width * mix(0.55, 1.25, brk);
        float f = abs(fract(across) - 0.5) * 2.0;
        float aa = max(fwidth(across) * 2.0, 0.04);
        return (1.0 - smoothstep(w - aa, w + aa, f)) * smoothstep(0.0, 0.06, width);   // no width, no line
      }

      void main() {
        vec2 px = gl_FragCoord.xy / uDpr;              // CSS pixels: line spacing stays put across screens
        vec2 texel = 1.0 / uRes;
        float boil = uBoil;

        // ── contours ────────────────────────────────────────────
        // a slow wobble so lines aren't ruler-straight, re-rolled a few times a second
        vec2 wob = (vec2(noise(px * 0.045 + boil * 3.1), noise(px * 0.045 + 9.0 + boil * 3.1)) - 0.5) * 1.6 * uDpr;
        vec2 uv0 = vUv + wob * texel;
        float gx = 0.0, gy = 0.0, ax = 0.0, ay = 0.0; vec3 cx = vec3(0), cy = vec3(0);
        float r = 1.0 * uDpr;
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
          if (i == 0 && j == 0) continue;
          vec4 s = scene(uv0 + vec2(i, j) * r * texel);
          float kx = float(i) * (j == 0 ? 2.0 : 1.0), ky = float(j) * (i == 0 ? 2.0 : 1.0);
          float l = luma(s.rgb);
          gx += l * kx; gy += l * ky;
          ax += s.a * kx; ay += s.a * ky;
          cx += pow(max(s.rgb, 0.0), vec3(1.0 / 2.2)) * kx; cy += pow(max(s.rgb, 0.0), vec3(1.0 / 2.2)) * ky;
        }
        float gl = length(vec2(gx, gy));
        float gc = length(cx) + length(cy);
        float ga = length(vec2(ax, ay));
        float edge = max(smoothstep(0.10, 0.32, gl), smoothstep(0.22, 0.6, gc) * 0.85);
        edge = max(edge, smoothstep(0.25, 0.9, ga));     // silhouettes against the sky are always inked
        // pen pressure: lines fade in and out along their length
        edge *= mix(0.6, 1.0, noise(px * 0.08 + boil * 5.7));

        // ── tone → hatching ─────────────────────────────────────
        vec4 c = scene(vUv);
        float cover = clamp(c.a, 0.0, 1.0);
        float l = luma(c.rgb / max(cover, 1e-3));
        // keep detail in the dark: night and the first-person view get their levels lifted
        float lo = mix(0.06, 0.0, uNight), hi = mix(0.92, 0.42, uNight);
        float tone = clamp((l - lo) / (hi - lo), 0.0, 1.0);
        // an engraver darkens what sits in shadow *relative to its surroundings*, not every mid-tone: compare
        // with a wide ring around the pixel so big flat areas (the sea) stay mostly open paper
        float ring = 0.0;
        for (int k = 0; k < 12; k++) {
          float a = float(k) * 0.5236 + 0.3;
          float rr = (k < 6 ? 22.0 : 46.0) * uDpr;
          vec4 s = scene(vUv + vec2(cos(a), sin(a)) * rr * texel);
          ring += luma(s.rgb / max(s.a, 1e-3)) * step(0.5, s.a) + 0.9 * (1.0 - step(0.5, s.a));
        }
        ring /= 12.0;
        float localT = clamp((ring - lo) / (hi - lo), 0.0, 1.0);
        float rel = clamp(0.5 + (tone - localT) * 1.8, 0.0, 1.0);
        float dark = clamp(pow(1.0 - tone, 1.35) * 0.5 + max(0.5 - rel, 0.0) * 1.5, 0.0, 1.0);
        float hw = (noise(px * 0.02 + boil) - 0.5) * 0.35;  // a little drift in the rows
        float h1 = hatch(px, 0.62, 6.0, smoothstep(0.22, 1.00, dark) * 0.80, hw);
        float h2 = hatch(px, -0.78, 6.5, smoothstep(0.52, 1.00, dark) * 0.70, hw);
        float h3 = hatch(px, 1.5708, 4.5, smoothstep(0.78, 1.00, dark) * 0.65, hw);
        float shade = max(h1, max(h2, h3)) * cover;
        // water: sparse horizontal ripple strokes, the way maps and woodcuts draw a sea
        vec3 sc0 = c.rgb / max(cover, 1e-3);
        float seaLike = 1.0 - smoothstep(0.04, 0.12, length(normalize(sc0 + 1e-4) - normalize(uSea + 1e-4)));
        seaLike *= 1.0 - smoothstep(0.15, 0.4, gl + gc * 0.5);
        float rip = hatch(px + vec2(0.0, sin(px.x * 0.035 + boil) * 1.2), 0.0, 7.0, 0.16, 0.0);
        rip *= smoothstep(0.55, 0.75, noise(vec2(px.x * 0.018, floor(px.y / 7.0) * 1.7)));
        shade = max(shade * mix(1.0, 0.35, seaLike), rip * seaLike * mix(0.75, 1.0, uNight) * cover);
        // the deepest shadows fill in, as they do on a well-inked plate
        shade = max(shade, smoothstep(0.93, 1.0, dark) * 0.85 * cover);

        // ── sky ─────────────────────────────────────────────────
        float sky = 1.0 - cover;
        float up = vUv.y;
        float skyDark = mix(0.14 * smoothstep(0.55, 1.0, up) + 0.10 * uDusk * up, 0.55 + 0.35 * up, uNight);
        float skyLines = hatch(px, 0.0, 5.0, skyDark, (noise(vec2(px.x * 0.004, px.y * 0.02)) - 0.5) * 0.6);
        // stars at night: bare paper with four tiny strokes
        vec2 sc = floor(px / 26.0), sf = fract(px / 26.0) - 0.5;
        float star = step(0.93, hash(sc)) * uNight;
        vec2 so = (vec2(hash(sc + 3.1), hash(sc + 7.7)) - 0.5) * 0.6;
        float sd = length(sf - so) * 26.0;
        skyLines *= 1.0 - star * smoothstep(3.5, 2.0, sd);
        // rain: short diagonal strokes falling
        vec2 rp = vec2(px.x + px.y * 0.2, px.y + uTime * 520.0);
        vec2 rc = floor(rp / vec2(9.0, 46.0));
        vec2 rf = fract(rp / vec2(9.0, 46.0));
        float drop = step(1.0 - 0.18 * uRain, hash(rc)) * smoothstep(0.35, 0.0, abs(rf.x - 0.5) * 9.0 - 0.0) * step(rf.y, 0.45);
        float strokes = max(skyLines * sky, drop * uRain * 0.9);

        // ── paper ───────────────────────────────────────────────
        vec2 q = px / 900.0;
        float mott = fbm(q * 3.0);
        float fib = fbm(vec2(px.x * 0.6, px.y * 0.05) + mott * 4.0) * 0.5 + fbm(vec2(px.y * 0.55, px.x * 0.06)) * 0.5;
        float grain = hash(floor(px * 1.0));
        vec3 paper = PAPER;
        paper = mix(paper, PAPER_SHADE, smoothstep(0.35, 0.85, mott) * 0.35);
        paper *= 0.985 + (fib - 0.5) * 0.05 + (grain - 0.5) * 0.025;
        // chain lines (vertical, wide apart) and laid lines (fine, horizontal), barely there
        paper *= 1.0 - 0.018 * smoothstep(1.5, 0.0, abs(mod(px.x, 128.0) - 64.0) - 62.5);
        paper *= 1.0 - 0.010 * smoothstep(0.6, 0.0, abs(fract(px.y / 3.0) - 0.5) - 0.3);
        // foxing: a few soft brown spots
        float fox = smoothstep(0.72, 0.80, fbm(q * 7.0 + 31.0)) * 0.35 + smoothstep(0.82, 0.9, fbm(q * 18.0 + 5.0)) * 0.3;
        paper = mix(paper, FOX, fox * 0.35);
        // a burnt, handled edge
        vec2 e = vUv * (1.0 - vUv);
        float vig = pow(clamp(e.x * e.y * 18.0, 0.0, 1.0), 0.35);
        vig = mix(vig, 1.0, 0.15 + fbm(px * 0.01) * 0.15);
        paper = mix(PAPER_SHADE * 0.82, paper, vig);
        // dusk warms it, night cools it a touch
        paper *= mix(vec3(1.0), vec3(1.03, 0.98, 0.92), uDusk * 0.6);
        paper = mix(paper, paper * vec3(0.86, 0.87, 0.90), uNight * 0.5);

        // ── watercolour wash (Dusk) ──────────────────────────────
        vec3 hue = pow(max(c.rgb / max(cover, 1e-3), 0.0), vec3(1.0 / 2.2));
        float hl = dot(hue, vec3(0.333));
        vec3 wash = mix(vec3(hl), hue, 1.4);                 // a little more saturated than the scene
        wash = mix(vec3(1.0), clamp(wash / max(hl, 0.2), 0.0, 1.6), 0.55);  // keep the hue, lose the value
        // pigment pools at the shape's edges and blooms unevenly
        float pool = 1.0 + smoothstep(0.1, 0.5, ga + gc * 0.3) * 0.25;
        float bloom = 0.75 + fbm(px * 0.012 + 4.0) * 0.5;
        paper = mix(paper, paper * wash, uWash * cover * pool * bloom);

        // ── ink on paper ────────────────────────────────────────
        float inkAmt = max(edge * 0.95, max(shade, strokes));
        // the ink sits less on the paper's tooth
        inkAmt *= 0.86 + 0.14 * smoothstep(0.2, 0.8, grain + fib * 0.4);
        vec3 inkCol = mix(INK, INK * vec3(1.25, 1.05, 0.9), fib * 0.5);
        vec3 col = mix(paper, inkCol, clamp(inkAmt, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  const postScene = new THREE.Scene(); postScene.add(quad);
  const postCam = new THREE.Camera();

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ink = {
    on: false,
    rt,
    begin() {
      renderer.getDrawingBufferSize(db);
      if (rt.width !== db.x || rt.height !== db.y) { rt.setSize(db.x, db.y); mat.uniforms.uRes.value.copy(db); }
      mat.uniforms.uDpr.value = renderer.getPixelRatio();
      renderer.setRenderTarget(rt);
    },
    end(t, cur, firstPerson) {
      const u = mat.uniforms;
      u.uTime.value = t;
      u.uBoil.value = reduceMotion ? 0 : Math.floor(t * 6) % 97;   // six drawings a second, like animation on twos
      u.uNight.value = cur.night || 0;
      u.uDusk.value = cur.dawn || 0;   // the warm hours
      u.uRain.value = cur.rain || 0;
      u.uWash.value = (cur.tint || 0) * 0.5;   // the palette already eases between times of day
      u.uFirst.value = firstPerson ? 1 : 0;
      if (cur.sea) u.uSea.value.copy(cur.sea);
      renderer.setRenderTarget(null);
      renderer.render(postScene, postCam);
    },
  };
  return ink;
}
