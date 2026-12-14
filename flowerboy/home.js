const hero = document.querySelector('.hero');
const canvas = hero.querySelector('canvas');
const palette = hero.querySelector('.palette');
const context = canvas.getContext('2d');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const chapters = [...document.querySelectorAll('.section-nav a')];

const chapterObserver = new IntersectionObserver(entries => {
  const active = entries.find(entry => entry.isIntersecting);
  if (!active) return;
  for (const link of chapters) link.removeAttribute('aria-current');
  chapters.find(link => link.hash === `#${active.target.id}`).setAttribute('aria-current', 'location');
}, { rootMargin: '-49% 0px -50% 0px' });
for (const link of chapters) chapterObserver.observe(document.querySelector(link.hash));

if (context) {
  const flowers = [
    { desktop: [.34, .87], mobile: [.04, .49], radius: .17, hue: 229, petals: 5, blur: 23, angle: .9, opacity: .39 },
    { desktop: [.64, .26], mobile: [.28, .23], radius: .18, hue: 27, petals: 6, blur: 15, angle: 1.1, opacity: .68 },
    { desktop: [.93, .84], mobile: [.98, .56], radius: .15, hue: 325, petals: 5, blur: 12, angle: .8, opacity: .66 },
    { desktop: [.92, .23], mobile: [.83, .17], radius: .055, hue: 268, petals: 5, blur: 2, angle: 1, opacity: .56 },
    { desktop: [.76, .52], mobile: [.66, .35], radius: .34, hue: 231, petals: 5, blur: 5, angle: .42, opacity: .81 },
  ];
  const colors = [0, 53, 123, 237];
  const pointer = { x: 0, y: 0, present: false };
  let width, height, frame, grabbed, press, ripple;
  let onScreen = true;
  let paletteIndex = 0;

  function paintFlower(flower) {
    const size = 384;
    const texture = document.createElement('canvas');
    texture.width = texture.height = size;
    const brush = texture.getContext('2d');
    brush.translate(size / 2, size / 2);
    const hue = flower.hue + colors[paletteIndex];
    const pigment = brush.createLinearGradient(16, 0, 170, 0);
    pigment.addColorStop(0, `hsl(${hue + 19} 64% 68%)`);
    pigment.addColorStop(.58, `hsl(${hue} 70% 69%)`);
    pigment.addColorStop(1, `hsl(${hue - 9} 66% 62%)`);
    brush.fillStyle = pigment;
    for (let i = 0; i < flower.petals; i++) {
      const length = 154 + 9 * Math.sin(i * 2.4);
      brush.beginPath();
      brush.moveTo(-17, 0);
      brush.bezierCurveTo(25, -30, length - 46, -70, length, -32);
      brush.bezierCurveTo(length + 26, -8, length + 22, 31, length - 11, 42);
      brush.bezierCurveTo(length - 43, 55, 28, 27, -17, 0);
      brush.fill();
      brush.rotate(Math.PI * 2 / flower.petals);
    }
    const center = brush.createRadialGradient(0, 0, 0, 0, 0, 48);
    center.addColorStop(0, '#fffaf0fa');
    center.addColorStop(.22, `hsl(${hue + 9} 89% 90% / .95)`);
    center.addColorStop(1, `hsl(${hue + 11} 83% 77% / 0)`);
    brush.fillStyle = center;
    brush.fillRect(-48, -48, 96, 96);
    flower.texture = texture;
  }

  function draw(time) {
    frame = undefined;
    const reduced = motion.matches;
    const mobile = width <= 650;
    const unit = Math.min(height, mobile ? width * 1.48 : width * .75);
    context.clearRect(0, 0, width, height);

    for (const [index, flower] of flowers.entries()) {
      const [x, y] = mobile ? flower.mobile : flower.desktop;
      const phase = reduced ? 0 : time / 3600 + index * 1.7;
      const depth = index + 1;
      const parallax = pointer.present && !reduced ? depth * 2 : 0;
      const drift = reduced ? 0 : Math.min(window.scrollY * .11, 100);
      const restX = x * width + Math.sin(phase) * depth + (pointer.x / width - .5) * parallax;
      const restY = y * height + Math.cos(phase) * depth - drift + (pointer.y / height - .5) * parallax;
      flower.x = grabbed?.flower === flower ? pointer.x + grabbed.x : restX;
      flower.y = grabbed?.flower === flower ? pointer.y + grabbed.y : restY;
      flower.size = flower.radius * unit;
      context.save();
      context.translate(flower.x, flower.y);
      context.rotate(flower.angle + Math.sin(phase) * .07);
      context.globalAlpha = flower.opacity;
      context.filter = `blur(${flower.blur * (mobile ? .73 : 1)}px)`;
      const size = flower.size;
      context.drawImage(flower.texture, -size, -size, size * 2, size * 2);
      context.restore();
    }

    if (ripple && !reduced) {
      const progress = (time - ripple.time) / 1050;
      if (progress < 1) {
        context.beginPath();
        context.arc(ripple.x, ripple.y, 15 + Math.max(0, progress) * 205, 0, Math.PI * 2);
        context.strokeStyle = `rgb(255 250 237 / ${.58 * (1 - Math.max(0, progress))})`;
        context.lineWidth = 2;
        context.stroke();
      } else ripple = undefined;
    }
    if (!reduced && onScreen) queueDraw();
  }

  function queueDraw() {
    if (frame === undefined) frame = requestAnimationFrame(draw);
  }

  function resize() {
    ({ width, height } = hero.getBoundingClientRect());
    const scale = Math.min(devicePixelRatio || 1, 1.75);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    context.setTransform(scale, 0, 0, scale, 0, 0);
    queueDraw();
  }

  function turnLight(x, y) {
    paletteIndex = (paletteIndex + 1) % colors.length;
    hero.style.setProperty('--hue', `${colors[paletteIndex]}deg`);
    flowers.forEach(paintFlower);
    ripple = { x, y, time: performance.now() };
    queueDraw();
  }

  function locatePointer(event) {
    const bounds = hero.getBoundingClientRect();
    pointer.x = event.clientX - bounds.left;
    pointer.y = event.clientY - bounds.top;
  }

  hero.addEventListener('pointermove', event => {
    locatePointer(event);
    pointer.present = event.pointerType === 'mouse';
  });
  hero.addEventListener('pointerleave', () => { pointer.present = false; });
  hero.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.target.closest('a, button, .hero-copy')) return;
    locatePointer(event);
    press = { x: pointer.x, y: pointer.y };
    if (motion.matches || event.pointerType === 'touch') return;
    const flower = flowers.findLast(item => Math.hypot(item.x - pointer.x, item.y - pointer.y) < item.size * .84);
    if (!flower) return;
    grabbed = { flower, x: flower.x - pointer.x, y: flower.y - pointer.y };
    hero.setPointerCapture(event.pointerId);
  });
  hero.addEventListener('pointerup', event => {
    if (!press) return;
    locatePointer(event);
    if (Math.hypot(press.x - pointer.x, press.y - pointer.y) < 8) turnLight(pointer.x, pointer.y);
    press = grabbed = undefined;
  });
  hero.addEventListener('pointercancel', () => { press = grabbed = undefined; });
  hero.addEventListener('lostpointercapture', () => { press = grabbed = undefined; });
  palette.addEventListener('click', () => turnLight(width * .72, height * .48));
  palette.hidden = false;
  hero.querySelector('.art-hint').hidden = false;

  flowers.forEach(paintFlower);
  resize();
  new ResizeObserver(resize).observe(hero);
  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    if (onScreen) queueDraw();
  }).observe(hero);
  motion.addEventListener('change', queueDraw);
}
