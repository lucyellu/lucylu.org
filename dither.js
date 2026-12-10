// ─────────────────────────────────────────────────────────────
//  Dither skin: the same scene, printed as a two-tone screen
// ─────────────────────────────────────────────────────────────
// After the Ashplate Dither experiments (L:\Projects\dither): the render is read as brightness only,
// snapped to a coarse pixel grid, softened toward the edges of the frame (a lens with a focus ring),
// given a little bloom, then thresholded against an ordered screen into ink and paper.
//   · screens: cross clusters (default), halftone dots, Bayer 8×8, Bayer 4×4, or moving film noise
//   · the sky is a printed gradient under the scene, dark at night with stars left as paper, and
//     rain is a sheet of short diagonal streaks
//   · ink and paper shift with the time of day: warm at sunrise, ash in the rain, blue-black at night
//   · at Dusk (the palette's tint weight) it prints in colour instead: each channel is screened
//     into four levels, over the scene's own sky gradient
//
// Usage: const dither = createDither(THREE, renderer);
//        each frame: dither.begin() before the scene renders, dither.end(time, palette) after them.
//        dither.pattern = 'cross' | 'dots' | 'bayer8' | 'bayer4' | 'noise'

const PATTERNS = { cross: 0, dots: 1, bayer8: 2, bayer4: 3, noise: 4 };

// ink, paper (sRGB) for each time of day; blended by the palette's dawn / rain / night weights
const STOCK = {
  dusk:    ['#2a2229', '#ece4d1'],
  sunrise: ['#33252a', '#f2dfc2'],
  rain:  ['#191a20', '#cfd2cb'],
  night: ['#0e0d16', '#b7b9cc'],
};

