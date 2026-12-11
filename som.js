(() => {
  'use strict';

  // Oito compassos duplos em ré maior. Cada frase deixa espaço para o eco.
  const beat = 60 / 72;
  const accents = [74, 76, 78, 81, 83, 86];
  const score = [
    [
      [38, 57, 61, 64, 66],
      [
        [1, 69],
        [3.5, 76],
        [5, 73],
      ],
    ],
    [
      [35, 54, 57, 62, 66],
      [
        [2, 71],
        [4, 69],
      ],
    ],
    [
      [43, 54, 59, 62, 69],
      [
        [1, 66],
        [2.5, 69],
        [6, 71],
      ],
    ],
    [
      [45, 52, 57, 62, 64],
      [
        [1.5, 69],
        [3, 64],
      ],
    ],
    [
      [42, 57, 61, 64, 69],
      [
        [1, 69],
        [2.5, 76],
        [4, 78],
        [6, 76],
      ],
    ],
    [
      [35, 54, 57, 62, 64],
      [
        [2, 74],
        [5, 69],
      ],
    ],
    [
      [43, 54, 59, 62, 69],
      [
        [1, 71],
        [3, 69],
        [5.5, 66],
      ],
    ],
    [
      [45, 52, 57, 61, 66],
      [
        [2, 64],
        [4, 61],
      ],
    ],
  ];

  let current;

  function createTrack() {
    const ctx = new AudioContext();
    const output = ctx.createGain();
    output.gain.value = 0.68;
    output.connect(ctx.destination);

    const bells = ctx.createGain();
    bells.connect(output);
    // Reflexos alternados à esquerda e à direita, sem realimentação.
    for (const [time, pan, volume] of [
      [0.75, -0.7, 0.26],
      [1.5, 0.7, 0.14],
      [2.25, -0.35, 0.07],
    ]) {
      const delay = ctx.createDelay(3);
      const stereo = ctx.createStereoPanner();
      const level = ctx.createGain();
      delay.delayTime.value = time * beat;
      stereo.pan.value = pan;
      level.gain.value = volume;
      bells.connect(delay).connect(stereo).connect(level).connect(output);
    }

    function tone(bus, pitch, start, attack, duration, volume) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 440 * 2 ** ((pitch - 69) / 12);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(volume, start + attack);
      if (bus === output) gain.gain.linearRampToValueAtTime(volume * 0.68, start + 8 * beat);
      gain.gain.exponentialRampToValueAtTime(0.00001, start + duration);
      osc.connect(gain).connect(bus);
      osc.start(start);
      osc.stop(start + duration);
    }

    function crystal(note, start, strength) {
      tone(bells, note, start, 0.035, 3.6, strength);
      tone(bells, note + 12.04, start, 0.012, 1.3, strength * 0.24);
      tone(bells, note + 19.09, start, 0.008, 0.75, strength * 0.09);
    }

    let next = 0,
      phrase = 0,
      timer,
      lastCue = -1;
    function schedule() {
      const [chord, melody] = score[phrase];
      const start = Math.max(ctx.currentTime + 0.04, next);
      chord.forEach((note, i) => {
        tone(output, note, start + i * 0.1, 2.4, 13, i ? 0.032 : 0.064);
        if (i) tone(output, note + 0.05, start + 0.25, 3.1, 12, 0.014);
      });
      melody.forEach(([offset, note]) => crystal(note, start + offset * beat, 0.028));
      phrase = (phrase + 1) % score.length;
      next = start + 8 * beat;
      timer = setTimeout(schedule, (next - ctx.currentTime - 0.5) * 1000);
    }

    async function sync() {
      clearTimeout(timer);
      if (document.hidden) return ctx.suspend();
      await ctx.resume();
      if (document.hidden || current?.sync !== sync) return;
      clearTimeout(timer);
      timer = setTimeout(schedule, Math.max(0, next - ctx.currentTime - 0.5) * 1000);
    }

    function accent(notes) {
      const now = ctx.currentTime;
      if (document.hidden || ctx.state !== 'running' || now - lastCue < 0.45) return;
      lastCue = now;
      notes.forEach((note, i) => crystal(note, now + i * 0.105, 0.048 - i * 0.01));
    }

    function stop() {
      clearTimeout(timer);
      output.gain.setTargetAtTime(0, ctx.currentTime, 0.025);
      setTimeout(() => ctx.close(), 160);
    }
    return { sync, accent, stop };
  }

  async function toggle() {
    if (current) {
      current.stop();
      current = undefined;
    } else {
      let track;
      try {
        track = createTrack();
        current = track;
        await track.sync();
      } catch {
        if (current === track) {
          track?.stop();
          current = undefined;
        }
      }
    }
    return Boolean(current);
  }

  document.addEventListener('visibilitychange', () => current?.sync());
  window.soundtrack = {
    toggle,
    cue: (index) => accents[index] && current?.accent([accents[index]]),
    chime: () => current?.accent([69, 76, 78]),
  };
})();
