(() => {
  'use strict';

  // BEGIN MODEL
  // As seis posições de cada peça correspondem a -X, +X, -Y, +Y, -Z e +Z.
  // Posições e índices de cor só mudam ao concluir um quarto de volta.
  function createCube() {
    return Array.from({ length: 27 }, (_, id) => {
      const pos = [(id % 3) - 1, Math.floor(id / 9) - 1, (Math.floor(id / 3) % 3) - 1];
      const faces = Array(6).fill(-1);
      pos.forEach((side, axis) => {
        if (!side) return;
        const face = 2 * axis + Number(side > 0);
        faces[face] = face;
      });
      return { pos, faces };
    });
  }

  function rotateLayer(cube, axis, layer, sign) {
    const a = (axis + 1) % 3;
    const b = (axis + 2) % 3;
    for (const { pos, faces } of cube) {
      if (pos[axis] !== layer) continue;
      [pos[a], pos[b]] = [-sign * pos[b] || 0, sign * pos[a] || 0];
      const before = faces.slice();
      for (const side of [-1, 1]) {
        faces[2 * b + Number(sign * side > 0)] = before[2 * a + Number(side > 0)];
        faces[2 * a + Number(-sign * side > 0)] = before[2 * b + Number(side > 0)];
      }
    }
  }

  function isSolved(cube) {
    const colors = Array(6).fill(-1);
    for (const { faces } of cube) {
      for (let f = 0; f < 6; f++) {
        if (faces[f] < 0) continue;
        if (colors[f] < 0) colors[f] = faces[f];
        else if (faces[f] !== colors[f]) return false;
      }
    }
    return true;
  }
  // END MODEL

  const quarter = Math.PI / 2;
  const spacing = 1.036;
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

  // Interseção do ponteiro com cada plano visível na projeção ortográfica.
  // Os dois vetores tangentes do plano também determinam o sentido do arraste.
  function pick(view, x, y) {
    for (let n = 0; n < 3; n++) {
      const side = Math.sign(view[n][2]);
      const a = (n + 1) % 3;
      const b = (n + 2) % 3;
      const u = view[a], v = view[b];
      const det = u[0] * v[1] - u[1] * v[0];
      if (Math.abs(det) < 0.001) continue;
      const dx = x - 1.5 * side * view[n][0];
      const dy = y - 1.5 * side * view[n][1];
      const du = (dx * v[1] - dy * v[0]) / det;
      const dv = (dy * u[0] - dx * u[1]) / det;
      if (Math.max(Math.abs(du), Math.abs(dv)) > 1.5) continue;
      const pos = [];
      pos[n] = side;
      pos[a] = clamp(Math.round(du), -1, 1);
      pos[b] = clamp(Math.round(dv), -1, 1);
      return { n, side, a, b, pos };
    }
    return null;
  }

  function rotatedView(view, axis, angle) {
    const a = (axis + 1) % 3;
    const b = (axis + 2) % 3;
    const c = Math.cos(angle), s = Math.sin(angle);
    const result = view.slice();
    result[a] = view[a].map((v, i) => v * c + view[b][i] * s);
    result[b] = view[b].map((v, i) => v * c - view[a][i] * s);
    return result;
  }

  window.createLayerCube = (stage, basis, project) => {
    const root = stage.parentElement;
    const undo = root.querySelector('[data-undo]');
    const status = root.querySelector('[role="status"]');
    const history = [];
    let cube = createCube();
    let pointer, hover, turn, flip, frame, timer;
    let back = false;
    const redraw = () => document.dispatchEvent(new Event('crystal-ready'));

    function notify(text) {
      clearTimeout(timer);
      status.textContent = text;
      timer = setTimeout(() => { status.textContent = ''; }, 1900);
    }

    function finishTurn() {
      if (!turn) return;
      const { axis, layer, sign, reverse } = turn;
      turn = null;
      if (!sign) return;
      rotateLayer(cube, axis, layer, sign);
      status.textContent = '';
      if (reverse) history.pop();
      else history.push({ axis, layer, sign });
      undo.disabled = !history.length;
      if (isSolved(cube)) {
        notify('Cubo resolvido!');
        window.soundtrack?.chime();
      } else {
        window.soundtrack?.cue(2 + axis);
      }
    }

    function settle(axis, layer, sign, reverse = false) {
      const angle = turn?.angle || 0;
      turn = { axis, layer, sign, reverse, angle, start: angle, time: performance.now() };
      if (frame?.still || Math.abs(angle - sign * quarter) < 0.001) finishTurn();
      redraw();
    }

    function releasePointer() {
      if (!pointer) return;
      const id = pointer.id;
      pointer = null;
      hover = null;
      stage.classList.remove('turning');
      if (stage.hasPointerCapture(id)) stage.releasePointerCapture(id);
    }

    function cancelDrag() {
      if (!pointer) return;
      releasePointer();
      turn = null;
      redraw();
    }

    function resetInteraction() {
      cancelDrag();
      finishTurn();
      hover = flip = null;
    }

    function changeView() {
      resetInteraction();
      back = !back;
      if (!frame?.still) flip = { time: performance.now() };
      root.querySelector('[data-flip]').setAttribute('aria-pressed', String(back));
      redraw();
    }

    function undoMove() {
      resetInteraction();
      const last = history.at(-1);
      if (last) settle(last.axis, last.layer, -last.sign, true);
    }

    function newGame(scramble) {
      resetInteraction();
      history.length = 0;
      undo.disabled = true;
      cube = createCube();
      if (!scramble) {
        back = false;
        root.querySelector('[data-flip]').setAttribute('aria-pressed', 'false');
      }
      if (scramble) {
        // Apenas giros legais, sem anulações imediatas na mesma camada.
        let prev = -1;
        for (let i = 0; i < 24; i++) {
          const axis = prev < 0 ? Math.floor(Math.random() * 3) : (prev + 1 + Math.floor(Math.random() * 2)) % 3;
          rotateLayer(cube, axis, Math.random() < 0.5 ? -1 : 1, Math.random() < 0.5 ? -1 : 1);
          prev = axis;
        }
        if (isSolved(cube)) rotateLayer(cube, 0, 1, 1);
      }
      notify(scramble ? 'Cubo embaralhado' : 'Cubo reiniciado');
      redraw();
    }

    root.querySelector('[data-shuffle]').onclick = () => newGame(true);
    root.querySelector('[data-reset]').onclick = () => newGame(false);
    root.querySelector('[data-flip]').onclick = changeView;
    undo.onclick = undoMove;

    function hit(event) {
      if (!frame || flip || turn) return null;
      const { view, x, y, cell } = frame;
      return pick(view, (event.clientX - x) / cell, (event.clientY - y) / cell);
    }

    stage.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || event.button !== 0 || flip || pointer) return;
      finishTurn();
      const tile = hit(event);
      if (!tile) return;
      pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, tile };
      hover = tile;
      stage.setPointerCapture(event.pointerId);
      stage.classList.add('turning');
      redraw();
    });

    function follow(event) {
      if (!pointer || event.pointerId !== pointer.id || !frame) return;
      const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y;
      if (!turn && Math.hypot(dx, dy) < 5) return;
      const { a, b, pos, side } = pointer.tile;
      const along = (v) => (dx * v[0] + dy * v[1]) / Math.hypot(v[0], v[1]);
      const u = along(frame.view[a]), v = along(frame.view[b]);
      if (!turn) {
        const axis = Math.abs(u) >= Math.abs(v) ? b : a;
        turn = { axis, layer: pos[axis] };
        hover = null;
      }
      // A normal da face cruzada com a direção do gesto fornece o eixo de rotação.
      const travel = side * (turn.axis === b ? u : -v);
      turn.angle = quarter * clamp(travel / (frame.cell * 1.4), -1, 1);
    }

    stage.addEventListener('pointermove', (event) => {
      if (pointer) follow(event);
      else hover = hit(event);
    });
    stage.addEventListener('pointerleave', () => {
      if (!pointer) hover = null;
      redraw();
    });
    stage.addEventListener('pointerup', (event) => {
      if (!pointer || event.pointerId !== pointer.id) return;
      follow(event);
      releasePointer();
      if (turn) {
        const sign = Math.abs(turn.angle) >= quarter * 0.24 ? Math.sign(turn.angle) : 0;
        settle(turn.axis, turn.layer, sign);
      } else redraw();
    });
    stage.addEventListener('lostpointercapture', cancelDrag);
    stage.addEventListener('pointercancel', cancelDrag);
    window.addEventListener('blur', cancelDrag);
    window.addEventListener('resize', cancelDrag);
    window.addEventListener('scroll', cancelDrag, { passive: true });

    const keys = {
      r: [0, 1], l: [0, -1], u: [1, -1], d: [1, 1],
      f: [2, 1], b: [2, -1], m: [0, 0], e: [1, 0], s: [2, 0],
    };
    stage.addEventListener('keydown', (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === 'escape') return cancelDrag();
      if (!Object.hasOwn(keys, key) && ![' ', 'enter', 'backspace'].includes(key)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      if (key === 'backspace') return undoMove();
      if (key === ' ' || key === 'enter') return changeView();
      resetInteraction();
      const [axis, layer] = keys[key];
      const spin = layer || (key === 'm' ? -1 : 1);
      settle(axis, layer, event.shiftKey ? -spin : spin);
    });

    function render(x, y, unit, still, flight) {
      const now = performance.now();
      const ease = (time, duration) => still ? 1 : (1 - Math.cos(Math.PI * Math.min(1, (now - time) / duration))) / 2;
      if (flip && ease(flip.time, 420) >= 1) flip = null;
      const progress = flip ? ease(flip.time, 420) : 1;
      const facing = back ? progress : 1 - progress;
      const yaw = 0.6 + facing * Math.PI;
      const pitch = 0.44 * (1 - 2 * facing);
      const view = basis(yaw, pitch);
      // Oriente as faces externas antes do encaixe, mantendo o ângulo da fileira na entrada.
      const spin = flight * flight;
      const entryYaw = 0.77 + (back ? Math.PI : -Math.PI);
      frame = flight ? null : { x, y, cell: spacing * unit, view, still };
      if (turn && !pointer) {
        const k = ease(turn.time, 190);
        turn.angle = turn.start + (quarter * turn.sign - turn.start) * k;
        if (k >= 1) finishTurn();
      }
      const rotated = turn && rotatedView(view, turn.axis, turn.angle);
      return cube.map(({ pos, faces }, i) => {
        const moving = turn && pos[turn.axis] === turn.layer;
        const axes = flight
          ? basis(yaw + spin * (entryYaw + i * 0.18 - yaw), pitch + spin * (0.46 + i * 0.12 - pitch))
          : moving ? rotated : view;
        const p = project(flight ? view : axes, ...pos).map((v) => v * spacing);
        const selected = hover && pos.every((c, i) => c === hover.pos[i]);
        return {
          p, axes, faces, scale: 1,
          activeFace: selected ? 2 * hover.n + Number(hover.side > 0) : -1,
          // A camada mais próxima deve cobrir as demais durante todo o giro.
          order: turn ? Math.sign(view[turn.axis][2]) * pos[turn.axis] : 0,
        };
      });
    }

    function disable() {
      if (!frame) return;
      resetInteraction();
      frame = null;
    }
    return { render, disable };
  };
})();
