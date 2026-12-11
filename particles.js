(() => {
  'use strict';
  const canvas = document.getElementById('stars');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const dots = [],
    pointer = { x: -1000, y: -1000 };
  const mouse = { x: 0, y: 0 };
  let w,
    h,
    px = -1000,
    py = -1000;
  function resize() {
    w = canvas.width = document.documentElement.clientWidth;
    h = canvas.height = innerHeight;
    dots.length = 0;
    for (let n = 0; n < Math.min(230, (w * h) / 4800); n++) {
      dots.push({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: 0,
        vy: 0,
        r: 0.36 + Math.random() ** 4 * 1.13,
      });
    }
  }
  resize();
  window.addEventListener('resize', resize);
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    pointer.x = e.clientX;
    pointer.y = e.clientY;
  });
  document.addEventListener('pointerleave', () => {
    pointer.x = pointer.y = -1000;
  });
  function draw({ x, y, size, elapsed: t, dt, still }) {
    if (still) {
      ctx.clearRect(0, 0, w, h);
      return;
    }
    const k = 1 - Math.exp(-12 * dt);
    if (pointer.x < 0 || px < 0) {
      px = pointer.x;
      py = pointer.y;
    }
    px += (pointer.x - px) * k;
    py += (pointer.y - py) * k;
    mouse.x = px < 0 ? 0 : px / w - 0.5;
    mouse.y = py < 0 ? 0 : py / h - 0.5;
    ctx.clearRect(0, 0, w, h);
    if (px >= 0) {
      const halo = ctx.createRadialGradient(px, py, 0, px, py, 175);
      halo.addColorStop(0, '#c396ff21');
      halo.addColorStop(0.35, '#9560ff14');
      halo.addColorStop(1, '#6531dd00');
      ctx.fillStyle = halo;
      ctx.fillRect(px - 175, py - 175, 350, 350);
    }
    dots.forEach((o, i) => {
      const dx = o.x - px,
        dy = o.y - py,
        sx = o.x - x,
        sy = o.y - y;
      const energy = Math.max(0, 1 - (dx * dx + dy * dy) / 16000);
      const shift = Math.max(0, 1 - (sx * sx + sy * sy) / Math.max(1, size * size * 0.38));
      const damping = Math.exp(-dt * 2.9);
      o.vx = o.vx * damping + (dx * energy * 4 + shift * (sx * 0.34 - sy * 0.26)) * dt;
      o.vy = o.vy * damping + (dy * energy * 4 + shift * (sy * 0.34 + sx * 0.26)) * dt;
      o.x = (o.x + dt * (o.vx + 4 * Math.sin(i + t * 0.35)) + w) % w;
      o.y = (o.y + dt * (o.vy - 3 * o.r - 2) + h) % h;
      const radius = o.r * (1 + energy * 0.9 + shift * 0.7);
      ctx.globalAlpha = Math.min(1, 0.44 + 0.34 * Math.sin(t * 1.4 + i) + energy + shift);
      ctx.fillStyle = i % 3 ? '#dedbff' : '#94eaff';
      ctx.beginPath();
      ctx.arc(o.x, o.y, radius, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    // Uma estrela cadente ocasional cruza a parte alta do céu.
    const phase = t % 12;
    if (phase < 1.1) {
      const endX = w * (0.42 + 0.38 * Math.cos(Math.floor(t / 12) * 4.74)) - phase * 220;
      const endY = h * 0.07 + phase * 112;
      const tail = ctx.createLinearGradient(endX, endY, endX + 89, endY - 45);
      tail.addColorStop(0, '#dadfff');
      tail.addColorStop(1, '#bfb4ff00');
      ctx.globalAlpha = Math.sin((phase * Math.PI) / 1.1) * 0.73;
      ctx.strokeStyle = tail;
      ctx.beginPath();
      ctx.moveTo(endX, endY);
      ctx.lineTo(endX + 89, endY - 45);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }
  window.stars = { draw, mouse };
})();
