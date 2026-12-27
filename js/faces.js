// 首页主图：两张对视的侧脸，由像素点组成，靠近的地方和鼠标附近会升温。
(() => {
  const canvas = document.getElementById('faces');
  const ctx = canvas && canvas.getContext('2d');
  if (!ctx) return;

  const FACE = new Path2D('M8 150C16 134 17 120 12 106C-4 88-8 60 2 38C12 14 34 3 54 5C72 7 80 20 80 36C80 44 78 47 79 52C82 60 90 67 93 73C94 77 88 78 85 79C84 82 88 84 88 87C88 89 84 90 83 91C85 92 87 94 86 97C85 100 81 100 82 104C85 110 81 118 72 118C64 118 57 117 54 122C52 132 58 142 66 150Z');
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const COLD = [255, 224, 230];
  const HOT = [255, 90, 31];
  let dots = [];
  let width = 0;
  let height = 0;
  let size = 8;
  let pointer = null;
  let visible = true;
  let last = 0;
  let heatY = 0;

  // 先把侧脸画成小图，再按网格取样得到每个点的明暗。
  function build() {
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    width = box.width;
    height = box.height;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    size = width < 600 ? 6 : 9;

    const cols = Math.ceil(width / size);
    const rows = Math.ceil(height / size);
    const map = document.createElement('canvas');
    map.width = cols;
    map.height = rows;
    const m = map.getContext('2d', { willReadFrequently: true });
    const scale = Math.min(rows / 146, cols / 200);
    const top = rows - 148 * scale;
    heatY = (top + 78 * scale) * size; // 鼻尖和嘴唇的高度
    for (const side of [1, -1]) {
      m.setTransform(side * scale, 0, 0, scale, cols / 2 - side * 97 * scale, top);
      const shade = m.createLinearGradient(0, 0, 94, 0);
      shade.addColorStop(0, 'rgba(255,255,255,.18)');
      shade.addColorStop(1, 'rgba(255,255,255,1)');
      m.fillStyle = shade;
      m.fill(FACE);
    }
    const pixels = m.getImageData(0, 0, cols, rows).data;
    dots = [];
    for (let y = 0; y < rows; y += 1) {
      for (let x = 0; x < cols; x += 1) {
        dots.push([(x + 0.5) * size, (y + 0.5) * size, pixels[(y * cols + x) * 4 + 3] / 255]);
      }
    }
    draw(performance.now());
  }

  function draw(time) {
    const breath = still.matches ? 0.5 : 0.5 + 0.5 * Math.sin(time / 1400);
    const cx = width / 2;
    const cy = heatY;
    const reach = Math.min(width, height) * (0.24 + 0.1 * breath);
    ctx.clearRect(0, 0, width, height);
    for (const [x, y, light] of dots) {
      let heat = Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (reach * reach));
      if (pointer) {
        heat = Math.max(heat, Math.exp(-((x - pointer.x) ** 2 + (y - pointer.y) ** 2) / (110 * 110)));
      }
      const s = size * (light ? 0.2 + 0.68 * light : 0.12 + 0.3 * heat);
      const step = Math.round(Math.min(1, heat * 1.5) * 6) / 6; // 分级变色，像热成像
      const [r, g, b] = COLD.map((c, i) => Math.round(c + (HOT[i] - c) * step));
      ctx.fillStyle = `rgba(${r},${g},${b},${light ? 1 : 0.35 + 0.65 * step})`;
      ctx.fillRect(x - s / 2, y - s / 2, s, s);
    }
  }

  function loop(time) {
    if (visible && !still.matches && time - last > 40) {
      last = time;
      draw(time);
    }
    requestAnimationFrame(loop);
  }

  canvas.addEventListener('pointermove', (event) => {
    const box = canvas.getBoundingClientRect();
    pointer = { x: event.clientX - box.left, y: event.clientY - box.top };
  });
  canvas.addEventListener('pointerleave', () => { pointer = null; });
  new ResizeObserver(build).observe(canvas);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; }).observe(canvas);
  requestAnimationFrame(loop);
})();