export function createDither(THREE, renderer) {
  const db = renderer.getDrawingBufferSize(new THREE.Vector2());
  const rt = new THREE.WebGLRenderTarget(db.x, db.y, {
    type: THREE.HalfFloatType, samples: 4, depthBuffer: true, stencilBuffer: false,
  });

  const col = c => new THREE.Color().setStyle(c, THREE.NoColorSpace);   // keep the hex as written
  const stock = Object.fromEntries(Object.entries(STOCK).map(([k, [i, p]]) => [k, [col(i), col(p)]]));

  const mat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, transparent: false,
    uniforms: {
      tScene: { value: rt.texture },
      uRes: { value: new THREE.Vector2(db.x, db.y) },
      uDpr: { value: renderer.getPixelRatio() },
      uTime: { value: 0 },
      uStep: { value: 0 },
      uNight: { value: 0 },
      uDusk: { value: 0 },
      uRain: { value: 0 },
      uMatrix: { value: 0 },
      uInk: { value: new THREE.Color() },
      uPaper: { value: new THREE.Color() },
      uColor: { value: 0 },
      uSkyTop: { value: new THREE.Color() },
      uSkyBot: { value: new THREE.Color() },
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
    `,
    fragmentShader: /* glsl */`
      precision highp float;
      uniform sampler2D tScene;
      uniform vec2 uRes;
      uniform float uDpr, uTime, uStep, uNight, uDusk, uRain, uMatrix;   // uDusk: the warm (sunrise) weight
      uniform vec3 uInk, uPaper, uSkyTop, uSkyBot;   // sky colours are linear
      uniform float uColor;
      varying vec2 vUv;

      // the plate: sizes in CSS pixels, so the screen looks the same on every display
      const float PIXEL = 2.0;      // resolution cell
      const float PITCH = 2.4;      // screen pitch
      const float LEVELS = 2.0;     // ink or paper
      const float FOCUS = 0.55, FALLOFF = 0.38, BLUR = 1.0, BLOOM = 0.5, BARREL = 0.06;
      const float EXPOSURE = 0.96, CONTRAST = 1.7, GRAIN = 0.10, VIGNETTE = 0.55;

      float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float bayer2(vec2 a) { a = floor(a); return fract(a.x * 0.5 + a.y * a.y * 0.75); }
      float bayer4(vec2 a) { return bayer2(a * 0.5) * 0.25 + bayer2(a); }
      float bayer8(vec2 a) { return bayer4(a * 0.5) * 0.25 + bayer2(a); }

      float luma(vec3 c) { return pow(max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 0.0), 1.0 / 2.2); }

      // the sky behind the scene: a printed gradient, lighter at the horizon
      float skyAt(vec2 uv) {
        float up = uv.y;
        float day = mix(0.94, 0.70, smoothstep(0.35, 1.0, up));
        day = mix(day, day * 0.86 + 0.06 * (1.0 - up), uDusk);
        day = mix(day, 0.66 - 0.12 * up, uRain);
        return mix(day, 0.20 - 0.14 * up, uNight);
      }
      vec3 skyCol(vec2 uv) { return mix(uSkyBot, uSkyTop, smoothstep(0.1, 1.0, uv.y)); }
      // the scene over the sky: rgb = colour (gamma), a = brightness 0..1
      vec4 sampleC(vec2 uv) {
        vec4 c = texture2D(tScene, uv);
        float cover = clamp(c.a, 0.0, 1.0);
        vec3 lin = c.rgb / max(cover, 1e-3);
        float l = mix(skyAt(uv), luma(lin), cover);
        vec3 rgb = pow(max(mix(skyCol(uv), lin, cover), 0.0), vec3(1.0 / 2.2));
        return vec4(rgb, l);
      }
      float sampleL(vec2 uv) { return sampleC(uv).a; }
      // 17-tap disc: past the focus ring the plate is never sharp
      vec4 colAt(vec2 uv, vec2 rad) {
        vec4 sum = vec4(0.0); float w = 0.0;
        for (int i = 0; i < 8; i++) {
          float a = float(i) * 0.7853981634 + 0.4;
          vec2 o = vec2(cos(a), sin(a)) * rad;
          sum += sampleC(uv + o) + sampleC(uv + o * 0.48) * 1.4;
          w += 2.4;
        }
        sum += sampleC(uv) * 1.8; w += 1.8;
        return sum / w;
      }

      void main() {
        vec2 px = gl_FragCoord.xy / uDpr;                       // CSS pixels
        vec2 css = uRes / uDpr;
        vec2 c = vUv - 0.5;
        float aspect = css.x / css.y;
        vec2 ca = vec2(c.x * aspect, c.y) / max(aspect, 1.0);   // round, not stretched, focus ring

        // a touch of barrel, and the slow drift of a projector gate
        float r2 = dot(ca, ca);
        vec2 uv = 0.5 + c * (1.0 + BARREL * r2);
        uv += vec2(sin(uTime * 1.7) * 0.0005, cos(uTime * 1.31) * 0.0004);
        uv = clamp(uv, 0.001, 0.999);

        // snap to the resolution cell
        vec2 grid = css / PIXEL;
        vec2 puv = (floor(uv * grid) + 0.5) / grid;
        vec2 texel = PIXEL / css;

        float d = length(ca) * 1.41421;
        float focus = 1.0 - smoothstep(FOCUS, FOCUS + FALLOFF, d);

        vec4 near = colAt(puv, texel * BLUR * (0.22 + (1.0 - focus) * 1.9));
        float lum = near.a;
        vec3 rgb = near.rgb;
        float wide = colAt(puv, texel * BLUR * 5.0).a;
        float bloom = max(wide - 0.66, 0.0) * BLOOM;
        lum += bloom; rgb += bloom;

        // night: lift the levels so the harbour still reads
        float lo = 0.06 * uNight, hi = mix(1.0, 0.55, uNight);
        lum = clamp((lum - lo) / (hi - lo), 0.0, 1.4);
        lum = clamp(lum * EXPOSURE, 0.0, 1.4);
        lum = clamp((lum - 0.5) * CONTRAST + 0.5, 0.0, 1.0);
        float vig = mix(1.0, smoothstep(1.25, 0.25, d), VIGNETTE);
        lum *= vig;
        // the colour print: gentler levels, a little more saturation
        rgb = clamp((rgb - lo * 0.5) / mix(1.0, 0.8, uNight), 0.0, 1.4);
        rgb = clamp((rgb - 0.5) * 1.3 + 0.5, 0.0, 1.0);
        rgb = clamp(mix(vec3(dot(rgb, vec3(0.299, 0.587, 0.114))), rgb, 1.15), 0.0, 1.0) * vig;

        // stars: single cells of bare paper in the night sky
        vec4 raw = texture2D(tScene, puv);
        float skyHere = 1.0 - clamp(raw.a, 0.0, 1.0);
        vec2 sc = floor(px / 22.0), sf = fract(px / 22.0) - 0.5;
        vec2 so = (vec2(hash21(sc + 3.1), hash21(sc + 7.7)) - 0.5) * 0.6;
        float star = step(0.92, hash21(sc)) * step(length(sf - so) * 22.0, 1.3);
        star *= 0.6 + 0.4 * step(0.5, hash21(sc + floor(uTime * 2.0)));     // a slow twinkle
        lum = max(lum, star * uNight * skyHere);

        // rain: short diagonal streaks, a little brighter than whatever they cross
        vec2 rp = vec2(px.x + px.y * 0.22, px.y + uTime * 480.0);
        vec2 rc = floor(rp / vec2(8.0, 40.0)), rf = fract(rp / vec2(8.0, 40.0));
        float drop = step(1.0 - 0.16 * uRain, hash21(rc)) * step(abs(rf.x - 0.5) * 8.0, 0.75) * step(rf.y, 0.4);
        lum = mix(lum, mix(0.92, 0.30, step(0.5, lum)), drop * uRain);

        // the screen
        vec2 dc = px / PITCH;
        float th;
        if (uMatrix < 0.5) {
          vec2 f = fract(dc) - 0.5;
          th = clamp((abs(f.x) + abs(f.y)) * 1.75, 0.0, 1.0);
        } else if (uMatrix < 1.5) {
          vec2 rp2 = vec2(dc.x + dc.y, dc.x - dc.y) * 0.70711;
          vec2 f = fract(rp2) - 0.5;
          th = clamp(length(f) * 2.05, 0.0, 1.0);
        } else if (uMatrix < 2.5) { th = bayer8(dc) * 1.02;
        } else if (uMatrix < 3.5) { th = bayer4(dc) * 1.07;
        } else { th = hash21(floor(dc) + uStep * 0.017); }

        // a thin printed outline where the scene changes sharply, so shapes hold up at two tones
        vec2 o = texel;
        float gx = sampleL(puv + vec2(o.x, 0.0)) - sampleL(puv - vec2(o.x, 0.0));
        float gy = sampleL(puv + vec2(0.0, o.y)) - sampleL(puv - vec2(0.0, o.y));
        float ga = texture2D(tScene, puv + vec2(o.x, 0.0)).a - texture2D(tScene, puv - vec2(o.x, 0.0)).a;
        float gb = texture2D(tScene, puv + vec2(0.0, o.y)).a - texture2D(tScene, puv - vec2(0.0, o.y)).a;
        float edge = max(smoothstep(0.16, 0.38, length(vec2(gx, gy))), smoothstep(0.3, 0.8, length(vec2(ga, gb))));
        lum = mix(lum, 0.0, edge * focus * mix(0.85, 0.35, uNight));
        rgb = mix(rgb, rgb * 0.15, edge * focus * 0.7);
        rgb = max(rgb, vec3(star * uNight * skyHere));
        rgb = mix(rgb, mix(vec3(0.92), rgb * 0.4, step(0.5, dot(rgb, vec3(0.333)))), drop * uRain);

        float qd = clamp(floor(lum * (LEVELS - 1.0) + th) / (LEVELS - 1.0), 0.0, 1.0);
        float v = mix(lum, qd, focus);

        float g = hash21(gl_FragCoord.xy + uStep * vec2(0.917, 0.533));
        v += (g - 0.5) * GRAIN;

        vec3 col = mix(uInk, uPaper, clamp(v, 0.0, 1.0));
        // colour: each channel screened on its own into four levels
        if (uColor > 0.001) {
          const float CL = 4.0;
          vec3 qc = clamp(floor(rgb * (CL - 1.0) + th) / (CL - 1.0), 0.0, 1.0);
          vec3 cc = mix(rgb, qc, focus) + (g - 0.5) * GRAIN * 0.8;
          col = mix(col, clamp(cc, 0.0, 1.0), uColor);
        }
        col *= mix(1.0, smoothstep(1.45, 0.42, d), VIGNETTE * 0.5);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  const postScene = new THREE.Scene(); postScene.add(quad);
  const postCam = new THREE.Camera();

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tmpI = new THREE.Color(), tmpP = new THREE.Color();
  const dither = {
    on: false,
    pattern: 'cross',
    rt,
    begin() {
      renderer.getDrawingBufferSize(db);
      if (rt.width !== db.x || rt.height !== db.y) { rt.setSize(db.x, db.y); mat.uniforms.uRes.value.copy(db); }
      mat.uniforms.uDpr.value = renderer.getPixelRatio();
      renderer.setRenderTarget(rt);
    },
    end(t, cur) {
      const u = mat.uniforms;
      u.uTime.value = reduceMotion ? 0 : t;
      u.uStep.value = reduceMotion ? 0 : Math.floor(t * 8) % 211;   // grain and film noise re-roll eight times a second
      u.uNight.value = cur.night || 0;
      u.uDusk.value = cur.dawn || 0;
      u.uRain.value = cur.rain || 0;
      u.uMatrix.value = PATTERNS[dither.pattern] ?? 0;
      u.uColor.value = cur.tint || 0;
      if (cur.bgTop) { u.uSkyTop.value.copy(cur.bgTop); u.uSkyBot.value.copy(cur.bgBot); }
      // stock: bone, warmed by sunrise, greyed by rain, darkened by night
      const n = u.uNight.value, w = u.uDusk.value * (1 - n), r = u.uRain.value * (1 - n);
      tmpI.copy(stock.dusk[0]).lerp(stock.sunrise[0], w).lerp(stock.rain[0], r).lerp(stock.night[0], n);
      tmpP.copy(stock.dusk[1]).lerp(stock.sunrise[1], w).lerp(stock.rain[1], r).lerp(stock.night[1], n);
      u.uInk.value.copy(tmpI); u.uPaper.value.copy(tmpP);
      renderer.setRenderTarget(null);
      renderer.render(postScene, postCam);
    },
  };
  return dither;
}
