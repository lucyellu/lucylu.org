/* Shared Eden Ambient Living Light & Washi/Matisse Charms for lucylu.org */
(function () {
  if (document.querySelector('.eden-site-gl')) return;

  /* Header state: .eden-scrolled once the page moves; on phones, .nav-tucked hides the
     header while scrolling down and brings it back on any scroll up. */
  const root = document.documentElement;
  const phone = window.matchMedia('(max-width: 680px), (max-height: 500px) and (pointer: coarse)');
  let lastY = window.scrollY;
  const markScrolled = () => {
    const y = Math.max(0, window.scrollY);
    root.classList.toggle('eden-scrolled', y > 12);
    const toc = document.getElementById('toc');
    const busy = (toc && !toc.hidden) || document.activeElement?.closest?.('.eden-nav, .site-topbar, .topbar');
    if (!phone.matches || y < 120 || busy) {
      root.classList.remove('nav-tucked');
    } else if (Math.abs(y - lastY) > 8) {
      root.classList.toggle('nav-tucked', y > lastY);
    } else {
      return;
    }
    lastY = y;
  };
  window.addEventListener('scroll', markScrolled, { passive: true });
  markScrolled();

  const cv = document.createElement('canvas');
  cv.className = 'eden-site-gl';
  cv.setAttribute('aria-hidden', 'true');

  const grain = document.createElement('div');
  grain.className = 'eden-site-grain';
  grain.setAttribute('aria-hidden', 'true');

  const flora = document.createElement('div');
  flora.className = 'eden-site-flora';
  flora.setAttribute('aria-hidden', 'true');

  document.body.prepend(flora);
  document.body.prepend(grain);
  document.body.prepend(cv);

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rgb = h => [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16) / 255);
  const lr = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);
  const cl = (v, a, b) => Math.max(a, Math.min(b, v));

  /* Light, reading-friendly 4-scene Flowerboy scroll palette */
  const SCENES = [
    { bg: '#fbf4ea', c: ['#7b8fe6', '#ff9a62', '#ffb3c1', '#c7b8f0', '#ffd2b0'], p: [[-0.22, -0.06, 0.30], [0.24, 0.22, 0.24], [0.05, -0.26, 0.22], [0.34, -0.14, 0.20], [-0.30, 0.26, 0.22]] },
    { bg: '#f7ece8', c: ['#ff6a4d', '#ff7a9a', '#ffb88c', '#c7b8f0', '#ff9a62'], p: [[0.14, 0.04, 0.28], [-0.30, -0.10, 0.26], [0.02, -0.22, 0.26], [0.28, 0.14, 0.20], [-0.18, 0.24, 0.18]] },
    { bg: '#eef3fb', c: ['#7b8fe6', '#88c6ea', '#ffb86c', '#e8a0c0', '#b8a8f0'], p: [[-0.12, 0.02, 0.30], [0.18, 0.06, 0.26], [0.08, 0.18, 0.20], [0.26, -0.14, 0.22], [-0.24, -0.18, 0.18]] },
    { bg: '#f8eef3', c: ['#ff7a9a', '#ffa36b', '#8aa0ff', '#ffe27a', '#c9a0ff'], p: [[-0.24, 0.10, 0.25], [0.24, -0.10, 0.26], [0.00, 0.24, 0.20], [0.12, -0.26, 0.22], [-0.06, 0.00, 0.18]] }
  ].map(d => ({ bg: rgb(d.bg), c: d.c.flatMap(rgb), p: d.p.flat() }));

  /* Dark Flowerboy nocturnal 4-scene scroll palette */
  const DARK_SCENES = [
    { bg: '#12101b', c: ['#3d4fa6', '#8c442d', '#7c3354', '#4d3b8a', '#7c5232'], p: [[-0.22, -0.06, 0.32], [0.24, 0.22, 0.26], [0.05, -0.26, 0.24], [0.34, -0.14, 0.22], [-0.30, 0.26, 0.24]] },
    { bg: '#17101c', c: ['#8f362c', '#853152', '#824b32', '#4c3a85', '#7e432c'], p: [[0.14, 0.04, 0.30], [-0.30, -0.10, 0.28], [0.02, -0.22, 0.26], [0.28, 0.14, 0.22], [-0.18, 0.24, 0.20]] },
    { bg: '#0f1320', c: ['#3a4da4', '#2c6486', '#82512c', '#6e385c', '#4b3e8c'], p: [[-0.12, 0.02, 0.32], [0.18, 0.06, 0.28], [0.08, 0.18, 0.22], [0.26, -0.14, 0.24], [-0.24, -0.18, 0.20]] },
    { bg: '#16101e', c: ['#833252', '#84492d', '#3e4ea8', '#796228', '#56398c'], p: [[-0.24, 0.10, 0.28], [0.24, -0.10, 0.28], [0.00, 0.24, 0.22], [0.12, -0.26, 0.24], [-0.06, 0.00, 0.20]] }
  ].map(d => ({ bg: rgb(d.bg), c: d.c.flatMap(rgb), p: d.p.flat() }));

  /* Subtle marginal washi-tape & Matisse botanical charms */
  const strip = 'M-16,-78 L-9,-83 L-1,-78 L8,-83 L15,-78 L18,-81 L19,0 L16,78 L8,83 L0,78 L-8,83 L-15,78 L-18,81 L-19,0 Z';
  const washiSvg = (cols) => '<svg viewBox="-100 -100 200 200" aria-hidden="true">' +
    cols.map((c, i) => '<path d="' + strip + '" fill="' + c + '" fill-opacity=".6" style="mix-blend-mode:multiply" transform="rotate(' + (8 + i * 60) + ')"/>').join('') +
    '<circle r="13" fill="#fffcf6" fill-opacity=".86"/></svg>';
  const frondSvg = (col) => '<svg viewBox="-100 -100 200 200" aria-hidden="true"><path fill="' + col + '" fill-opacity=".55" d="M0,82 C-16,66 -22,52 -54,48 C-48,26 -30,22 -32,8 C-60,-2 -64,-22 -30,-26 C-48,-46 -42,-66 -14,-58 C-10,-78 0,-90 0,-90 C0,-90 10,-78 14,-58 C42,-66 48,-46 30,-26 C64,-22 60,-2 32,8 C30,22 48,26 54,48 C22,52 16,66 0,82 Z"/></svg>';
  const flowerSvg = (n, cols) => '<svg viewBox="-100 -100 200 200" aria-hidden="true">' +
    Array.from({ length: n }, (_, i) => '<ellipse cx="0" cy="-46" rx="20" ry="48" fill="' + cols[i % cols.length] + '" fill-opacity=".52" transform="rotate(' + (i * 360 / n) + ')"/>').join('') +
    '<circle r="10" fill="#fffcf6" fill-opacity=".82"/></svg>';

  const CHARMS = [
    { x: 92, y: 14, size: 'min(26vw, 240px)', blur: '7px', svg: washiSvg(['#6276da', '#8a9ef0', '#7e7ae0']), base: 12 },
    { x: 7,  y: 44, size: 'min(22vw, 200px)', blur: '9px', svg: frondSvg('#5570d8'), base: -18 },
    { x: 91, y: 78, size: 'min(24vw, 220px)', blur: '8px', svg: flowerSvg(6, ['#667ee0', '#8ca8f0', '#8882e0']), base: 24 },
    { x: 8,  y: 86, size: 'min(22vw, 200px)', blur: '9px', svg: washiSvg(['#ff6c92', '#ffa46c', '#c7a8f0']), base: -10 }
  ];
  const charmEls = CHARMS.map(ch => {
    const d = document.createElement('div');
    d.className = 'eden-site-charm';
    d.style.cssText = '--x:' + ch.x + '%;--y:' + ch.y + '%;--size:' + ch.size + ';--blur:' + ch.blur + ';';
    d.innerHTML = ch.svg;
    flora.appendChild(d);
    return { svg: d.firstChild, base: ch.base };
  });

  let gl = null;
  try { gl = cv.getContext('webgl', { antialias: false, powerPreference: 'low-power' }); } catch (e) { gl = null; }
  let W = innerWidth, H = innerHeight, dpr = 1, isMobile = W <= 768;
  function resize() {
    W = innerWidth; H = innerHeight;
    isMobile = W <= 768;
    const cap = isMobile ? 1 : 1.5;
    dpr = Math.min(devicePixelRatio || 1, cap, Math.sqrt((isMobile ? 500000 : 1200000) / Math.max(1, W * H)));
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    if (gl) gl.viewport(0, 0, cv.width, cv.height);
  }
  resize();
  window.addEventListener('resize', resize);

  const U = {};
  if (gl) {
    const VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
    const FS = `precision highp float;
      uniform vec2 R;uniform float T;uniform vec3 bg,c[5],b[5];
      vec3 scene(vec2 p){vec3 col=bg;for(int i=0;i<5;i++){float d=length(p-b[i].xy)/b[i].z;col=mix(col,c[i],exp(-d*d*1.35)*.78);}return col;}
      void main(){
        vec2 p=(gl_FragCoord.xy-.5*R)/R.y;
        vec3 col=scene(p);
        float n=fract(sin(dot(gl_FragCoord.xy+floor(T*5.),vec2(12.9898,78.233)))*43758.5453);
        col+=(n-.5)*.024;
        gl_FragColor=vec4(col,1.);
      }`;
    const mk = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
    const pr = gl.createProgram();
    gl.attachShader(pr, mk(gl.VERTEX_SHADER, VS));
    gl.attachShader(pr, mk(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(pr);
    if (gl.getProgramParameter(pr, gl.LINK_STATUS)) {
      gl.useProgram(pr);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const a = gl.getAttribLocation(pr, 'a');
      gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
      ['R', 'T', 'bg', 'c[0]', 'b[0]'].forEach(n => { U[n] = gl.getUniformLocation(pr, n); });
      cv.classList.add('has-webgl');
    } else {
      gl = null;
    }
  }

  const bl = Array.from({ length: 5 }, (_, i) => ({ x: SCENES[0].p[i * 3] * (W / Math.max(1, H)), y: SCENES[0].p[i * 3 + 1] }));
  const bArr = new Float32Array(15);
  let sm = 0;
  let nightMix = document.documentElement.dataset.theme === 'night' ? 1 : 0;
  let lastFrame = 0;
  let rafId = 0;

  function draw(now) {
    if (document.hidden) { rafId = 0; return; }
    if (!reduced) rafId = requestAnimationFrame(draw);
    if (!reduced && isMobile && now - lastFrame < 32) return;
    lastFrame = now;
    const t = reduced ? 0 : now / 1000;
    const asp = W / Math.max(1, H);
    const maxS = Math.max(1, document.documentElement.scrollHeight - H);
    const target = cl(window.scrollY / maxS, 0, 1) * (SCENES.length - 1);
    sm += (target - sm) * (reduced ? 1 : 0.06);

    const wantNight = document.documentElement.dataset.theme === 'night' ? 1 : 0;
    nightMix += (wantNight - nightMix) * (reduced ? 1 : 0.1);

    const i = Math.min(SCENES.length - 2, Math.floor(sm));
    const f0 = sm - i, f = f0 * f0 * (3 - 2 * f0);
    const A = SCENES[i], B = SCENES[i + 1];
    const DA = DARK_SCENES[i], DB = DARK_SCENES[i + 1];
    const lbg = lr(A.bg, B.bg, f), lC = lr(A.c, B.c, f), lP = lr(A.p, B.p, f);
    const dbg = lr(DA.bg, DB.bg, f), dC = lr(DA.c, DB.c, f), dP = lr(DA.p, DB.p, f);
    const bg = nightMix > 0.001 ? lr(lbg, dbg, nightMix) : lbg;
    const C = nightMix > 0.001 ? lr(lC, dC, nightMix) : lC;
    const P = nightMix > 0.001 ? lr(lP, dP, nightMix) : lP;

    bl.forEach((o, k) => {
      const tx = P[k * 3] * asp + Math.sin(t * 0.22 + k * 1.7) * 0.04;
      const ty = P[k * 3 + 1] + Math.cos(t * 0.19 + k * 2.1) * 0.035;
      o.x += (tx - o.x) * (reduced ? 1 : 0.04);
      o.y += (ty - o.y) * (reduced ? 1 : 0.04);
      bArr[k * 3] = o.x;
      bArr[k * 3 + 1] = o.y;
      bArr[k * 3 + 2] = P[k * 3 + 2] * (1 + 0.05 * Math.sin(t * 0.6 + k));
    });

    if (gl) {
      gl.uniform2f(U.R, cv.width, cv.height);
      gl.uniform1f(U.T, t);
      gl.uniform3fv(U.bg, bg);
      gl.uniform3fv(U['c[0]'], C);
      gl.uniform3fv(U['b[0]'], bArr);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    charmEls.forEach((ch, idx) => {
      const ang = ch.base + t * (idx % 2 === 0 ? 1.2 : -1.0);
      const sway = Math.sin(t * 0.35 + idx) * 8;
      ch.svg.style.transform = 'translateY(' + sway.toFixed(1) + 'px) rotate(' + ang.toFixed(2) + 'deg)';
    });
  }

  rafId = requestAnimationFrame(draw);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !reduced && !rafId) rafId = requestAnimationFrame(draw);
  });
  if (reduced) {
    new MutationObserver(() => requestAnimationFrame(draw)).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }
})();
