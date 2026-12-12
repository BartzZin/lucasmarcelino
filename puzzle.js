(() => {
  'use strict';
  const canvas = document.querySelector('#crystal');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const pi = Math.PI,
    tau = 2 * pi;
  const { sin, cos, abs, min, max } = Math;
  const clamp = (n) => min(1, max(n, 0));
  const smooth = (n) => ((n = clamp(n)), n * n * (3 - 2 * n));
  const lerp = (a, b, t) => a + (b - a) * t;

  const sprite = (size, paint) => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    paint(c.getContext('2d'), size);
    return c;
  };
  const bloom = sprite(256, (g, n) => {
    const v = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (const [pos, tint] of [
      [0, '#fff'],
      [0.055, '#fff6ffed'],
      [0.16, '#e691ffd1'],
      [0.38, '#a34aff69'],
      [0.67, '#822bfc20'],
      [1, '#682bff00'],
    ])
      v.addColorStop(pos, tint);
    g.fillStyle = v;
    g.fillRect(0, 0, n, n);
  });
  function light(x, y, r, strength = 1) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = clamp(strength);
    ctx.drawImage(bloom, x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  // Três mapas UV do cristal para as seis faces da geometria.
  const glass = new Image();
  const textures = [];
  // Cada cor é um material do vidro. Os cortes internos são de cristal escuro.
  const palette = [
    ['#ce4702', '#ff8612', '#ffcf8a'], // laranja
    ['#86072b', '#f2224d', '#ff9aaf'], // vermelho
    ['#90a1c5', '#e4f2ff', '#ffffff'], // branco
    ['#bcbc03', '#ffec20', '#fffdb5'], // amarelo
    ['#11248f', '#3463ff', '#85e6ff'], // azul
    ['#006745', '#00ce79', '#7bffbc'], // verde
  ];
  const materials = [];
  function coloredGlass(texture, [shade, color, rim]) {
    return sprite(192, (g, n) => {
      const gradient = g.createLinearGradient(0, 0, n * 0.72, n);
      gradient.addColorStop(0, rim);
      gradient.addColorStop(0.14, color);
      gradient.addColorStop(0.74, shade);
      gradient.addColorStop(1, color);
      g.fillStyle = gradient;
      g.fillRect(0, 0, n, n);
      g.globalCompositeOperation = 'soft-light';
      g.globalAlpha = 0.72;
      g.drawImage(texture, 0, 0);
      g.globalCompositeOperation = 'screen';
      g.globalAlpha = 0.38;
      g.drawImage(texture, 0, 0);
      g.globalCompositeOperation = 'source-over';
      g.strokeStyle = rim;
      g.lineWidth = 3;
      g.strokeRect(5, 5, n - 10, n - 10);
    });
  }
  glass.onload = () => {
    const uv = [
      [628, 53, 488, 282, -491, 264],
      [128, 339, 496, 253, 0, 557],
      [632, 592, 491, -252, 0, 569],
    ];
    for (const [x, y, ux, uy, vx, vy] of uv) {
      const tex = sprite(192, (g, n) => {
        g.fillStyle = '#21173e';
        g.fillRect(0, 0, n, n);
        const transform = new DOMMatrix([ux / n, uy / n, vx / n, vy / n, x, y]).inverse();
        g.setTransform(transform);
        g.imageSmoothingQuality = 'high';
        g.drawImage(glass, 0, 0, 1254, 1254);
      });
      textures.push(tex);
    }
    for (const colors of palette) materials.push(textures.map((map) => coloredGlass(map, colors)));
    document.dispatchEvent(new Event('crystal-ready'));
  };
  glass.src = './arte/cristal.webp';

  // Base ortonormal da câmera. Z cresce na direção do observador.
  function basis(yaw, pitch, roll = 0) {
    const a = cos(yaw),
      b = sin(yaw),
      c = cos(pitch),
      d = sin(pitch);
    const vectors = [
      [a, b * d, b * c],
      [0, c, -d],
      [-b, a * d, a * c],
    ];
    if (roll)
      for (const v of vectors) {
        const x = v[0],
          y = v[1];
        v[0] = x * cos(roll) - y * sin(roll);
        v[1] = x * sin(roll) + y * cos(roll);
      }
    return vectors;
  }
  const project = (axes, x, y, z) => axes[0].map((a, i) => a * x + axes[1][i] * y + axes[2][i] * z);
  const nodes = Array.from({ length: 27 }, (_, id) => ({
    id,
    x: (id % 3) - 1,
    y: Math.floor(id / 9) - 1,
    z: (Math.floor(id / 3) % 3) - 1,
  }));

  const game = window.createLayerCube(document.getElementById('game'), basis, project);

  function drawBlock({ p, axes, size, id, brightness, tile, tint = 0 }) {
    if (size < 0.65) return;
    const [x, y] = p;
    const side = size / 2;
    for (let n = 0; n < 3; n++) {
      const normal = axes[n];
      if (abs(normal[2]) < 0.008) continue;
      const u = axes[n === 0 ? 2 : 0],
        v = axes[n === 1 ? 2 : 1];
      const direction = Math.sign(normal[2]);
      const mirror = (n === 0 ? -1 : 1) * direction * (n === 1 ? -1 : 1);
      const ox = x + side * normal[0] * direction;
      const oy = y + side * normal[1] * direction;
      ctx.save();
      ctx.transform(side * u[0] * mirror, side * u[1] * mirror, side * v[0], side * v[1], ox, oy);
      const plane = n === 1 ? 0 : n === 0 ? 2 : 1;
      const face = 2 * n + Number(direction > 0);
      const color = tile?.faces[face];
      const glass = textures[plane];
      if ((id * 7 + n * 3) % 5 === 1) ctx.scale(-1, 1);
      if ((id + n) % 4 === 0) ctx.scale(1, -1);

      // O mesmo peso mistura textura, luz, contorno e cortes internos.
      // Assim as faces escuras não aparecem de uma vez durante a montagem.
      const weight = color === -1 ? tint * tint : tint;
      if (weight < 1) {
        if (glass) ctx.drawImage(glass, -1, -1, 2, 2);
        else {
          ctx.fillStyle = ['#5a459d', '#9571d2', '#453381'][n];
          ctx.fillRect(-1, -1, 2, 2);
        }
        const facing = normal[2] * direction;
        const flash = Math.pow(abs(sin(facing * 4.7 + normal[0] * 0.4 + id * 0.41)), 12);
        ctx.fillStyle = 'rgba(13,6,42,' + clamp(0.35 - brightness * 0.36 - flash * 0.23) + ')';
        ctx.fillRect(-1, -1, 2, 2);
        ctx.strokeStyle = 'rgba(253,218,255,' + clamp(0.42 + brightness * 0.5 + flash * 0.33) + ')';
        ctx.lineWidth = 1.35 / side;
        ctx.lineJoin = 'round';
        ctx.globalAlpha = 1 - weight;
        ctx.strokeRect(-1, -1, 2, 2);
      }
      if (weight > 0) {
        ctx.globalAlpha = weight;
        const map = materials[color]?.[plane];
        if (map) ctx.drawImage(map, -1, -1, 2, 2);
        else {
          ctx.fillStyle = palette[color]?.[1] || '#201935';
          ctx.fillRect(-1, -1, 2, 2);
        }
        if (color >= 0) {
          const selected = tile.activeFace === face;
          if (selected || tile.highlighted) {
            ctx.fillStyle = selected ? '#ffffff60' : '#ffffff26';
            ctx.fillRect(-1, -1, 2, 2);
          }
          ctx.lineWidth = (selected ? 2.6 : 1.1) / side;
          ctx.strokeStyle = selected || tile.highlighted ? '#ffffff' : palette[color][2];
          ctx.strokeRect(-1, -1, 2, 2);
        }
      }
      ctx.restore();
    }
    if (tint < 1 && brightness > 0.24) light(x, y + side * 0.32, size * 1.22, brightness * 0.36 * (1 - tint));
  }

  // Cada capítulo descreve uma formação tridimensional das mesmas 27 peças.
  let group = 0,
    item = 0,
    skill = 0;
  let model,
    previous,
    blend = 1;
  let turn = 0,
    tilt = 0,
    spin = 0,
    lift = 0,
    open = 0,
    target = 0,
    flash = 0,
    spinStep = 0;
  let drag,
    lastScene = -1;
  function pose(node, scene, t) {
    const { id, x, y, z } = node;
    const wave = sin(t * 0.93 + id * 5.2);
    let pitch = 0.46 + 0.055 * sin(t * 0.56) + lift,
      yaw = 0.77 + 0.135 * sin(t * 0.5) + spin;
    let scale = 0.96,
      spacing = 1.27 + 0.067 * sin(t * 1.1);
    let rise = spacing + 0.05,
      roll = 0.024 * sin(t * 0.74);
    let drift = 0.038 * wave;
    if (scene === 1 || scene === 2) {
      const twist = scene === 2 ? [0, 0.36, -0.43, 0.63][skill] : 0;
      yaw += y * (0.16 * sin(t * 0.82) + twist);
      pitch -= 0.075;
      spacing = 1.065;
      rise = 2 + 0.14 * sin(t * 1.2);
      drift = 0;
      scale = 0.99;
    }
    const spread = 1 + open * (scene === 1 || scene === 2 ? 0.12 : 0.23);
    let axes = basis(yaw + y * open * 0.24 + drift, pitch, roll);
    let p = project(axes, x * spacing * spread, y * rise * spread, z * spacing * spread);
    p[1] += drift;
    if (scene === 3) {
      const swivel = basis(spin, lift);
      // Dez unidades contra menos de uma. As demais vistas mostram onda e rede.
      if (group === 0 && item === 0) {
        const row = id < 10 ? 0 : 1,
          col = row ? 0 : id;
        const depth = 1.33 - col * 0.066;
        scale = id > 10 ? 0 : row ? 0.61 : 0.57 * depth;
        p = project(
          swivel,
          -2.45 + col * (0.75 - col * 0.023),
          (row ? 0.82 : -0.82) + col * 0.06 + 0.06 * wave,
          -col * 0.2
        );
        axes = basis(0.38 + spin + 0.12 * wave, 0.26 + lift, 0.08);
        if (row) p[1] += 0.09 * sin(t * 2);
      } else if (group === 1) {
        const col = id % 9,
          phase = col * 0.8 + t * 3;
        p = project(
          swivel,
          (col - 4) * 0.57,
          (0.5 + 0.29 * (1 + sin(phase))) * y + 0.19 * sin(phase),
          0.32 * cos(phase)
        );
        scale = 0.39;
      } else if (group === 2) {
        p = project(swivel, x * 1.92, y * 1.15 + z * 0.37 + 0.08 * wave, z * 0.5);
        scale = 0.4;
      } else {
        axes = basis(yaw + y * (0.24 + 0.32 * sin(t)), pitch, roll);
        p = project(axes, x * 1.1, y * 1.42, z * 1.1);
        scale = 0.88;
      }
      p = p.map((v) => v * spread);
    }
    if (scene === 4) {
      const angle = t * 0.57 + id * 2.4 + spin,
        radius = (1.94 - 0.43 * cos(id * 0.6)) * spread;
      p = project(
        basis(0, 0.26 + lift),
        radius * cos(angle),
        (id - 13) * 0.154 * spread,
        radius * sin(angle)
      );
      scale = 0.5 + 0.13 * sin(angle);
      axes = basis(yaw + id * 0.82, pitch + wave * 0.22, roll + cos(angle) * 0.14);
    }
    if (open > 0.001)
      axes = basis(
        yaw + open * ((id % 5) - 2) * 0.48,
        pitch + open * wave * 0.46,
        roll + open * sin(id) * 0.32
      );
    return { p, axes, scale };
  }

  function orbit(t, angle, width, height, phase, alpha) {
    ctx.save();
    ctx.rotate(angle);
    ctx.strokeStyle = 'rgba(207,177,255,' + alpha * 0.62 + ')';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.ellipse(0, 0, width, height, 0, 0, tau);
    ctx.stroke();
    for (let i = 0; i < 4; i++) {
      const a = t * 0.35 + phase + i * pi * 0.5;
      const x = width * cos(a),
        y = height * sin(a);
      light(x, y, width * 0.064, alpha * 0.88);
      ctx.fillStyle = '#fff';
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(x, y, max(1, width * 0.006), 0, tau);
      ctx.fill();
    }
    ctx.restore();
  }

  const buttons = [...document.querySelectorAll('button.stage')];
  function separate(value) {
    target = value;
    buttons.forEach((button) => {
      button.setAttribute('aria-pressed', String(!!value));
      button.setAttribute(
        'aria-label',
        (value ? 'Juntar' : 'Separar') + ' as peças. Arraste ou use as setas para girar o cubo.'
      );
      button.title = 'Arraste para girar ou clique para ' + (value ? 'juntar' : 'separar') + ' as peças';
    });
  }
  function activate() {
    separate(1 - target);
    flash = 1;
    window.soundtrack?.chime();
  }
  for (const button of buttons) {
    let moved = false;
    button.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      moved = false;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, turn, tilt };
      button.setPointerCapture(e.pointerId);
    });
    button.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x,
        dy = e.clientY - drag.y;
      if (Math.hypot(dx, dy) > 5) moved = true;
      turn = drag.turn + dx * 0.012;
      tilt = max(-1.6, min(1.6, drag.tilt - dy * 0.009));
    });
    button.addEventListener('lostpointercapture', () => {
      drag = null;
    });
    button.addEventListener('click', (e) => {
      if (!moved || !e.detail) activate();
    });
    button.addEventListener('keydown', (e) => {
      if (!e.key.startsWith('Arrow')) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
        turn += ((e.key === 'ArrowLeft' ? -1 : 1) * pi) / 6;
      else tilt += ((e.key === 'ArrowDown' ? -1 : 1) * pi) / 10;
    });
  }

  // Projeção ortográfica em pixels CSS, com resolução limitada em telas de alta densidade.
  let buffer = 0,
    ratio = 1,
    width = 0;
  function draw({ x, y, size, from, to, mix, fly, span, clip, elapsed, dt, still, mouse, reveal = 1 }) {
    const scene = mix < 0.5 ? from : to;
    if (scene !== lastScene) {
      if (lastScene >= 0) {
        separate(0);
        turn = tilt = spinStep = 0;
        flash = 0.65;
      }
      lastScene = scene;
    }
    const t = still ? 0 : elapsed;
    const ease = still ? 1 : 1 - Math.exp(-dt * 7.8);
    spin = lerp(spin, turn + spinStep + (still ? 0 : mouse.x * 0.16), ease);
    lift = lerp(lift, tilt + (still ? 0 : mouse.y * 0.095), ease);
    open = lerp(open, target, ease * 0.87 + (still ? 0.13 : 0));
    flash = still ? 0 : max(0, flash - dt * 1.35);
    const playingCube = scene === 5;
    if (!playingCube || !size || fly) game.disable();
    if (!size) {
      canvas.style.visibility = 'hidden';
      return;
    }
    canvas.style.visibility = '';
    const view = Math.ceil(max(size * 1.85, span * 1.75));
    if (view > width || view < width * 0.64 || !buffer) {
      width = Math.ceil(view / 160) * 160;
      ratio = min(2, window.devicePixelRatio || 1, 1450 / width);
      canvas.width = canvas.height = buffer = Math.ceil(width * ratio);
      canvas.style.width = canvas.style.height = width + 'px';
    }
    const float = playingCube ? 0 : sin(t * 1.18) * size * 0.017 * (1 - fly);
    y += float;
    canvas.style.transform = 'translate3d(' + (x - width / 2) + 'px,' + (y - width / 2) + 'px,0)';
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, buffer, buffer);
    ctx.setTransform(ratio, 0, 0, ratio, buffer / 2, buffer / 2);
    ctx.save();
    if (clip) {
      ctx.beginPath();
      ctx.rect(clip.left - x, clip.top - y, clip.right - clip.left, clip.bottom - clip.top);
      ctx.clip();
    }
    const unit = (size / 4.8) * (playingCube ? 1 : 1 - 0.105 * open),
      orbitOpacity = (1 - fly) * (playingCube ? 1 : 1 - open * 0.17);
    const aura = scene === 3 ? 0.1 : 0.34;
    light(0, 0, size * 0.76, aura * orbitOpacity);
    if (scene === 0 || scene === 2 || scene === 4) {
      orbit(t, -0.54 + 0.09 * sin(t * 0.42), size * 0.78, size * 0.285, 1, orbitOpacity);
      if (scene === 4) orbit(t, 0.27, size * 0.72, size * 0.22, 0.5, orbitOpacity * 0.65);
    }
    // Interpola as formações em coordenadas do modelo, antes da projeção final.
    blend = still || scene !== 3 ? 1 : min(1, blend + dt * 1.4);
    model = playingCube ? game.render(x, y, unit, still, fly) : nodes.map((node) => {
      const part = pose(node, scene, t);
      if (previous && blend < 1) {
        const old = previous[node.id];
        const k = smooth((blend - node.id * 0.005) / 0.865);
        part.p = part.p.map((v, i) => lerp(old.p[i], v, k));
        part.scale = lerp(old.scale, part.scale, k);
      }
      return part;
    });
    // Abra espaço entre as peças enquanto ganham cor, antes do último encaixe.
    const spread = playingCube ? (1 - fly) * (1 + 0.9 * sin(pi * fly) + 0.62 * fly) : 1 - fly;
    const blocks = nodes.map(({ id }) => {
      const { p, axes, scale } = model[id];
      const phase = (id - 13) / 26;
      const streamX = phase * span,
        streamY = sin(phase * 7 + t * 3) * size * 0.35;
      const size0 = lerp(scale, 0.56 + 0.23 * cos(phase * 9), fly) * unit;
      const depth = playingCube || to === 5 ? lerp(p[2], phase, fly) : p[2];
      const pos = [p[0] * unit * spread + streamX * fly, p[1] * unit * spread + streamY * fly, depth * unit];
      // A primeira peça ganha cor ainda na fileira e a última termina ao encaixar.
      const tint = playingCube ? smooth((reveal - 0.16 * (phase + 0.5)) / 0.84) : 0;
      const brightness = clamp(1 - Math.hypot(p[0], p[1]) * 0.43) * (1 - fly);
      return {
        p: pos,
        axes: fly && !playingCube ? basis(0.77 + mix * tau + fly * id * 0.18, 0.46 + fly * id * 0.12) : axes,
        size: size0,
        id,
        brightness,
        tile: playingCube ? model[id] : null,
        tint,
      };
    });
    if (scene === 0 && fly < 1) {
      for (const side of [-1, 1]) {
        blocks.push({
          id: side,
          p: [side * size * 0.568, size * (side * 0.38 + 0.026 * sin(t * 1.2 + side)), size * 0.55],
          axes: basis(side * t * 0.33, 0.65 + 0.29 * sin(t), side * 0.35 + t * 0.12),
          size: unit * 0.3 * (1 - fly),
          brightness: 0.15,
        });
      }
    }
    blocks.sort((a, b) => (a.tile?.order || 0) - (b.tile?.order || 0) || a.p[2] - b.p[2]);
    if (scene === 3 && group === 2 && !fly) {
      ctx.beginPath();
      for (const a of blocks)
        for (const b of blocks)
          if ((a.id % 3) + 1 === b.id % 3 && a.id % 2 === b.id % 2) {
            ctx.moveTo(a.p[0], a.p[1]);
            ctx.lineTo(b.p[0], b.p[1]);
          }
      ctx.strokeStyle = 'rgba(203,179,255,' + 0.38 * blend + ')';
      ctx.lineWidth = 0.75;
      ctx.stroke();
    }
    for (const block of blocks) drawBlock(block);
    if (scene === 3 && group === 0 && item === 0) {
      const faster = blocks.find((b) => b.id === 10);
      light(faster.p[0], faster.p[1], size * 0.23, 0.82 * orbitOpacity);
    }
    if (playingCube) {
      ctx.restore();
      return;
    }
    if (scene !== 3) {
      const power = (0.84 + 0.09 * cos(t * 1.58)) * (1 - fly);
      light(0, 0, size * 0.45, power * 0.34);
      if (scene === 1 || scene === 2) {
        for (const side of [-1, 1]) light(0, side * size * 0.18, size * 0.245, power);
      } else {
        light(size * 0.02, -size * 0.17, size * 0.24, power * 0.66);
        light(0, size * 0.072, size * 0.23, power * 0.49);
      }
    }
    for (const b of blocks) {
      if (b.p[2] < 0 || b.size < 1) continue;
      const gleam = sin(t * 1.9 + b.id * 2.37);
      if (gleam > 0.62) {
        const anchor = project(b.axes, 1, -1, 1);
        light(
          b.p[0] + anchor[0] * b.size * 0.5,
          b.p[1] + anchor[1] * b.size * 0.5,
          b.size * 0.39,
          (gleam - 0.62) * 1.8
        );
      }
    }
    if (flash) light(0, 0, size * (0.65 - flash * 0.24), flash * (1 - fly));
    ctx.restore();
  }
  window.crystal = {
    draw,
    select(g, i) {
      if (g === group && i === item) return;
      previous = model;
      blend = 0;
      group = g;
      item = i;
      spinStep = 0;
      turn = tilt = 0;
      flash = 0.68;
    },
    study(i) {
      skill = i;
      spinStep += pi * 0.5;
      flash = 0.65;
    },
  };
})();
