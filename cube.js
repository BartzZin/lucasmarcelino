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

  const home = { yaw: 0.6, pitch: 0.44 };
  const maxTilt = 1.32;
  const ease = (start, ms, now) => (1 - Math.cos(Math.PI * Math.min(1, (now - start) / ms))) / 2;

  // Cada gesto tem duas direções possíveis no plano da face tocada.
  // Arraste e botões usam a mesma projeção e o mesmo sentido de rotação.
  function directions(tile, view) {
    const { a, b, pos, side } = tile;
    function direction(tangent, axis, sign) {
      const [x, y] = view[tangent];
      const length = Math.hypot(x, y);
      return { x: x / length, y: y / length, axis, layer: pos[axis], sign };
    }
    return [direction(a, b, side), direction(b, a, -side)];
  }

  window.createLayerCube = (stage, basis, project) => {
    const root = stage.closest('.cube-game');
    const find = (s) => root.querySelector(s);
    const undo = find('[data-undo]');
    const status = find('#cube-hint');
    const camera = find('[data-camera]');
    const layers = find('[data-layers]');
    const flip = find('[data-flip]');
    const panel = find('.cube-steps');
    const steps = [...panel.querySelectorAll('[data-step]')];
    const dialog = document.getElementById('cube-focus');
    const history = [];
    let cube = createCube();
    let pointer, hover, turn, frame, timer, selection, preview;
    let orbit = false;
    let viewAngle = { ...home }, transition, beforeFlip;
    const redraw = () => document.dispatchEvent(new Event('crystal-ready'));

    function hint() {
      clearTimeout(timer);
      if (selection) status.textContent = 'Escolha uma seta para mover a camada.';
      else if (orbit) status.textContent = 'Arraste o cubo para ver todos os lados.';
      else if (dialog.open && matchMedia('(pointer: fine) and (min-width: 720px)').matches) {
        status.textContent = 'Arraste com o botão esquerdo para mover peças e com o direito para girar.';
      } else status.textContent = 'Arraste uma peça ou toque nela e use as setas.';
    }

    function notify(text) {
      clearTimeout(timer);
      status.textContent = text;
      timer = setTimeout(hint, 1900);
    }

    function select(tile) {
      selection = tile;
      preview = null;
      panel.hidden = !tile;
      find('.cube-modes').hidden = !!tile;
      hint();
      if (tile) {
        const [u, v] = directions(tile, frame.view);
        const [horizontal, vertical] = Math.abs(u.x) >= Math.abs(v.x) ? [u, v] : [v, u];
        // Distribui as setas na ordem esquerda, cima, baixo, direita.
        steps.forEach((button, i) => {
          const vector = i === 0 || i === 3 ? horizontal : vertical;
          const dir = Math.sign(vector === horizontal ? vector.x : vector.y) * (i < 2 ? -1 : 1);
          const angle = Math.atan2(vector.y * dir, vector.x * dir);
          button.querySelector('svg').style.transform = 'rotate(' + angle + 'rad)';
          const move = { ...vector, sign: vector.sign * dir };
          button.onpointerenter = button.onfocus = () => {
            if (selection === tile) preview = move;
            redraw();
          };
          button.onpointerleave = button.onblur = () => { preview = null; redraw(); };
          button.onclick = () => {
            select(null);
            settle(move.axis, move.layer, move.sign);
            stage.focus({ preventScroll: true });
          };
        });
      }
      redraw();
    }

    function finishTurn() {
      if (!turn) return;
      const { axis, layer, sign, reverse } = turn;
      turn = null;
      if (!sign) return;
      rotateLayer(cube, axis, layer, sign);
      if (reverse) history.pop();
      else history.push({ axis, layer, sign });
      undo.disabled = !history.length;
      if (isSolved(cube)) {
        notify('Cubo resolvido!');
        window.soundtrack?.chime();
      } else {
        hint();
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
      if (pointer.orbit) viewAngle = pointer.start;
      releasePointer();
      turn = null;
      redraw();
    }

    function resetInteraction() {
      cancelDrag();
      finishTurn();
      hover = transition = null;
      if (selection) select(null);
    }

    function setMode(value) {
      resetInteraction();
      orbit = value;
      camera.setAttribute('aria-pressed', String(orbit));
      layers.setAttribute('aria-pressed', String(!orbit));
      stage.classList.toggle('orbit', orbit);
      hint();
      redraw();
    }

    function clearFlip() {
      beforeFlip = null;
      flip.setAttribute('aria-pressed', 'false');
    }

    function lookAt(to, duration = 240) {
      resetInteraction();
      if (frame?.still) viewAngle = to;
      else transition = { from: viewAngle, to, duration, start: performance.now() };
      redraw();
    }

    function changeView() {
      if (beforeFlip) {
        lookAt(beforeFlip, 380);
        clearFlip();
      } else {
        beforeFlip = viewAngle;
        lookAt({ yaw: viewAngle.yaw + Math.PI, pitch: -viewAngle.pitch }, 380);
        flip.setAttribute('aria-pressed', 'true');
      }
    }

    function homeView() {
      clearFlip();
      lookAt({ ...home, yaw: home.yaw + Math.round((viewAngle.yaw - home.yaw) / (2 * Math.PI)) * 2 * Math.PI });
    }

    function undoMove() {
      resetInteraction();
      const last = history.at(-1);
      if (last) settle(last.axis, last.layer, -last.sign, true);
    }

    function newGame(scramble) {
      setMode(false);
      history.length = 0;
      undo.disabled = true;
      cube = createCube();
      if (!scramble) {
        clearFlip();
        viewAngle = { ...home };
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

    find('[data-shuffle]').onclick = () => newGame(true);
    find('[data-reset]').onclick = () => newGame(false);
    flip.onclick = changeView;
    undo.onclick = undoMove;
    for (const button of [camera, layers]) {
      button.onclick = () => {
        setMode(button === camera);
        stage.focus({ preventScroll: true });
      };
    }
    find('[data-cancel-step]').onclick = () => {
      select(null);
      stage.focus({ preventScroll: true });
    };
    dialog.querySelector('[data-home-view]').onclick = homeView;

    // A mesma instância do jogo e do canvas é usada nas duas escalas.
    const slot = root.parentElement;
    const canvas = document.getElementById('crystal');
    const origin = canvas.nextElementSibling;
    const expand = find('[data-expand]');
    const resize = () => document.dispatchEvent(new Event('cube-layout'));
    expand.onclick = () => {
      resetInteraction();
      slot.style.height = slot.getBoundingClientRect().height + 'px';
      dialog.append(canvas, root);
      dialog.showModal();
      hint();
      stage.focus({ preventScroll: true });
      resize();
    };
    dialog.querySelector('[data-close-cube]').onclick = () => dialog.close();
    dialog.addEventListener('close', () => {
      resetInteraction();
      origin.before(canvas);
      slot.append(root);
      slot.style.height = '';
      hint();
      expand.focus({ preventScroll: true });
      resize();
    });
    document.addEventListener('pointerdown', (event) => {
      if (selection && !root.contains(event.target)) select(null);
    });

    function hit(event) {
      if (!frame || transition || turn) return null;
      const { view, x, y, cell } = frame;
      return pick(view, (event.clientX - x) / cell, (event.clientY - y) / cell);
    }

    stage.addEventListener('contextmenu', (event) => event.preventDefault());
    stage.addEventListener('pointerdown', (event) => {
      if (!frame || !event.isPrimary || pointer || ![0, 2].includes(event.button)) return;
      finishTurn();
      transition = null;
      const tile = hit(event);
      const rotate = orbit || event.shiftKey || event.button === 2 || !tile;
      const previous = selection;
      if (selection) select(null);
      pointer = {
        id: event.pointerId, x: event.clientX, y: event.clientY, tile, previous,
        orbit: rotate, start: viewAngle, touch: event.pointerType === 'touch',
        directions: rotate ? null : directions(tile, frame.view),
      };
      hover = rotate ? null : tile;
      stage.setPointerCapture(event.pointerId);
      stage.classList.add('turning');
      redraw();
    });

    function follow(event) {
      if (!pointer || event.pointerId !== pointer.id || !frame) return;
      const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y;
      const distance = Math.hypot(dx, dy);
      const threshold = pointer.touch ? 9 : 6;
      if (!pointer.moved && distance < threshold) return;
      pointer.moved = true;
      if (pointer.orbit) {
        const sensitivity = quarter / (frame.cell * 2.3);
        viewAngle = {
          yaw: pointer.start.yaw - dx * sensitivity,
          pitch: clamp(pointer.start.pitch + dy * sensitivity, -maxTilt, maxTilt),
        };
        clearFlip();
        return;
      }

      const [u, v] = pointer.directions;
      const along = (dir) => dx * dir.x + dy * dir.y;
      const delta = Math.abs(along(u)) - Math.abs(along(v));
      // Filtre tremores diagonais. Até firmar o gesto é possível corrigir o eixo.
      if (!pointer.locked) {
        if (Math.abs(delta) < distance * 0.17 && distance < threshold * 2) return;
        const dir = delta >= 0 ? u : v;
        turn = { axis: dir.axis, layer: dir.layer, dir };
        pointer.locked = distance >= threshold * 2.2;
        hover = null;
      }
      const travel = along(turn.dir) * turn.dir.sign;
      const full = clamp(frame.cell, 36, 84);
      turn.angle = quarter * clamp(travel / full, -1, 1);
      turn.commit = Math.abs(travel) >= clamp(full * 0.19, threshold + 1, 14);
    }

    stage.addEventListener('pointermove', (event) => {
      if (pointer) follow(event);
      else {
        hover = orbit || selection ? null : hit(event);
        stage.classList.toggle('orbit', orbit || (!selection && !hover));
      }
    });
    stage.addEventListener('pointerleave', () => {
      if (!pointer) hover = null;
      redraw();
    });
    stage.addEventListener('pointerup', (event) => {
      if (!pointer || event.pointerId !== pointer.id) return;
      follow(event);
      const { tile, moved, orbit: rotating, previous } = pointer;
      releasePointer();
      if (turn) {
        settle(turn.axis, turn.layer, turn.commit ? Math.sign(turn.angle) : 0);
      } else if (!rotating && !moved) {
        const same = previous && previous.n === tile.n && tile.pos.every((v, i) => previous.pos[i] === v);
        select(same ? null : tile);
      }
      redraw();
    });
    stage.addEventListener('lostpointercapture', cancelDrag);
    stage.addEventListener('pointercancel', cancelDrag);
    window.addEventListener('blur', cancelDrag);
    window.addEventListener('resize', () => {
      cancelDrag();
      if (dialog.open) hint();
    });
    window.addEventListener('scroll', cancelDrag, { passive: true });

    const keys = {
      r: [0, 1], l: [0, -1], u: [1, -1], d: [1, 1],
      f: [2, 1], b: [2, -1], m: [0, 0], e: [1, 0], s: [2, 0],
    };

    const arrows = { ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowRight: [1, 0] };
    stage.addEventListener('keydown', (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === 'escape') {
        if (pointer || selection) {
          event.preventDefault();
          cancelDrag();
          select(null);
        }
        return;
      }
      const arrow = arrows[event.key];
      if (!arrow && !Object.hasOwn(keys, key) && ![' ', 'enter', 'backspace', 'home'].includes(key)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      if (arrow) {
        if (selection) return steps[Object.keys(arrows).indexOf(event.key)].click();
        clearFlip();
        const base = transition?.to || viewAngle;
        lookAt({
          yaw: base.yaw - arrow[0] * quarter,
          pitch: clamp(base.pitch + arrow[1] * 0.55, -maxTilt, maxTilt),
        });
        return;
      }
      if (key === 'home') return homeView();
      if (key === ' ' || key === 'enter') return changeView();
      if (key === 'backspace') return undoMove();
      resetInteraction();
      const [axis, layer] = keys[key];
      const spin = layer || (key === 'm' ? -1 : 1);
      settle(axis, layer, event.shiftKey ? -spin : spin);
    });

    function render(x, y, unit, still, flight) {
      const now = performance.now();
      if (transition) {
        const { from, to, start, duration } = transition;
        const t = still ? 1 : ease(start, duration, now);
        viewAngle = t === 1 ? to : {
          yaw: from.yaw + (to.yaw - from.yaw) * t,
          pitch: from.pitch + (to.pitch - from.pitch) * t,
        };
        if (t === 1) transition = null;
      }
      const { yaw, pitch } = viewAngle;
      const view = basis(yaw, pitch);
      // O ângulo equivalente mais próximo evita voltas extras ao retornar ao contato.
      const spin = flight * flight;
      const entryYaw = 0.77 - Math.PI + 2 * Math.PI * Math.round((yaw - home.yaw) / (2 * Math.PI));
      frame = flight ? null : { x, y, cell: spacing * unit, view, still };
      if (turn && !pointer) {
        const k = still ? 1 : ease(turn.time, 158, now);
        turn.angle = turn.start + (quarter * turn.sign - turn.start) * k;
        if (k === 1) finishTurn();
      }
      const rotated = turn && rotatedView(view, turn.axis, turn.angle);
      const tile = selection || hover;
      const layer = preview || (pointer && turn);
      return cube.map(({ pos, faces }, i) => {
        const moving = turn && pos[turn.axis] === turn.layer;
        const axes = flight
          ? basis(yaw + spin * (entryYaw + i * 0.18 - yaw), pitch + spin * (0.46 + i * 0.12 - pitch))
          : moving ? rotated : view;
        const p = project(flight ? view : axes, ...pos).map((v) => v * spacing);
        const selected = tile && pos.every((c, i) => c === tile.pos[i]);
        return {
          p, axes, faces, scale: 1,
          activeFace: selected ? 2 * tile.n + Number(tile.side > 0) : -1,
          highlighted: layer && pos[layer.axis] === layer.layer,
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
