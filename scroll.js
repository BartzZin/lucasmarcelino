(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const gameWindow = $('#cube-focus');
  const gameSlot = $('#cube-slot');
  const sections = $$('main section'),
    anchors = $$('nav a');
  const header = $('header'),
    menu = $('#menu');
  const sky = $('.sky'),
    player = $('#player');
  const still = new URLSearchParams(location.search).get('movimento') === 'reduzido';
  document.body.classList.toggle('still', still);
  const mobile = matchMedia('(max-width:800px), (max-aspect-ratio:4/5)');
  const clamp = (n) => Math.max(0, Math.min(1, n));
  const smooth = (n) => ((n = clamp(n)), n * n * (3 - 2 * n));
  const lerp = (a, b, t) => a + (b - a) * t;
  const pad = (i) => String(i).padStart(2, '0');
  const scenes = sections.map((section) => ({
    section,
    stage: section.querySelector('.stage'),
    copy: section.querySelector('.copy'),
  }));
  let active = -1,
    layoutDirty = true,
    lastTime = 0,
    elapsed = 0,
    previousY = -1;
  let width, height, frame, geometry, guideY;

  function measure() {
    width = document.documentElement.clientWidth;
    height = innerHeight;
    const y = scrollY;
    for (const s of scenes) {
      const rect = s.stage.getBoundingClientRect(),
        text = s.copy.getBoundingClientRect();
      s.start = s.section.offsetTop;
      s.end = s.start + s.section.offsetHeight;
      s.cx = rect.left + rect.width / 2;
      s.cy = rect.top + rect.height / 2 + y;
      s.size = rect.width;
      s.top = s.copy.offsetTop;
      s.bottom = s.top + text.height;
      s.left = s.copy.offsetLeft;
      s.right = s.left + s.copy.offsetWidth;
    }
    layoutDirty = false;
  }
  const observer = new ResizeObserver(() => {
    layoutDirty = true;
    schedule();
  });
  scenes.forEach((s) => {
    observer.observe(s.section);
    observer.observe(s.copy);
  });
  function refreshLayout() {
    layoutDirty = true;
    schedule();
  }
  addEventListener('resize', refreshLayout);
  document.addEventListener('cube-layout', refreshLayout);
  document.fonts.ready.then(() => {
    layoutDirty = true;
    schedule();
  });

  function syncFooter() {
    $('#explore').hidden = active !== 0 || playing;
    $('#again').hidden = active !== 5 || playing;
  }
  function current(index) {
    if (index === active) return;
    active = index;
    document.body.dataset.active = index;
    anchors.forEach((link, i) => {
      if (i + 1 === index) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
    $('#number').textContent = pad(index + 1);
    document.documentElement.style.setProperty('--chapter', ((index + 1) / sections.length) * 100 + '%');
    syncFooter();
    window.soundtrack?.cue(index);
  }

  // A cor percorre a fileira antes de as peças se encaixarem. Limitar o avanço
  // por segundo mantém essa passagem visível até em um salto grande de rolagem.
  let reveal;
  function assemble(dest, dt) {
    if (!dest.row) {
      reveal = gameWindow.open ? 1 : 0;
      return dest;
    }
    const { row } = dest;
    // Deixe o jogo pronto mesmo que a última rolagem pare um pouco antes do rodapé.
    const target = clamp(dest.target / 0.88);
    reveal = Math.min(target, (reveal ?? target) + dt / 0.96);
    const center = smooth(reveal / 0.46);
    const fit = smooth((reveal - 0.14) / 0.86);
    return {
      ...dest,
      x: lerp(row.x, dest.x, center),
      y: lerp(row.y, dest.y, fit),
      size: lerp(row.size, dest.size, fit),
      span: row.span * (1 - fit),
      fly: 1 - fit,
      reveal,
    };
  }

  function position(y, guide) {
    if (gameWindow.open) {
      const game = scenes[5];
      return { x: game.cx, y: game.cy - y, size: game.size, from: 5, to: 5, mix: 0, fly: 0, span: 0 };
    }
    const center = y + height * 0.5;
    let index = scenes.findIndex((s) => s.end > center);
    if (index < 0 || y + height >= document.documentElement.scrollHeight - 1) index = scenes.length - 1;
    current(index);
    const s = scenes[index];
    const final = scenes[5];
    const mountains = Math.max(
      1 - smooth(y / (height * 0.71)),
      smooth((y - final.start + height * 0.65) / (height * 0.65)) * 0.79
    );
    sky.style.opacity = 0.26 + 0.74 * mountains;
    sky.style.transform = 'translateY(' + (1 - mountains) * 12 + '%)';
    const headerDepth = Math.min(1, y / 75, (maxY() - y + 27) / 75);
    document.body.style.setProperty('--veil', headerDepth);
    for (const scene of scenes) {
      const { copy, top, bottom, left } = scene;
      const off = Math.max(0, 1 - (bottom - y) / (height * 0.34), 1 - (y + height - top) / (height * 0.37));
      const fade = still || copy.contains(document.activeElement) ? 0 : smooth(off);
      const maskEdge = Math.min(108, Math.max(51, height * 0.087));
      const maskTop = y + maskEdge - top;
      const maskBottom = y + height - maskEdge - top;
      copy.style.maskImage =
        maskTop > 0 || maskBottom < bottom - top
          ? 'linear-gradient(transparent ' +
            (maskTop - 12) +
            'px,black ' +
            (maskTop + 14) +
            'px,black ' +
            (maskBottom - 14) +
            'px,transparent ' +
            (maskBottom + 12) +
            'px)'
          : '';
      copy.style.opacity = 1 - fade;
      copy.style.transform = mobile.matches
        ? 'translateY(' + fade * 24 + 'px)'
        : 'translateX(' + fade * (left < width * 0.3 ? -58 : 58) + 'px)';
    }
    const g = { x: s.cx, y: s.cy - y, size: s.size, span: 0, from: index, to: index, mix: 0, fly: 0 };
    const stacked = mobile.matches && s.cy < s.top;
    if (stacked || still) {
      const seen = stacked
        ? scenes
            .filter((a) => a.cy > y - a.size * 0.67 && a.cy < y + height + a.size * 0.67)
            .sort((a, b) => Math.abs(a.cy - center) - Math.abs(b.cy - center))[0]
        : s;
      if (!seen) return { ...g, size: 0 };
      const id = scenes.indexOf(seen);
      const fit = stacked ? [0.937, 0.81, 0.81, 1.06, 0.98, 0.97][id] : 1;
      const dest = {
        ...g,
        from: id,
        to: id,
        x: seen.cx,
        y: seen.cy - y,
        size: seen.size * fit,
        clip: {
          top: seen.start - y,
          bottom: (seen.cy < seen.top ? seen.top : seen.end) - y,
          left: 0,
          right: width,
        },
      };
      if (still || id !== 5) return dest;

      // No celular a fileira entra por baixo, dentro do espaço do próprio cubo.
      const enter = seen.cy - height * 0.96;
      const target = clamp((y - enter) / Math.max(1, seen.start - height * 0.06 - enter));
      return {
        ...dest, target,
        row: { x: dest.x, y: dest.y, size: dest.size * 0.53, span: dest.size * 1.18 },
      };
    }

    // A travessia usa o intervalo real entre as duas áreas de leitura.
    const focus = guide + height * 0.5;
    const archive = scenes[4];
    const middle = (archive.bottom + final.top) / 2;
    if (focus >= middle) {
      // O cubo fica acima do centro da tela. Use a chegada da seção inteira
      // como referência para que a mudança de cor não acabe antes da hora.
      const target = clamp((focus - middle) / Math.max(1, final.start + height * 0.44 - middle));
      return {
        ...g,
        from: 5, to: 5, x: final.cx, y: final.cy - y, size: final.size, target,
        clip: { left: 0, right: width, top: archive.bottom - y + 4, bottom: final.top - y - 4 },
        row: {
          x: (archive.cx + final.cx) / 2,
          y: Math.max(middle - y, Math.min(final.cy - y, height * 0.2)),
          size: Math.min(145, (final.top - archive.bottom) * 0.53, width * 0.11),
          span: Math.min(width * 0.26, 450),
        },
      };
    }
    const start = Math.max(
      0,
      scenes.findLastIndex((a) => a.cy <= focus)
    );
    const a = scenes[start],
      b = scenes[start + 1];
    if (!b || focus <= a.cy || focus >= b.cy) return g;
    const gap = a.bottom + (b.top - a.bottom) / 2;
    const d =
      focus < gap ? ((focus - a.cy) / (gap - a.cy)) * 0.5 : 0.5 + ((focus - gap) / (b.cy - gap)) * 0.5;
    const mix = smooth((d - 0.15) / 0.7);
    if (mix <= 0 || mix >= 1) {
      const src = mix <= 0 ? a : b;
      const id = mix <= 0 ? start : start + 1;
      return { ...g, x: src.cx, y: src.cy - y, size: src.size, from: id, to: id };
    }
    const fly = smooth(Math.min(mix, 1 - mix) / 0.32);
    const across = smooth((mix - 0.31) / 0.38);
    const src = mix < 0.5 ? a : b;
    const rail = Math.min(145, (b.top - a.bottom) * 0.53, width * 0.11);
    const x = lerp(a.cx, b.cx, across);
    const cy = lerp(src.cy, gap, fly);
    const size = lerp(src.size, rail, fly);
    const span = fly * fly * Math.min(width * 0.26, 450);
    const bounds = { left: 0, right: width, top: -height, bottom: height * 2 };
    if (fly === 1) {
      bounds.top = a.bottom - y + 4;
      bounds.bottom = b.top - y - 4;
    } else if (src.cy < src.top) {
      bounds.bottom = src.top - y;
    } else if (src.cx < src.left) bounds.right = src.left;
    else bounds.left = src.right;
    return { x, y: cy - y, size, from: start, to: start + 1, mix, fly, span, clip: bounds };
  }

  const tabs = $$('#tabs button'),
    panels = $$('[role=tabpanel]');
  const slots = panels.map(() => 0);
  let group = 0;
  function choose(next, step = 0, initial = false) {
    group = next;
    const slides = [...panels[group].children];
    const page = (slots[group] = (slots[group] + step + slides.length) % slides.length);
    tabs.forEach((tab, i) => {
      panels[i].hidden = i !== group;
      tab.setAttribute('aria-selected', String(i === group));
      tab.tabIndex = i === group ? 0 : -1;
    });
    slides.forEach((article, i) => (article.hidden = i !== page));
    $('#page').textContent = pad(page + 1) + '  /  ' + pad(slides.length);
    $('.pager').hidden = slides.length < 2;
    layoutDirty = true;
    if (!initial) window.crystal?.select(group, page);
  }
  document.body.classList.add('enhanced');
  choose(0, 0, true);
  tabs.forEach((tab, i) => {
    tab.onclick = () => choose(i);
    tab.onkeydown = (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'End', 'Home'].includes(e.key)) return;
      e.preventDefault();
      const j = e.key === 'Home' ? 0 : e.key === 'End' ? 2 : (i + (e.key === 'ArrowRight' ? 1 : 2)) % 3;
      choose(j);
      tabs[j].focus({ preventScroll: true });
    };
  });
  $('#next').onclick = () => choose(group, 1);
  $('#prev').onclick = () => choose(group, -1);
  $$('details').forEach((d, i) =>
    d.addEventListener('toggle', () => {
      if (d.open && active === 2) window.crystal?.study(i);
    })
  );

  const speedOptions = [1, 1.5, 2, 0.75];
  let glide = null,
    playing = false,
    phase = 0,
    rate = 0,
    scene = 0,
    pause = false;
  const stops = [
    { id: 0, seconds: 2.5 },
    { id: 1, seconds: 8 },
    { id: 2, seconds: 6 },
    { id: 3, seconds: 6, group: 0 },
    { id: 3, seconds: 6, group: 1 },
    { id: 3, seconds: 6, group: 2 },
    { id: 4, seconds: 6 },
    { id: 5, seconds: 6 },
  ];
  const maxY = () => document.documentElement.scrollHeight - height;
  function goTo(i, ms = 1000) {
    if (layoutDirty) measure();
    const target = Math.min(maxY(), scenes[i].start);
    if (still || Math.abs(target - scrollY) < 2) {
      glide = null;
      window.scrollTo(0, target);
      return;
    }
    glide = { from: scrollY, to: target, t: 0, duration: ms / 1000 };
  }
  function playStop(i) {
    if (i >= stops.length) {
      stop();
      return;
    }
    scene = Math.max(0, i);
    phase = 0;
    const step = stops[scene];
    if (step.id === 3) {
      slots[step.group] = 0;
      choose(step.group);
    }
    if (step.id === 2) $('details').open = true;
    goTo(step.id, 1800);
  }
  function paused(value) {
    pause = value;
    $('#toggle').classList.toggle('paused', value);
    $('#toggle').setAttribute('aria-label', value ? 'Continuar apresentação' : 'Pausar apresentação');
  }
  function stop() {
    glide = null;
    if (!playing) return;
    playing = false;
    player.hidden = true;
    syncFooter();
    if (player.contains(document.activeElement)) scenes[active].stage.focus({ preventScroll: true });
  }
  function start(e) {
    e.preventDefault();
    playing = true;
    paused(false);
    player.hidden = false;
    syncFooter();
    $('#toggle').focus({ preventScroll: true });
    playStop(active === 0 ? 1 : 0);
  }
  function advance(dt) {
    if (playing && pause) return;
    const delta = dt * (playing ? speedOptions[rate] : 1);
    if (glide) {
      glide.t += delta;
      const p = clamp(glide.t / glide.duration);
      scrollTo(0, lerp(glide.from, glide.to, smooth(p)));
      if (p === 1) glide = null;
    } else if (playing) {
      const slide = stops[scene];
      const s = scenes[slide.id];
      phase += delta / slide.seconds;
      const overflow = s.end - s.start - height;
      if (overflow > 1)
        scrollTo(0, s.start + overflow * (still ? Number(phase > 0.52) : smooth((phase - 0.17) / 0.65)));
      if (phase >= 1) playStop(scene + 1);
    }
    if (playing) player.style.setProperty('--played', ((scene + phase) * 100) / stops.length + '%');
  }
  $$('[data-play]').forEach((b) => (b.onclick = start));
  $('#exit').onclick = stop;
  $('#toggle').onclick = () => paused(!pause);
  $('#previous-chapter').onclick = () => {
    paused(false);
    playStop(scene - 1);
  };
  $('#next-chapter').onclick = () => {
    paused(false);
    playStop(scene + 1);
  };
  $('#speed').onclick = (e) => {
    rate = (rate + 1) % speedOptions.length;
    e.currentTarget.textContent = speedOptions[rate].toLocaleString('pt-BR') + '×';
  };
  function showNav(open) {
    header.classList.toggle('open', open);
    menu.setAttribute('aria-expanded', String(open));
  }
  menu.onclick = () => showNav(!header.classList.contains('open'));
  document.addEventListener('focusin', (e) => {
    if (!header.contains(e.target)) showNav(false);
  });
  document.addEventListener('pointerdown', (e) => {
    if (!player.contains(e.target) && !$('#sound').contains(e.target)) stop();
    if (!header.contains(e.target)) showNav(false);
  });
  document.addEventListener('wheel', stop, { passive: true });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (header.classList.contains('open')) {
        showNav(false);
        menu.focus();
      }
      stop();
    }
    if (playing && e.code === 'Space' && (e.target === document.body || e.target === $('#toggle'))) {
      e.preventDefault();
      paused(!pause);
      return;
    }
    if (['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown'].includes(e.key)) stop();
  });
  $$('a[href^="#"]:not([data-play],.skip)').forEach(
    (a) =>
      (a.onclick = (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        stop();
        showNav(false);
        const i = sections.findIndex((s) => '#' + s.id === a.hash);
        if (i < 0) return;
        if (location.hash !== a.hash) history.pushState(null, '', a.hash);
        sections[i].tabIndex = -1;
        sections[i].focus({ preventScroll: true });
        goTo(i, Math.min(1500, 900 + Math.abs(i - active) * 160));
      })
  );
  window.addEventListener('popstate', () => {
    stop();
    if (gameWindow.open) gameWindow.close();
  });
  $('#sound').onclick = async (e) => {
    const button = e.currentTarget;
    const on = await window.soundtrack.toggle();
    const label = on ? 'Som ligado' : 'Som desligado';
    button.lastElementChild.textContent = label;
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-pressed', String(on));
    if (on) window.soundtrack.cue(active);
  };
  let reset;
  $('#copy-phone').onclick = async function () {
    const number = $('.phone a').href.slice(4);
    let ok = false;
    try {
      await navigator.clipboard.writeText(number);
      ok = true;
    } catch {
      const input = document.createElement('textarea');
      input.value = number;
      input.style = 'position:fixed;top:0;opacity:0';
      document.body.append(input);
      input.select();
      ok = document.execCommand('copy');
      input.remove();
      this.focus({ preventScroll: true });
    }
    this.classList.toggle('done', ok);
    $('#copy-status').textContent = ok ? 'Copiado' : 'Selecione o número';
    clearTimeout(reset);
    reset = setTimeout(() => {
      this.classList.remove('done');
      $('#copy-status').textContent = '';
    }, 2100);
  };

  function paint(now) {
    frame = 0;
    if (!still && now - lastTime < 9 && scrollY === previousY && !layoutDirty) {
      schedule();
      return;
    }
    const dt = Math.min(0.06, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    if (!still) elapsed += dt;
    const resized = layoutDirty;
    if (resized) measure();
    advance(dt);
    const y = scrollY;
    // Filtra somente a posição da travessia, mantendo a rolagem nativa.
    const settle =
      resized ||
      still ||
      glide ||
      mobile.matches ||
      guideY === undefined ||
      Math.abs(y - guideY) > height * 0.59 ||
      Math.abs(y - guideY) < 0.5;
    guideY = settle ? y : lerp(guideY, y, 1 - Math.exp(-dt * 14));
    if (resized || y !== previousY || !geometry || guideY !== y || geometry.guide !== guideY) {
      geometry = position(y, guideY);
      geometry.guide = guideY;
      previousY = y;
    }
    const state = { ...assemble(geometry, dt), dt, elapsed, still, mouse: window.stars?.mouse || { x: 0, y: 0 } };
    gameSlot.classList.toggle('ready', state.from === 5 && state.size > 0 && !state.fly);
    window.stars?.draw(state);
    window.crystal?.draw(state);
    if (!still || playing || glide) schedule();
  }
  function schedule() {
    if (!frame && !document.hidden) frame = requestAnimationFrame(paint);
  }
  document.addEventListener('visibilitychange', () => {
    lastTime = performance.now();
    schedule();
  });
  for (const event of ['scroll', 'resize', 'click', 'keydown', 'pointermove', 'crystal-ready', 'toggle']) {
    addEventListener(event, schedule, { passive: true, capture: true });
  }
  window.addEventListener('beforeprint', () => {
    for (const d of $$('details')) {
      d.dataset.wasOpen = String(d.open);
      d.removeAttribute('name');
      d.open = true;
    }
  });
  window.addEventListener('afterprint', () => {
    for (const d of $$('details')) {
      d.open = d.dataset.wasOpen === 'true';
      d.name = 'tech';
    }
  });
  schedule();
})();
