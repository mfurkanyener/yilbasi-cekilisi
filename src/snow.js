// Yazıların arkasında yağan kar. Video oynarken ve sayfa gizliyken durur, pili yormaz.
export function initSnow(paused) {
  const cv = document.createElement('canvas');
  const x = cv.getContext('2d');
  if (!x) return;
  cv.id = 'snow';
  cv.setAttribute('aria-hidden', 'true');
  document.body.prepend(cv);
  let w = 0, h = 0, flakes = [], last = 0;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const flake = () => { const near = Math.random(); return { x: Math.random(), y: Math.random(), r: 1 + near * 2.6, v: 22 + near * 48, sway: 6 + Math.random() * 16, p: Math.random() * 6.28, a: .3 + near * .5 }; };
  const draw = (t) => {
    x.clearRect(0, 0, w, h);
    x.fillStyle = '#fff';
    for (const f of flakes) {
      x.globalAlpha = f.a;
      x.beginPath();
      x.arc(f.x * w + Math.sin(t / 1400 + f.p) * f.sway, f.y * (h + 12) - 6, f.r, 0, 6.29);
      x.fill();
    }
  };
  const size = () => {
    if (cv.clientWidth === w && cv.clientHeight === h) return;
    w = cv.clientWidth; h = cv.clientHeight;
    const d = Math.min(devicePixelRatio || 1, 2);
    cv.width = w * d; cv.height = h * d;
    x.setTransform(d, 0, 0, d, 0, 0);
    const n = Math.round(Math.min(150, Math.max(55, w * h / 5200)));
    flakes = Array.from({ length: n }, (_, i) => flakes[i] ?? flake());
    draw(last);
  };
  const step = (t) => {
    const dt = Math.min(.05, (t - last) / 1000);
    last = t;
    if (!paused() && !still.matches) {
      for (const f of flakes) { f.y += f.v * dt / h; if (f.y > 1) { f.y = 0; f.x = Math.random(); } }
      draw(t);
    }
    requestAnimationFrame(step);
  };
  addEventListener('resize', size);
  size();
  requestAnimationFrame(step);
}
